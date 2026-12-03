import { Router } from 'express';
import { getRateUsage } from '../../llm/client.js';
import { db } from '../../db/supabase.js';

const router = Router();

router.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', agent: 'iris', version: '2.0', rateUsage: getRateUsage() });
});

// ═══ HEALTH DATA INGESTION ═══
// Universal endpoint for Apple Health, Google Fit, Withings, Android, manual entry
router.post('/api/health-data/ingest', async (req, res) => {
  try {
    const { patient_id, source, metrics } = req.body;
    if (!patient_id || !metrics?.length) {
      return res.status(400).json({ error: 'patient_id and metrics[] required' });
    }

    const validSources = ['apple_health', 'google_fit', 'withings', 'manual', 'android'];
    const src = validSources.includes(source) ? source : 'manual';

    const alerts: Array<{ type: string; severity: string; message: string }> = [];
    let ingested = 0;

    for (const metric of metrics) {
      const { type, value, unit, recorded_at } = metric;
      if (!type || value === undefined) continue;

      await db.insertHealthMetric({
        patient_id,
        metric_type: type,
        value: parseFloat(value),
        unit: unit || '',
        source: src,
        source_reading_id: `${type}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        measured_at: recorded_at || new Date().toISOString(),
      });
      ingested++;

      // Inline threshold checks
      if (type === 'weight') {
        const prev = await db.getLatestHealthMetric(patient_id, 'weight');
        if (prev && parseFloat(value) - prev.value >= 2) {
          alerts.push({ type: 'weight', severity: 'high', message: `Weight up ${(parseFloat(value) - prev.value).toFixed(1)} lbs in 24h` });
          await db.insertEscalation(patient_id, `Weight gain: ${prev.value} → ${value} lbs`, 'attention', 'Review for fluid retention');
        }
        // Update patient record
        await db.updatePatient(patient_id, { last_weight: parseFloat(value) });
      }

      if (type === 'blood_pressure_systolic') {
        const v = parseFloat(value);
        if (v > 180 || v < 90) {
          const concern = v > 180 ? 'dangerously high' : 'dangerously low';
          alerts.push({ type: 'bp', severity: 'urgent', message: `Systolic BP ${v} — ${concern}` });
          await db.insertEscalation(patient_id, `BP systolic ${v} (${concern})`, 'urgent', 'Immediate review');
        }
      }

      if (type === 'heart_rate') {
        const v = parseFloat(value);
        if (v > 120 || v < 50) {
          alerts.push({ type: 'hr', severity: 'high', message: `Heart rate ${v} bpm — out of range` });
          await db.insertEscalation(patient_id, `HR ${v} bpm`, 'attention', 'Review heart rate');
        }
      }

      if (type === 'spo2') {
        const v = parseFloat(value);
        if (v < 92) {
          alerts.push({ type: 'spo2', severity: 'urgent', message: `SpO2 ${v}% — low oxygen` });
          await db.insertEscalation(patient_id, `SpO2 ${v}%`, 'urgent', 'Low oxygen saturation. Immediate review.');
        }
      }
    }

    res.json({ ingested, alerts, source: src });
  } catch (err: any) {
    console.error('[HEALTH INGEST]', err.message);
    res.status(500).json({ error: 'Failed to ingest health data' });
  }
});

// Health data summary
router.get('/api/health-data/:patientId/summary', async (req, res) => {
  try {
    const days = parseInt(req.query.days as string) || 7;
    const summary = await db.getHealthMetricsSummary(req.params.patientId, days);
    res.json(summary);
  } catch (err: any) {
    res.json({ metrics: {} });
  }
});

// Device connections
router.post('/api/device/connect', async (req, res) => {
  try {
    const { patient_id, device_type, device_id, auth_token } = req.body;
    if (!patient_id || !device_type) return res.status(400).json({ error: 'patient_id and device_type required' });
    await db.insertDeviceConnection({ patient_id, device_type, device_id, auth_token, connected_at: new Date().toISOString() });
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to connect device' });
  }
});

router.get('/api/device/:patientId/connections', async (req, res) => {
  try {
    const connections = await db.getDeviceConnections(req.params.patientId);
    res.json({ connections });
  } catch {
    res.json({ connections: [] });
  }
});

const URGENCY_RANK: Record<string, number> = { emergency: 3, urgent: 2, routine: 1 };

/**
 * Turn a stored escalation reason into a clause a clinician can read.
 *
 * Reasons are written for the audit trail, not for a person: they carry internal prefixes
 * ([auto-reconciled]), quote the patient's original message back, and run long. Pasting them
 * verbatim is what made the briefing read like a log dump rather than a summary.
 */
function clause(reason: string): string {
  let s = (reason || '').trim();
  s = s.replace(/^\[[^\]]+\]\s*/, '');                 // internal tag
  s = s.replace(/\s*Original message:.*$/is, '');       // audit-trail tail
  s = s.replace(/^(Clinical reasoning|Emergency):\s*/i, '');
  s = s.split(/(?<=[.!?])\s+/)[0] || s;                 // first sentence only
  s = s.replace(/[.\s]+$/, '');
  return s.length > 110 ? s.slice(0, 107).trimEnd() + '…' : s;
}

// Provider briefing — what changed, in language, before any list.
router.get('/api/provider/briefing', async (req, res) => {
  try {
    const [patients, escalations] = await Promise.all([
      db.getAllActivePatients(),
      db.getAllActiveEscalations(),
    ]);

    const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
    const checkedIn = await db.countPatientsCheckedInSince(startOfDay.toISOString());

    // One entry per patient, most urgent first — several open escalations on the same
    // person is one thing to look at, not three.
    const byPatient = new Map<string, any>();
    for (const e of escalations) {
      const prev = byPatient.get(e.patient_id);
      if (!prev || (URGENCY_RANK[e.urgency] ?? 0) > (URGENCY_RANK[prev.urgency] ?? 0)) {
        byPatient.set(e.patient_id, e);
      }
    }
    const ranked = [...byPatient.values()].sort(
      (a, b) => (URGENCY_RANK[b.urgency] ?? 0) - (URGENCY_RANK[a.urgency] ?? 0)
    );
    const emergencies = ranked.filter(e => e.urgency === 'emergency');

    const hour = new Date().getHours();
    const parts: string[] = [hour < 12 ? 'Morning.' : hour < 17 ? 'Afternoon.' : 'Evening.'];

    if (ranked.length === 0) {
      parts.push(`Nothing open across ${patients.length} patients.`);
    } else {
      parts.push(
        emergencies.length
          ? `${emergencies.length} urgent, ${ranked.length} open in total.`
          : `${ranked.length} patient${ranked.length > 1 ? 's' : ''} need${ranked.length === 1 ? 's' : ''} you.`
      );
      // Name only the top few. The strip carries the rest.
      for (const e of ranked.slice(0, 3)) {
        const name = (e as any).patients?.name || 'A patient';
        parts.push(`${name} — ${clause(e.reason)}.`);
      }
      if (ranked.length > 3) parts.push(`${ranked.length - 3} more below.`);
    }

    parts.push(
      checkedIn === 0
        ? `No one has checked in yet today.`
        : `${checkedIn} of ${patients.length} checked in today.`
    );

    res.json({
      briefing: parts.join(' '),
      stats: {
        checkedIn,
        totalPatients: patients.length,
        escalations: ranked.length,
        urgent: emergencies.length,
      },
      escalations,
    });
  } catch (err: any) {
    res.json({ briefing: 'Welcome. Your dashboard is ready.', stats: {}, escalations: [] });
  }
});

export default router;
