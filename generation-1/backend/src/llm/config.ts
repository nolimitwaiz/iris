// Smart model routing: clinical uses 2.5-flash (capable), casual uses 3.1-flash-lite (fast/cheap)
export const CLINICAL_MODEL = 'gemini-2.5-flash';
export const CASUAL_MODEL = 'gemini-3.1-flash-lite-preview';
export const MODEL_ID = CLINICAL_MODEL; // default fallback
export const EMBEDDING_MODEL = 'gemini-embedding-001';

export const GENERATION_CONFIG = {
  temperature: 0.7,
  topP: 0.9,
  maxOutputTokens: 1024,
};

export const STRUCTURED_CONFIG = {
  temperature: 0.1,
  topP: 0.9,
  maxOutputTokens: 512,
};

export const REFLECTION_CONFIG = {
  temperature: 0.3,
  topP: 0.9,
  maxOutputTokens: 512,
};
