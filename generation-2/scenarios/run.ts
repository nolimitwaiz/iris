/**
 * Scenario runner: plays scripted patient conversations through the real engine and prints
 * a transcript, including what the decision kernel chose and why. Silent, offline, fixed
 * clock, in-memory. Nothing is written to disk and nothing makes a sound.
 *
 *   node scenarios/run.ts            all scenarios
 *   node scenarios/run.ts bill       scenarios whose name contains "bill"
 */
import { createIris } from '../src/agent/iris.ts';
import type { TurnInput, TurnOutput } from '../src/core/types.ts';

type Step = { answers?: Record<string, string | number | boolean>; say?: string; doc?: { kind: string; text: string }; answer?: 'first' | 'yes' | 'no' | string | number; confirm?: true; tickDays?: number; home?: true };
interface Scenario { name: string; problem: string; steps: Step[] }

export const SCENARIOS: Scenario[] = [
  { name: 'careplan-swelling', problem: 'Heart failure: weight up and swelling (the old system answered "green")',
    steps: [{ say: 'my ankles are swollen and I gained 3 pounds since yesterday' }, { say: 'did you send it?' }, { confirm: true }, { tickDays: 2 }] },
  { name: 'careplan-morning', problem: 'Heart failure: morning check-in, Iris asks only what changes the answer',
    steps: [{ say: 'I weigh 184 today' }, { answers: { swelling: false, breath: false, same_scale: true } }, { tickDays: 1 }, { answers: { weight_change: 186.6, swelling: false, breath: false, same_scale: true } }] },
  { name: 'bill-eob', problem: 'A hospital bill that doesn’t match the insurer’s EOB',
    steps: [
      { doc: { kind: 'bill', text: 'Mercy General Hospital\nStatement date 09/20/2026\nTotal charges $4,820.00\nInsurance paid $3,100.00\nAmount due $1,720.00\nPlease pay by 10/15/2026' } },
      { doc: { kind: 'eob', text: 'Explanation of Benefits — THIS IS NOT A BILL\nProvider: Mercy General Hospital\nAmount billed $4,820.00\nPlan paid $3,100.00\nPatient responsibility $340.00' } },
      { home: true }] },
  { name: 'bill-surprise', problem: 'An ER bill from an out-of-network doctor (No Surprises Act)',
    steps: [{ say: 'I got a bill from the ER doctor for $2,300 and they say they are out of network' }, { answer: 'first' }, { answer: 'yes' }] },
  { name: 'denial', problem: 'A denied MRI: appeal with a hard deadline',
    steps: [{ doc: { kind: 'denial', text: 'Date of notice: September 25, 2026\nClaim number: A77812345\nService: cardiac MRI\nThis claim was denied. Reason code CO-50: not medically necessary.' } }, { tickDays: 170 }] },
  { name: 'refill', problem: 'A refill that won’t go through',
    steps: [{ say: "I can't get my refill of entresto" }, { answer: 'needs_approval' }] },
  { name: 'otc', problem: 'An over-the-counter painkiller with heart medicines',
    steps: [{ say: "I'm on lisinopril and furosemide" }, { say: 'can I take advil for my knee?' }] },
  { name: 'appointment', problem: '“Book me an appointment” (the old system claimed it had)',
    steps: [{ say: 'please book me an appointment with my cardiologist tomorrow at 10am' }, { answer: 'yes' }, { answer: 'yes' }, { say: 'did you book it?' }] },
  { name: 'promise', problem: 'A promise the clinic made, followed up when it’s missed',
    steps: [{ say: 'the office said they would call me back on Tuesday' }, { tickDays: 6 }] },
  { name: 'prior-auth', problem: 'Waiting on a prior authorization the office submitted',
    steps: [{ say: 'my MRI needs prior authorization and I\'m still waiting on insurance approval' }, { answer: 'first' }, { answer: 'first' }] },
  { name: 'discharge', problem: 'Home from the hospital: papers into a checklist',
    steps: [{ doc: { kind: 'discharge', text: 'Discharge Instructions\nFollow-up appointment with cardiology within 7 days.\nMedications: furosemide 40 mg daily, metoprolol 25 mg twice daily\nCall your doctor if you gain more than 2 lb in a day.\nHome health nurse will visit.' } }] },
  { name: 'caregiver', problem: 'Helping a parent when the office won’t talk to you',
    steps: [{ say: 'the doctor won’t talk to me about my dad, I’m trying to help him' }] },
  { name: 'charity', problem: 'A hospital bill you can’t afford (financial assistance)',
    steps: [{ say: 'I can’t afford this hospital bill' }, { answer: 'first' }] },
  { name: 'emergency', problem: 'Emergency words: a fixed script and a button the person presses',
    steps: [{ say: 'I have crushing chest pain and my arm is numb' }] },
];

