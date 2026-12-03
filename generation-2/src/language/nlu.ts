/**
 * Offline language understanding. No model, no network. Turns one utterance into
 * structured observations the ledger can store and the kernel can use. When a language
 * model is configured it may add to this parse, but this one always runs and wins on
 * numbers, because it is the one that can be audited.
 */
import type { Iso } from '../core/types.ts';

export interface Measure { attr: string; value: number; unit: string }
export interface Delta { attr: 'weight'; value: number; hours: 24 | 168 }
export interface SaidCommitment { owner: string; what: string; due: Iso; raw: string }

export interface Parse {
  text: string;
  intents: string[];        // greet thanks status help yes no correction did_it undo bye agenda
  measures: Measure[];
  deltas: Delta[];
  symptoms: string[];       // swelling breathless dizzy fatigue cough nausea pain palpitations sleep
  meds: string[];
  otc: string[];
  money: number[];
  dates: Iso[];
  parties: string[];
  commitments: SaidCommitment[];
  numbers: number[];
  yesno?: boolean;
}

const MEDS = [
  'lisinopril', 'enalapril', 'ramipril', 'losartan', 'valsartan', 'candesartan', 'sacubitril', 'entresto',
  'metoprolol', 'carvedilol', 'bisoprolol', 'atenolol', 'furosemide', 'lasix', 'torsemide', 'bumetanide',
  'spironolactone', 'eplerenone', 'dapagliflozin', 'farxiga', 'empagliflozin', 'jardiance', 'digoxin',
  'hydralazine', 'isosorbide', 'amlodipine', 'diltiazem', 'atorvastatin', 'lipitor', 'rosuvastatin', 'crestor',
  'simvastatin', 'metformin', 'insulin', 'glipizide', 'semaglutide', 'ozempic', 'tirzepatide', 'levothyroxine',
  'warfarin', 'apixaban', 'eliquis', 'rivaroxaban', 'xarelto', 'clopidogrel', 'plavix', 'omeprazole',
  'pantoprazole', 'gabapentin', 'sertraline', 'escitalopram', 'albuterol', 'prednisone', 'amoxicillin',
  'potassium chloride', 'allopurinol', 'tamsulosin', 'donepezil', 'methotrexate', 'hydrochlorothiazide',
];
const OTC = [
  'ibuprofen', 'advil', 'motrin', 'naproxen', 'aleve', 'aspirin', 'acetaminophen', 'tylenol', 'pseudoephedrine',
  'sudafed', 'phenylephrine', 'decongestant', 'diphenhydramine', 'benadryl', 'loratadine', 'claritin', 'cetirizine',
  'zyrtec', 'famotidine', 'pepcid', 'tums', 'salt substitute', 'nosalt', 'potassium supplement', 'melatonin',
  "st john's wort", 'ginkgo', 'fish oil', 'nsaid',
];
const SYMPTOMS: Array<[string, RegExp]> = [
  ['swelling', /\b(swell|swollen|puffy|edema|ankles? (are|look) (big|fat))/i],
  ['breathless', /\b(short of breath|out of breath|breathless|winded|hard to breathe|more pillows|wake up gasping)/i],
  ['dizzy', /\b(dizzy|lightheaded|light-headed|woozy)/i],
  ['fatigue', /\b(tired|exhausted|fatigue|no energy|wiped out)/i],
  ['cough', /\bcough/i],
  ['nausea', /\b(nause|throw(ing)? up|vomit)/i],
  ['palpitations', /\b(palpitation|racing heart|heart (is )?racing|skipping beats|fluttering)/i],
  ['pain', /\b(pain|hurts|aching|sore)\b/i],
  ['sleep', /\b(can'?t sleep|insomnia|not sleeping)/i],
];
const PARTIES = /\b(dr\.? [a-z]+|doctor'?s office|the office|clinic|cardiologist'?s office|my cardiologist|my doctor|pharmacy|pharmacist|cvs|walgreens|rite aid|walmart pharmacy|aetna|cigna|unitedhealthcare|united|humana|anthem|blue cross|bcbs|kaiser|medicare|medicaid|the hospital|billing( office)?|insurance( company)?|the insurer|the nurse)\b/i;

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WORD_NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, a: 1, an: 1, couple: 2, few: 3 };

const endOfDay = (d: Date) => { const x = new Date(d); x.setHours(17, 0, 0, 0); return x; };
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

/** Resolve one date expression relative to `now`. Returns undefined if none found. */
export function parseDate(text: string, now: Iso): Iso | undefined {
  const t = text.toLowerCase();
  const base = new Date(now);
  if (/\btoday|tonight|this (morning|afternoon|evening)\b/.test(t)) return endOfDay(base).toISOString();
  if (/\btomorrow\b/.test(t)) return endOfDay(addDays(base, 1)).toISOString();
  if (/\byesterday\b/.test(t)) return endOfDay(addDays(base, -1)).toISOString();
  let m = /\bin (\d+|[a-z]+) (day|week|month)s?\b/.exec(t);
  if (m) {
    const n = Number(m[1]) || WORD_NUM[m[1]] || 1;
    const days = m[2] === 'day' ? n : m[2] === 'week' ? 7 * n : 30 * n;
    return endOfDay(addDays(base, days)).toISOString();
  }
  if (/\bnext week\b/.test(t)) return endOfDay(addDays(base, 7)).toISOString();
  if (/\bend of (the )?month\b/.test(t)) { const d = new Date(base.getFullYear(), base.getMonth() + 1, 0); return endOfDay(d).toISOString(); }
  for (let i = 0; i < 7; i++) {
    if (new RegExp(`\\b${WEEKDAYS[i]}\\b`).test(t)) {
      let diff = (i - base.getDay() + 7) % 7;
      if (diff === 0) diff = 7;
      return endOfDay(addDays(base, diff)).toISOString();
    }
  }
  m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2})(?:st|nd|rd|th)?(?:,? (\d{4}))?/.exec(t);
  if (m) {
    const year = m[3] ? Number(m[3]) : base.getFullYear();
    let d = new Date(year, MONTHS.indexOf(m[1]), Number(m[2]));
    if (!m[3] && d.getTime() < base.getTime() - 180 * 86400_000) d = new Date(year + 1, d.getMonth(), d.getDate());
    return endOfDay(d).toISOString();
  }
  m = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(t);
  if (m && Number(m[1]) <= 12) {
    const y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : base.getFullYear();
    return endOfDay(new Date(y, Number(m[1]) - 1, Number(m[2]))).toISOString();
  }
  return undefined;
}

