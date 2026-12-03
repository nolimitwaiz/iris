import type { ToolResult } from '../agent/types.js';
import { GoogleGenAI } from '@google/genai';

const genAI = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });

interface SearchArgs {
  patient_id: string;
  query: string;
}

export async function webSearch(args: SearchArgs): Promise<ToolResult> {
  const { query } = args;

  try {
    const response = await genAI.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: query,
      config: {
        tools: [{ googleSearch: {} }],
        temperature: 0.2,
        maxOutputTokens: 1024,
        thinkingConfig: { thinkingBudget: 0 },
      },
    });

    const text = response.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const groundingMetadata = (response.candidates?.[0] as any)?.groundingMetadata;
    const sources = groundingMetadata?.groundingChunks?.map((chunk: any) => ({
      title: chunk.web?.title || '',
      url: chunk.web?.uri || '',
    })) || [];

    return {
      success: true,
      data: {
        answer: text,
        sources: sources.slice(0, 5),
        query,
      },
    };
  } catch (e: any) {
    console.error('[WEB_SEARCH] Failed:', e.message);
    return {
      success: false,
      data: { error: e.message, query },
    };
  }
}
