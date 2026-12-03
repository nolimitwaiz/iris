import fs from 'fs';
import path from 'path';
import { chunkMarkdown } from './chunker.js';
import { embedChunk } from './embeddings.js';
import { db } from '../db/supabase.js';

export async function ingestGuidelinesFromDirectory(dirPath: string): Promise<number> {
  const files = fs.readdirSync(dirPath).filter(f => f.endsWith('.md'));
  let totalChunks = 0;

  for (const file of files) {
    const content = fs.readFileSync(path.join(dirPath, file), 'utf-8');
    const chunks = chunkMarkdown(content, file);

    console.log(`Processing ${file}: ${chunks.length} chunks`);

    for (const chunk of chunks) {
      const embedding = await embedChunk(chunk.content);
      await db.insertGuideline(chunk.content, embedding, chunk.sourceFile, chunk.sectionHeader, chunk.chunkIndex);
      totalChunks++;
    }
  }

  console.log(`Ingested ${totalChunks} chunks from ${files.length} files`);
  return totalChunks;
}
