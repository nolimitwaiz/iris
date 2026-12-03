export interface UngroundedClaim {
  kind: 'weight' | 'change' | 'blood_pressure' | 'heart_rate';
  value: string;
  snippet: string;
}

// Patterns that assert a measurement about THIS patient.
const CLAIM_PATTERNS: Array<{ kind: UngroundedClaim['kind']; re: RegExp; groups: number[] }> = [
  { kind: 'weight', re: /\b(\d{2,3}(?:\.\d)?)\s*(?:lbs?|pounds?)\b/gi, groups: [1] },
  { kind: 'change', re: /\b(?:up|down|gained|lost|rose|dropped)\s+(?:by\s+)?(\d{1,2}(?:\.\d)?)\b/gi, groups: [1] },
  { kind: 'blood_pressure', re: /\b(\d{2,3})\s*\/\s*(\d{2,3})\b/g, groups: [1, 2] },
  { kind: 'heart_rate', re: /\b(\d{2,3})\s*bpm\b/gi, groups: [1] },
];

// A threshold ("if you're up more than 2 pounds") is guidance, not a claim about
// the patient's actual reading, so it needs no grounding.
const THRESHOLD_CUE = /\b(?:if|more than|over|above|exceeds?|greater than|at least|than|whenever|any ?time|per day|a day|per week|a week)\b/i;

function numbersIn(value: unknown, out: Set<string>): void {
  if (value == null) return;
  if (typeof value === 'number') { out.add(normalize(String(value))); return; }
  if (typeof value === 'string') {
    for (const m of value.matchAll(/\d+(?:\.\d+)?/g)) out.add(normalize(m[0]));
    return;
  }
  if (Array.isArray(value)) { for (const v of value) numbersIn(v, out); return; }
  if (typeof value === 'object') { for (const v of Object.values(value as any)) numbersIn(v, out); }
}

function normalize(n: string): string {
  const f = parseFloat(n);
  return Number.isFinite(f) ? String(f) : n;
}

/**
 * Find clinical measurements the response states that appear nowhere in the evidence.
 *
 * Sentry's held responses repeatedly cite "hallucinates critical clinical data
 * (a 2-pound weight gain to 168 lbs)" — fully-formed, plausible, specific numbers with
 * nothing behind them. The prompt asks for confident specifics on every clinical turn,
 * so when grounding is missing the model still produces the shape and invents the value.
 *
 * A number counts as grounded if it appears in tool results, in what the patient just
 * said, or in their stored profile. Thresholds quoted as guidance are ignored.
 */
export function findUngroundedMeasurements(args: {
  responseText: string;
  toolResults?: Array<{ tool: string; data: any }>;
  userMessage?: string;
  patientContext?: any;
}): UngroundedClaim[] {
  const { responseText, toolResults = [], userMessage = '', patientContext } = args;
  if (!responseText) return [];

  const known = new Set<string>();
  numbersIn(toolResults, known);
  numbersIn(userMessage, known);
  if (patientContext) {
    numbersIn(
      {
        last_weight: patientContext.last_weight,
        age: patientContext.age,
        height_inches: patientContext.height_inches,
        nyha_class: patientContext.nyha_class,
        ejection_fraction: patientContext.ejection_fraction,
      },
      known,
    );
  }

  const found: UngroundedClaim[] = [];
  const seen = new Set<string>();

  for (const { kind, re, groups } of CLAIM_PATTERNS) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(responseText)) !== null) {
      const before = responseText.slice(Math.max(0, m.index - 32), m.index);
      if (THRESHOLD_CUE.test(before)) continue;

      // A reading like "140/90" is one claim, not two — but it is only grounded if
      // every component appears in the evidence.
      const parts = groups.map(g => m![g]).filter(Boolean).map(normalize);
      if (parts.length === 0) continue;
      if (parts.every(p => known.has(p))) continue;

      const value = parts.join('/');
      const key = `${kind}:${value}`;
      if (seen.has(key)) continue;
      seen.add(key);
      found.push({
        kind,
        value,
        snippet: responseText.slice(Math.max(0, m.index - 24), m.index + m[0].length + 12).trim(),
      });
    }
  }

  return found;
}