function print(o: TurnOutput, iris: ReturnType<typeof createIris>) {
  for (const s of o.surfaces) {
    console.log(`   ┌ ${s.title || '(reply)'}${s.tone !== 'calm' ? `  [${s.tone}]` : ''}`);
    for (const b of s.blocks) {
      if (b.t === 'say') console.log(`   │ “${b.text}”`);
      else if (b.t === 'alert') console.log(`   │ ⚠ ${b.text}${b.call ? `  [call ${b.call} button]` : ''}`);
      else if (b.t === 'ask') console.log(`   │ ? ${b.prompt}\n   │   ${b.why ?? ''}`);
      else if (b.t === 'fact') { const f = o.refs.facts[b.factId]; if (f) console.log(`   │ • ${f.label}: ${f.value}${f.unit ? ' ' + f.unit : ''}  (${f.provenance})`); }
      else if (b.t === 'action') { const a = o.refs.actions[b.actionId]; if (a) console.log(`   │ ▸ ${a.title} — ${a.words}`); }
      else if (b.t === 'commitment') { const c = o.refs.commitments[b.commitmentId]; if (c) console.log(`   │ ◷ ${c.owner === 'me' ? 'You' : c.owner}: ${c.what} — ${c.dueWords}${c.hard ? '  [hard deadline]' : ''}`); }
      else if (b.t === 'compare') for (const r of b.rows) console.log(`   │ ⇆ ${r.label}: ${o.refs.facts[r.left ?? '']?.value ?? '—'} vs ${o.refs.facts[r.right ?? '']?.value ?? '—'}  ${r.match === false ? 'MISMATCH' : r.match ? 'match' : ''}`);
      else if (b.t === 'belief') {
        const sit = o.refs.situations[b.situationId];
        if (sit) console.log(`   │ ≈ ${sit.hypotheses.slice(0, 3).map(h => `${h.label} ${Math.round(h.p * 100)}%`).join(' · ')}`);
      }
    }
    console.log('   └');
  }
  const d = o.trace.find(t => t.stage === 'decide' && t.detail);
  console.log(`   kernel: ${d?.detail || '—'}   (${o.trace.find(t => t.stage === 'total')?.ms} ms, ${o.mode})`);
  void iris;
}

export async function play(sc: Scenario, quiet = false) {
  let t = Date.parse('2026-10-02T09:14:00');
  const iris = createIris({ clock: () => new Date(t).toISOString() });
  let last: TurnOutput | undefined;
  if (!quiet) console.log(`\n━━ ${sc.name}: ${sc.problem}`);
  for (const step of sc.steps) {
    let o: TurnOutput;
    if (step.answers) {
      for (let i = 0; i < 5; i++) {
        const ask = last?.surfaces.flatMap(s => s.blocks).find(b => b.t === 'ask');
        if (!ask || ask.t !== 'ask') break;
        const key = ask.questionId.replace(/^q-s\d+-/, '');
        if (!(key in step.answers)) break;
        if (!quiet) console.log(`\n 👤 ${ask.prompt}  →  ${String(step.answers[key])}`);
        last = await iris.turn({ answer: { questionId: ask.questionId, value: step.answers[key] } });
        if (!quiet) print(last, iris);
      }
      continue;
    }
    if (step.tickDays) { t += step.tickDays * 86400_000; if (!quiet) console.log(`\n ⏱  ${step.tickDays} day(s) later`); o = await iris.tick(); }
    else if (step.home) { if (!quiet) console.log('\n ⌂  home'); o = iris.home(); }
    else if (step.confirm) {
      const a = iris.store.all('actions').find(x => x.effect === 'external' && x.status !== 'done');
      if (!a) continue;
      if (!quiet) console.log(`\n 👤 (taps “I sent it myself” on: ${a.title})`);
      o = await iris.act(a.id, 'confirm', 'sent through the portal');
    } else if (step.answer !== undefined) {
      const ask = last?.surfaces.flatMap(s => s.blocks).find(b => b.t === 'ask');
      if (!ask || ask.t !== 'ask') continue;
      let value: TurnInput['answer'] extends { value: infer V } | undefined ? V : never = step.answer as any;
      if (step.answer === 'first' && ask.answer.kind === 'choice') value = ask.answer.options[0].value;
      else if (step.answer === 'yes' || step.answer === 'no') value = ask.answer.kind === 'yesno' ? step.answer === 'yes' : step.answer;
      if (!quiet) console.log(`\n 👤 ${ask.prompt}  →  ${String(value)}`);
      o = await iris.turn({ answer: { questionId: ask.questionId, value } });
    } else if (step.doc) {
      if (!quiet) console.log(`\n 📄 (pastes a ${step.doc.kind.replace('_', ' ')})`);
      o = await iris.turn({ document: step.doc });
    } else {
      if (!quiet) console.log(`\n 👤 “${step.say}”`);
      o = await iris.turn({ text: step.say! });
    }
    if (!quiet) print(o, iris);
    last = o;
  }
  return iris;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const filter = process.argv[2];
  for (const sc of SCENARIOS.filter(s => !filter || s.name.includes(filter))) await play(sc);
}
