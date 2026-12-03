import { accessToken } from './supabase';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

/**
 * Attaches the signed-in session token when there is one.
 *
 * The x-user-* headers these calls still send are what the backend used to trust, and they
 * only apply while REQUIRE_AUTH is off. Once a token is present the backend verifies it and
 * disregards the headers, so this function is the whole client half of the migration.
 */
async function authHeaders(): Promise<Record<string, string>> {
  const token = await accessToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function post(path: string, body: any = {}, headers: Record<string, string> = {}) {
  const res = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()), ...headers },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  return res.json();
}

async function get(path: string, headers: Record<string, string> = {}) {
  const res = await fetch(`${API}${path}`, { headers: { ...(await authHeaders()), ...headers } });
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  return res.json();
}

// Patient API
export const patientApi = {
  registerPatient: (data: { name: string; gender?: string; weight_lbs?: number; height_inches?: number; date_of_birth?: string }) =>
    post('/api/patient/register', data),

  authRegister: (data: { email: string; name: string; phone?: string }) =>
    post('/api/auth/register', data),

  authLogin: (data: { email: string; pin: string }) =>
    post('/api/auth/login', data),

  checkPatientExists: (patientId: string) =>
    get(`/api/patient/check/${patientId}`),

  verifyCode: (code: string) =>
    post('/api/patient/verify-code', { code }),

  createPatientCode: (data: { name?: string; age?: number; gender?: string }) =>
    post('/api/patient/create-code', data),

  sendMessage: (message: string, patientId: string, role: string = 'patient') =>
    post('/api/chat', { message, patientId }, { 'x-user-role': role, 'x-user-id': patientId }),

  sendImageMessage: (message: string, patientId: string, image: string, mimeType: string) =>
    post('/api/chat', { message: message || 'What do you see in this image?', patientId, image, mimeType }, { 'x-user-role': 'patient', 'x-user-id': patientId }),

  streamMessage: async function* (message: string, patientId: string, role: string = 'patient') {
    const res = await fetch(`${API}/api/chat/stream`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-user-role': role,
        'x-user-id': patientId,
      },
      body: JSON.stringify({ message, patientId }),
    });

    const reader = res.body?.getReader();
    if (!reader) return;

    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          try {
            yield JSON.parse(line.slice(6));
          } catch { /* skip */ }
        }
      }
    }
  },

  getPatient: (patientId: string) =>
    get(`/api/patient/${patientId}`),

  getHistory: (patientId: string, days = 7) =>
    get(`/api/history/${patientId}?days=${days}`),

  getProactiveEvents: (patientId: string) =>
    get('/api/proactive/pending', { 'x-user-role': 'patient', 'x-user-id': patientId }),

  acknowledgeEvent: (eventId: string, patientId: string) =>
    post(`/api/proactive/${eventId}/acknowledge`, {}, { 'x-user-role': 'patient', 'x-user-id': patientId }),

  getAppointments: (patientId: string) =>
    get(`/api/patient/${patientId}/appointments`, { 'x-user-role': 'patient', 'x-user-id': patientId }),

  submitCheckin: (patientId: string, data: any) =>
    post('/api/chat', {
      message: buildCheckinMessage(data),
      patientId,
    }),

  savePatientName: (patientId: string, name: string) =>
    post('/api/patient/name', { patientId, name }),

  getCheckinStatus: (patientId: string) =>
    get(`/api/checkin/status/${patientId}`),

  getChatHistory: (patientId: string) =>
    get(`/api/chat/history/${patientId}`),

  getMedAdherenceToday: (patientId: string) =>
    get('/api/checkin/medication/today', { 'x-user-role': 'patient', 'x-user-id': patientId }),

  toggleMedAdherence: (patientId: string, medicationName: string, taken: boolean) =>
    post('/api/checkin/medication', { medication_name: medicationName, taken, patientId }, { 'x-user-role': 'patient', 'x-user-id': patientId }),
};

