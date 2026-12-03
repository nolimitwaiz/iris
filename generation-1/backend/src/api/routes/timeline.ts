import { Router } from 'express';
import { db } from '../../db/supabase.js';

const router = Router();

/**
 * Everything known about a patient, on one time axis.
 *
 * The memory surface previously drew chat messages alone, which made it a picture of the
 * conversation rather than of the person — weights, escalations, appointments and the
 * agent's own tool calls all existed and none of them appeared. Heart failure care is
 * exactly the disagreement between those streams: what someone says, what was measured,
 * and what was done about it. A surface showing one of the three cannot express that.
 *
 * Every event carries the same four fields so the client never special-cases a source:
 *   at         when it happened — the only axis the surface needs
 *   stance     −1 self-reported ← → +1 externally observed
 *   kind       what sort of thing it was
 *   weight     0..1 how much it should stand out
 */

export type EventKind =
  | 'said' | 'replied' | 'action'
  | 'measurement' | 'symptom' | 'medication'
  | 'escalation' | 'appointment' | 'note';

export interface TimelineEvent {
  id: string;
  at: string;
  kind: EventKind;
  stance: number;
  weight: number;
  label: string;
  detail?: string;
}

const SYMPTOM = /\b(swollen|swelling|short of breath|breathless|dizzy|chest|tired|fatigue|cough|edema)\b/i;
const MEDS = /\b(lisinopril|metoprolol|furosemide|carvedilol|entresto|pill|dose|medication)\b/i;

const clip = (s: string, n = 60) => (s || '').replace(/\s+/g, ' ').trim().slice(0, n);

/**
 * Every source here is optional and shaped differently — some return arrays, some objects,
 * some may not exist for a given patient. `rows` makes that uniform so one odd stream
 * degrades to nothing instead of throwing. It threw once already: getHealthMetricsSummary
 * returns an object, `for...of` over it was a TypeError, and because this handler is async
 * the rejection was unhandled and took the whole server down with it.
 */
const rows = (x: unknown): any[] => (Array.isArray(x) ? x : []);

router.get('/api/patient/:id/timeline', async (req, res) => {
 try {
  const patientId = req.params.id;

  const [conversations, checkIns, escalations, appointments, metrics, memories] = await Promise.all([
    db.getConversationHistory(patientId, 200).then(rows).catch(() => []),
    db.getRecentCheckIns(patientId, 365).then(rows).catch(() => []),
    db.getActiveEscalations(patientId).then(rows).catch(() => []),
    db.getPatientAppointments(patientId).then(rows).catch(() => []),
    db.getHealthMetricsSummary(patientId, 365).then(rows).catch(() => []),
    Promise.resolve(db.getClinicalInsights?.(patientId)).then(rows).catch(() => []),
  ]);

  const events: TimelineEvent[] = [];

  for (const c of conversations) {
    const text = c.content || '';
    // A tool call is the agent acting rather than talking. It sits at the observed edge
    // because it is a thing that happened, not a thing that was said.
    if (c.role === 'function' || c.tool_name) {
      events.push({
        id: c.id || `f${events.length}`,
        at: c.created_at,
        kind: 'action',
        stance: 0.9,
        weight: 0.55,
        label: c.tool_name || 'tool',
        detail: clip(JSON.stringify(c.tool_result ?? {}), 120),
      });
      continue;
    }
    const isUser = c.role === 'user';
    events.push({
      id: c.id || `c${events.length}`,
      at: c.created_at,
      kind: isUser ? (SYMPTOM.test(text) ? 'symptom' : MEDS.test(text) ? 'medication' : 'said') : 'replied',
      // The patient's own words are the self-report edge; Iris's are nearer the observed one.
      stance: isUser ? -0.8 : 0.45,
      weight: SYMPTOM.test(text) ? 0.85 : 0.3,
      label: clip(text),
    });
  }

  for (const k of checkIns) {
    const bits = [
      k.weight_lbs ? `${k.weight_lbs} lb` : null,
      k.mood ? `feeling ${k.mood}` : null,
      k.medications_taken === false ? 'missed meds' : null,
    ].filter(Boolean);
    events.push({
      id: k.id || `k${events.length}`,
      at: k.created_at,
      kind: 'measurement',
      stance: 0.35,           // reported by the patient, but a number rather than a feeling
      weight: k.medications_taken === false ? 0.8 : 0.5,
      label: bits.join(' · ') || 'check-in',
    });
  }

  for (const e of escalations) {
    events.push({
      id: e.id,
      at: e.created_at,
      kind: 'escalation',
      stance: 1,              // the fully observed edge — something was acted on
      weight: e.urgency === 'emergency' ? 1 : e.urgency === 'urgent' ? 0.85 : 0.6,
      label: clip(e.reason, 70),
      detail: e.recommended_action || undefined,
    });
  }

  for (const a of appointments) {
    events.push({
      id: a.id || `a${events.length}`,
      at: a.appointment_date || a.created_at,
      kind: 'appointment',
      stance: 0.7,
      weight: 0.5,
      label: `${a.appointment_type || 'appointment'}${a.provider_name ? ` — ${a.provider_name}` : ''}`,
    });
  }

  for (const m of metrics) {
    events.push({
      id: m.id || `m${events.length}`,
      at: m.created_at || m.recorded_at,
      kind: 'measurement',
      stance: 0.85,           // device-sourced, so further toward observed than a check-in
      weight: 0.45,
      label: `${m.metric_type || 'metric'} ${m.value ?? ''}${m.unit || ''}`.trim(),
    });
  }

  for (const n of memories) {
    events.push({
      id: n.id || `n${events.length}`,
      at: n.created_at,
      kind: 'note',
      stance: 0.2,
      weight: Number(n.importance ?? 0.4),
      label: clip(n.content || n.note || '', 70),
    });
  }

  const clean = events
    .filter(e => e.at && !Number.isNaN(new Date(e.at).getTime()))
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  const counts = clean.reduce<Record<string, number>>((acc, e) => {
    acc[e.kind] = (acc[e.kind] || 0) + 1;
    return acc;
  }, {});

  res.json({
    events: clean,
    counts,
    span: clean.length ? { from: clean[0].at, to: clean[clean.length - 1].at } : null,
  });
 } catch (err: any) {
  console.error('[timeline]', err?.message);
  res.status(500).json({ events: [], counts: {}, span: null, error: 'timeline_failed' });
 }
});

export default router;
