import { Router } from 'express';

const router = Router();

// POST /api/tts — Convert text to speech using Google Cloud TTS
// Returns audio/mp3 binary. Falls back to empty response if API fails.
router.post('/api/tts', async (req, res) => {
  const { text } = req.body;
  if (!text) return res.status(400).json({ error: 'text required' });

  const apiKey = process.env.GOOGLE_MAPS_API_KEY; // Reuse same Google Cloud project key
  if (!apiKey) {
    // No TTS key — return 204 so frontend falls back to browser TTS
    return res.status(204).end();
  }

  try {
    const ttsRes = await fetch(
      'https://texttospeech.googleapis.com/v1/text:synthesize',
      {
        method: 'POST',
        // The key goes in a header, not the URL, so it stays out of proxy and server logs.
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          input: { text },
          voice: {
            languageCode: 'en-US',
            name: 'en-US-Neural2-F',
            ssmlGender: 'FEMALE',
          },
          audioConfig: {
            audioEncoding: 'MP3',
            speakingRate: 1.0,
            pitch: 0,
            volumeGainDb: 2.0,
          },
        }),
      }
    );

    if (!ttsRes.ok) {
      console.error('[TTS] Google Cloud TTS error:', ttsRes.status);
      return res.status(204).end(); // Frontend falls back
    }

    const data = await ttsRes.json();
    if (!data.audioContent) return res.status(204).end();

    // Return base64-encoded audio as binary
    const audioBuffer = Buffer.from(data.audioContent, 'base64');
    res.set('Content-Type', 'audio/mpeg');
    res.set('Content-Length', audioBuffer.length.toString());
    res.set('Access-Control-Allow-Origin', '*');
    res.send(audioBuffer);
  } catch (err: any) {
    console.error('[TTS] Error:', err.message);
    res.status(204).end();
  }
});

export default router;
