import 'dotenv/config';
import { GoogleGenAI } from '@google/genai';

const genAI = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });

async function main() {
  // Try the REST API directly since the SDK might have issues
  const models = ['text-embedding-004', 'gemini-embedding-exp-03-07'];

  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:embedContent`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY ?? '' },
        body: JSON.stringify({
          model: `models/${model}`,
          content: { parts: [{ text: 'heart failure weight gain swollen ankles' }] }
        })
      });
      const data = await res.json();
      if (data.embedding?.values) {
        console.log(`${model} -> OK, dims: ${data.embedding.values.length}`);
        break;
      } else {
        console.log(`${model} -> FAIL:`, JSON.stringify(data).slice(0, 120));
      }
    } catch (e: any) {
      console.log(`${model} -> ERROR: ${e.message}`);
    }
  }
}

main();
