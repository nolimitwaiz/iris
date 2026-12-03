import 'dotenv/config';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { GoogleGenAI } from '@google/genai';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const guidelinesDir = path.resolve(__dirname, '../../guidelines');

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY!);
const genAI = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });

interface Chunk {
  content: string;
  sourceFile: string;
  sectionHeader: string;
  chunkIndex: number;
}

function chunkMarkdown(text: string, sourceFile: string): Chunk[] {
  const chunks: Chunk[] = [];
  const sections = text.split(/^##\s+/m);
  let chunkIndex = 0;

  for (const section of sections) {
    if (!section.trim()) continue;
    const lines = section.split('\n');
    const header = lines[0]?.trim() || 'General';
    const body = lines.slice(1).join('\n').trim();
    if (!body) continue;

    const paragraphs = body.split(/\n\n+/);
    let currentChunk = '';

    for (const para of paragraphs) {
      const combined = currentChunk ? `${currentChunk}\n\n${para}` : para;
      if (combined.split(/\s+/).length > 400 && currentChunk) {
        chunks.push({ content: currentChunk.trim(), sourceFile, sectionHeader: header, chunkIndex: chunkIndex++ });
        currentChunk = para;
      } else {
        currentChunk = combined;
      }
    }
    if (currentChunk.trim()) {
      chunks.push({ content: currentChunk.trim(), sourceFile, sectionHeader: header, chunkIndex: chunkIndex++ });
    }
  }
  return chunks;
}

async function embedText(text: string): Promise<number[]> {
  const response = await genAI.models.embedContent({
    model: 'gemini-embedding-001',
    contents: text,
  });
  return (response as any).embedding?.values || (response as any).embeddings?.[0]?.values || [];
}

async function main() {
  const files = fs.readdirSync(guidelinesDir).filter(f => f.endsWith('.md'));
  console.log(`Found ${files.length} guideline files`);

  let totalChunks = 0;

  for (const file of files) {
    const content = fs.readFileSync(path.join(guidelinesDir, file), 'utf-8');
    const chunks = chunkMarkdown(content, file);
    console.log(`  ${file}: ${chunks.length} chunks`);

    for (const chunk of chunks) {
      // Rate limit: wait between embedding calls
      await new Promise(r => setTimeout(r, 1500));

      try {
        const embedding = await embedText(chunk.content);
        console.log(`    Embedded chunk ${chunk.chunkIndex} (${embedding.length} dims)`);

        const { error } = await supabase.from('clinical_guidelines').insert({
          content: chunk.content,
          embedding: embedding,
          source_file: chunk.sourceFile,
          section_header: chunk.sectionHeader,
          chunk_index: chunk.chunkIndex,
        });

        if (error) {
          console.error(`    Insert error:`, error.message);
        } else {
          totalChunks++;
        }
      } catch (e: any) {
        console.error(`    Embed error:`, e.message);
      }
    }
  }

  console.log(`\nDone. ${totalChunks} chunks seeded into clinical_guidelines.`);
}

main().catch(console.error);
