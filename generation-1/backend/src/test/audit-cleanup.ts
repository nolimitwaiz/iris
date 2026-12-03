import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const PROBE = process.env.PROBE_PATIENT || 'a58de0bc-cfe5-4ae7-9b13-5643845e84b2';
const APPLY = process.env.APPLY === '1';

async function main() {
  const sb = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY!);
  const { data: esc } = await sb.from('escalations').select('id, reason, resolved, created_at')
    .eq('patient_id', PROBE);
  const audit = (esc || []).filter((e: any) => (e.reason || '').includes('[tool-audit]'));

  console.log(`probe patient ${PROBE}`);
  console.log(`escalations total ${esc?.length ?? 0}, audit-created ${audit.length}, unresolved ${audit.filter((e: any) => !e.resolved).length}`);
  for (const e of audit) console.log(`  ${e.resolved ? 'resolved' : 'OPEN    '} ${e.id}  ${(e.reason || '').slice(0, 60)}`);

  if (!APPLY) { console.log('\ndry run — APPLY=1 to resolve the audit-created ones'); return; }

  for (const e of audit.filter((x: any) => !x.resolved)) {
    await sb.from('escalations').update({
      resolved: true,
      resolved_at: new Date().toISOString(),
      resolution_notes: 'Closed automatically: created by the tool audit, not a clinical event.',
    }).eq('id', e.id);
  }
  console.log(`resolved ${audit.filter((x: any) => !x.resolved).length}`);
}
main();
