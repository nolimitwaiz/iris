import { Router } from 'express';
import { irisAgentLoop } from '../../agent/loop.js';
import { db } from '../../db/supabase.js';
import { credentialLimit, signupLimit } from '../middleware/rate-limit.js';

const router = Router();

/**
 * Who this turn is about.
 *
 * A provider asking "who needs my attention today" is not a patient, and must not be run
 * through getOrCreatePatient: that helper ignores an id it cannot find and inserts a blank
 * row instead, so every provider question was minting an anonymous patient record and
 * inflating the roster it was being asked about.
 */
async function resolveSubjectId(inputId: string | undefined, role: 'patient' | 'provider'): Promise<string> {
  if (role === 'provider') {
    if (!inputId) throw new Error('provider id required');
    return inputId;
  }
  return (await db.getOrCreatePatient(inputId)).id;
}

router.post('/api/chat', async (req, res) => {
  try {
    const { message, patientId: inputPatientId, image, mimeType } = req.body;

    if (!message && !image) {
      return res.status(400).json({ error: 'Message or image is required' });
    }

    // Run the agentic loop — pass role and optional image for provider-side Iris
    const role = (req.headers['x-user-role'] as 'patient' | 'provider') || 'patient';
    const patientId = await resolveSubjectId(inputPatientId, role);
    const imageData = image ? { base64: image, mimeType: mimeType || 'image/jpeg' } : undefined;
    const result = await irisAgentLoop(message || 'The patient sent an image. Please analyze it.', patientId, {}, role, imageData);

    // Determine status from flags
    let status = 'green';
    if (result.flags.some(f => f.severity === 'emergency')) status = 'emergency';
    else if (result.flags.some(f => f.severity === 'red')) status = 'red';
    else if (result.flags.some(f => f.severity === 'yellow')) status = 'yellow';

    // Format response to match frontend expectations
    res.json({
      response: result.text,
      patientId,
      status,
      flags: result.flags,
      metricsCaptured: {
        weight: result.metricsCaptured.weight || null,
        bp: null,
        hr: null,
        symptoms: result.metricsCaptured.symptoms || [],
        mood: result.metricsCaptured.mood || null,
        medicationsTaken: result.metricsCaptured.medicationsTaken || null,
        medicationsMissed: result.metricsCaptured.medicationsMissed || null,
        nyhaClass: result.metricsCaptured.nyhaClass || null,
      },
      showCareSummary: status === 'red' || status === 'emergency',
      toolResults: (result as any).toolResults || [],
      _debug: {
        iterations: result.iterations,
        totalTokens: result.totalTokens,
        toolsUsed: result.toolsUsed,
        guidelinesRetrieved: result.guidelinesRetrieved,
        reflectionRevised: result.reflectionRevised,
      },
    });
  } catch (error: any) {
    console.error('Pipeline error:', error);
    res.status(500).json({
      response: "I'm having trouble right now. If anything feels urgent, please contact your care team.",
      error: 'internal_error',
    });
  }
});

