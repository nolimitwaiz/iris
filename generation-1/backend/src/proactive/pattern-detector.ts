import { db } from '../db/supabase.js';
import { callGemini, type GeminiMessage } from '../llm/client.js';
import { CLINICAL_MODEL } from '../llm/config.js';

export async function runWeeklyPatternDetection(): Promise<void> {
  const patients = await db.getAllActivePatients();
  if (!patients.length) return;

  for (const patient of patients) {
    try {
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

      const [checkins, escalations, conversations] = await Promise.all([
        db.getRecentCheckIns(patient.id, 7),
        db.getActiveEscalations(patient.id),
        db.getConversationHistory(patient.id, 30),
      ]);

      if (checkins.length < 3) continue; // Not enough data

      // ONE LLM call per patient per week
      const systemPrompt = 'You are a clinical data analyst reviewing a heart failure patient\'s weekly data. Identify patterns, trends, and concerns. Be specific and quantitative. Output JSON only.';

      const messages: GeminiMessage[] = [
        {
          role: 'user',
          parts: [{
            text: `Analyze this week's data for ${patient.name || 'Patient'} (NYHA Class ${patient.nyha_class || 'unknown'}, ${patient.hf_type || 'unknown'}).

Check-ins: ${JSON.stringify(checkins)}
Escalations: ${JSON.stringify(escalations || [])}
Conversation count: ${conversations?.length || 0}

Respond ONLY with JSON:
{
  "weight_trend": "stable|increasing|decreasing|volatile",
  "weight_change_lbs": 0,
  "symptom_pattern": "improving|stable|worsening|cyclical",
  "medication_adherence": "good|moderate|poor|unknown",
  "engagement_level": "active|moderate|disengaged",
  "concerns": [],
  "positive_signs": [],
  "recommendation": "brief clinical recommendation",
  "severity": "informational|attention|concerning|urgent"
}`
          }],
        },
      ];

      const response = await callGemini(systemPrompt, messages, undefined, undefined, { model: CLINICAL_MODEL });
      if (!response.text) continue;

      let insight;
      try {
        insight = JSON.parse(response.text.replace(/```json\n?|```\n?/g, '').trim());
      } catch {
        console.error(`[PATTERN] Failed to parse insight for ${patient.name}`);
        continue;
      }

      // Save the clinical insight
      await db.insertClinicalInsight({
        patient_id: patient.id,
        insight_type: insight.severity === 'urgent' ? 'decompensation_risk' : 'weight_trend',
        summary: insight.recommendation,
        supporting_data: insight,
        severity: insight.severity || 'informational',
        valid_until: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      });

      // If concerning or urgent, notify the provider
      if (insight.severity === 'concerning' || insight.severity === 'urgent') {
        await db.insertProactiveEvent({
          patient_id: patient.id,
          event_type: 'weekly_digest',
          priority: insight.severity === 'urgent' ? 'urgent' : 'high',
          message_for_provider: `WEEKLY ANALYSIS — ${patient.name}: ${insight.recommendation}. Weight trend: ${insight.weight_trend} (${insight.weight_change_lbs > 0 ? '+' : ''}${insight.weight_change_lbs} lbs). Symptoms: ${insight.symptom_pattern}. Concerns: ${insight.concerns?.join(', ') || 'none'}.`,
          trigger_reason: 'Weekly pattern detection',
          trigger_data: insight,
          status: 'pending',
        });
      }

      console.log(`[PATTERN] ${patient.name}: ${insight.severity} — ${insight.recommendation}`);
    } catch (error: any) {
      console.error(`[PATTERN] Error for patient ${patient.name}:`, error.message);
    }
  }
}
