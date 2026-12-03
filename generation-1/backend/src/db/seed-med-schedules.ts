import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY!);
const JOHN = 'aa80e19c-d474-45f7-9e2f-5b510285df84';

async function seed() {
  console.log('Seeding medication schedules...');

  // Clear existing
  await supabase.from('medication_schedules').delete().eq('patient_id', JOHN);

  const schedules = [
    {
      patient_id: JOHN,
      medication_name: 'Furosemide',
      dosage: '20mg',
      frequency: 'once_daily',
      times_of_day: ['08:00'],
      take_with_food: false,
      special_instructions: 'Take in the morning — this is your water pill and will make you urinate more',
      refill_day_supply: 30,
      last_refill_date: new Date(Date.now() - 25 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    },
    {
      patient_id: JOHN,
      medication_name: 'Lisinopril',
      dosage: '10mg',
      frequency: 'once_daily',
      times_of_day: ['08:00'],
      take_with_food: false,
      special_instructions: 'Take at the same time each day',
      refill_day_supply: 30,
      last_refill_date: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    },
    {
      patient_id: JOHN,
      medication_name: 'Metoprolol',
      dosage: '25mg',
      frequency: 'twice_daily',
      times_of_day: ['08:00', '20:00'],
      take_with_food: true,
      special_instructions: 'Take with food. Do not stop suddenly',
      refill_day_supply: 30,
      last_refill_date: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    },
  ];

  const { error, data } = await supabase.from('medication_schedules').insert(schedules).select('id');
  if (error) {
    console.error('Error:', error.message);
  } else {
    console.log(`Seeded ${data?.length || 0} medication schedules for John`);
  }

  console.log('Done.');
}

seed().catch(console.error);