// Provider API
export const providerApi = {
  getPatients: (providerId: string) =>
    get('/api/provider/patients', { 'x-user-role': 'provider', 'x-user-id': providerId }),

  getPatientTimeline: (patientId: string, providerId: string) =>
    get(`/api/provider/patient/${patientId}/timeline`, { 'x-user-role': 'provider', 'x-user-id': providerId }),

  getEscalations: (providerId: string) =>
    get('/api/provider/escalations', { 'x-user-role': 'provider', 'x-user-id': providerId }),

  getInsights: (patientId: string, providerId: string) =>
    get(`/api/provider/insights/${patientId}`, { 'x-user-role': 'provider', 'x-user-id': providerId }),

  getEvents: (patientId: string, providerId: string) =>
    get(`/api/provider/events/${patientId}`, { 'x-user-role': 'provider', 'x-user-id': providerId }),

  relay: (patientId: string, message: string, providerId: string) =>
    post('/api/provider/relay', { patientId, message }, { 'x-user-role': 'provider', 'x-user-id': providerId }),

  setThresholds: (patientId: string, thresholds: any, providerId: string) =>
    post('/api/provider/thresholds', { patientId, thresholds }, { 'x-user-role': 'provider', 'x-user-id': providerId }),

  getSummary: (patientId: string, providerId: string) =>
    post('/api/provider/summary', { patientId }, { 'x-user-role': 'provider', 'x-user-id': providerId }),

  resolveEscalation: (escalationId: string, notes: string, providerId: string) =>
    post(`/api/provider/escalations/${escalationId}/resolve`, { notes }, { 'x-user-role': 'provider', 'x-user-id': providerId }),

  // Sentry
  getSentryQueue: (providerId: string) =>
    get('/api/provider/sentry/queue', { 'x-user-role': 'provider', 'x-user-id': providerId }),

  getSentryStatus: (providerId: string) =>
    get('/api/provider/sentry/status', { 'x-user-role': 'provider', 'x-user-id': providerId }),

  reviewSentryHold: (holdId: string, action: string, providerId: string, patientId?: string, modifiedResponse?: string) =>
    post(`/api/provider/sentry/${holdId}/review`, { action, patientId, modifiedResponse }, { 'x-user-role': 'provider', 'x-user-id': providerId }),

  deactivateSafeMode: (providerId: string) =>
    post('/api/provider/sentry/safe-mode/deactivate', {}, { 'x-user-role': 'provider', 'x-user-id': providerId }),

  getReasoningTrail: (patientId: string, providerId: string) =>
    get(`/api/provider/patient/${patientId}/reasoning`, { 'x-user-role': 'provider', 'x-user-id': providerId }),
};

function buildCheckinMessage(data: {
  weight?: number;
  mood?: string;
  symptoms?: string[];
  medicationsTaken?: boolean;
  notes?: string;
}): string {
  const parts: string[] = [];
  if (data.weight) parts.push(`Weight ${data.weight} lbs`);
  if (data.medicationsTaken !== undefined)
    parts.push(data.medicationsTaken ? 'took all meds' : 'missed some meds');
  if (data.mood) parts.push(`feeling ${data.mood}`);
  if (data.symptoms?.length) parts.push(`symptoms: ${data.symptoms.join(', ')}`);
  if (data.notes) parts.push(data.notes);
  return parts.join(', ') || 'checking in';
}

/**
 * Client handed to the voice pipeline. Exposing streamMessage lets VoiceController
 * speak each sentence as it is generated instead of waiting for the full response;
 * sendMessage stays as the fallback.
 */
export const makeVoiceClient = (role: 'patient' | 'provider' = 'patient') => ({
  sendMessage: (message: string, pid: string) => patientApi.sendMessage(message, pid, role),
  streamMessage: (message: string, pid: string) => patientApi.streamMessage(message, pid, role),
});
