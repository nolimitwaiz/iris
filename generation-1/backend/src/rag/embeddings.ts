import { embedText } from '../llm/client.js';

export async function embedChunk(text: string): Promise<number[]> {
  return embedText(text);
}

export async function embedQuery(query: string): Promise<number[]> {
  return embedText(query);
}
