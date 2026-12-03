/**
 * Reads the text of a document (pasted, or produced by on-device OCR) into fields and
 * ledger facts. Offline and deterministic: regular expressions over the layouts bills,
 * EOBs, denial letters, pharmacy labels and insurance cards actually use. A language model
 * can fill gaps when configured, but every field it adds is labelled as its extraction.
 */
import { CARC } from '../knowledge/rules.ts';
import { parseDate } from './nlu.ts';
import type { AssertInput } from '../core/ledger.ts';
import type { Iso } from '../core/types.ts';

export type DocKind = 'bill' | 'eob' | 'denial' | 'rx_label' | 'insurance_card' | 'discharge' | 'other';

export function classify(text: string): DocKind {
  const t = text.toLowerCase();
  if (/explanation of benefits|this is not a bill|\beob\b/.test(t)) return 'eob';
  if (/(denied|denial|adverse benefit determination|not covered|we are unable to approve|carc|reason code)/.test(t)) return 'denial';
  if (/\b(rx|refills?|qty|quantity|take \d|by mouth|tablet|capsule|pharmacy)\b/.test(t) && /\b(mg|mcg)\b/.test(t)) return 'rx_label';
  if (/(member id|group (no|number|#)|rx ?bin|pcn|copay)/.test(t) && !/amount due/.test(t)) return 'insurance_card';
  if (/(discharge (instructions|summary)|follow[- ]up appointment|when to call)/.test(t)) return 'discharge';
  if (/(amount due|balance due|statement date|patient balance|please pay|total charges)/.test(t)) return 'bill';
  return 'other';
}

const money = (s?: string) => (s ? Number(s.replace(/[$,\s]/g, '')) : undefined);
const MONEY = String.raw`\$?\s*([\d,]+\.\d{2})`;

function grab(text: string, labels: string[]): number | undefined {
  for (const l of labels) {
    const m = new RegExp(`${l}[^\\n$\\d]{0,40}${MONEY}`, 'i').exec(text);
    if (m) return money(m[m.length - 1]);
  }
  return undefined;
}

function grabText(text: string, labels: string[]): string | undefined {
  for (const l of labels) {
    const m = new RegExp(`${l}[ \\t]*[:#]?[ \\t]*([^\\n]{2,60})`, "i").exec(text);
    if (m) return m[m.length - 1].trim();
  }
  return undefined;
}

export interface ReadDoc { kind: DocKind; fields: Record<string, string>; facts: AssertInput[]; label: string }

export function readDocument(text: string, now: Iso, hintKind?: string, docId = 'doc'): ReadDoc {
  const kind = (hintKind as DocKind) || classify(text);
  const f: Record<string, string> = {};
  const facts: AssertInput[] = [];
  const src = (label: string) => ({ kind: 'document' as const, ref: docId, label });

  const firstLine = text.split('\n').map(l => l.trim()).find(Boolean) ?? '';
  const provider = grabText(text, ['provider:', 'billed by:', 'facility:', 'from:']) ??
    (/\b(hospital|medical|clinic|health|center|physicians|associates|group|imaging|labs?|pharmacy)\b/i.test(firstLine) && firstLine.length < 60 ? firstLine : undefined);
  const dos = grabText(text, ['date of service', 'service date', 'dos']);
  const claim = /claim\s*(?:#|no\.?|number)?\s*[:#]?\s*([A-Z0-9-]{5,})/i.exec(text)?.[1];
  if (provider) f.provider = provider;
  if (dos) f.date_of_service = dos;
  if (claim) f.claim_number = claim;

  if (kind === 'bill' || kind === 'eob') {
    const billed = grab(text, ['total charges', 'amount billed', 'billed', 'charges']);
    const paid = grab(text, ['insurance paid', 'plan paid', 'paid by (your )?plan', 'insurance payment']);
    const owe = grab(text, kind === 'eob'
      ? ['patient responsibility', 'you (may )?owe', 'your (share|responsibility)', 'amount you owe']
      : ['amount due', 'balance due', 'patient balance', 'please pay', 'you owe', 'total due']);
    const due = grabText(text, ['due date', 'please pay by', 'pay by']);
    const label = kind === 'eob' ? 'your EOB' : 'your bill';
    if (billed !== undefined) { f.billed = String(billed); facts.push({ attr: `${kind}.billed`, value: billed, unit: 'USD', source: src(label) }); }
    if (paid !== undefined) { f.insurance_paid = String(paid); facts.push({ attr: `${kind}.insurance_paid`, value: paid, unit: 'USD', source: src(label) }); }
    if (owe !== undefined) { f.patient_owes = String(owe); facts.push({ attr: `${kind}.patient_owes`, value: owe, unit: 'USD', source: src(label) }); }
    if (due) { const d = parseDate(due, now); if (d) { f.due = d; facts.push({ attr: `${kind}.due`, value: d, source: src(label) }); } }
    if (/out[- ]of[- ]network|non[- ]participating/i.test(text)) { f.network = 'out'; facts.push({ attr: `${kind}.network`, value: 'out', source: src(label) }); }
    if (/\bin[- ]network|participating provider/i.test(text)) { f.network = f.network ?? 'in'; }
    if (/emergency|\bER\b|emergency department/i.test(text)) { f.emergency = 'yes'; facts.push({ attr: `${kind}.emergency`, value: true, source: src(label) }); }
    if (kind === 'bill' && /(insurance (payment|adjustment|paid)|plan paid|contractual adjustment)/i.test(text)) facts.push({ attr: 'bill.insurance_applied', value: true, source: src(label) });
  }

  if (kind === 'denial') {
    const codes = [...text.matchAll(/\b(?:CARC|reason code|code)?\s*(?:CO|PR|OA)?-?\s?(\d{1,3})\b(?=[^\n]{0,80}(?:denied|reason|authori|necess|network|eligib|duplicate|missing))/gi)]
      .map(m => m[1]).filter(c => CARC[c]);
    const reasonLine = grabText(text, ['reason', 'because', 'denial reason']) ?? '';
    let hyp = codes.map(c => CARC[c].hyp)[0];
    if (!hyp) {
      if (/prior auth|authori[sz]ation/i.test(text)) hyp = 'missing_prior_auth';
      else if (/medical(ly)? necess/i.test(text)) hyp = 'not_medically_necessary';
      else if (/out[- ]of[- ]network|not (a )?(network|participating)/i.test(text)) hyp = 'out_of_network';
      else if (/eligib|coverage (was )?not (active|in effect)|terminated/i.test(text)) hyp = 'eligibility';
      else if (/missing information|incorrect code|coding|duplicate/i.test(text)) hyp = 'coding_or_clerical';
    }
    const dated = grabText(text, ['date of (this )?(letter|notice|determination)', 'date', 'notice date']);
    const dd = dated ? parseDate(dated, now) : undefined;
    f.denial_date = dd ?? now;
    if (codes[0]) f.reason_code = codes[0];
    if (reasonLine) f.reason = reasonLine;
    if (hyp) f.reason_category = hyp;
    const service = grabText(text, ['service', 'for', 'procedure', 'medication']);
    if (service) f.service = service;
    facts.push({ attr: 'denial.category', value: hyp ?? 'unknown', source: src('your denial letter') });
    facts.push({ attr: 'denial.date', value: f.denial_date, source: src('your denial letter') });
  }

  if (kind === 'rx_label') {
    const drug = /\b([A-Z][A-Za-z-]+(?:\s[A-Z][A-Za-z-]+)?)\s+(\d+(?:\.\d+)?\s?(?:mg|mcg))/.exec(text);
    const refills = /refills?(?:\s*(?:left|remaining))?\s*[:#]?\s*(\d+|none|no)/i.exec(text);
    const filled = grabText(text, ['date filled', 'filled', 'fill date']);
    const prescriber = /\b(?:dr\.?|prescriber[:\s]+)\s*([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)/.exec(text);
    if (drug) { f.drug = drug[1]; f.strength = drug[2]; facts.push({ attr: 'med.active', value: drug[1].toLowerCase(), source: src('your pill bottle') }); }
    if (refills) { const n = /none|no/i.test(refills[1]) ? 0 : Number(refills[1]); f.refills = String(n); facts.push({ attr: 'rx.refills', value: n, source: src('your pill bottle') }); }
    if (filled) f.filled = filled;
    if (prescriber) f.prescriber = prescriber[1];
    const pharm = grabText(text, ['pharmacy']) ?? /\b(CVS|Walgreens|Rite Aid|Walmart)\b/i.exec(text)?.[1];
    if (pharm) f.pharmacy = pharm;
  }

  if (kind === 'insurance_card') {
    const plan = /\b(HMO|PPO|EPO|POS|Medicare Advantage|Medicare|Medicaid)\b/i.exec(text)?.[1];
    const insurer = /\b(Aetna|Cigna|UnitedHealthcare|Humana|Anthem|Blue Cross|BCBS|Kaiser|Medicare|Medicaid)\b/i.exec(text)?.[1];
    if (plan) { f.plan_type = plan; facts.push({ attr: 'coverage.plan_type', value: plan.toUpperCase(), source: src('your insurance card') }); }
    if (insurer) { f.insurer = insurer; facts.push({ attr: 'coverage.insurer', value: insurer, source: src('your insurance card') }); }
    const member = grabText(text, ['member id', 'id']);
    if (member) f.member_id = member.replace(/\s.*/, '');
  }

  const labels: Record<DocKind, string> = {
    bill: 'Bill', eob: 'Explanation of Benefits', denial: 'Denial letter', rx_label: 'Prescription label',
    insurance_card: 'Insurance card', discharge: 'Discharge instructions', other: 'Document',
  };
  return { kind, fields: f, facts, label: `${labels[kind]}${f.provider ? ` — ${f.provider}` : f.drug ? ` — ${f.drug}` : ''}` };
}
