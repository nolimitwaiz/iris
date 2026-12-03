import type { ToolResult } from '../agent/types.js';
import { db } from '../db/supabase.js';

const GUIDANCE: Record<string, string> = {
  sodium: 'Limit sodium to less than 1500mg/day. Avoid canned soups, processed meats, frozen dinners, fast food, soy sauce. Read labels — over 600mg/serving is high. Use herbs and spices instead of salt.',
  fluid_intake: 'Limit total fluids to 1.5-2 liters/day (all liquids count — water, coffee, soup, ice cream). Track with a marked bottle. Manage thirst with ice chips or frozen grapes.',
  heart_healthy_diet: 'Focus on fruits, vegetables (8-10 servings/day), whole grains, lean proteins (fish, chicken, beans), low-fat dairy. Eat fish 2x/week for omega-3s. Limit saturated fat and added sugars.',
  potassium: 'Monitor potassium if on ACE inhibitors or ARBs (can raise levels). Limit high-potassium foods (bananas, oranges, potatoes, spinach) if on spironolactone. Follow lab results.',
  weight_management: 'Daily weight changes usually reflect fluid, not fat. 2+ lbs overnight = fluid retention. For actual weight loss: nutrient-dense foods, portion control, small frequent meals, 1-2 lbs/week max.',
  meal_planning: 'Plan meals around fresh ingredients. Batch cook low-sodium meals on weekends. Keep healthy snacks ready (unsalted nuts, fresh fruit, vegetables with hummus). Prep lunches to avoid fast food.',
  restaurant_tips: 'Ask for no added salt, dressings on the side. Choose grilled over fried. Skip the bread basket. Share entrees (restaurant portions are large). Ask how food is prepared.',
  reading_labels: 'Check "Sodium" on nutrition facts — aim for <600mg per serving. Watch for hidden sodium: MSG, sodium nitrate, sodium bicarbonate. "Low sodium" means <140mg/serving.',
  general: 'Heart failure diet: low sodium (<1500mg/day), controlled fluids (1.5-2L/day), rich in fruits/vegetables/whole grains/lean protein. Monitor potassium based on medications. Weight changes often = fluid changes.',
};

export async function getDietaryGuidance(args: { patient_id: string; topic?: string; specific_question?: string }): Promise<ToolResult> {
  const topic = args.topic || 'general';
  const patient = await db.getOrCreatePatient(args.patient_id);
  const meds = (patient.medications || []).join(', ').toLowerCase();

  let guidance = GUIDANCE[topic] || GUIDANCE.general;

  // Personalize based on medications
  const notes: string[] = [];
  if (meds.includes('spironolactone')) notes.push('You are on spironolactone — limit high-potassium foods (bananas, oranges, potatoes).');
  if (meds.includes('lisinopril') || meds.includes('enalapril')) notes.push('Your ACE inhibitor can raise potassium levels — monitor intake and follow lab results.');
  if (meds.includes('furosemide') || meds.includes('bumetanide')) notes.push('Your diuretic may lower potassium — your provider may want you to eat potassium-rich foods or take supplements.');

  return {
    success: true,
    data: {
      topic,
      guidance,
      personalized_notes: notes,
      patient_medications: patient.medications || [],
    },
  };
}
