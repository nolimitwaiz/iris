import type { ToolResult } from '../agent/types.js';
import { db } from '../db/supabase.js';

interface GoalArgs {
  patient_id: string;
  action: 'create' | 'check_progress' | 'update' | 'list_active';
  goal_type?: string;
  target_value?: string;
  target_date?: string;
  current_value?: string;
  notes?: string;
  goal_id?: string;
}

export async function managePatientGoals(args: GoalArgs): Promise<ToolResult> {
  const { patient_id, action } = args;

  if (action === 'list_active') {
    const goals = await db.getActiveGoals(patient_id);
    return { success: true, data: { goals, count: goals.length } };
  }

  if (action === 'create') {
    const description = `${args.goal_type}: ${args.target_value}`;
    const goalId = await db.insertGoal(patient_id, {
      goal_type: args.goal_type || 'custom',
      description,
      target_value: args.target_value,
      target_date: args.target_date || null,
      status: 'active',
    });
    return {
      success: true,
      data: { goal_id: goalId, message: `Goal created: ${description}. I'll help you track your progress.` },
    };
  }

  if (action === 'update' && args.goal_id) {
    await db.updateGoal(args.goal_id, {
      current_value: args.current_value,
      milestones: [{ date: new Date().toISOString(), value: args.current_value, note: args.notes }],
    });
    return { success: true, data: { updated: true, message: 'Progress updated.' } };
  }

  if (action === 'check_progress') {
    const goals = await db.getActiveGoals(patient_id);
    return {
      success: true,
      data: {
        goals: goals.map((g: any) => ({
          type: g.goal_type,
          description: g.description,
          target: g.target_value,
          current: g.current_value || 'not yet tracked',
          target_date: g.target_date,
          status: g.status,
        })),
      },
    };
  }

  return { success: false, data: { error: 'Invalid action' } };
}
