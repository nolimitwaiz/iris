import { embedQuery } from './embeddings.js';
import { db } from '../db/supabase.js';

export interface RetrievedGuideline {
  content: string;
  sourceFile: string;
  sectionHeader: string;
  similarity: number;
}

export async function retrieveGuidelines(query: string): Promise<RetrievedGuideline[]> {
  try {
    const embedding = await embedQuery(query);
    const results = await db.matchGuidelines(embedding, 0.7, 5);

    return results.map((r: any) => ({
      content: r.content,
      sourceFile: r.source_file,
      sectionHeader: r.section_header,
      similarity: r.similarity,
    }));
  } catch (e) {
    console.error('Guideline retrieval failed:', e);
    return [];
  }
}