function num(s: string): number { return Number(s.replace(/,/g, '')); }

export function parse(text: string, now: Iso): Parse {
  const t = text.trim();
  const low = t.toLowerCase();
  const p: Parse = {
    text: t, intents: [], measures: [], deltas: [], symptoms: [], meds: [], otc: [], money: [],
    dates: [], parties: [], commitments: [], numbers: [],
  };

  // ── intents
  if (/^(hi|hey|hello|yo|good (morning|afternoon|evening))\b/i.test(t)) p.intents.push('greet');
  if (/\b(thanks|thank you|thx)\b/i.test(t)) p.intents.push('thanks');
  if (/\b(what('?s| is) (going on|open|pending|next)|where (are|do) (we|things) stand|status|what do i (owe|need to do)|what('?s| is) (on|in) my (plate|list)|catch me up)\b/i.test(t)) p.intents.push('status');
  if (/\b(what can you do|help me|how does this work|what do you do)\b/i.test(t)) p.intents.push('help');
  if (/^\s*(yes|yeah|yep|yup|sure|ok(ay)?|correct|right|i do|i did|it is|they are|uh huh)\b/i.test(t)) { p.intents.push('yes'); p.yesno = true; }
  if (/^\s*(no|nope|nah|not really|i don'?t|i didn'?t|it'?s not|they'?re not|never)\b/i.test(t)) { p.intents.push('no'); p.yesno = false; }
  if (/\b(actually|i meant|correction|that'?s wrong|not \d+)\b/i.test(t)) p.intents.push('correction');
  if (/\b(i (sent|mailed|faxed|emailed|submitted|called|filed|dropped off|uploaded|paid) (it|them|that|the)|done,? i (sent|called)|i did it)\b/i.test(t)) p.intents.push('did_it');
  if (/\b(what do i owe|bills?|what('?s| is) due|deadlines?)\b/i.test(t) && p.intents.includes('status')) p.intents.push('agenda');
  if (/\b(did you|have you|has it been|was it|is it|is that|are they)\s+(already\s+)?(book|booked|schedul|send|sent|call|called|submit|submitted|confirm|confirmed|done|fax|faxed|order|ordered|go(ne)? through)/i.test(t)) p.intents.push('action_status');

  // ── measurements (the ledger refuses to infer any of these)
  for (const m of t.matchAll(/\b(\d{2,3}(?:\.\d)?)\s*(lbs?|pounds?|kg|kilos?)\b/gi)) {
    const before = t.slice(Math.max(0, m.index! - 24), m.index!).toLowerCase();
    if (/(gain|gained|up|lost|down|put on|dropped)\s*$/.test(before) || /\b(since|this|in a|over the)\b/.test(t.slice(m.index! + m[0].length, m.index! + m[0].length + 18).toLowerCase())) continue;
    const v = num(m[1]);
    const kg = /^k/i.test(m[2]);
    if (v >= (kg ? 25 : 60) && v <= (kg ? 300 : 700)) p.measures.push({ attr: 'weight', value: kg ? Math.round(v * 22.046) / 10 : v, unit: 'lb' });
  }
  const wv = /\bweigh(?:ed|s|ing)?\s+(?:in\s+at\s+|about\s+|around\s+)?(\d{2,3}(?:\.\d)?)\b(?!\s*(?:lbs?|pounds?|kg))/i.exec(t);
  if (wv && !p.measures.some(m => m.attr === 'weight')) p.measures.push({ attr: 'weight', value: num(wv[1]), unit: 'lb' });
  const bp = /\b(\d{2,3})\s*(?:\/|over)\s*(\d{2,3})\b/i.exec(t);
  if (bp && Number(bp[1]) >= 70 && Number(bp[1]) <= 260 && Number(bp[2]) >= 30 && Number(bp[2]) <= 160) {
    p.measures.push({ attr: 'bp.systolic', value: Number(bp[1]), unit: 'mmHg' }, { attr: 'bp.diastolic', value: Number(bp[2]), unit: 'mmHg' });
  }
  const hr = /\b(?:heart rate|pulse|hr)\s*(?:is|was|of|at)?\s*(\d{2,3})\b|\b(\d{2,3})\s*bpm\b/i.exec(t);
  if (hr) p.measures.push({ attr: 'heart_rate', value: Number(hr[1] ?? hr[2]), unit: 'bpm' });
  const gl = /\b(?:sugar|glucose|blood sugar)\s*(?:is|was|of|at)?\s*(\d{2,3})\b/i.exec(t);
  if (gl) p.measures.push({ attr: 'glucose', value: Number(gl[1]), unit: 'mg/dL' });
  const ox = /\b(?:oxygen|o2|spo2|sat(?:uration)?s?)\s*(?:is|was|of|at)?\s*(\d{2,3})\s*%?/i.exec(t);
  if (ox && Number(ox[1]) <= 100) p.measures.push({ attr: 'spo2', value: Number(ox[1]), unit: '%' });

  // ── stated changes ("gained 3 pounds since yesterday", "up 4 lb this week")
  for (const m of t.matchAll(/\b(gained|gain|up|put on|lost|down|dropped)\s+(?:about\s+|almost\s+|like\s+)?(\d+(?:\.\d)?|[a-z]+)\s*(?:lbs?|pounds?|kg)\b([^.?!]{0,30})/gi)) {
    let v = Number(m[2]) || WORD_NUM[m[2].toLowerCase()];
    if (!v) continue;
    if (/^(lost|down|dropped)$/i.test(m[1])) v = -v;
    const tail = m[3].toLowerCase();
    const hours: 24 | 168 = /\b(week|7 days|seven days)\b/.test(tail) ? 168 : 24;
    if (/\b(since yesterday|overnight|today|in a day|since last night|from yesterday)\b/.test(tail) || hours === 168 || /\b(yesterday)\b/.test(low)) p.deltas.push({ attr: 'weight', value: v, hours });
    else p.deltas.push({ attr: 'weight', value: v, hours: 24 });
  }

  // ── symptoms, medicines, money, parties, dates
  for (const [name, re] of SYMPTOMS) if (re.test(t)) p.symptoms.push(name);
  for (const m of MEDS) if (new RegExp(`\\b${m}\\b`, 'i').test(t)) p.meds.push(m);
  for (const m of OTC) if (new RegExp(`\\b${m.replace(/'/g, "'?")}\\b`, 'i').test(t)) p.otc.push(m);
  for (const m of t.matchAll(/\$\s?(\d{1,3}(?:,\d{3})*(?:\.\d{2})?|\d+(?:\.\d{2})?)|\b(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)\s*(?:dollars|bucks)\b/gi)) {
    p.money.push(num(m[1] ?? m[2]));
  }
  for (const m of t.matchAll(new RegExp(PARTIES, 'gi'))) p.parties.push(m[0].replace(/^my /i, ''));
  for (const m of t.matchAll(/\b\d+(?:\.\d+)?\b/g)) p.numbers.push(Number(m[0]));
  const d = parseDate(t, now);
  if (d) p.dates.push(d);

  // ── commitments other people made, and ones the person made
  const theirs = /\b([A-Z][a-z]+ [A-Z][a-z]+|dr\.? [a-z]+|the office|the clinic|my doctor|the doctor|the pharmacy|the pharmacist|cvs|walgreens|insurance|the insurer|aetna|cigna|humana|united|medicare|medicaid|billing|they|she|he|the nurse)\s+(?:said|says|told me|promised)\s+(?:that\s+)?(?:they|she|he|it)?\s*(?:'?d|would|will|'ll|are going to|were going to)?\s*(call( me)?( back)?|get back to me|send [a-z ]+|fax [a-z ]+|email [a-z ]+|have [a-z ]+ ready|review [a-z ]+|decide|process [a-z ]+|refill [a-z ]+|mail [a-z ]+|approve [a-z ]+|look into it)([^.?!]*)/i.exec(t);
  if (theirs) {
    const who = /^(they|she|he)$/i.test(theirs[1]) ? (p.parties[0] ?? 'they') : theirs[1];
    const due = parseDate(theirs[3] ?? '', now) ?? parseDate(t, now) ?? addBusinessDays(now, 2);
    p.commitments.push({ owner: tidyParty(who), what: theirs[2].trim(), due, raw: theirs[0] });
  }
  const mine = /\bi (?:need|have|got) to ((?:pay|send|call|file|submit|mail|fax|sign|renew|pick up|return|bring)[^.?!]*?)\s+(?:by|before|on|until)\s+([^.?!]+)/i.exec(t);
  if (mine) {
    const due = parseDate(mine[2], now);
    if (due) p.commitments.push({ owner: 'me', what: mine[1].trim(), due, raw: mine[0] });
  }
  return p;
}

function tidyParty(s: string): string {
  const x = /^(office|clinic|pharmacy|pharmacist|insurer|nurse|hospital|doctor)$/i.test(s.replace(/^the /i, '')) ? `the ${s.replace(/^the /i, '')}` : s.replace(/^the /i, '');
  return x.charAt(0).toUpperCase() + x.slice(1);
}

export function addBusinessDays(now: Iso, n: number): Iso {
  let d = new Date(now);
  let left = n;
  while (left > 0) { d = addDays(d, 1); if (d.getDay() !== 0 && d.getDay() !== 6) left--; }
  return endOfDay(d).toISOString();
}

/** Interpret a free-text answer against an expected answer kind. */
export function readAnswer(text: string, kind: string, now: Iso): string | number | boolean | undefined {
  const p = parse(text, now);
  if (kind === 'yesno') return p.yesno;
  if (kind === 'number') return p.measures[0]?.value ?? p.numbers[0];
  if (kind === 'money') return p.money[0] ?? p.numbers[0];
  if (kind === 'date') return p.dates[0];
  return text.trim() || undefined;
}
