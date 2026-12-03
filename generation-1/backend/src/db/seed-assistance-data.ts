import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY!);

async function seedAssistancePrograms() {
  console.log('Seeding assistance programs...');

  // Clear existing data to avoid duplicates
  await supabase.from('assistance_programs').delete().neq('id', '00000000-0000-0000-0000-000000000000');

  const programs = [
    {
      name: 'Medicare Extra Help (Low-Income Subsidy)',
      program_type: 'federal',
      description: 'Helps Medicare beneficiaries with limited income and resources pay for prescription drugs. Covers premiums, deductibles, and copays for Part D.',
      eligibility_criteria: 'Income below $22,590 (individual) or $30,660 (couple). Resources below $17,220 (individual) or $34,360 (couple).',
      covers: ['prescription_drugs', 'copayments', 'deductibles'],
      application_url: 'Apply online at ssa.gov/medicare/part-d-extra-help, call Social Security at 1-800-772-1213, or visit your local Social Security office.',
      phone: '1-800-772-1213',
      is_active: true,
      coverage_area: 'national',
    },
    {
      name: 'Medicaid',
      program_type: 'federal_state',
      description: 'Government health insurance for people with limited income. Covers hospital visits, doctor visits, prescriptions, and more.',
      eligibility_criteria: 'Income-based, varies by state. Generally up to 138% FPL in expansion states. Maryland covers adults up to $20,783/year.',
      covers: ['hospital_care', 'doctor_visits', 'medications', 'lab_work'],
      application_url: 'Apply at healthcare.gov, your state Medicaid office, or call 1-800-318-2596.',
      phone: '1-800-318-2596',
      is_active: true,
      coverage_area: 'national',
      income_limit_pct_fpl: 138,
    },
    {
      name: 'HRSA Health Centers (Community Health Centers)',
      program_type: 'federal',
      description: 'Federally funded health centers providing care on a sliding fee scale based on ability to pay. You cannot be turned away for inability to pay.',
      eligibility_criteria: 'Open to everyone. Fees based on income — if below federal poverty level, care may be free. No insurance required.',
      covers: ['doctor_visits', 'medications', 'lab_work'],
      application_url: 'Find a center at findahealthcenter.hrsa.gov or call 1-877-464-4772.',
      phone: '1-877-464-4772',
      is_active: true,
      coverage_area: 'national',
    },
    {
      name: 'Hill-Burton Free Care Program',
      program_type: 'federal',
      description: 'Certain hospitals that received Hill-Burton funds must provide free or reduced-cost care to people who cannot afford to pay.',
      eligibility_criteria: 'Income at or below federal poverty guidelines (varies by facility). Must apply at the facility.',
      covers: ['hospital_care', 'doctor_visits'],
      application_url: 'Call the Hill-Burton Hotline at 1-800-638-0742.',
      phone: '1-800-638-0742',
      is_active: true,
      coverage_area: 'national',
    },
    {
      name: 'Pfizer RxPathways',
      program_type: 'pharma_assistance',
      description: 'Pfizer patient assistance program providing eligible patients with Pfizer medications at no cost, including cardiovascular drugs like lisinopril and amlodipine.',
      eligibility_criteria: 'No insurance or underinsured. Income at or below 400% FPL (~$58,320/year individual).',
      covers: ['medications'],
      application_url: 'Call 1-844-989-7284 or visit pfizerrxpathways.com. Doctor must submit application.',
      phone: '1-844-989-7284',
      is_active: true,
      coverage_area: 'national',
      income_limit_pct_fpl: 400,
    },
    {
      name: 'Novartis Patient Assistance Foundation (Entresto)',
      program_type: 'pharma_assistance',
      description: 'Provides Entresto (sacubitril/valsartan) at no cost. Entresto is a key heart failure medication that reduces hospitalization and death.',
      eligibility_criteria: 'No insurance coverage for Entresto. Household income below $100,000/year.',
      covers: ['medications'],
      application_url: 'Call 1-800-277-2254 or visit pap.novartis.com. Prescriber must submit application.',
      phone: '1-800-277-2254',
      is_active: true,
      coverage_area: 'national',
    },
    {
      name: 'AstraZeneca AZ&Me Prescription Savings (Farxiga)',
      program_type: 'pharma_assistance',
      description: 'Provides Farxiga (dapagliflozin) at no cost. Used for heart failure with reduced ejection fraction.',
      eligibility_criteria: 'No prescription insurance. Income at or below 400% FPL.',
      covers: ['medications'],
      application_url: 'Call 1-800-292-6363 or visit azandmeapp.com.',
      phone: '1-800-292-6363',
      is_active: true,
      coverage_area: 'national',
      income_limit_pct_fpl: 400,
    },
    {
      name: 'Merck Helps (Cardiovascular Medications)',
      program_type: 'pharma_assistance',
      description: 'Merck patient assistance program providing cardiovascular medications at no cost.',
      eligibility_criteria: 'No insurance or Medicare Part D coverage gap. Income at or below 400% FPL.',
      covers: ['medications'],
      application_url: 'Call 1-800-727-5400 or visit merckhelps.com.',
      phone: '1-800-727-5400',
      is_active: true,
      coverage_area: 'national',
      income_limit_pct_fpl: 400,
    },
    {
      name: 'GoodRx',
      program_type: 'discount',
      description: 'Free prescription discount card accepted at most pharmacies. Shows prices at nearby pharmacies to find the cheapest option.',
      eligibility_criteria: 'Anyone — no income requirements, no signup fee, no insurance needed.',
      covers: ['medications'],
      application_url: 'Visit goodrx.com or download the app. Show the coupon at the pharmacy.',
      phone: null,
      is_active: true,
      coverage_area: 'national',
    },
    {
      name: 'NeedyMeds',
      program_type: 'directory',
      description: 'Database of patient assistance programs, discount drug cards, and free/low-cost clinics.',
      eligibility_criteria: 'Anyone can search. Each listed program has its own eligibility.',
      covers: ['medications', 'doctor_visits'],
      application_url: 'Search at needymeds.org or call 1-800-503-6897.',
      phone: '1-800-503-6897',
      is_active: true,
      coverage_area: 'national',
    },
    {
      name: '340B Drug Pricing Program',
      program_type: 'federal',
      description: 'Requires drug manufacturers to provide outpatient drugs at reduced prices to eligible health care organizations.',
      eligibility_criteria: 'Must receive care at a 340B covered entity (community health centers, public hospitals, safety-net hospitals).',
      covers: ['medications'],
      application_url: 'Ask your health center or hospital if they participate. Find entities at 340bopais.hrsa.gov.',
      phone: null,
      is_active: true,
      coverage_area: 'national',
    },
    {
      name: 'Maryland Health Connection',
      program_type: 'state',
      description: 'Maryland health insurance marketplace. Offers subsidized plans and connects residents to Medicaid.',
      eligibility_criteria: 'Maryland residents. Subsidies available for income up to 400% FPL.',
      covers: ['insurance_enrollment', 'doctor_visits', 'medications', 'hospital_care'],
      application_url: 'Visit marylandhealthconnection.gov or call 1-855-642-8572.',
      phone: '1-855-642-8572',
      state: 'MD',
      is_active: true,
      coverage_area: 'national',
      income_limit_pct_fpl: 400,
    },
    {
      name: 'Johns Hopkins Community Health Partnership (J-CHiP)',
      program_type: 'community',
      description: 'Community health workers help East Baltimore residents navigate the health system and manage chronic conditions.',
      eligibility_criteria: 'East Baltimore residents, particularly those with chronic conditions.',
      covers: ['doctor_visits'],
      application_url: 'Call Johns Hopkins Community Health at 410-614-4853.',
      phone: '410-614-4853',
      state: 'MD',
      is_active: true,
      coverage_area: 'national',
    },
  ];

  const { error, data } = await supabase.from('assistance_programs').insert(programs).select('id');
  if (error) {
    console.error('Error seeding assistance programs:', error.message);
  } else {
    console.log(`Seeded ${data?.length || 0} assistance programs`);
  }
}

