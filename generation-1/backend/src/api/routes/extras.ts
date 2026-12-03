import { Router } from 'express';
import { db } from '../../db/supabase.js';
import { irisAgentLoop } from '../../agent/loop.js';

const router = Router();

// Care team summary
router.post('/api/summary/:patientId', async (req, res) => {
  try {
    const result = await irisAgentLoop(
      'Generate a clinical summary of this patient for their care team. Include recent vitals, symptoms, NYHA status, active concerns, and recommendations.',
      req.params.patientId,
      { enableReflection: false }
    );
    res.json({ summary: result.text });
  } catch (e) {
    res.status(500).json({ error: 'Failed to generate summary' });
  }
});

// Caregiver digest
router.post('/api/digest/:patientId', async (req, res) => {
  try {
    const result = await irisAgentLoop(
      'Write a brief, warm update for this patient\'s family caregiver. Use plain language, no medical jargon. 2-3 sentences about how the patient is doing today.',
      req.params.patientId,
      { enableReflection: false }
    );
    res.json({ digest: result.text });
  } catch (e) {
    res.status(500).json({ error: 'Failed to generate digest' });
  }
});

// Check-in status
router.get('/api/checkin/status/:patientId', async (req, res) => {
  try {
    const checkIns = await db.getRecentCheckIns(req.params.patientId, 1);
    const today = new Date().toISOString().split('T')[0];
    const checkedInToday = checkIns.some((c: any) =>
      c.created_at?.startsWith(today)
    );
    res.json({ checkedInToday });
  } catch (e) {
    res.json({ checkedInToday: false });
  }
});

export default router;
