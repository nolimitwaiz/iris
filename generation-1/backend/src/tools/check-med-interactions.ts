import type { ToolResult } from '../agent/types.js';
import { db } from '../db/supabase.js';

// Hardcoded HF-relevant medication interaction table
const INTERACTIONS: Record<string, Array<{ drug: string; severity: string; explanation: string }>> = {
  lisinopril: [
    { drug: 'potassium supplements', severity: 'high', explanation: 'ACE inhibitors increase potassium retention. Combined use risks dangerous hyperkalemia.' },
    { drug: 'spironolactone', severity: 'moderate', explanation: 'Both raise potassium levels. Monitor potassium closely.' },
    { drug: 'nsaids', severity: 'high', explanation: 'NSAIDs reduce the effectiveness of ACE inhibitors and can worsen kidney function and fluid retention.' },
    { drug: 'ibuprofen', severity: 'high', explanation: 'Ibuprofen is an NSAID — reduces ACE inhibitor effectiveness and risks kidney damage.' },
  ],
  metoprolol: [
    { drug: 'verapamil', severity: 'high', explanation: 'Both slow heart rate. Combined use can cause dangerous bradycardia or heart block.' },
    { drug: 'diltiazem', severity: 'high', explanation: 'Calcium channel blocker + beta blocker can cause severe bradycardia.' },
    { drug: 'clonidine', severity: 'moderate', explanation: 'Abrupt discontinuation of clonidine while on beta-blocker can cause rebound hypertension.' },
  ],
  furosemide: [
    { drug: 'digoxin', severity: 'moderate', explanation: 'Furosemide-induced hypokalemia increases digoxin toxicity risk.' },
    { drug: 'lithium', severity: 'high', explanation: 'Diuretics reduce lithium excretion, risking lithium toxicity.' },
    { drug: 'nsaids', severity: 'moderate', explanation: 'NSAIDs can reduce diuretic effectiveness and worsen fluid retention.' },
    { drug: 'aminoglycosides', severity: 'high', explanation: 'Both are ototoxic — combined use increases risk of hearing loss.' },
  ],
  carvedilol: [
    { drug: 'verapamil', severity: 'high', explanation: 'Both slow heart rate. Risk of severe bradycardia.' },
    { drug: 'insulin', severity: 'moderate', explanation: 'Beta-blockers can mask hypoglycemia symptoms and prolong hypoglycemic episodes.' },
  ],
  spironolactone: [
    { drug: 'potassium supplements', severity: 'high', explanation: 'Spironolactone retains potassium. Supplementation risks hyperkalemia.' },
    { drug: 'lisinopril', severity: 'moderate', explanation: 'Both increase potassium. Monitor levels closely.' },
    { drug: 'nsaids', severity: 'moderate', explanation: 'NSAIDs reduce diuretic effect and can worsen kidney function.' },
  ],
  digoxin: [
    { drug: 'amiodarone', severity: 'high', explanation: 'Amiodarone increases digoxin levels — dose reduction usually needed.' },
    { drug: 'verapamil', severity: 'high', explanation: 'Verapamil increases digoxin levels and both slow AV conduction.' },
  ],
};

// Brand → generic mapping
const BRAND_TO_GENERIC: Record<string, string> = {
  advil: 'ibuprofen', motrin: 'ibuprofen', aleve: 'naproxen',
  tylenol: 'acetaminophen', excedrin: 'acetaminophen',
  lasix: 'furosemide', bumex: 'bumetanide',
  lopressor: 'metoprolol', toprol: 'metoprolol',
  coreg: 'carvedilol', zestril: 'lisinopril', prinivil: 'lisinopril',
  aldactone: 'spironolactone', lanoxin: 'digoxin',
};

// Universal HF warnings — always applies regardless of patient meds
const HF_UNIVERSAL_WARNINGS: Record<string, { severity: string; warning: string }> = {
  ibuprofen: { severity: 'high', warning: 'Ibuprofen (Advil/Motrin) is dangerous for heart failure patients. It causes fluid retention, raises blood pressure, reduces kidney function, and can counteract your heart medications. Use Tylenol (acetaminophen) instead for pain.' },
  naproxen: { severity: 'high', warning: 'Naproxen (Aleve) is an NSAID and dangerous for heart failure patients. It causes fluid retention and can worsen heart failure. Use Tylenol (acetaminophen) instead.' },
  nsaids: { severity: 'high', warning: 'NSAIDs are dangerous for heart failure patients. They cause fluid retention, raise blood pressure, and reduce kidney function. Always use Tylenol (acetaminophen) for pain instead.' },
};

export async function checkMedInteractions(args: { patient_id: string; new_medication?: string }): Promise<ToolResult> {
  const patient = await db.getOrCreatePatient(args.patient_id);
  const currentMeds = (patient.medications || []).map((m: string) => m.toLowerCase());
  const rawNewMed = args.new_medication?.toLowerCase() || '';
  // Resolve brand names
  const newMed = BRAND_TO_GENERIC[rawNewMed] || rawNewMed;

  const flagged: Array<{ drug1: string; drug2: string; severity: string; explanation: string }> = [];

  // Check interactions between current meds
  for (const med of currentMeds) {
    const interactions = INTERACTIONS[med];
    if (!interactions) continue;
    for (const interaction of interactions) {
      if (currentMeds.includes(interaction.drug) || (newMed && interaction.drug.includes(newMed))) {
        flagged.push({ drug1: med, drug2: interaction.drug, severity: interaction.severity, explanation: interaction.explanation });
      }
    }
  }

  // Check new medication against current
  if (newMed && INTERACTIONS[newMed]) {
    for (const interaction of INTERACTIONS[newMed]) {
      if (currentMeds.includes(interaction.drug)) {
        flagged.push({ drug1: newMed, drug2: interaction.drug, severity: interaction.severity, explanation: interaction.explanation });
      }
    }
  }

  const alerts: ToolResult['alerts'] = flagged
    .filter(f => f.severity === 'high')
    .map(f => ({ severity: 'red' as const, code: 'MED_INTERACTION', reason: `${f.drug1} + ${f.drug2}: ${f.explanation}` }));

  // Universal HF warning — even if no patient meds on file
  const universalWarning = HF_UNIVERSAL_WARNINGS[newMed] || HF_UNIVERSAL_WARNINGS[rawNewMed];
  if (universalWarning && flagged.length === 0) {
    flagged.push({ drug1: newMed, drug2: 'heart failure', severity: universalWarning.severity, explanation: universalWarning.warning });
    if (universalWarning.severity === 'high') {
      alerts.push({ severity: 'red' as const, code: 'HF_CONTRAINDICATION', reason: universalWarning.warning });
    }
  }

  return {
    success: true,
    data: {
      current_medications: patient.medications || [],
      new_medication: args.new_medication || null,
      interactions: flagged,
      has_critical_interactions: flagged.some(f => f.severity === 'high'),
      universal_warning: universalWarning?.warning || null,
    },
    alerts,
  };
}
