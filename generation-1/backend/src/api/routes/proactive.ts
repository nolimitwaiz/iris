import { Router } from 'express';
import { rbac, type AuthenticatedRequest } from '../middleware/rbac.js';
import { db } from '../../db/supabase.js';

const router = Router();

// Patient polls for Iris-initiated messages
router.get('/api/proactive/pending', rbac(['patient']), async (req: AuthenticatedRequest, res) => {
  try {
    const events = await db.getPatientPendingEvents(req.userId || req.patientId || '');
    res.json({ events });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// Patient acknowledges a proactive message
router.post('/api/proactive/:id/acknowledge', rbac(['patient']), async (req: AuthenticatedRequest, res) => {
  try {
    await db.acknowledgeEvent(req.params.id, req.userId || req.patientId || '');
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// Provider views clinical insights for a patient
router.get('/api/provider/insights/:patientId', rbac(['provider']), async (req: AuthenticatedRequest, res) => {
  try {
    const insights = await db.getClinicalInsights(req.params.patientId);
    res.json({ insights });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// Provider views proactive events for a patient
router.get('/api/provider/events/:patientId', rbac(['provider']), async (req: AuthenticatedRequest, res) => {
  try {
    const events = await db.getProactiveEvents(req.params.patientId);
    res.json({ events });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// Patient views their upcoming appointments
router.get('/api/patient/:patientId/appointments', rbac(['patient', 'provider']), async (req: AuthenticatedRequest, res) => {
  try {
    const appointments = await db.getPatientAppointments(req.params.patientId);
    res.json({ appointments });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// SSE streaming endpoint for chat
router.post('/api/chat/stream', rbac(['patient', 'provider']), async (req: AuthenticatedRequest, res) => {
  const { message, patientId } = req.body;
  const pid = patientId || req.userId || req.patientId;

  // Set SSE headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  try {
    // Import dynamically to avoid circular deps
    const { irisAgentLoop } = await import('../../agent/loop.js');
    const role = (req.userRole as 'patient' | 'provider') || 'patient';
    const result = await irisAgentLoop(message, pid, {}, role);

    // Send the full response as SSE events
    // First send metadata
    res.write(`data: ${JSON.stringify({
      type: 'metadata',
      patientId: pid,
      status: result.flags?.some((f: any) => f.severity === 'emergency') ? 'emergency'
        : result.flags?.length ? 'yellow' : 'green',
      toolsUsed: result.toolsUsed,
      toolResults: result.toolResults || [],
      flags: result.flags || [],
      metricsCaptured: result.metricsCaptured || {},
    })}\n\n`);

    // Stream the text word by word for perceived speed
    const words = (result.text || '').split(' ');
    for (let i = 0; i < words.length; i += 3) {
      const chunk = words.slice(i, i + 3).join(' ') + ' ';
      res.write(`data: ${JSON.stringify({ type: 'text', content: chunk })}\n\n`);
    }

    // Send done event
    res.write(`data: ${JSON.stringify({ type: 'done' })}\n\n`);
    res.end();
  } catch (e: any) {
    res.write(`data: ${JSON.stringify({ type: 'error', message: e.message })}\n\n`);
    res.end();
  }
});

// Test endpoint to manually trigger proactive checks
router.post('/api/test/trigger-checkins', async (_req, res) => {
  try {
    const { runMorningCheckIns } = await import('../../proactive/morning-checkins.js');
    await runMorningCheckIns();
    res.json({ success: true, message: 'Morning check-ins triggered' });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/api/test/trigger-thresholds', async (_req, res) => {
  try {
    const { runThresholdMonitor } = await import('../../proactive/threshold-monitor.js');
    await runThresholdMonitor();
    res.json({ success: true, message: 'Threshold monitor triggered' });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
