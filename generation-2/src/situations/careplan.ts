/**
 * Daily care-plan check (heart failure first, the condition Iris started with).
 *
 * Iris does not judge how sick anyone is. The question it answers is narrower and
 * checkable: "does the written care plan say to contact the care team today?" The plan's
 * thresholds come from the clinician (or a clearly labelled common default). The kernel
 * decides which missing observation to ask about first, and stops asking the moment the
 * answer cannot change.
 *
 * Regression from the old system: "my ankles are swollen and I gained 3 pounds since
 * yesterday" was answered "green" because the device history was empty. Here the stated
 * change is a fact in its own right, so the plan rule fires.
 */
import type { SituationDef, SitCtx } from './framework.ts';
import { yesno } from './framework.ts';
import type { Fact } from '../core/types.ts';

const dayMs = 86400_000;

function weightRule(ctx: SitCtx): { outcome?: string; refs: string[]; text?: string } {
  const { ledger, now, plan } = ctx;
  const refs: string[] = [];
  const stated24 = ledger.current('me', 'weight.change_1d');
  const stated7 = ledger.current('me', 'weight.change_7d');
  const fresh = (f?: Fact) => f && Date.parse(now) - Date.parse(f.recordedAt) < dayMs;
  const day = plan.callIf.find(r => r.id === 'gain-day');
  const week = plan.callIf.find(r => r.id === 'gain-week');

  if (fresh(stated24) && day && typeof stated24!.value === 'number') {
    refs.push(stated24!.id);
    if ((stated24!.value as number) >= day.value!) return { outcome: 'meets', refs, text: day.text };
  }
  if (fresh(stated7) && week && typeof stated7!.value === 'number') {
    refs.push(stated7!.id);
    if ((stated7!.value as number) >= week.value!) return { outcome: 'meets', refs, text: week.text };
  }
  const d1 = ledger.delta('me', 'weight', 24, now);
  const d7 = ledger.delta('me', 'weight', 168, now);
  if (d1) { refs.push(d1.from.id, d1.to.id); if (day && d1.value >= day.value!) return { outcome: 'meets', refs, text: day.text }; }
  if (d7) { refs.push(d7.from.id, d7.to.id); if (week && d7.value >= week.value!) return { outcome: 'meets', refs, text: week.text }; }
  if (d1 || d7 || fresh(stated24) || fresh(stated7)) return { outcome: 'below', refs };
  return { refs };
}

function symptomToday(ctx: SitCtx, name: string): Fact | undefined {
  return ctx.ledger.series('me', 'symptom', 1, ctx.now).reverse().find(f => f.value === name);
}

