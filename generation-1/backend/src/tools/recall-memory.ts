import type { ToolResult } from '../agent/types.js';
import { retrieveRelevantMemories } from '../memory/clinical-memory.js';

interface RecallArgs {
  patient_id: string;
  query: string;
  memory_types?: string[];
  min_significance?: string;
}

export async function recallPatientHistory(args: RecallArgs): Promise<ToolResult> {
  const { patient_id, query, memory_types, min_significance } = args;

  const memories = await retrieveRelevantMemories(patient_id, query, {
    memoryTypes: memory_types,
    minSignificance: min_significance,
    limit: 8,
  });

  if (memories.length === 0) {
    return {
      success: true,
      data: {
        memories_found: 0,
        message: 'No relevant memories found for this patient on this topic.',
      },
    };
  }

  return {
    success: true,
    data: {
      memories_found: memories.length,
      memories: memories.map((m: any) => ({
        content: m.content,
        context: m.context_description,
        type: m.memory_type,
        significance: m.clinical_significance,
        tags: m.tags,
        relevance_score: m.retrieval_score || m.similarity,
        last_updated: m.updated_at,
        created: m.created_at,
      })),
    },
  };
}
