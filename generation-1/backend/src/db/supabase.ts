import { createClient, SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';

const USE_SUPABASE = !!(process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY);

let supabase: SupabaseClient | null = null;
if (USE_SUPABASE) {
  supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY!);
}

// In-memory store for local dev
const mem = {
  patients: new Map<string, any>(),
  checkIns: new Map<string, any[]>(),
  conversations: new Map<string, any[]>(),
  escalations: new Map<string, any[]>(),
  experienceLog: [] as any[],
  guidelines: [] as any[],
};

function uuid() { return crypto.randomUUID(); }

export const db = {
  isSupabase: USE_SUPABASE,

  async getLearnedPatterns(intent: string): Promise<any[]> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('learned_reasoning_patterns')
        .select('*').eq('active', true).eq('intent', intent)
        .order('confidence_score', { ascending: false }).limit(3);
      return data || [];
    }
    return [];
  },

  async incrementPatternUsage(patternId: string, successful: boolean): Promise<void> {
    if (USE_SUPABASE) {
      // Simple increment
      const { data } = await supabase!.from('learned_reasoning_patterns').select('times_used,times_successful').eq('id', patternId).single();
      if (data) {
        await supabase!.from('learned_reasoning_patterns').update({
          times_used: (data.times_used || 0) + 1,
          ...(successful ? { times_successful: (data.times_successful || 0) + 1 } : {}),
        }).eq('id', patternId);
      }
    }
  },

  async getProviderCorrections(since: string): Promise<any[]> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('provider_corrections').select('*').gte('created_at', since).order('created_at', { ascending: false });
      return data || [];
    }
    return [];
  },

  async insertLearnedPattern(pattern: any): Promise<void> {
    if (USE_SUPABASE) {
      await supabase!.from('learned_reasoning_patterns').insert(pattern);
    }
  },

  async insertProviderCorrection(data: any): Promise<void> {
    if (USE_SUPABASE) {
      await supabase!.from('provider_corrections').insert(data);
    }
  },

  async findPatientByEmail(email: string): Promise<any> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('patients').select('*').eq('email', email).single();
      return data;
    }
    return null;
  },

  async findPatientByCode(code: string): Promise<any> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('patients').select('*').eq('access_code', code).single();
      return data;
    }
    return null;
  },

  async checkPatientExists(patientId: string): Promise<{ exists: boolean; name: string | null }> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('patients').select('id,name').eq('id', patientId).single();
      return { exists: !!data, name: data?.name || null };
    }
    const p = mem.patients.get(patientId);
    return { exists: !!p, name: p?.name || null };
  },

  async getOrCreatePatient(patientId?: string | null): Promise<any> {
    if (USE_SUPABASE) {
      if (patientId) {
        const { data } = await supabase!.from('patients').select('*').eq('id', patientId).single();
        if (data) return data;
      }
      const { data, error } = await supabase!.from('patients').insert({}).select().single();
      if (error) throw error;
      return data;
    }
    if (patientId && mem.patients.has(patientId)) return mem.patients.get(patientId);
    const id = patientId || uuid();
    const patient = { id, name: null, age: null, hf_type: null, nyha_class: null, ejection_fraction: null, medications: [], allergies: [], provider_name: null, provider_contact: null, created_at: new Date().toISOString() };
    mem.patients.set(id, patient);
    mem.checkIns.set(id, []);
    mem.conversations.set(id, []);
    mem.escalations.set(id, []);
    return patient;
  },

  async updatePatient(patientId: string, updates: Record<string, any>): Promise<void> {
    if (USE_SUPABASE) {
      await supabase!.from('patients').update({ ...updates, updated_at: new Date().toISOString() }).eq('id', patientId);
    } else {
      const p = mem.patients.get(patientId);
      if (p) Object.assign(p, updates);
    }
  },

  async getRecentCheckIns(patientId: string, days = 7): Promise<any[]> {
    if (USE_SUPABASE) {
      const since = new Date(); since.setDate(since.getDate() - days);
      const { data } = await supabase!.from('check_ins').select('*').eq('patient_id', patientId).gte('created_at', since.toISOString()).order('created_at', { ascending: false });
      return data || [];
    }
    return (mem.checkIns.get(patientId) || []).slice(0, 30);
  },

  /**
   * How many distinct patients checked in since `sinceISO`, in one query.
   *
   * The provider briefing previously derived this by calling getRecentCheckIns once per
   * patient — 168 sequential round-trips, ~27s, which is why the briefing appeared to hang.
   */
  async countPatientsCheckedInSince(sinceISO: string): Promise<number> {
    if (USE_SUPABASE) {
      const { data } = await supabase!
        .from('check_ins')
        .select('patient_id')
        .gte('created_at', sinceISO);
      return new Set((data || []).map((r: any) => r.patient_id)).size;
    }
    let n = 0;
    for (const list of mem.checkIns.values()) {
      if (list.some((c: any) => (c.created_at || '') >= sinceISO)) n++;
    }
    return n;
  },

  async insertCheckIn(patientId: string, data: any): Promise<string> {
    const id = uuid();
    if (USE_SUPABASE) {
      await supabase!.from('check_ins').insert({ id, patient_id: patientId, ...data });
    } else {
      const list = mem.checkIns.get(patientId) || [];
      list.unshift({ id, patient_id: patientId, ...data, created_at: new Date().toISOString() });
      mem.checkIns.set(patientId, list);
    }
    return id;
  },

  async saveConversationTurn(patientId: string, role: string, content: string, toolName?: string, toolArgs?: any, toolResult?: any): Promise<void> {
    if (USE_SUPABASE) {
      await supabase!.from('conversations').insert({ patient_id: patientId, role, content, tool_name: toolName, tool_args: toolArgs, tool_result: toolResult });
    } else {
      const list = mem.conversations.get(patientId) || [];
      list.push({ patient_id: patientId, role, content, tool_name: toolName, tool_args: toolArgs, tool_result: toolResult, created_at: new Date().toISOString() });
      mem.conversations.set(patientId, list);
    }
  },

  async getConversationHistory(patientId: string, limit = 20): Promise<any[]> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('conversations').select('role, content, created_at').eq('patient_id', patientId).order('created_at', { ascending: false }).limit(limit);
      return (data || []).reverse();
    }
    return (mem.conversations.get(patientId) || []).slice(-limit);
  },

  async insertEscalation(patientId: string, reason: string, urgency: string, recommendedAction: string): Promise<string> {
    const id = uuid();
    if (USE_SUPABASE) {
      const { error } = await supabase!.from('escalations').insert({ id, patient_id: patientId, reason, urgency, recommended_action: recommendedAction });
      if (error) console.error('[DB] Escalation insert failed:', error.message);
    } else {
      const list = mem.escalations.get(patientId) || [];
      list.push({ id, patient_id: patientId, reason, urgency, recommended_action: recommendedAction, resolved: false, created_at: new Date().toISOString() });
      mem.escalations.set(patientId, list);
    }
    return id;
  },

  async getActiveEscalations(patientId: string): Promise<any[]> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('escalations').select('*').eq('patient_id', patientId).eq('resolved', false);
      return data || [];
    }
    return (mem.escalations.get(patientId) || []).filter(e => !e.resolved);
  },

  async logExperience(entry: any): Promise<void> {
    if (USE_SUPABASE) {
      await supabase!.from('experience_log').insert(entry);
    } else {
      mem.experienceLog.push({ ...entry, created_at: new Date().toISOString() });
    }
  },

  async matchGuidelines(embedding: number[], threshold = 0.7, count = 5): Promise<any[]> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.rpc('match_guidelines', { query_embedding: embedding, match_threshold: threshold, match_count: count });
      return data || [];
    }
    // In-memory: simple keyword match fallback
    return mem.guidelines.slice(0, count);
  },

  async insertGuideline(content: string, embedding: number[], sourceFile: string, sectionHeader: string, chunkIndex: number): Promise<void> {
    if (USE_SUPABASE) {
      await supabase!.from('clinical_guidelines').insert({ content, embedding, source_file: sourceFile, section_header: sectionHeader, chunk_index: chunkIndex });
    } else {
      mem.guidelines.push({ id: uuid(), content, source_file: sourceFile, section_header: sectionHeader, chunk_index: chunkIndex });
    }
  },

  // ── Provider Discovery ──

  async searchProviders(specialty: string, location: string, slidingScaleOnly = false): Promise<any[]> {
    if (USE_SUPABASE) {
      let query = supabase!.from('providers').select('*');
      if (specialty) query = query.ilike('specialty', `%${specialty}%`);
      if (location) query = query.or(`city.ilike.%${location}%,state.ilike.%${location}%,zip.ilike.%${location}%`);
      if (slidingScaleOnly) query = query.eq('sliding_scale', true);
      const { data } = await query.limit(20);
      return data || [];
    }
    return (mem as any).providers || [];
  },

  async getProvider(providerId: string): Promise<any> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('providers').select('*').eq('id', providerId).single();
      return data;
    }
    return null;
  },

  /**
   * Fields that describe *a particular search*, not the provider.
   *
   * `distance_miles` is how far this clinic is from whoever asked, so it belongs to the
   * query, not to the row — two patients get different values for the same hospital.
   * Passing it through made every insert fail on an unknown column, which meant
   * find_providers returned results but never cached them, and the follow-up lookups
   * (get_provider_details, check_provider_availability) then reported "Provider not found"
   * for a provider the user had just been shown.
   */
  async upsertProvider(provider: any): Promise<string> {
    const id = uuid();
    const { distance_miles, similarity, ...row } = provider ?? {};

    if (USE_SUPABASE) {
      if (row.npi_number) {
        const { data: existing } = await supabase!.from('providers').select('id').eq('npi_number', row.npi_number).single();
        if (existing) return existing.id;
      }
      // Same clinic, no NPI — match on name + city so repeat searches reuse the row
      // instead of stacking duplicates.
      if (row.name && row.city) {
        const { data: existing } = await supabase!.from('providers')
          .select('id').eq('name', row.name).eq('city', row.city).limit(1).maybeSingle();
        if (existing) return existing.id;
      }
      /*
       * Drop columns the table does not have, and retry.
       *
       * Provider rows come from Google Places, which returns more fields than this table
       * defines — and the table is not in schema.sql, so there is no local source of truth
       * to validate against. Hardcoding an allowlist would rot the next time either side
       * changes. PostgREST names the offending column in its error, so the insert can
       * correct itself: strip, retry, repeat.
       *
       * Without this the insert failed silently on every search, nothing was ever cached,
       * and get_provider_details reported "Provider not found" for a clinic the patient had
       * just been shown.
       */
      let payload: Record<string, unknown> = { id, ...row };
      for (let attempt = 0; attempt < 12; attempt++) {
        const { data, error } = await supabase!.from('providers').insert(payload).select('id').single();
        if (!error) return data?.id || id;

        const unknown = /Could not find the '([^']+)' column/.exec(error.message)?.[1];
        if (!unknown || !(unknown in payload)) {
          console.error('[DB] Provider insert:', error.message);
          return id;
        }
        const { [unknown]: _dropped, ...rest } = payload;
        payload = rest;
      }
      return id;
    }
    return id;
  },

  // ── Insurance ──

  async getPatientInsurance(patientId: string): Promise<any> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('patient_insurance').select('*').eq('patient_id', patientId).eq('is_active', true).single();
      return data;
    }
    return null;
  },

  // ── Appointment Requests ──

  async insertAppointmentRequest(request: any): Promise<string> {
    const id = uuid();
    if (USE_SUPABASE) {
      const { error } = await supabase!.from('appointment_requests').insert({ id, ...request });
      if (error) console.error('[DB] Appointment insert:', error.message);
    }
    return id;
  },

  // ── Assistance Programs ──

  async getAssistancePrograms(location?: string): Promise<any[]> {
    if (USE_SUPABASE) {
      let query = supabase!.from('assistance_programs').select('*').eq('is_active', true);
      if (location) {
        // Extract state abbreviation from "City, ST" format
        const statePart = location.split(',').pop()?.trim() || location;
        query = query.or(`coverage_area.eq.national,state.ilike.%${statePart}%,coverage_area.eq.statewide`);
      }
      const { data } = await query;
      return data || [];
    }
    return [];
  },

  // ── Memory System ──

  async searchMemories(patientId: string, embedding: number[], memoryTypes?: string[], minSignificance?: string, threshold = 0.6, count = 10): Promise<any[]> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.rpc('search_patient_memories', {
        p_patient_id: patientId,
        query_embedding: embedding,
        p_memory_types: memoryTypes || null,
        p_min_significance: minSignificance || 'routine',
        match_threshold: threshold,
        match_count: count,
      });
      return data || [];
    }
    return (mem as any).memoryNotes?.get(patientId) || [];
  },

  async createMemoryNote(patientId: string, note: any): Promise<string> {
    const id = uuid();
    if (USE_SUPABASE) {
      const { error } = await supabase!.from('memory_notes').insert({ id, patient_id: patientId, ...note });
      if (error) console.error('[DB] Memory note insert:', error.message);
    } else {
      if (!(mem as any).memoryNotes) (mem as any).memoryNotes = new Map();
      const list = (mem as any).memoryNotes.get(patientId) || [];
      list.push({ id, patient_id: patientId, ...note, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
      (mem as any).memoryNotes.set(patientId, list);
    }
    return id;
  },

  async updateMemoryNote(noteId: string, updates: any): Promise<void> {
    if (USE_SUPABASE) {
      const { error } = await supabase!.from('memory_notes').update({ ...updates, updated_at: new Date().toISOString() }).eq('id', noteId);
      if (error) console.error('[DB] Memory update:', error.message);
    }
  },

  async getMemoryNote(noteId: string): Promise<any> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('memory_notes').select('*').eq('id', noteId).single();
      return data;
    }
    return null;
  },

  async trackMemoryAccess(memoryIds: string[]): Promise<void> {
    if (USE_SUPABASE && memoryIds.length > 0) {
      await supabase!.rpc('track_memory_access', { memory_ids: memoryIds });
    }
  },

  async getSessionSummaries(patientId: string, limit = 3): Promise<any[]> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('session_summaries').select('*').eq('patient_id', patientId).order('session_date', { ascending: false }).limit(limit);
      return data || [];
    }
    return [];
  },

  async insertSessionSummary(patientId: string, summary: any): Promise<string> {
    const id = uuid();
    if (USE_SUPABASE) {
      const { error } = await supabase!.from('session_summaries').insert({ id, patient_id: patientId, ...summary });
      if (error) console.error('[DB] Session summary insert:', error.message);
    }
    return id;
  },

  // ── Provider Features ──

  async getAllPatients(): Promise<any[]> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('patients').select('*').order('updated_at', { ascending: false });
      return data || [];
    }
    return [...mem.patients.values()];
  },

  async getAllActiveEscalations(): Promise<any[]> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('escalations').select('*, patients(name, age, hf_type, nyha_class)').eq('resolved', false).order('created_at', { ascending: false });
      return data || [];
    }
    const all: any[] = [];
    for (const [, list] of mem.escalations) all.push(...list.filter(e => !e.resolved));
    return all;
  },

  async insertProviderInstruction(patientId: string, providerId: string, instructionType: string, clinical: string, translation: string): Promise<void> {
    if (USE_SUPABASE) {
      await supabase!.from('provider_instructions').insert({ patient_id: patientId, provider_id: providerId, instruction_type: instructionType, clinical_instruction: clinical, patient_translation: translation, translated_at: new Date().toISOString() });
    }
  },

  async getUndeliveredInstructions(patientId: string): Promise<any[]> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('provider_instructions').select('*').eq('patient_id', patientId).eq('delivered', false).order('created_at', { ascending: true });
      return data || [];
    }
    return [];
  },

  async markInstructionsDelivered(ids: string[]): Promise<void> {
    if (USE_SUPABASE && ids.length > 0) {
      await supabase!.from('provider_instructions').update({ delivered: true, delivered_at: new Date().toISOString() }).in('id', ids);
    }
  },

  async setPatientThresholds(patientId: string, thresholds: any, setBy: string): Promise<void> {
    if (USE_SUPABASE) {
      await supabase!.from('patient_thresholds').upsert({ patient_id: patientId, ...thresholds, set_by: setBy, updated_at: new Date().toISOString() });
    }
  },

  async getPatientThresholds(patientId: string): Promise<any> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('patient_thresholds').select('*').eq('patient_id', patientId).single();
      return data;
    }
    return null;
  },

  // ── Goals ──

  async insertGoal(patientId: string, goal: any): Promise<string> {
    const id = uuid();
    if (USE_SUPABASE) {
      await supabase!.from('patient_goals').insert({ id, patient_id: patientId, ...goal });
    }
    return id;
  },

  async getActiveGoals(patientId: string): Promise<any[]> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('patient_goals').select('*').eq('patient_id', patientId).eq('status', 'active').order('created_at', { ascending: false });
      return data || [];
    }
    return [];
  },

  async updateGoal(goalId: string, updates: any): Promise<void> {
    if (USE_SUPABASE) {
      await supabase!.from('patient_goals').update({ ...updates, updated_at: new Date().toISOString() }).eq('id', goalId);
    }
  },

  // ── Patient Messages ──

  async insertPatientMessage(patientId: string, category: string, message: string): Promise<string> {
    const id = uuid();
    if (USE_SUPABASE) {
      await supabase!.from('patient_messages').insert({ id, patient_id: patientId, category, message });
    }
    return id;
  },

  // ── Proactive Engine ──

  async getAllActivePatients(): Promise<any[]> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('patients').select('*').neq('active', false).order('updated_at', { ascending: false });
      return data || [];
    }
    return [...mem.patients.values()];
  },

  async insertProactiveEvent(event: any): Promise<string> {
    const id = uuid();
    if (USE_SUPABASE) {
      const { error } = await supabase!.from('proactive_events').insert({ id, ...event });
      if (error) console.error('[DB] Proactive event insert:', error.message);
    } else {
      if (!(mem as any).proactiveEvents) (mem as any).proactiveEvents = [];
      (mem as any).proactiveEvents.push({ id, ...event, created_at: new Date().toISOString() });
    }
    return id;
  },

  async getProactiveEvents(patientId: string, opts?: { eventType?: string; since?: string; status?: string }): Promise<any[]> {
    if (USE_SUPABASE) {
      let query = supabase!.from('proactive_events').select('*').eq('patient_id', patientId);
      if (opts?.eventType) query = query.eq('event_type', opts.eventType);
      if (opts?.since) query = query.gte('created_at', opts.since);
      if (opts?.status) query = query.eq('status', opts.status);
      const { data } = await query.order('created_at', { ascending: false });
      return data || [];
    }
    return ((mem as any).proactiveEvents || []).filter((e: any) => {
      if (e.patient_id !== patientId) return false;
      if (opts?.eventType && e.event_type !== opts.eventType) return false;
      if (opts?.since && e.created_at < opts.since) return false;
      if (opts?.status && e.status !== opts.status) return false;
      return true;
    });
  },

  async getPendingProactiveEvents(limit = 20): Promise<any[]> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('proactive_events')
        .select('*')
        .eq('status', 'pending')
        .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
        .order('created_at', { ascending: true })
        .limit(limit);
      return data || [];
    }
    return ((mem as any).proactiveEvents || [])
      .filter((e: any) => e.status === 'pending')
      .slice(0, limit);
  },

  async updateProactiveEvent(eventId: string, updates: any): Promise<void> {
    if (USE_SUPABASE) {
      await supabase!.from('proactive_events').update(updates).eq('id', eventId);
    } else {
      const events = (mem as any).proactiveEvents || [];
      const event = events.find((e: any) => e.id === eventId);
      if (event) Object.assign(event, updates);
    }
  },

  async expireOldEvents(): Promise<void> {
    if (USE_SUPABASE) {
      await supabase!.from('proactive_events')
        .update({ status: 'expired' })
        .eq('status', 'pending')
        .lt('expires_at', new Date().toISOString());
    }
  },

  async getPatientPendingEvents(patientId: string): Promise<any[]> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('proactive_events')
        .select('*')
        .eq('patient_id', patientId)
        .in('status', ['pending', 'delivered'])
        .not('message_for_patient', 'is', null)
        .order('created_at', { ascending: false })
        .limit(5);
      return data || [];
    }
    return ((mem as any).proactiveEvents || [])
      .filter((e: any) => e.patient_id === patientId && ['pending', 'delivered'].includes(e.status) && e.message_for_patient)
      .slice(0, 5);
  },

  async acknowledgeEvent(eventId: string, patientId: string): Promise<void> {
    if (USE_SUPABASE) {
      await supabase!.from('proactive_events')
        .update({ status: 'acknowledged', acknowledged_at: new Date().toISOString() })
        .eq('id', eventId)
        .eq('patient_id', patientId);
    } else {
      const events = (mem as any).proactiveEvents || [];
      const event = events.find((e: any) => e.id === eventId && e.patient_id === patientId);
      if (event) { event.status = 'acknowledged'; event.acknowledged_at = new Date().toISOString(); }
    }
  },

  // ── Clinical Insights ──

  async insertClinicalInsight(insight: any): Promise<string> {
    const id = uuid();
    if (USE_SUPABASE) {
      const { error } = await supabase!.from('clinical_insights').insert({ id, ...insight });
      if (error) console.error('[DB] Clinical insight insert:', error.message);
    }
    return id;
  },

  async getClinicalInsights(patientId: string, limit = 10): Promise<any[]> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('clinical_insights')
        .select('*')
        .eq('patient_id', patientId)
        .order('created_at', { ascending: false })
        .limit(limit);
      return data || [];
    }
    return [];
  },

  // ── Caregiver Contacts ──

  async getCaregiverContacts(patientId: string): Promise<any[]> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('caregiver_contacts')
        .select('*')
        .eq('patient_id', patientId)
        .eq('active', true);
      return data || [];
    }
    return [];
  },

  // ── Appointments ──

  async getUpcomingAppointments(daysAhead = 1): Promise<any[]> {
    if (USE_SUPABASE) {
      const now = new Date();
      const future = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);
      const { data } = await supabase!.from('appointments')
        .select('*')
        .gte('scheduled_at', now.toISOString())
        .lte('scheduled_at', future.toISOString())
        .eq('pre_visit_summary_sent', false);
      return data || [];
    }
    return [];
  },

  async getPatientAppointments(patientId: string): Promise<any[]> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('appointments')
        .select('*')
        .eq('patient_id', patientId)
        .gte('scheduled_at', new Date().toISOString())
        .order('scheduled_at', { ascending: true })
        .limit(5);
      return data || [];
    }
    return [];
  },

  async markAppointmentSummarized(appointmentId: string): Promise<void> {
    if (USE_SUPABASE) {
      await supabase!.from('appointments')
        .update({ pre_visit_summary_sent: true })
        .eq('id', appointmentId);
    }
  },

  // ── Escalation Resolution ──

  async resolveEscalation(escalationId: string, notes: string, resolvedBy: string): Promise<void> {
    if (USE_SUPABASE) {
      await supabase!.from('escalations')
        .update({
          resolved: true,
          resolved_at: new Date().toISOString(),
          resolution_notes: notes,
          resolved_by: resolvedBy,
        })
        .eq('id', escalationId);
    } else {
      for (const [, list] of mem.escalations) {
        const esc = list.find(e => e.id === escalationId);
        if (esc) { esc.resolved = true; esc.resolved_at = new Date().toISOString(); esc.resolution_notes = notes; }
      }
    }
  },

  // ── Medication Adherence ──

  async upsertMedAdherence(patientId: string, medicationName: string, taken: boolean): Promise<void> {
    const today = new Date().toISOString().split('T')[0];
    if (USE_SUPABASE) {
      await supabase!.from('medication_adherence').upsert({
        patient_id: patientId,
        medication_name: medicationName,
        taken,
        taken_at: taken ? new Date().toISOString() : null,
        date: today,
      }, { onConflict: 'patient_id,medication_name,date' });
    } else {
      if (!(mem as any).medAdherence) (mem as any).medAdherence = new Map();
      const key = `${patientId}:${today}`;
      const list: any[] = (mem as any).medAdherence.get(key) || [];
      const existing = list.find((m: any) => m.medication_name === medicationName);
      if (existing) { existing.taken = taken; }
      else { list.push({ patient_id: patientId, medication_name: medicationName, taken, date: today }); }
      (mem as any).medAdherence.set(key, list);
    }
  },

  async getTodayAdherence(patientId: string): Promise<any[]> {
    const today = new Date().toISOString().split('T')[0];
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('medication_adherence')
        .select('*')
        .eq('patient_id', patientId)
        .eq('date', today);
      return data || [];
    }
    const key = `${patientId}:${today}`;
    return (mem as any).medAdherence?.get(key) || [];
  },

  // ── Clinical Reasoning Log ──

  async insertReasoningLog(entry: any): Promise<void> {
    if (USE_SUPABASE) {
      const { error } = await supabase!.from('clinical_reasoning_log').insert(entry);
      if (error) console.error('[DB] Reasoning log insert:', error.message);
    }
  },

  async getReasoningLogs(patientId: string, limit = 20): Promise<any[]> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('clinical_reasoning_log')
        .select('*')
        .eq('patient_id', patientId)
        .order('created_at', { ascending: false })
        .limit(limit);
      return data || [];
    }
    return [];
  },

  async getReasoningLogsSince(since: string): Promise<any[]> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('clinical_reasoning_log')
        .select('*')
        .gte('created_at', since)
        .not('sentry_evaluation', 'is', null)
        .order('created_at', { ascending: false });
      return data || [];
    }
    return [];
  },

  async updateReasoningLogSentry(patientId: string, sentryEvaluation: any): Promise<void> {
    if (USE_SUPABASE) {
      // Update the most recent reasoning log for this patient
      const { data } = await supabase!.from('clinical_reasoning_log')
        .select('id')
        .eq('patient_id', patientId)
        .order('created_at', { ascending: false })
        .limit(1);
      if (data?.[0]) {
        await supabase!.from('clinical_reasoning_log')
          .update({ sentry_evaluation: sentryEvaluation })
          .eq('id', data[0].id);
      }
    }
  },

  // ── Sentry Holds ──

  async insertSentryHold(hold: any): Promise<void> {
    if (USE_SUPABASE) {
      const { error } = await supabase!.from('sentry_holds').insert(hold);
      if (error) console.error('[DB] Sentry hold insert:', error.message);
    }
  },

  async getPendingSentryHolds(): Promise<any[]> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('sentry_holds')
        .select('*, patients(name, age, nyha_class)')
        .eq('status', 'pending_review')
        .order('created_at', { ascending: false });
      return data || [];
    }
    return [];
  },

  async reviewSentryHold(holdId: string, update: any): Promise<void> {
    if (USE_SUPABASE) {
      await supabase!.from('sentry_holds').update(update).eq('id', holdId);
    }
  },

  async getSentryOverridesSince(since: string): Promise<any[]> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('sentry_holds')
        .select('*')
        .gte('created_at', since)
        .eq('status', 'modified');
      return data || [];
    }
    return [];
  },

  // ── Prompt Evolution ──

  async insertPromptEvolution(entry: any): Promise<void> {
    if (USE_SUPABASE) {
      await supabase!.from('prompt_evolution_log').insert(entry);
    }
  },

  // ── Audit Log ──

  async insertAuditLog(entry: any): Promise<void> {
    if (USE_SUPABASE) {
      const { error } = await supabase!.from('sentry_audit_log').insert(entry);
      if (error) console.error('[DB] Audit log insert:', error.message);
    }
  },

  async getAuditLogsByType(type: string, since: string): Promise<any[]> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('sentry_audit_log')
        .select('*')
        .eq('type', type)
        .gte('created_at', since)
        .order('created_at', { ascending: false });
      return data || [];
    }
    return [];
  },

  async getAuditLogsByTypeRange(type: string, from: string, to: string): Promise<any[]> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('sentry_audit_log')
        .select('*')
        .eq('type', type)
        .gte('created_at', from)
        .lt('created_at', to)
        .order('created_at', { ascending: false });
      return data || [];
    }
    return [];
  },

  // ── Medication Schedules ──

  async getMedSchedules(patientId: string): Promise<any[]> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('medication_schedules')
        .select('*, patients(id, name, notification_preferences)')
        .eq('patient_id', patientId)
        .eq('active', true);
      return data || [];
    }
    return [];
  },

  async getAllActiveMedSchedules(): Promise<any[]> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('medication_schedules')
        .select('*, patients(id, name, notification_preferences)')
        .eq('active', true);
      return data || [];
    }
    return [];
  },

  async insertMedSchedule(schedule: any): Promise<string> {
    const id = uuid();
    if (USE_SUPABASE) {
      await supabase!.from('medication_schedules').insert({ id, ...schedule });
    }
    return id;
  },

  // ── Notification Log ──

  async insertNotification(entry: any): Promise<void> {
    if (USE_SUPABASE) {
      await supabase!.from('notification_log').insert(entry);
    }
  },

  async getNotificationsSince(patientId: string, type: string, since: string): Promise<any[]> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('notification_log')
        .select('id')
        .eq('patient_id', patientId)
        .eq('notification_type', type)
        .gte('scheduled_for', since)
        .limit(1);
      return data || [];
    }
    return [];
  },

  // ── Appointment Management ──

  async insertAppointment(appt: any): Promise<any> {
    if (USE_SUPABASE) {
      const { data, error } = await supabase!.from('appointments')
        .insert(appt)
        .select()
        .single();
      if (error) console.error('[DB] Appointment insert:', error.message);
      return data;
    }
    return { id: uuid(), ...appt };
  },

  async updateAppointment(id: string, updates: any): Promise<void> {
    if (USE_SUPABASE) {
      await supabase!.from('appointments').update(updates).eq('id', id);
    }
  },

  async deleteAppointment(id: string): Promise<void> {
    if (USE_SUPABASE) {
      await supabase!.from('appointments').delete().eq('id', id);
    }
  },

  async getNextAppointment(patientId: string): Promise<any> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('appointments')
        .select('*')
        .eq('patient_id', patientId)
        .gte('scheduled_at', new Date().toISOString())
        .order('scheduled_at', { ascending: true })
        .limit(1)
        .single();
      return data;
    }
    return null;
  },

  // ── Last Activity (for inactivity check) ──

  /**
   * Last inbound message per patient, for every patient, in one query.
   *
   * The per-patient version below is fine for a single lookup but was being called in a
   * loop over the whole roster (168 sequential queries, ~26s) — long enough to blow the
   * agent's 10s turn budget before the model was ever called.
   */
  async getLastActivityForAll(): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('conversations')
        .select('patient_id, created_at')
        .eq('role', 'user')
        .order('created_at', { ascending: false });
      for (const row of data || []) {
        // rows arrive newest-first, so the first sighting of a patient is their latest
        if (!out.has(row.patient_id)) out.set(row.patient_id, row.created_at);
      }
      return out;
    }
    for (const [pid, convos] of mem.conversations.entries()) {
      const userMsgs = convos.filter((c: any) => c.role === 'user');
      if (userMsgs.length) out.set(pid, userMsgs[userMsgs.length - 1].created_at);
    }
    return out;
  },

  async getLastActivity(patientId: string): Promise<string | null> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('conversations')
        .select('created_at')
        .eq('patient_id', patientId)
        .eq('role', 'user')
        .order('created_at', { ascending: false })
        .limit(1)
        .single();
      return data?.created_at || null;
    }
    const convos = mem.conversations.get(patientId) || [];
    const userMsgs = convos.filter(c => c.role === 'user');
    return userMsgs.length > 0 ? userMsgs[userMsgs.length - 1].created_at : null;
  },

  // ── Health Metrics ──

  async getHealthMetrics(patientId: string, metricType: string, days: number): Promise<any[]> {
    if (USE_SUPABASE) {
      const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
      let query = supabase!.from('health_metrics')
        .select('metric_type, value, unit, source, measured_at')
        .eq('patient_id', patientId)
        .gte('measured_at', since)
        .order('measured_at', { ascending: true });

      if (metricType && metricType !== 'all') {
        if (metricType === 'blood_pressure') {
          query = query.in('metric_type', ['blood_pressure_systolic', 'blood_pressure_diastolic']);
        } else {
          query = query.eq('metric_type', metricType);
        }
      }

      const { data } = await query;
      return data || [];
    }
    return [];
  },

  async insertHealthMetric(metric: any): Promise<void> {
    if (USE_SUPABASE) {
      const { error } = await supabase!.from('health_metrics').insert(metric);
      if (error) console.error('[DB] insertHealthMetric error:', error.message);
    }
  },

  async insertHealthMetrics(metrics: any[]): Promise<void> {
    if (USE_SUPABASE && metrics.length > 0) {
      await supabase!.from('health_metrics').insert(metrics);
    }
  },

  async getLatestHealthMetric(patientId: string, metricType: string): Promise<any> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('health_metrics').select('*')
        .eq('patient_id', patientId).eq('metric_type', metricType)
        .order('measured_at', { ascending: false }).limit(1).single();
      return data;
    }
    return null;
  },

  async getHealthMetricsSummary(patientId: string, days: number): Promise<any> {
    if (USE_SUPABASE) {
      const since = new Date(); since.setDate(since.getDate() - days);
      const { data } = await supabase!.from('health_metrics').select('*')
        .eq('patient_id', patientId).gte('measured_at', since.toISOString())
        .order('measured_at', { ascending: false });

      const grouped: Record<string, any> = {};
      for (const m of (data || [])) {
        if (!grouped[m.metric_type]) {
          grouped[m.metric_type] = { type: m.metric_type, readings: [], unit: m.unit };
        }
        grouped[m.metric_type].readings.push({ value: m.value, measured_at: m.measured_at, source: m.source });
      }

      // Compute stats per metric
      for (const key of Object.keys(grouped)) {
        const readings = grouped[key].readings;
        const values = readings.map((r: any) => r.value);
        grouped[key].latest = values[0] || null;
        grouped[key].min = Math.min(...values);
        grouped[key].max = Math.max(...values);
        grouped[key].avg = values.reduce((a: number, b: number) => a + b, 0) / values.length;
        grouped[key].count = values.length;
        grouped[key].trend = values.length >= 2 ? (values[0] > values[values.length - 1] ? 'increasing' : values[0] < values[values.length - 1] ? 'decreasing' : 'stable') : 'insufficient_data';
      }

      return { metrics: grouped, period_days: days };
    }
    return { metrics: {}, period_days: days };
  },

  async insertDeviceConnection(data: any): Promise<void> {
    if (USE_SUPABASE) {
      await supabase!.from('device_connections').insert(data);
    }
  },

  async getDeviceConnections(patientId: string): Promise<any[]> {
    if (USE_SUPABASE) {
      const { data } = await supabase!.from('device_connections').select('*').eq('patient_id', patientId);
      return data || [];
    }
    return [];
  },
};

if (!USE_SUPABASE) {
  console.log('Supabase not configured — using in-memory database');
}