// SSE Streaming endpoint
router.post('/api/chat/stream', async (req, res) => {
  const { message, patientId: inputPatientId, image, mimeType } = req.body;
  if (!message && !image) return res.status(400).json({ error: 'Message or image required' });

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const send = (payload: unknown) => {
    if (res.writable) res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    const role = (req.headers['x-user-role'] as 'patient' | 'provider') || 'patient';
    const subjectId = await resolveSubjectId(inputPatientId, role);
    const imageData = image ? { base64: image, mimeType: mimeType || 'image/jpeg' } : undefined;

    send({ type: 'start', patientId: subjectId });

    // Live tokens where the agent loop deems it safe (non-clinical turns). Clinical
    // answers arrive buffered so Sentry can hold or correct them before the patient
    // sees anything.
    const result = await irisAgentLoop(
      message || 'The patient sent an image.',
      subjectId,
      {
        onToken: (delta) => send({ type: 'text', content: delta }),
        // Pipeline telemetry — lets the client show the agent working instead of
        // a spinner followed by a sentence.
        onStage: (event) => send({ type: 'stage', ...event }),
      },
      role,
      imageData,
    );

    let status = 'green';
    if (result.flags.some(f => f.severity === 'emergency')) status = 'emergency';
    else if (result.flags.some(f => f.severity === 'red')) status = 'red';
    else if (result.flags.some(f => f.severity === 'yellow')) status = 'yellow';

    const streamed = (result as any).streamedText as string | null | undefined;
    const finalText = result.text || '';

    if (streamed == null) {
      // Buffered turn — replay word by word so the UI still animates.
      for (const word of finalText.split(/(\s+)/)) {
        if (!res.writable) break;
        send({ type: 'text', content: word });
        await new Promise(r => setTimeout(r, 15));
      }
    } else if (streamed.trim() !== finalText.trim()) {
      // A safety check replaced the text after it had already gone out.
      send({ type: 'replace', content: finalText });
    }

    send({
      type: 'metadata',
      patientId: subjectId,
      status,
      flags: result.flags,
      toolResults: (result as any).toolResults || [],
      metricsCaptured: result.metricsCaptured,
      responseText: finalText,
    });

    send({ type: 'done' });
  } catch (err: any) {
    console.error('Stream error:', err.message);
    res.write(`data: ${JSON.stringify({ type: 'error', message: 'Something went wrong. If this is urgent, please contact your care team.' })}\n\n`);
  }

  res.end();
});

// Register a new patient with profile data
router.post('/api/patient/register', async (req, res) => {
  try {
    const { name, gender, weight_lbs, height_inches, date_of_birth } = req.body;
    // Name can be empty — Iris will ask conversationally

    // Create a new patient (no ID = generates fresh UUID)
    const patient = await db.getOrCreatePatient();

    // Calculate age from DOB
    let age = null;
    if (date_of_birth) {
      const dob = new Date(date_of_birth);
      age = Math.floor((Date.now() - dob.getTime()) / (365.25 * 24 * 60 * 60 * 1000));
    }

    // Update with profile data
    await db.updatePatient(patient.id, {
      name,
      age,
      gender: gender || null,
      last_weight: weight_lbs || null,
      height_inches: height_inches || null,
      date_of_birth: date_of_birth || null,
    });

    // Create an initial check-in with weight if provided
    if (weight_lbs) {
      await db.insertCheckIn(patient.id, {
        weight_lbs,
        mood: 'good',
        medications_taken: true,
      });
    }

    res.json({ patientId: patient.id, name, age });
  } catch (e: any) {
    console.error('Registration error:', e);
    res.status(500).json({ error: 'Failed to register patient' });
  }
});

// Patient settings (autonomy level, preferences)
router.get('/api/patient/:id/settings', async (req, res) => {
  try {
    const patient = await db.getOrCreatePatient(req.params.id);
    res.json({
      autonomy_level: patient.iris_autonomy_level || 'balanced',
      notification_preferences: patient.notification_preferences || {},
    });
  } catch { res.json({ autonomy_level: 'balanced', notification_preferences: {} }); }
});

router.post('/api/patient/:id/settings', async (req, res) => {
  try {
    const { autonomy_level } = req.body;
    if (autonomy_level && ['conservative', 'balanced', 'autonomous'].includes(autonomy_level)) {
      await db.updatePatient(req.params.id, { iris_autonomy_level: autonomy_level });
    }
    res.json({ ok: true });
  } catch { res.status(500).json({ error: 'Failed to save settings' }); }
});

// Register with email
router.post('/api/auth/register', async (req, res) => {
  try {
    const { email, name, phone } = req.body;
    if (!email || !name) return res.status(400).json({ error: 'Email and name required' });

    // Check if email already exists
    const existing = await db.findPatientByEmail(email);
    if (existing) return res.status(409).json({ error: 'Account already exists. Use login.' });

    const patient = await db.getOrCreatePatient();
    const pin = Math.floor(1000 + Math.random() * 9000).toString(); // 4-digit PIN
    await db.updatePatient(patient.id, { name, email, phone: phone || null, access_code: pin });

    res.json({ patientId: patient.id, pin });
  } catch (e: any) {
    res.status(500).json({ error: 'Registration failed' });
  }
});

