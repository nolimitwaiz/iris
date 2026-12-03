import type { ToolResult } from '../agent/types.js';
import { db } from '../db/supabase.js';

const NYHA_EXERCISE: Record<number, { level: string; guidance: string; activities: string[]; cautions: string[] }> = {
  1: {
    level: 'Moderate',
    guidance: 'You can do moderate aerobic exercise 30 minutes/day, 5 days/week. Most recreational activities are safe.',
    activities: ['Walking', 'Cycling', 'Swimming', 'Light jogging', 'Light weight training'],
    cautions: ['Stay below 60-80% max heart rate', 'Always warm up and cool down'],
  },
  2: {
    level: 'Light to moderate',
    guidance: 'Walk 20-30 minutes, taking rest breaks as needed. Avoid heavy lifting over 20 lbs.',
    activities: ['Walking', 'Swimming', 'Cycling (flat terrain)', 'Gentle yoga', 'Tai chi'],
    cautions: ['Monitor for unusual fatigue', 'Rest between activities', 'Consider cardiac rehab'],
  },
  3: {
    level: 'Very light',
    guidance: 'Short walks (5-10 minutes), gentle stretching, and chair exercises. Stop if symptoms worsen.',
    activities: ['Short walks', 'Chair exercises', 'Gentle stretching', 'Range-of-motion exercises'],
    cautions: ['Stop if symptoms worsen', 'Avoid extreme temperatures', 'Supervised PT recommended'],
  },
  4: {
    level: 'Minimal — supervised only',
    guidance: 'Gentle range-of-motion exercises in bed or chair. Any exercise must be approved by your care team.',
    activities: ['Ankle pumps', 'Arm circles', 'Deep breathing exercises', 'Seated stretching'],
    cautions: ['Supervised physical therapy only', 'Focus on basic mobility', 'All exercise needs provider approval'],
  },
};

export async function getExerciseGuidance(args: { patient_id: string; nyha_class?: number; current_activity?: string; specific_question?: string }): Promise<ToolResult> {
  const patient = await db.getOrCreatePatient(args.patient_id);
  const nyha = args.nyha_class || patient.nyha_class || 2;
  const exercise = NYHA_EXERCISE[nyha] || NYHA_EXERCISE[2];

  return {
    success: true,
    data: {
      nyha_class: nyha,
      exercise_level: exercise.level,
      guidance: exercise.guidance,
      recommended_activities: exercise.activities,
      cautions: exercise.cautions,
      safety_rules: [
        'Stop if chest pain, severe shortness of breath, dizziness, or lightheadedness',
        'Warm up 5 minutes, cool down 5 minutes',
        'Stay hydrated within fluid restriction',
        'Exercise during cooler parts of the day',
        'You should be able to carry on a conversation during exercise',
      ],
    },
  };
}
