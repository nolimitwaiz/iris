export interface Chunk {
  content: string;
  sourceFile: string;
  sectionHeader: string;
  chunkIndex: number;
}

export function chunkMarkdown(text: string, sourceFile: string, maxTokens = 500, overlap = 50): Chunk[] {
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
      const estimatedTokens = combined.split(/\s+/).length;

      if (estimatedTokens > maxTokens && currentChunk) {
        chunks.push({ content: currentChunk.trim(), sourceFile, sectionHeader: header, chunkIndex: chunkIndex++ });

        // Overlap: keep last few sentences
        const sentences = currentChunk.split(/[.!?]\s+/);
        const overlapSentences = sentences.slice(-2).join('. ');
        currentChunk = overlapSentences.split(/\s+/).length > overlap ? para : `${overlapSentences}\n\n${para}`;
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
