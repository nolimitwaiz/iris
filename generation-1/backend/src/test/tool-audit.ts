/**
 * Executes every registered tool directly, bypassing the LLM.
 * Tells us which ones actually work versus which merely exist.
 */
import 'dotenv/config';
import { toolRegistry } from '../tools/index.js';
import { providerToolRegistry } from '../tools/provider-tools.js';

const PROBE_NAME = process.env.PROBE_NAME || 'ZZ Probe';
const PATIENT = process.env.PROBE_PATIENT || '51861314-2eff-49d0-9955-07772f01fcf3';

const ARGS: Record<string, any> = {
  assess_nyha_class: { patient_id: PATIENT, symptoms: ['dyspnea on exertion'], activity_level: 'one flight of stairs' },
  check_weight_trend: { patient_id: PATIENT },
  check_med_interactions: { patient_id: PATIENT, medications: ['lisinopril', 'metoprolol'] },
  log_daily_checkin: { patient_id: PATIENT, weight_lbs: 184, mood: 'good', medications_taken: true },
  escalate_to_provider: { patient_id: PATIENT, reason: '[tool-audit] synthetic probe', urgency: 'routine', recommended_action: 'ignore — audit artifact' },
  find_providers: { patient_id: PATIENT, specialty: 'cardiology', location: 'Baltimore, MD' },
  get_provider_details: { patient_id: PATIENT, provider_name: 'Johns Hopkins Hospital' },
  check_provider_availability: { patient_id: PATIENT, provider_name: 'Johns Hopkins Hospital' },
  prepare_booking: { patient_id: PATIENT, provider_name: 'Johns Hopkins Hospital', reason: 'follow-up' },
  check_insurance_coverage: { patient_id: PATIENT, service: 'echocardiogram' },
  find_affordable_care: { patient_id: PATIENT, needs: ['medication'] },
  web_search: { patient_id: PATIENT, query: 'heart failure sodium limit' },
  recall_patient_history: { patient_id: PATIENT, query: 'weight' },
  save_important_note: { patient_id: PATIENT, content: '[tool-audit] synthetic probe note', memory_type: 'preference', clinical_significance: 'low', tags: ['audit'] },
  get_dietary_guidance: { patient_id: PATIENT, topic: 'sodium' },
  get_exercise_guidance: { patient_id: PATIENT, activity: 'walking' },
  manage_patient_goals: { patient_id: PATIENT, action: 'list_active' },
  relay_to_provider: { patient_id: PATIENT, message: '[tool-audit] synthetic probe' },
  manage_appointment: { patient_id: PATIENT, action: 'check_upcoming' },
  get_health_metrics: { patient_id: PATIENT },
  generate_intelligence_pack: { patient_id: PATIENT, patient_name: PROBE_NAME },
  // provider side
  get_patient_list: {},
  get_patient_summary: { patient_name: PROBE_NAME },
  get_attention_needed: {},
  send_patient_instruction: { patient_name: PROBE_NAME, instruction: '[tool-audit] synthetic probe' },
  schedule_patient_appointment: { patient_name: PROBE_NAME, appointment_type: 'follow_up', timeframe: 'next week' },
  generate_clinical_report: { patient_name: PROBE_NAME, report_type: 'summary_report' },
  get_daily_digest: {},
  toggle_post_discharge: { patient_name: PROBE_NAME, activate: false },
};

// Tools with side effects — reported but not executed, so the audit stays read-only.
const WRITES = new Set(['escalate_to_provider', 'relay_to_provider', 'send_patient_instruction',
                        'schedule_patient_appointment', 'log_daily_checkin', 'save_important_note',
                        'toggle_post_discharge', 'prepare_booking']);

const DRY = process.env.DRY !== '0';

async function run(name: string, fn: (a: any) => Promise<any>, side: string) {
  if (DRY && WRITES.has(name)) return { name, side, ms: 0, verdict: 'SKIPPED (writes)' };
  const t0 = Date.now();
  try {
    const r = await Promise.race([
      fn({ ...(ARGS[name] ?? { patient_id: PATIENT }) }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout 45s')), 45_000)),
    ]) as any;
    const ms = Date.now() - t0;
    const hasData = r?.data && Object.keys(r.data).length > 0;
    const size = r?.data ? JSON.stringify(r.data).length : 0;
    return {
      name, side, ms,
      verdict: r?.success === false ? `FAIL: ${String(r?.error ?? r?.data?.error ?? '').slice(0, 60)}`
             : !hasData ? 'EMPTY (no data returned)'
             : `ok (${size}b)`,
    };
  } catch (e: any) {
    return { name, side, ms: Date.now() - t0, verdict: `THREW: ${e.message.slice(0, 70)}` };
  }
}

/*
 * Some tools only make sense after another one has run — get_provider_details takes a
 * provider_id that only exists once find_providers has cached results. Auditing them in
 * isolation reported "Provider not found" and looked like a bug for two rounds; it was the
 * harness feeding a name where the schema asks for an id.
 */
const found = await toolRegistry.get('find_providers')!
  .execute({ patient_id: PATIENT, specialty: 'cardiology', location: 'Baltimore, MD' })
  .catch(() => null) as any;
const providerId = found?.data?.providers?.[0]?.id ?? found?.data?.results?.[0]?.id;
if (providerId) {
  ARGS.get_provider_details = { patient_id: PATIENT, provider_id: providerId };
  ARGS.check_provider_availability = { patient_id: PATIENT, provider_id: providerId, urgency: 'routine' };
  ARGS.prepare_booking = { patient_id: PATIENT, provider_id: providerId, reason: 'follow-up' };
  console.log(`chained provider_id: ${providerId}`);
} else {
  console.log('WARNING: find_providers returned no usable id — dependent tools will fail');
}

const rows: any[] = [];
for (const [name, t] of toolRegistry) rows.push(await run(name, t.execute, 'patient'));
for (const [name, t] of providerToolRegistry) {
  if (rows.some(r => r.name === name)) continue;
  rows.push(await run(name, t.execute, 'provider'));
}

const pad = (s: string, n: number) => s.padEnd(n);
console.log(`\n${pad('TOOL', 32)}${pad('SIDE', 10)}${pad('MS', 8)}VERDICT`);
console.log('─'.repeat(100));
for (const r of rows) console.log(`${pad(r.name, 32)}${pad(r.side, 10)}${pad(String(r.ms), 8)}${r.verdict}`);

const bad = rows.filter(r => /FAIL|THREW|EMPTY/.test(r.verdict));
console.log(`\n${rows.length} tools · ${bad.length} problems · ${rows.filter(r => r.verdict.startsWith('SKIPPED')).length} skipped`);
if (bad.length) { console.log('\nPROBLEMS:'); bad.forEach(r => console.log(`  ${r.name} — ${r.verdict}`)); }
