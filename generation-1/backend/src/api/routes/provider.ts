import { Router } from 'express';
import { rbac, type AuthenticatedRequest } from '../middleware/rbac.js';
import { db } from '../../db/supabase.js';
import { callGemini } from '../../llm/client.js';
import { irisAgentLoop } from '../../agent/loop.js';
import { deactivateSafeMode, getSafeModeStatus } from '../../sentry/safe-mode.js';
import { oneLine } from '../../utils/logger.js';

const router = Router();

// List all patients with status
router.get('/api/provider/patients', rbac(['provider']), async (req: AuthenticatedRequest, res) => {
  try {
    const patients = await db.getAllPatients();
    res.json({ patients });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// Patient timeline
router.get('/api/provider/patient/:patientId/timeline', rbac(['provider']), async (req: AuthenticatedRequest, res) => {
  try {
    const pid = req.params.patientId;
    const [patient, checkins, conversations, escalations] = await Promise.all([
      db.getOrCreatePatient(pid),
      db.getRecentCheckIns(pid, 30),
      db.getConversationHistory(pid, 50),
      db.getActiveEscalations(pid),
    ]);
    res.json({ patient, checkins, conversations, escalations });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// Escalation queue
router.get('/api/provider/escalations', rbac(['provider']), async (req: AuthenticatedRequest, res) => {
  try {
    const escalations = await db.getAllActiveEscalations();
    res.json({ escalations });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// Relay instruction to patient
router.post('/api/provider/relay', rbac(['provider']), async (req: AuthenticatedRequest, res) => {
  try {
    const { patientId, message, instructionType } = req.body;

    // Translate to patient-friendly language
    const translation = await callGemini(
      'Translate this clinical instruction into warm, clear, patient-friendly language. Keep medical facts accurate.',
      [{ role: 'user', parts: [{ text: `Translate: "${message}"` }] }]
    );

    await db.insertProviderInstruction(patientId, req.userId || 'provider', instructionType || 'general', message, translation.text || message);
    res.json({ success: true, translation: translation.text });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// Set custom thresholds
router.post('/api/provider/thresholds', rbac(['provider']), async (req: AuthenticatedRequest, res) => {
  try {
    const { patientId, thresholds } = req.body;
    await db.setPatientThresholds(patientId, thresholds, req.userId || 'provider');
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// Generate clinical summary
router.post('/api/provider/summary', rbac(['provider']), async (req: AuthenticatedRequest, res) => {
  try {
    const { patientId } = req.body;
    const result = await irisAgentLoop(
      'Generate a comprehensive clinical summary of this patient for their care team. Include weight trends, symptoms, NYHA status, medication adherence, escalations, and recommendations.',
      patientId,
      { enableReflection: false }
    );
    res.json({ summary: result.text });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// Resolve an escalation
router.post('/api/provider/escalations/:id/resolve', rbac(['provider']), async (req: AuthenticatedRequest, res) => {
  try {
    const { notes } = req.body;
    await db.resolveEscalation(req.params.id, notes || 'Acknowledged by provider', req.userId || 'provider');
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// Clinical reasoning trail for a patient
router.get('/api/provider/patient/:patientId/reasoning', rbac(['provider']), async (req: AuthenticatedRequest, res) => {
  try {
    const logs = await db.getReasoningLogs(req.params.patientId);
    res.json({ reasoning: logs });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// Sentry review queue — responses held for clinician
router.get('/api/provider/sentry/queue', rbac(['provider']), async (req: AuthenticatedRequest, res) => {
  try {
    const holds = await db.getPendingSentryHolds();
    res.json({ holds });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// Review a Sentry hold — approve, reject, or modify
router.post('/api/provider/sentry/:id/review', rbac(['provider']), async (req: AuthenticatedRequest, res) => {
  try {
    const { action, modifiedResponse, patientId } = req.body;

    const update: any = {
      status: action === 'modify' ? 'modified' : action,
      reviewed_by: req.userId,
      reviewed_at: new Date().toISOString(),
    };

    if (action === 'modify' && modifiedResponse) {
      update.modified_response = modifiedResponse;
      // Queue modified response for patient delivery
      if (patientId) {
        await db.insertProactiveEvent({
          patient_id: patientId,
          event_type: 'sentry_reviewed_response',
          priority: 'high',
          message_for_patient: modifiedResponse,
          trigger_reason: 'Provider reviewed and modified Iris response after Sentry hold',
          status: 'pending',
        });

        // Store correction for learning agent (DeepSeek-inspired RL)
        const holds = await db.getPendingSentryHolds();
        const hold = holds.find((h: any) => h.id === req.params.id);
        if (hold) {
          await db.insertProviderCorrection({
            patient_id: patientId,
            user_message: hold.user_message,
            original_response: hold.original_response,
            corrected_response: modifiedResponse,
            correction_reason: `Provider modified response`,
            intent: hold.sentry_evaluation?.intent || 'unknown',
            sentry_hold_id: hold.id,
          });
          console.log(`[RL CORRECTION] Stored provider correction for patient ${oneLine(patientId)}`);
        }
      }
    }

    if (action === 'approve' && patientId) {
      // Get the original response and deliver it
      const holds = await db.getPendingSentryHolds();
      const hold = holds.find((h: any) => h.id === req.params.id);
      if (hold) {
        await db.insertProactiveEvent({
          patient_id: patientId,
          event_type: 'sentry_reviewed_response',
          priority: 'high',
          message_for_patient: hold.original_response,
          trigger_reason: 'Provider approved Iris response after Sentry hold',
          status: 'pending',
        });
      }
    }

    await db.reviewSentryHold(req.params.id, update);
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// Sentry status (safe mode, drift info)
router.get('/api/provider/sentry/status', rbac(['provider']), async (_req: AuthenticatedRequest, res) => {
  const status = getSafeModeStatus();
  res.json(status);
});

// Deactivate safe mode
router.post('/api/provider/sentry/safe-mode/deactivate', rbac(['provider']), async (req: AuthenticatedRequest, res) => {
  try {
    await deactivateSafeMode(req.userId || 'provider');
    res.json({ success: true, message: 'Safe mode deactivated' });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
