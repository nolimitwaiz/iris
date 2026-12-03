export interface ProfileSlots {
  name?: string;
  gender?: 'male' | 'female';
  age?: number;
  last_weight?: number;
  height_inches?: number;
}

export type SlotName = keyof ProfileSlots;

// Words that follow "call me"/"I'm" but are answers to other onboarding questions,
// never names. Without this, "call me Waiz" + "male" becomes the name "Waiz male".
const NOT_A_NAME = new Set([
  'male', 'female', 'man', 'woman', 'guy', 'girl', 'yes', 'no', 'ok', 'okay',
  'sure', 'good', 'fine', 'old', 'years', 'year', 'pounds', 'lbs', 'feet', 'foot',
]);

/** Which profile field is Iris's last question asking for? */
export function askedSlot(assistantMessage?: string): SlotName | null {
  const m = (assistantMessage || '').toLowerCase();
  if (!m) return null;
  if (/\bcall you\b|\byour name\b|\bwhat should i call\b/.test(m)) return 'name';
  if (/\bmale or female\b|\bgender\b/.test(m)) return 'gender';
  if (/\bhow old\b|\byour age\b/.test(m)) return 'age';
  if (/\bweigh\b|\bweight\b|\bpounds\b|\bscale\b/.test(m)) return 'last_weight';
  if (/\bhow tall\b|\byour height\b/.test(m)) return 'height_inches';
  return null;
}

function cleanName(raw: string): string | undefined {
  const words = raw.trim().split(/\s+/)
    .filter(w => !NOT_A_NAME.has(w.toLowerCase()))
    .slice(0, 2);
  if (words.length === 0) return undefined;
  return words.map(w => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ');
}

function normGender(raw: string): 'male' | 'female' {
  const g = raw.toLowerCase();
  return g === 'woman' || g === 'girl' || g === 'female' ? 'female' : 'male';
}

/**
 * Fill profile slots from the latest turn only.
 *
 * Deliberately NOT run over the whole concatenated transcript: doing that lets each
 * new answer re-match earlier questions' patterns and overwrite good data. Onboarding
 * is a one-question-at-a-time flow, so the assistant's last question tells us which
 * slot a bare answer ("62") belongs to.
 *
 * Never overwrites a slot that is already known.
 */
export function extractProfileSlots(opts: {
  lastUserMessage: string;
  lastAssistantMessage?: string;
  known?: ProfileSlots;
}): ProfileSlots {
  const text = (opts.lastUserMessage || '').trim();
  const known = opts.known || {};
  const out: ProfileSlots = {};
  if (!text) return out;

  const missing = (s: SlotName) => known[s] === undefined || known[s] === null || known[s] === '';

  // ── Explicit, self-describing patterns (order matters: most specific first) ──
  const height = text.match(/(\d)\s*(?:feet|foot|ft|')\s*(\d{1,2})?\s*(?:inches?|in|")?/i);
  if (height?.[1] && missing('height_inches')) {
    out.height_inches = parseInt(height[1]) * 12 + parseInt(height[2] || '0');
  }

  const weight = text.match(/(?:i weigh|weight is|weigh)\s*(\d{2,3})|\b(\d{2,3})\s*(?:lbs?|pounds?)\b/i);
  const weightVal = weight?.[1] || weight?.[2];
  if (weightVal && missing('last_weight')) out.last_weight = parseInt(weightVal);

  const age = text.match(/\b(\d{1,3})\s*(?:years?\s*old|yo)\b|(?:i'?m|i am)\s+(\d{1,3})\s+years?\s+old/i);
  const ageVal = age?.[1] || age?.[2];
  if (ageVal && missing('age')) out.age = parseInt(ageVal);

  const name = text.match(/(?:my name is|call me|i go by|it'?s)\s+([A-Za-z]+(?:\s+[A-Za-z]+)?)/i);
  if (name?.[1] && missing('name')) {
    const n = cleanName(name[1]);
    if (n) out.name = n;
  }

  const gender = text.match(/\b(male|female|man|woman|guy|girl)\b/i);
  if (gender?.[1] && missing('gender')) out.gender = normGender(gender[1]);

  // ── Bare answer: use the question Iris just asked to place it ──
  const slot = askedSlot(opts.lastAssistantMessage);
  if (slot && missing(slot) && out[slot] === undefined) {
    const bareNumber = text.match(/^\s*(\d{1,3})\s*$/);
    if (slot === 'age' && bareNumber) {
      const v = parseInt(bareNumber[1]);
      if (v >= 13 && v <= 120) out.age = v;
    } else if (slot === 'last_weight' && bareNumber) {
      const v = parseInt(bareNumber[1]);
      if (v >= 50 && v <= 700) out.last_weight = v;
    } else if (slot === 'name') {
      const bareName = text.match(/^\s*([A-Za-z]+(?:\s+[A-Za-z]+)?)\s*$/);
      if (bareName) {
        const n = cleanName(bareName[1]);
        if (n) out.name = n;
      }
    }
  }

  return out;
}