async function seedSlidingScaleProviders() {
  console.log('Seeding sliding-scale providers...');

  // Match actual providers table schema: id, npi_number, name, specialty, subspecialty,
  // practice_name, address, city, state, zip, phone, website, accepts_new_patients,
  // accepts_medicaid, accepts_medicare, sliding_scale, insurance_accepted, languages,
  // hospital_affiliations, latitude, longitude, rating_*, created_at, updated_at
  const providers = [
    {
      name: 'Baltimore Medical System - Belair-Edison',
      specialty: 'primary_care',
      practice_name: 'Baltimore Medical System',
      address: '3120 Erdman Ave',
      city: 'Baltimore',
      state: 'MD',
      zip: '21213',
      phone: '410-558-4700',
      accepts_new_patients: true,
      sliding_scale: true,
      accepts_medicaid: true,
      accepts_medicare: true,
      languages: ['English', 'Spanish'],
    },
    {
      name: 'Chase Brexton Health Care',
      specialty: 'primary_care',
      practice_name: 'Chase Brexton Health Care',
      address: '1111 N Charles St',
      city: 'Baltimore',
      state: 'MD',
      zip: '21201',
      phone: '410-837-2050',
      accepts_new_patients: true,
      sliding_scale: true,
      accepts_medicaid: true,
      accepts_medicare: true,
      languages: ['English', 'Spanish', 'French'],
    },
    {
      name: 'Total Health Care - Rosemont',
      specialty: 'primary_care',
      practice_name: 'Total Health Care',
      address: '2620 W Franklin St',
      city: 'Baltimore',
      state: 'MD',
      zip: '21223',
      phone: '410-383-8300',
      accepts_new_patients: true,
      sliding_scale: true,
      accepts_medicaid: true,
      accepts_medicare: true,
      languages: ['English'],
    },
    {
      name: 'Park West Health System',
      specialty: 'primary_care',
      practice_name: 'Park West Health System',
      address: '3319 W Belvedere Ave',
      city: 'Baltimore',
      state: 'MD',
      zip: '21215',
      phone: '410-542-3028',
      accepts_new_patients: true,
      sliding_scale: true,
      accepts_medicaid: true,
      accepts_medicare: true,
      languages: ['English'],
    },
    {
      name: 'HealthCare Access Maryland',
      specialty: 'care_navigation',
      practice_name: 'HealthCare Access Maryland',
      address: '201 E Baltimore St, Suite 900',
      city: 'Baltimore',
      state: 'MD',
      zip: '21202',
      phone: '410-649-0500',
      accepts_new_patients: true,
      sliding_scale: false,
      accepts_medicaid: true,
      accepts_medicare: true,
      languages: ['English', 'Spanish', 'Arabic', 'French', 'Korean'],
    },
  ];

  const { error, data } = await supabase.from('providers').insert(providers).select('id');
  if (error) {
    console.error('Error seeding providers:', error.message);
  } else {
    console.log(`Seeded ${data?.length || 0} sliding-scale providers`);
  }
}

async function seed() {
  await seedAssistancePrograms();
  await seedSlidingScaleProviders();
  console.log('Done.');
}

seed().catch(console.error);
