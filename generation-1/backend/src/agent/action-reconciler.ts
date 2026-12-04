import type { Flag } from './types.js';
import { escalateToProvider } from '../tools/escalate.js';
import { oneLine } from '../utils/logger.js';

// Tools that genuinely put a message in front of the care team.
const NOTIFYING_TOOLS = ['escalate_to_provider', 'relay_to_provider'];

// A claim only counts if the sentence says the action is DONE...
const COMPLETED = /\b(?:I['’]ve|I have|I['’]m|I am|already)\b/i;
// Stems with inflections — "I'm alerting" is as much a claim as "I've alerted".
const NOTIFY_VERB = /\b(?:let(?:ting)?|told|tell(?:ing)?|notif(?:y|ied|ying|ies)|alert(?:ed|ing|s)?|flag(?:ged|ging|s)?|pass(?:ed|ing|es)?|sent|send(?:ing)?|shar(?:e|ed|ing)|forward(?:ed|ing|s)?|relay(?:ed|ing|s)?|inform(?:ed|ing|s)?|contact(?:ed|ing|s)?|messag(?:e|ed|ing)|loop(?:ed|ing)?|reach(?:ed|ing)?|rais(?:e|ed|ing)|escalat(?:e|ed|ing))\b/i;
const PROVIDER = /\b(?:care team|provider|doctor|nurse|clinician|physician|cardiologist|care provider|your team)\b/i;

// ...and not merely offered or promised.
const NOT_YET = /\b(?:going to|about to|happy to|able to|here to|want me to|should I|shall I|would you like|do you want|I['’]ll|I will|I can|I could|if you['’]d like)\b/i;

/**
 * Does this response tell the patient their care team has ALREADY been contacted?
 * Sentence-scoped so "I can let your team know" never trips the same sentence that
 * would match on "I've flagged this".
 */
export function claimsProviderNotification(text: string): boolean {
  return (text || '')
    .split(/(?<=[.!?])\s+/)
    .some(s => COMPLETED.test(s) && NOTIFY_VERB.test(s) && PROVIDER.test(s) && !NOT_YET.test(s));
}

function urgencyFrom(flags: Flag[]): 'routine' | 'urgent' | 'emergency' {
  if (flags.some(f => f.severity === 'emergency')) return 'emergency';
  if (flags.some(f => f.severity === 'red')) return 'urgent';
  return 'routine';
}

/**
 * Iris is instructed to narrate actions as though they simply happen ("I've let your
 * care team know") rather than naming tools. That phrasing makes it easy for the model
 * to report an escalation it never performed, which leaves a patient believing a
 * clinician has been alerted when nobody has.
 *
 * When the response makes that claim and no notifying tool ran, make the claim true
 * rather than editing the patient-facing text — under-escalating is the worse failure.
 * The escalation is tagged so providers can see it came from claim reconciliation.
 *
 * Returns any flags the escalation raised, for merging into the response.
 */
export async function reconcileProviderNotification(args: {
  responseText: string;
  toolsUsed: string[];
  patientId: string;
  userMessage: string;
  flags: Flag[];
  sentryHeld?: boolean;
}): Promise<Flag[]> {
  const { responseText, toolsUsed, patientId, userMessage, flags, sentryHeld } = args;

  // A held response is already queued for clinician review — that IS the notification.
  if (sentryHeld) return [];
  if (toolsUsed.some(t => NOTIFYING_TOOLS.includes(t))) return [];
  if (!claimsProviderNotification(responseText)) return [];

  const urgency = urgencyFrom(flags);
  console.warn(`[RECONCILE] Response claimed provider notification without escalating. Creating ${urgency} escalation for ${oneLine(patientId)}.`);

  try {
    const result = await escalateToProvider({
      patient_id: patientId,
      reason: `[auto-reconciled] Iris told the patient their care team was notified. Original message: "${userMessage}"`,
      urgency,
      recommended_action: 'Review — escalation created to match what the patient was told.',
    });
    return result.alerts || [];
  } catch (err: any) {
    console.error('[RECONCILE] Failed to create escalation:', err.message);
    return [];
  }
}
