import { createHash } from 'crypto';
import { loadPatientContext } from './patient-context.js';
import { loadConversationContext } from './working-memory.js';
import { buildTemporalContext, formatTemporal } from './temporal.js';
import { embedText } from '../llm/client.js';
import { db } from '../db/supabase.js';
import { buildSystemPrompt } from '../agent/system-prompt.js';
import type { ContextBundle } from './types.js';
import type { PatientContext } from '../agent/types.js';
import type { GeminiMessage } from '../llm/client.js';

// ── SESSION CACHE ──
interface SessionCache {
  patient: PatientContext;
  messages: GeminiMessage[];
  sessionSummary: string | null;
  followUps: string[];
  loadedAt: number;
}

const sessionCache = new Map<string, SessionCache>();
const SESSION_TTL = 30 * 60 * 1000; // 30 minutes

export function invalidateSession(patientId: string): void {
  sessionCache.delete(patientId);
}

async function getOrLoadSession(patientId: string): Promise<SessionCache> {
  const cached = sessionCache.get(patientId);
  if (cached && Date.now() - cached.loadedAt < SESSION_TTL) return cached;

  const [patient, conversationContext] = await Promise.all([
    loadPatientContext(patientId),
    loadConversationContext(patientId),
  ]);

  const session: SessionCache = {
    patient,
    messages: conversationContext.recentMessages,
    sessionSummary: conversationContext.sessionSummary,
    followUps: conversationContext.pendingFollowUps,
    loadedAt: Date.now(),
  };
  sessionCache.set(patientId, session);
  return session;
}

// Update cache without invalidating (for appending messages)
export function appendToSessionCache(patientId: string, userMsg: string, irisMsg: string): void {
  const cached = sessionCache.get(patientId);
  if (cached) {
    cached.messages.push(
      { role: 'user', parts: [{ text: userMsg }] },
      { role: 'model', parts: [{ text: irisMsg }] },
    );
    // Keep last 12 messages (6 turns) so Iris has enough context to not repeat itself
    if (cached.messages.length > 12) cached.messages = cached.messages.slice(-12);
    // Filter out emergency responses older than last 4 messages
    cached.messages = cached.messages.filter((m: any) => {
      const text = m.parts?.[0]?.text || '';
      if (text.includes('call 911') && cached.messages.indexOf(m) < cached.messages.length - 4) return false;
      return true;
    });
  }
}

// ── EMBEDDING CACHE ──
const embeddingCache = new Map<string, { embedding: number[]; timestamp: number }>();
const EMBED_CACHE_TTL = 60 * 60 * 1000; // 1 hour

async function embedWithCache(text: string): Promise<number[]> {
  const hash = createHash('md5').update(text.toLowerCase().trim()).digest('hex');
  const cached = embeddingCache.get(hash);
  if (cached && Date.now() - cached.timestamp < EMBED_CACHE_TTL) return cached.embedding;

  const embedding = await embedText(text);
  embeddingCache.set(hash, { embedding, timestamp: Date.now() });
  // Evict oldest if cache too large
  if (embeddingCache.size > 500) {
    const oldest = [...embeddingCache.entries()].sort((a, b) => a[1].timestamp - b[1].timestamp)[0];
    if (oldest) embeddingCache.delete(oldest[0]);
  }
  return embedding;
}

// ── LIGHT CONTEXT (casual messages — no embeddings, no RAG, no memory) ──
export async function buildLightContext(patientId: string, currentMessage: string): Promise<ContextBundle> {
  const [session, temporal] = await Promise.all([
    getOrLoadSession(patientId),
    buildTemporalContext(patientId),
  ]);
  session.patient.lastMessage = currentMessage;
  const systemPrompt = buildSystemPrompt(session.patient, []);

  return {
    systemPrompt,
    // Even a casual turn needs the clock — "what day is it" is not a clinical question,
    // and it was one of the answers Iris made up.
    memoryContext: `[Time] ${formatTemporal(temporal)}`,
    sessionSummary: session.sessionSummary,
    followUps: session.followUps,
    recentMessages: session.messages,
    currentMessage,
    patientContext: session.patient,
    guidelines: [],
  };
}

// ── FULL CONTEXT (clinical messages — single embed, parallel search) ──
export async function buildFullContext(patientId: string, currentMessage: string): Promise<ContextBundle> {
  // Session load + embed happen in PARALLEL
  const [session, queryEmbedding, temporal] = await Promise.all([
    getOrLoadSession(patientId),
    embedWithCache(currentMessage),
    buildTemporalContext(patientId),
  ]);

  // Both searches use the SAME embedding, in PARALLEL
  const [memories, guidelines] = await Promise.all([
    db.searchMemories(patientId, queryEmbedding, undefined, undefined, 0.6, 5),
    db.matchGuidelines(queryEmbedding, 0.7, 5),
  ]);

  // Track memory access
  if (memories.length > 0) {
    db.trackMemoryAccess(memories.map((m: any) => m.id)).catch(() => {});
  }

  session.patient.lastMessage = currentMessage;
  const guidelinesFormatted = guidelines.map((g: any) => ({
    content: g.content,
    sourceFile: g.source_file,
    sectionHeader: g.section_header,
    similarity: g.similarity,
  }));

  const systemPrompt = buildSystemPrompt(session.patient, guidelinesFormatted);
  // Time leads the block: the model anchors on what comes first, and every clinical
  // judgement here is a rate — pounds per day, days since contact.
  const memoryContext = `[Time] ${formatTemporal(temporal)}\n${formatMemories(memories)}`;

  return {
    systemPrompt,
    memoryContext,
    sessionSummary: session.sessionSummary,
    followUps: session.followUps,
    recentMessages: session.messages,
    currentMessage,
    patientContext: session.patient,
    guidelines: guidelinesFormatted,
  };
}

function formatMemories(memories: any[]): string {
  if (!memories || memories.length === 0) return '';
  return `\n## PATIENT MEMORY:\n${memories.map(m =>
    `- [${(m.clinical_significance || 'routine').toUpperCase()}] ${m.content}`
  ).join('\n')}`;
}
