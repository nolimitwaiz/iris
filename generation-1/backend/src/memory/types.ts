import type { GeminiMessage } from '../llm/client.js';
import type { RetrievedGuideline } from '../rag/retrieve.js';
import type { PatientContext } from '../agent/types.js';

export interface ConversationTurn {
  role: 'user' | 'model';
  content: string;
  timestamp?: string;
}

export type MemoryType = 'symptom' | 'vital_sign' | 'medication' | 'concern' |
  'preference' | 'social' | 'pattern' | 'lesson' | 'escalation';

export type Significance = 'routine' | 'notable' | 'concerning' | 'critical';

export interface MemoryNote {
  id: string;
  patient_id: string;
  content: string;
  context_description: string | null;
  tags: string[];
  keywords: string[];
  memory_type: MemoryType;
  clinical_significance: Significance;
  related_conditions: string[];
  linked_memory_ids: string[];
  link_descriptions: Array<{ id: string; relationship: string }>;
  version: number;
  evolution_history: Array<{ version: number; date: string; change_description: string; pattern_detected?: string }>;
  importance_score: number;
  access_count: number;
  similarity?: number;
  retrieval_score?: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface MemoryNoteInput {
  content: string;
  context_description?: string;
  tags: string[];
  keywords?: string[];
  memory_type: MemoryType;
  clinical_significance: Significance;
  related_conditions?: string[];
  importance_score?: number;
}

export interface SessionSummary {
  id: string;
  patient_id: string;
  session_date: string;
  summary: string;
  symptoms_reported: string[];
  vitals_recorded: Record<string, unknown>;
  tools_used: string[];
  escalations_triggered: boolean;
  mood_observed: string | null;
  key_decisions: string[];
  follow_up_items: string[];
  message_count: number;
  created_at: string;
}

export interface ConversationContext {
  sessionSummary: string | null;
  recentMessages: GeminiMessage[];
  pendingFollowUps: string[];
}

export interface ContextBundle {
  systemPrompt: string;
  memoryContext: string;
  sessionSummary: string | null;
  followUps: string[];
  recentMessages: GeminiMessage[];
  currentMessage: string;
  patientContext: PatientContext;
  guidelines: RetrievedGuideline[];
}
