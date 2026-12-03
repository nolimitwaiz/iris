import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import { toolRegistry } from '../tools/index.js';
import { providerToolRegistry } from '../tools/provider-tools.js';

async function main() {
  const sb = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY!);
  const { data, error } = await sb.from('conversations').select('tool_name').not('tool_name', 'is', null);
  if (error) { console.log('ERR', error.message); return; }

  const counts: Record<string, number> = {};
  for (const r of data || []) counts[(r as any).tool_name] = (counts[(r as any).tool_name] || 0) + 1;

  const registered = new Set([...toolRegistry.keys(), ...providerToolRegistry.keys()]);
  const used = Object.entries(counts).sort((a, b) => b[1] - a[1]);

  console.log(`${(data || []).length} recorded invocations across ${used.length} distinct tools`);
  console.log(`${registered.size} tools registered\n`);
  console.log('USED:');
  for (const [n, c] of used) console.log(`  ${String(c).padStart(5)}  ${n}`);

  const never = [...registered].filter(t => !counts[t]).sort();
  console.log(`\nNEVER CALLED (${never.length}):`);
  for (const n of never) console.log(`         ${n}`);
}
main();