export const carePlan: SituationDef = {
  kind: 'careplan',
  title: () => 'Today’s care-plan check',
  match: p => {
    let s = 0;
    if (p.deltas.length) s += 0.7;
    if (p.measures.some(m => m.attr === 'weight')) s += 0.6;
    if (p.symptoms.some(x => x === 'swelling' || x === 'breathless')) s += 0.6;
    if (/\b(check[- ]?in|my weight|weigh(ed)? (myself|in)|daily check|how am i doing)\b/i.test(p.text)) s += 0.5;
    return Math.min(1, s);
  },
  hypothesisLabels: {
    plan_call: 'Your plan says to contact your care team',
    plan_ok: 'Within your plan — keep logging',
    recheck: 'The reading may be off — weigh again',
  },
  model: {
    hypotheses: ['plan_call', 'plan_ok', 'recheck'],
    prior: { plan_call: 0.2, plan_ok: 0.7, recheck: 0.1 },
    evidence: [
      { id: 'weight_change', via: 'ledger', cost: 0.03, outcomes: ['meets', 'below', 'unknown'],
        prompt: 'Did you weigh yourself today? What did the scale say?',
        answer: { kind: 'number', unit: 'lb', min: 60, max: 700 },
        likelihood: {
          plan_call: { meets: 0.7, below: 0.25, unknown: 0.05 },
          plan_ok: { meets: 0, below: 0.9, unknown: 0.1 },
          recheck: { meets: 0.7, below: 0.2, unknown: 0.1 },
        } },
      { id: 'swelling', via: 'ask', cost: 0.02, outcomes: ['yes', 'no'],
        prompt: 'Any new or worse swelling in your feet, ankles, legs or belly?', answer: { kind: 'yesno' },
        likelihood: { plan_call: yesno(0.5), plan_ok: yesno(0), recheck: yesno(0.1) } },
      { id: 'breath', via: 'ask', cost: 0.02, outcomes: ['yes', 'no'],
        prompt: 'Are you more short of breath than usual, or needing more pillows to sleep?', answer: { kind: 'yesno' },
        likelihood: { plan_call: yesno(0.4), plan_ok: yesno(0), recheck: yesno(0.1) } },
      { id: 'same_scale', via: 'ask', cost: 0.02, outcomes: ['yes', 'no'],
        prompt: 'Did you weigh at the usual time, on the same scale, in similar clothes?', answer: { kind: 'yesno' },
        likelihood: { plan_call: yesno(0.9), plan_ok: yesno(0.9), recheck: yesno(0.05) } },
    ],
    terminals: [
      { id: 'contact', kind: 'act', label: 'Prepare a message to your care team',
        loss: { plan_call: 0, plan_ok: 0.3, recheck: 0.2 } },
      { id: 'log_ok', kind: 'wait', label: 'Log it and keep going',
        loss: { plan_call: 1, plan_ok: 0, recheck: 0.4 } },
      { id: 'remeasure', kind: 'act', label: 'Weigh again',
        loss: { plan_call: 0.35, plan_ok: 0.1, recheck: 0 } },
    ],
  },

  observe(src, ctx) {
    if (src === 'weight_change') return weightRule(ctx).outcome;
    if (src === 'swelling') return symptomToday(ctx, 'swelling') ? 'yes' : undefined;
    if (src === 'breath') return symptomToday(ctx, 'breathless') ? 'yes' : undefined;
    return undefined;
  },

  interpret(src, value, ctx) {
    if (src === 'weight_change') {
      if (typeof value === 'number') {
        // record the reading, then let the rule recompute from real measurements
        ctx.ledger.assert({ attr: 'weight', value, unit: 'lb', source: { kind: 'patient' }, situationId: ctx.sit.id }, ctx.now);
        return { outcome: weightRule(ctx).outcome ?? 'unknown' };
      }
      return { outcome: 'unknown' };
    }
    const yes = value === true || value === 'yes';
    if (src === 'swelling' && yes) return { outcome: 'yes', facts: [{ attr: 'symptom', value: 'swelling', source: { kind: 'patient' } }] };
    if (src === 'breath' && yes) return { outcome: 'yes', facts: [{ attr: 'symptom', value: 'breathless', source: { kind: 'patient' } }] };
    return { outcome: yes ? 'yes' : 'no' };
  },

  act(terminal, ctx) {
    const w = weightRule(ctx);
    const swelling = symptomToday(ctx, 'swelling');
    const breath = symptomToday(ctx, 'breathless');
    const refs = [...w.refs, ...(swelling ? [swelling.id] : []), ...(breath ? [breath.id] : [])];
    const reasons = [w.outcome === 'meets' ? w.text : '', swelling ? 'new or worse swelling' : '', breath ? 'more short of breath' : ''].filter(Boolean) as string[];
    const planWho = ctx.plan.authoredBy === 'care team' ? 'Your care team’s plan' : 'The common heart-failure plan you’re following';

    if (terminal === 'contact') {
      const s24 = ctx.ledger.current('me', 'weight.change_1d');
      const d1 = ctx.ledger.delta('me', 'weight', 24, ctx.now);
      const heard = s24 && typeof s24.value === 'number' && s24.value > 0 ? `You told me your weight is up ${s24.value} lb since yesterday` :
        d1 && d1.value > 0 ? `Your weight went from ${d1.from.value} to ${d1.to.value} lb in a day` : '';
      const symptomWords = [swelling ? 'your swelling' : '', breath ? 'being more short of breath' : ''].filter(Boolean).join(' and ');
      const lead = [heard, symptomWords ? `${heard ? ', plus ' : 'You mentioned '}${symptomWords}` : ''].join('');
      return {
        say: `${lead ? `${lead}. ` : ''}${planWho} says to contact ${ctx.plan.contactLabel} when there is ${reasons.join(', or ')}. I’ve written the message with your numbers — it hasn’t been sent. If breathing gets hard or you have chest pain, call 911.`,
        refs,
        alert: { level: 'plan', text: `Plan says: contact ${ctx.plan.contactLabel} — ${reasons.join('; ')}` },
        propose: [{ capability: 'send.care_team_message', args: { reasons, refs, plan: ctx.plan.label } }],
        commitments: [{ owner: ctx.plan.contactLabel, what: 'reply to your message', due: new Date(Date.parse(ctx.now) + dayMs).toISOString(), source: { kind: 'agent' }, situationId: ctx.sit.id, whenSent: true }],
        resolve: true,
      };
    }
    if (terminal === 'remeasure') {
      return {
        say: 'That change may come from the scale or the time of day. Weigh again in the morning, after the bathroom and before breakfast, and tell me the number.',
        refs,
        propose: [{ capability: 'reminder.set', args: { what: 'Weigh yourself before breakfast', at: nextMorning(ctx.now) } }],
      };
    }
    return {
      say: refs.length ? 'Logged. Nothing in your plan says to call today.' : 'Logged. I’ll ask again tomorrow morning.',
      refs,
      resolve: true,
    };
  },

  blocks: () => [{ t: 'trend', subject: 'me', attr: 'weight', days: 14, label: 'Weight, last 14 days' }],
};

function nextMorning(now: string): string {
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  d.setHours(7, 30, 0, 0);
  return d.toISOString();
}
