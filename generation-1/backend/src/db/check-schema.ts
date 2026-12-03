import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const sb = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY!);

async function check() {
  // Check providers columns
  const { data: p, error: pe } = await sb.from('providers').select('*').limit(1);
  if (pe) console.log('providers ERROR:', pe.message);
  else console.log('providers COLUMNS:', p.length > 0 ? Object.keys(p[0]).join(', ') : 'table exists but empty');

  // Insert a full test row to discover all column names
  const { error: ae } = await sb.from('assistance_programs').insert({
    name: 'SCHEMA_TEST', program_type: 'test', description: 'test',
    eligibility_criteria: 'test', covers: ['test'], application_url: 'test',
    phone: '123', is_active: true, coverage_area: 'national'
  });
  console.log('full insert:', ae ? ae.message : 'SUCCESS');
  // Now select it to see all columns
  const { data: row } = await sb.from('assistance_programs').select('*').eq('name', 'SCHEMA_TEST').single();
  if (row) console.log('assistance_programs COLUMNS:', Object.keys(row).join(', '));
  await sb.from('assistance_programs').delete().eq('name', 'SCHEMA_TEST');
}

check().catch(console.error);
