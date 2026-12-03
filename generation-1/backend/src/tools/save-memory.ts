import type { ToolResult } from '../agent/types.js';
import { createOrEvolveMemory } from '../memory/clinical-memory.js';
import type { MemoryNoteInput } from '../memory/types.js';

interface SaveArgs {
  patient_id: string;
  content: string;
  memory_type: string;
  clinical_significance: string;
  tags: string[];
  context_description?: string;
}

export async function saveImportantNote(args: SaveArgs): Promise<ToolResult> {
  const { patient_id, content, memory_type, clinical_significance, tags, context_description } = args;

  const noteId = await createOrEvolveMemory(patient_id, {
    content,
    context_description,
    memory_type: memory_type as MemoryNoteInput['memory_type'],
    clinical_significance: clinical_significance as MemoryNoteInput['clinical_significance'],
    tags,
  });

  return {
    success: true,
    data: {
      memory_id: noteId,
      saved: true,
      message: 'Memory saved. This information will be available in future interactions.',
    },
  };
}