// Login with email + PIN
router.post('/api/auth/login', credentialLimit('login'), async (req, res) => {
  try {
    const { email, pin } = req.body;
    if (!email || !pin) return res.status(400).json({ error: 'Email and PIN required' });

    const patient = await db.findPatientByEmail(email);

    // One message for both failures. Distinguishing "no such account" from "wrong PIN"
    // makes this endpoint an oracle for which email addresses are enrolled — and enrolment
    // here means someone has heart failure. That is a disclosure before any PIN is guessed.
    if (!patient || patient.access_code !== pin) {
      return res.status(401).json({ error: 'That email and PIN did not match.' });
    }

    res.json({ patientId: patient.id, name: patient.name });
  } catch (e: any) {
    res.status(500).json({ error: 'Login failed' });
  }
});

// Provider creates patient with access code
router.post('/api/patient/create-code', signupLimit(), async (req, res) => {
  try {
    const { name, age, gender } = req.body;
    const patient = await db.getOrCreatePatient();
    const code = Math.floor(100000 + Math.random() * 900000).toString(); // 6-digit code
    await db.updatePatient(patient.id, { name: name || null, age: age || null, gender: gender || null, access_code: code });
    res.json({ patientId: patient.id, accessCode: code, name });
  } catch (e) {
    res.status(500).json({ error: 'Failed to create patient' });
  }
});

// Patient verifies access code
router.post('/api/patient/verify-code', credentialLimit('verify-code'), async (req, res) => {
  try {
    const { code } = req.body;
    if (!code || code.length !== 6) return res.status(400).json({ error: 'Invalid code' });
    const patient = await db.findPatientByCode(code);
    if (!patient) return res.status(404).json({ error: 'Code not found. Ask your doctor for your Iris code.' });
    res.json({ patientId: patient.id, name: patient.name });
  } catch (e) {
    res.status(500).json({ error: 'Failed to verify code' });
  }
});

// Patient name endpoint (frontend compatibility)
router.post('/api/patient/name', async (req, res) => {
  try {
    const { patientId, name, pronunciation } = req.body;
    if (!patientId || !name) return res.status(400).json({ error: 'patientId and name required' });
    await db.updatePatient(patientId, { name });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: 'Failed to save name' });
  }
});

// Check if patient exists WITHOUT creating
router.get('/api/patient/check/:patientId', async (req, res) => {
  try {
    const result = await db.checkPatientExists(req.params.patientId);
    res.json(result);
  } catch {
    res.json({ exists: false, name: null });
  }
});

router.get('/api/patient/:patientId', async (req, res) => {
  try {
    const patient = await db.getOrCreatePatient(req.params.patientId);
    res.json(patient);
  } catch (e) {
    res.json({ name: null });
  }
});

router.get('/api/history/:patientId', async (req, res) => {
  try {
    const days = parseInt(req.query.days as string) || 7;
    const checkIns = await db.getRecentCheckIns(req.params.patientId, days);
    const escalations = await db.getActiveEscalations(req.params.patientId);
    res.json({ checkins: checkIns, checkIns, flags: escalations, trends: {} });
  } catch (e) {
    res.json({ checkins: [], checkIns: [], flags: [], trends: {} });
  }
});

// Chat history — returns recent conversation messages
router.get('/api/chat/history/:patientId', async (req, res) => {
  try {
    const messages = await db.getConversationHistory(req.params.patientId, 50);
    res.json({ messages });
  } catch (e) {
    res.json({ messages: [] });
  }
});

// Medication adherence — persist checkbox state
router.post('/api/checkin/medication', async (req, res) => {
  try {
    const patientId = req.headers['x-user-id'] as string || req.body.patientId;
    const { medication_name, taken } = req.body;
    if (!patientId || !medication_name) return res.status(400).json({ error: 'patientId and medication_name required' });
    await db.upsertMedAdherence(patientId, medication_name, taken);
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/api/checkin/medication/today', async (req, res) => {
  try {
    const patientId = req.headers['x-user-id'] as string || req.query.patientId as string;
    if (!patientId) return res.json({ adherence: [] });
    const adherence = await db.getTodayAdherence(patientId);
    res.json({ adherence });
  } catch (e) {
    res.json({ adherence: [] });
  }
});

export default router;
