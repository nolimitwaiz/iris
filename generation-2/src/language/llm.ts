/**
 * Optional language model. Iris is complete without one. With a key, a model is used for
 * exactly two jobs, and both outputs are checked before anyone sees them:
 *   understand(text) — read free text the offline parser could not route into the same
 *                      structured parse (it may add, never overwrite, numbers)
 *   reply(text, ctx) — answer a general question in plain words; the claim checker then
 *                      strips any unreceipted action claim or unsupported number
 * The decision kernel, the ledger, actions and receipts never depend on the model.
 */
import type { Parse } from './nlu.ts';

export interface LanguageModel {
  name: string;
  understand(text: string, nowIso: string): Promise<Partial<Parse> & { topic?: string }>;
  reply(text: string, context: string): Promise<string>;
}

const SYSTEM_RULES = `You are Iris, a personal health assistant that works for the patient.
Rules you must follow:
- You never diagnose, never say how serious a symptom is, never recommend starting, stopping or changing a medicine or dose.
- If something could be an emergency, say: "If this could be an emergency, call 911."
- Never say you did something (booked, sent, called, notified) — you have not.
- Never state a number (weight, blood pressure, dollar amount, date) unless it appears in the context you were given.
- Be brief: at most 3 sentences, plain words, no lists.`;

const UNDERSTAND_PROMPT = (now: string) => `Today is ${now}. Read the patient's message and return ONLY JSON with these optional keys:
{"topic": one of "bill","denial","refill","otc","appointment","records","careplan","other",
 "symptoms": [any of "swelling","breathless","dizzy","fatigue","cough","nausea","palpitations","pain","sleep"],
 "meds": [prescription medicine names], "otc": [over-the-counter product names],
 "commitments": [{"owner": who promised, "what": what they promised, "due": ISO date}]}
Do not invent anything not in the message.`;

async function withTimeout<T>(p: (signal: AbortSignal) => Promise<T>, ms = 8000): Promise<T> {
  return p(AbortSignal.timeout(ms));
}

function json(text: string): any {
  const m = /\{[\s\S]*\}/.exec(text);
  if (!m) return {};
  try { return JSON.parse(m[0]); } catch { return {}; }
}

export function gemini(key: string, model = 'gemini-2.5-flash'): LanguageModel {
  const call = (system: string, user: string, asJson: boolean) => withTimeout(async signal => {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      // The key goes in a header, not the URL, so it stays out of proxy and server logs.
      method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 400, ...(asJson ? { responseMimeType: 'application/json' } : {}) },
      }),
    });
    if (!r.ok) throw new Error(`gemini ${r.status}`);
    const d: any = await r.json();
    return String(d?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? '').join('') ?? '');
  });
  return {
    name: `Gemini (${model})`,
    understand: async (text, now) => json(await call(UNDERSTAND_PROMPT(now), text, true)),
    reply: (text, ctx) => call(SYSTEM_RULES, `Context about this person:\n${ctx}\n\nThey said: ${text}`, false),
  };
}

export function anthropic(key: string, model = 'claude-sonnet-5'): LanguageModel {
  const call = (system: string, user: string) => withTimeout(async signal => {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal,
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model, max_tokens: 400, system, messages: [{ role: 'user', content: user }] }),
    });
    if (!r.ok) throw new Error(`anthropic ${r.status}`);
    const d: any = await r.json();
    return String(d?.content?.map((c: any) => c.text ?? '').join('') ?? '');
  });
  return {
    name: `Claude (${model})`,
    understand: async (text, now) => json(await call(UNDERSTAND_PROMPT(now), text)),
    reply: (text, ctx) => call(SYSTEM_RULES, `Context about this person:\n${ctx}\n\nThey said: ${text}`),
  };
}

export function openai(key: string, model = 'gpt-4.1-mini'): LanguageModel {
  const call = (system: string, user: string, asJson: boolean) => withTimeout(async signal => {
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST', signal, headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, temperature: 0.2, max_tokens: 400, ...(asJson ? { response_format: { type: 'json_object' } } : {}),
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
    });
    if (!r.ok) throw new Error(`openai ${r.status}`);
    const d: any = await r.json();
    return String(d?.choices?.[0]?.message?.content ?? '');
  });
  return {
    name: `OpenAI (${model})`,
    understand: async (text, now) => json(await call(UNDERSTAND_PROMPT(now), text, true)),
    reply: (text, ctx) => call(SYSTEM_RULES, `Context about this person:\n${ctx}\n\nThey said: ${text}`, false),
  };
}

/** Pick a provider from environment variables. None configured → Iris runs fully offline. */
export function languageModelFromEnv(env: Record<string, string | undefined>): LanguageModel | undefined {
  if (env.IRIS_OFFLINE === '1') return undefined;
  if (env.ANTHROPIC_API_KEY) return anthropic(env.ANTHROPIC_API_KEY, env.IRIS_ANTHROPIC_MODEL);
  if (env.GEMINI_API_KEY) return gemini(env.GEMINI_API_KEY, env.IRIS_GEMINI_MODEL);
  if (env.OPENAI_API_KEY) return openai(env.OPENAI_API_KEY, env.IRIS_OPENAI_MODEL);
  return undefined;
}
