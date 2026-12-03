import { db } from '../db/supabase.js';
import { embedText } from '../llm/client.js';
import { callGemini, type GeminiMessage } from '../llm/client.js';
import type { MemoryNote, MemoryNoteInput } from './types.js';

export async function createOrEvolveMemory(patientId: string, input: MemoryNoteInput): Promise<string> {
  const embedding = await embedText(input.content);

  // Search for closely related existing memories
  const related = await db.searchMemories(patientId, embedding, undefined, undefined, 0.75, 5);

  // Check if any existing memory should evolve
  const candidate = related.find(m =>
    m.memory_type === input.memory_type &&
    m.similarity > 0.85 &&
    hasOverlappingTags(m.tags || [], input.tags)
  );

  if (candidate) {
    return await evolveMemory(candidate, input, embedding);
  }

  // Create new memory with links to related ones
  const linkedIds = related.filter(m => m.similarity > 0.7).map(m => m.id);
  const linkDescriptions = related.filter(m => m.similarity > 0.7).map(m => ({
    id: m.id,
    relationship: inferRelationship(input, m),
  }));

  const noteId = await db.createMemoryNote(patientId, {
    content: input.content,
    context_description: input.context_description || null,
    tags: input.tags,
    keywords: extractKeywords(input.content),
    memory_type: input.memory_type,
    clinical_significance: input.clinical_significance,
    related_conditions: input.related_conditions || ['heart_failure'],
    linked_memory_ids: linkedIds,
    link_descriptions: linkDescriptions,
    importance_score: input.importance_score || 0.5,
    embedding,
  });

  console.log(`[MEMORY] Created new note: ${input.content.slice(0, 60)}...`);
  return noteId;
}

async function evolveMemory(existing: any, newInfo: MemoryNoteInput, newEmbedding: number[]): Promise<string> {
  // Use Gemini to merge old and new
  const mergePrompt = `You are updating a clinical memory note with new information.

EXISTING NOTE (created ${existing.created_at}):
${existing.content}
Context: ${existing.context_description || 'none'}

NEW INFORMATION:
${newInfo.content}
Context: ${newInfo.context_description || 'none'}

Merge into a single evolved note. Preserve all dates, measurements, and clinical details. Note any patterns (recurring symptoms, worsening trends, improvements).

Return JSON only:
{"content":"merged note","context_description":"updated context","clinical_significance":"routine|notable|concerning|critical","importance_adjustment":0}`;

  const response = await callGemini(
    'You are a clinical memory curator. Return only JSON.',
    [{ role: 'user', parts: [{ text: mergePrompt }] }],
    undefined,
    { temperature: 0.2, topP: 0.9, maxOutputTokens: 512 }
  );

  let merged;
  try {
    const cleaned = (response.text || '{}').replace(/```json\n?|\n?```/g, '').trim();
    merged = JSON.parse(cleaned);
  } catch {
    merged = { content: `${existing.content}\n\nUpdate: ${newInfo.content}`, context_description: newInfo.context_description, clinical_significance: newInfo.clinical_significance, importance_adjustment: 0.1 };
  }

  const newImportance = Math.min(1.0, (existing.importance_score || 0.5) + (merged.importance_adjustment || 0.1));
  const evolvedEmbedding = await embedText(merged.content);

  await db.updateMemoryNote(existing.id, {
    content: merged.content,
    context_description: merged.context_description,
    clinical_significance: merged.clinical_significance || existing.clinical_significance,
    importance_score: newImportance,
    version: (existing.version || 1) + 1,
    evolution_history: [
      ...(existing.evolution_history || []),
      { version: (existing.version || 1) + 1, date: new Date().toISOString(), change_description: `Updated: ${newInfo.content.slice(0, 80)}` },
    ],
    embedding: evolvedEmbedding,
    tags: [...new Set([...(existing.tags || []), ...newInfo.tags])],
  });

  console.log(`[MEMORY] Evolved note v${(existing.version || 1) + 1}: ${merged.content.slice(0, 60)}...`);
  return existing.id;
}

export async function retrieveRelevantMemories(patientId: string, query: string, options?: { memoryTypes?: string[]; minSignificance?: string; limit?: number }): Promise<any[]> {
  try {
    const embedding = await embedText(query);
    const results = await db.searchMemories(patientId, embedding, options?.memoryTypes, options?.minSignificance, 0.6, options?.limit || 8);

    if (results.length > 0) {
      await db.trackMemoryAccess(results.map((m: any) => m.id));
    }

    return results;
  } catch (e) {
    console.error('[MEMORY] Retrieval failed:', e);
    return [];
  }
}

function hasOverlappingTags(a: string[], b: string[]): boolean {
  return a.some(t => b.includes(t));
}

function inferRelationship(newNote: MemoryNoteInput, existing: any): string {
  if (newNote.memory_type === existing.memory_type) return 'recurrence_of';
  if (newNote.tags.some((t: string) => t.includes('worsening'))) return 'worsening_of';
  return 'related_to';
}

function extractKeywords(text: string): string[] {
  const stopWords = new Set(['the', 'a', 'an', 'is', 'are', 'was', 'were', 'has', 'have', 'had', 'been', 'be', 'do', 'does', 'did', 'will', 'would', 'could', 'should', 'may', 'might', 'can', 'to', 'of', 'in', 'for', 'on', 'with', 'at', 'by', 'from', 'and', 'or', 'but', 'not', 'that', 'this', 'it', 'i', 'my', 'me', 'we']);
  return text.toLowerCase().split(/\W+/).filter(w => w.length > 2 && !stopWords.has(w)).slice(0, 15);
}
