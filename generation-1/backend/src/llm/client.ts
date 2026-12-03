import { GoogleGenAI, Type } from '@google/genai';
import { MODEL_ID, EMBEDDING_MODEL, GENERATION_CONFIG, REFLECTION_CONFIG } from './config.js';
import { RateLimiter } from './rate-limiter.js';

const genAI = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });

/**
 * One limiter per model, because that is how the API meters.
 *
 * A single shared bucket was throttling gemini-2.5-flash and gemini-3.1-flash-lite against
 * each other even though their quotas are independent — so a casual "how are you" burned
 * budget the clinical model needed, and every background job (curator, working memory,
 * Sentry, reflection) competed with the patient waiting for a reply.
 *
 * Measured effect of the shared bucket: four concurrent turns took 51s wall clock, one of
 * them waiting 51.4s behind the others.
 *
 * Free-tier RPM differs per model. These are deliberately conservative; raise them from
 * env once the project is on a paid tier, where the ceiling is much higher.
 */
const RPM = Number(process.env.LLM_RPM ?? 10);
const RPD = Number(process.env.LLM_RPD ?? 1500);

const limiters = new Map<string, RateLimiter>();
function limiterFor(model: string): RateLimiter {
  let l = limiters.get(model);
  if (!l) { l = new RateLimiter(RPM, RPD); limiters.set(model, l); }
  return l;
}

const embeddingLimiter = new RateLimiter(1500, 10000); // Embeddings have much higher limits

export interface GeminiMessage {
  role: 'user' | 'model' | 'function';
  parts: any[]; // Allow any part shapes to preserve thought_signature for 3.1 models
}

export interface FunctionCall {
  name: string;
  args: Record<string, unknown>;
}

export interface GeminiResponse {
  text: string | null;
  functionCalls: FunctionCall[];
  tokensUsed: number;
  rawParts: any[]; // Raw response parts with thought_signature preserved
}

export async function callGemini(
  systemPrompt: string,
  messages: GeminiMessage[],
  tools?: Array<{ functionDeclarations: unknown[] }>,
  config = GENERATION_CONFIG,
  options?: { thinkingBudget?: number; model?: string }
): Promise<GeminiResponse> {
  const selectedModel = options?.model || MODEL_ID;
  await limiterFor(selectedModel).waitForSlot();
  console.log(`[LLM] Model: ${selectedModel} | Thinking: ${options?.thinkingBudget ?? 'auto'}`);

  const geminiConfig: any = {
    systemInstruction: systemPrompt,
    temperature: config.temperature,
    topP: config.topP,
    maxOutputTokens: config.maxOutputTokens,
    tools: tools as any,
  };

  // Thinking budget: 2.5-flash supports it, 3.1-flash-lite needs thinkingBudget: 0
  const budget = options?.thinkingBudget ?? (selectedModel.includes('lite') ? 0 : 1024);
  geminiConfig.thinkingConfig = { thinkingBudget: budget };

  const response = await genAI.models.generateContent({
    model: selectedModel,
    contents: messages,
    config: geminiConfig,
  });

  const candidate = response.candidates?.[0];
  if (!candidate) {
    return { text: null, functionCalls: [], tokensUsed: 0, rawParts: [] };
  }

  const parts = candidate.content?.parts || [];
  const functionCalls: FunctionCall[] = [];
  let text: string | null = null;

  for (const part of parts) {
    if (part.functionCall) {
      functionCalls.push({
        name: part.functionCall.name!,
        args: (part.functionCall.args || {}) as Record<string, unknown>,
      });
    }
    if (part.text) {
      text = (text || '') + part.text;
    }
  }

  const tokensUsed = response.usageMetadata?.totalTokenCount || 0;

  return { text, functionCalls, tokensUsed, rawParts: parts };
}

/**
 * Same contract as callGemini, but invokes onChunk with each text delta as it arrives.
 *
 * Only safe for turns that cannot produce a tool call and will not be gated by a
 * synchronous Sentry evaluation — once a token is sent to the patient it cannot be
 * retracted. See the streaming eligibility check in the agent loop.
 */
export async function callGeminiStream(
  systemPrompt: string,
  messages: GeminiMessage[],
  onChunk: (delta: string) => void,
  config = GENERATION_CONFIG,
  options?: { thinkingBudget?: number; model?: string }
): Promise<GeminiResponse> {
  const selectedModel = options?.model || MODEL_ID;
  await limiterFor(selectedModel).waitForSlot();
  console.log(`[LLM] Model: ${selectedModel} | streaming`);

  const geminiConfig: any = {
    systemInstruction: systemPrompt,
    temperature: config.temperature,
    topP: config.topP,
    maxOutputTokens: config.maxOutputTokens,
  };
  geminiConfig.thinkingConfig = {
    thinkingBudget: options?.thinkingBudget ?? (selectedModel.includes('lite') ? 0 : 1024),
  };

  const stream = await genAI.models.generateContentStream({
    model: selectedModel,
    contents: messages,
    config: geminiConfig,
  });

  let text: string | null = null;
  let tokensUsed = 0;
  const rawParts: unknown[] = [];

  for await (const chunk of stream) {
    const parts = chunk.candidates?.[0]?.content?.parts || [];
    for (const part of parts) {
      if (part.text) {
        text = (text || '') + part.text;
        rawParts.push(part);
        onChunk(part.text);
      }
    }
    if (chunk.usageMetadata?.totalTokenCount) tokensUsed = chunk.usageMetadata.totalTokenCount;
  }

  return { text, functionCalls: [], tokensUsed, rawParts: rawParts as any };
}

export async function callGeminiReflection(
  systemPrompt: string,
  messages: GeminiMessage[]
): Promise<GeminiResponse> {
  return callGemini(systemPrompt, messages, undefined, REFLECTION_CONFIG);
}

export async function embedText(text: string): Promise<number[]> {
  await embeddingLimiter.waitForSlot();

  const response = await genAI.models.embedContent({
    model: EMBEDDING_MODEL,
    contents: text,
  });

  return (response as any).embedding?.values || (response as any).embeddings?.[0]?.values || [];
}

/** Per-model usage, so a saturated model is visible rather than inferred from latency. */
export function getRateUsage() {
  const byModel: Record<string, unknown> = {};
  for (const [model, l] of limiters) byModel[model] = l.getUsage();
  return { byModel, embeddings: embeddingLimiter.getUsage() };
}
