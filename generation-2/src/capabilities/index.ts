/**
 * What Iris can actually do. Every artifact is written from ledger facts (their ids are
 * recorded on the artifact), so a letter can never contain a number the ledger does not.
 *
 * External capabilities (send.*, call.script, request.appointment) only PREPARE the thing.
 * Sending needs the person's approval and a connector; without one the action is blocked
 * with the text ready, and only the person's "I sent it" closes it.
 */
import type { Capability, CapabilityContext } from '../core/actions.ts';
import { DEADLINES, RIGHTS } from '../knowledge/rules.ts';

const today = (now: string) => new Date(now).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

function who(ctx: CapabilityContext) {
  const name = ctx.store.setting<string>('profile.name', '');
  const member = ctx.ledger.current('me', 'coverage.member_id')?.value;
  return { name: name || '[Your full name]', dob: '[Your date of birth]', member: member ? String(member) : '[Member ID from your card]' };
}

function factLines(ctx: CapabilityContext, refs: unknown): { lines: string[]; ids: string[] } {
  const ids = Array.isArray(refs) ? (refs as string[]) : [];
  const lines: string[] = [];
  for (const id of ids) {
    const f = ctx.ledger.get(id);
    if (!f) continue;
    const when = new Date(f.observedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    const label = f.attr.replace(/[._]/g, ' ');
    const src = f.source.kind === 'patient' ? 'reported by me' : f.source.kind === 'device' ? 'measured' : `from ${f.source.label ?? f.source.kind}`;
    lines.push(`- ${label}: ${f.value}${f.unit ? ` ${f.unit}` : ''} (${when}, ${src})`);
  }
  return { lines, ids };
}

const LETTERS: Record<string, (a: Record<string, unknown>, ctx: CapabilityContext) => { title: string; body: string }> = {
  itemized_dispute: (a, ctx) => ({ title: 'Request for itemized bill and correction', body:
`${today(ctx.now)}

To: ${a.to}

Re: Account for ${who(ctx).name}

I am writing about a recent statement. The amount you are billing does not match the patient responsibility shown on my insurer’s Explanation of Benefits for the same visit.

${factLines(ctx, a.refs).lines.join('\n')}

Please send me an itemized bill listing each charge with its CPT/HCPCS and revenue codes, and correct the balance to match my Explanation of Benefits. Please hold the account from collections while this is reviewed.

Sincerely,
${who(ctx).name}` }),

  nsa: (a, ctx) => ({ title: 'No Surprises Act — request to correct balance bill', body:
`${today(ctx.now)}

To: ${a.to}

Re: ${who(ctx).name}

I received a bill for care that is protected under the No Surprises Act (${a.cite}). For emergency care, and for most care from out-of-network providers at an in-network facility, I can only be billed my in-network cost-sharing amount.

${factLines(ctx, a.refs).lines.join('\n')}

Please correct my bill to my in-network cost-sharing amount and confirm in writing. If you believe this care is not protected, please explain why in writing. I may file a complaint with the No Surprises Help Desk (1-800-985-3059).

Sincerely,
${who(ctx).name}` }),

  appeal: (a, ctx) => ({ title: 'Internal appeal of claim denial', body:
`${today(ctx.now)}

To: ${a.to}

Member: ${who(ctx).name}   Member ID: ${who(ctx).member}
Re: Request for internal appeal — ${a.service}${a.code ? ` (denial code ${a.code})` : ''}

I am requesting an internal appeal of the denial of coverage for ${a.service}. My doctor ordered this care because it is needed to treat my condition. I am requesting a letter of medical necessity from my doctor, which I will forward, and I ask that you consider it with this appeal.

Please send me a copy of my claim file and any criteria or guidelines used to make this decision, free of charge, as the law requires.

${DEADLINES.internalAppeal.text} (${DEADLINES.internalAppeal.cite})

Sincerely,
${who(ctx).name}` }),

  lmn_request: (a, ctx) => ({ title: 'Request for a letter of medical necessity', body:
`${today(ctx.now)}

To: ${a.to}

Hello — my insurance denied coverage for ${a.service}, saying it was not medically necessary. I am filing an appeal. Could Dr. [name] write a letter of medical necessity explaining why I need it (my diagnosis, what has been tried, and what could happen without it)?

Thank you,
${who(ctx).name}  (date of birth: ${who(ctx).dob})` }),

  retro_auth: (a, ctx) => ({ title: 'Request for retroactive prior authorization', body:
`${today(ctx.now)}

To: ${a.to}

Hello — my insurer denied ${a.service} because prior authorization was missing. Could your office request retroactive authorization from my plan and then resubmit the claim? Please let me know if you need anything from me.

Thank you,
${who(ctx).name}  (date of birth: ${who(ctx).dob})` }),

  network_exception: (a, ctx) => ({ title: 'Request for network exception', body:
`${today(ctx.now)}

To: ${a.to}

Member: ${who(ctx).name}   Member ID: ${who(ctx).member}

I am requesting a network exception (gap exception) for ${a.service}. No in-network provider was available to provide this care within a reasonable time or distance. I ask that this claim be processed at my in-network benefit level.

Sincerely,
${who(ctx).name}` }),

  renewal: (a, ctx) => ({ title: `Prescription renewal: ${a.drug}`, body:
`Hello — I’m out of refills on ${a.drug}. Could the doctor send a new prescription to my pharmacy? Thank you.

${who(ctx).name}  (date of birth: ${who(ctx).dob})` }),

  pa_request: (a, ctx) => ({ title: `Prior authorization needed: ${a.drug}`, body:
`Hello — my pharmacy says my insurance requires prior authorization for ${a.drug}. Could your office submit it? If the plan prefers a different medicine, could the doctor let me know the options? Thank you.

${who(ctx).name}  (date of birth: ${who(ctx).dob})` }),

  cost_question: (a, ctx) => ({ title: `Cost of ${a.drug}`, body:
`Hello — ${a.drug} is costing more than I can afford. Is there a generic or a lower-cost alternative the doctor would be comfortable with, or samples or a manufacturer program you know of? Thank you.

${who(ctx).name}` }),

  referral_request: (a, ctx) => ({ title: `Referral request: ${a.specialty}`, body:
`Hello — I’d like to see a ${a.specialty}. My plan requires a referral. Could the doctor send one? Please let me know if I need an appointment first. Thank you.

${who(ctx).name}  (date of birth: ${who(ctx).dob})` }),

  records_request: (a, ctx) => ({ title: 'Request for access to my health records (HIPAA)', body:
`${today(ctx.now)}

To: ${a.to}

Under the HIPAA right of access (45 CFR 164.524), I request a copy of my health records, including visit notes, test results, imaging reports and medication lists, for [dates or “all dates”].

Please send them electronically to [email or portal], or in the format I request if readily producible. ${DEADLINES.recordsAccess.text}

Name: ${who(ctx).name}   Date of birth: ${who(ctx).dob}
Signature: ______________________

Sincerely,
${who(ctx).name}` }),

  // ── appended: letters for situations/more.ts ──

  pa_expedite: (a, ctx) => ({ title: `Request for expedited prior-authorization decision: ${a.service}`, body:
`${today(ctx.now)}

To: ${a.to}

Member: ${who(ctx).name}   Member ID: ${who(ctx).member}
Re: Prior authorization for ${a.service}, ordered by Dr. [name]

I am requesting an expedited (fast) decision on this prior-authorization request. I believe that waiting for a standard decision could seriously jeopardize my life, health or ability to regain maximum function. I have asked my doctor’s office to support this request.

${a.impacted ? `${DEADLINES.priorAuthExpedited.text} (${DEADLINES.priorAuthExpedited.cite})\n\n` : ''}Please tell me the decision, and if you deny this request or decide not to expedite it, please tell me why in writing and how to appeal.

Sincerely,
${who(ctx).name}   Phone: [your phone number]` }),

  medicaid_reconsideration: (a, ctx) => ({ title: `Request to reconsider ${a.program} eligibility`, body:
`${today(ctx.now)}

To: ${a.to}

Name: ${who(ctx).name}   Case or ID number: [from your letter]   Date of birth: ${who(ctx).dob}
Re: Request for reconsideration / reinstatement of ${a.program} coverage

My ${a.program} coverage ended, or is ending, because my renewal was not completed. I am returning my renewal form and the information you asked for with this letter, and I ask that you reconsider my eligibility without a new application. Federal Medicaid rules provide a reconsideration period after coverage ends for this reason (${DEADLINES.medicaidReconsideration.cite}).

If anything else is needed, please tell me in writing what it is and the date you need it by. Please also tell me whether my coverage can be reinstated back to the date it ended.

Enclosed: [renewal form, signed and dated] [copies of requested documents]

Sincerely,
${who(ctx).name}   Phone: [your phone number]` }),

  fsa_lmn_request: (a, ctx) => ({ title: 'Request for a letter of medical necessity (FSA/HSA)', body:
`${today(ctx.now)}

To: ${a.to}

Hello — my ${a.account} administrator asks for a letter of medical necessity before it will reimburse ${a.item ?? '[the item or service]'}. Could Dr. [name] write a short letter on office letterhead that says:
- the medical condition it is for,
- what is recommended (the item or service, and how often or how long),
- that it is recommended to treat or prevent that condition,
- the doctor’s signature and the date.

Thank you,
${who(ctx).name}  (date of birth: ${who(ctx).dob})` }),

  fa_application_request: (a, ctx) => ({ title: 'Request for financial assistance application', body:
`${today(ctx.now)}

To: ${a.to} — Financial Assistance / Patient Financial Services

Patient: ${who(ctx).name}   Date of birth: ${who(ctx).dob}
Account number: [from your bill]

${factLines(ctx, a.refs).lines.join('\n')}

I cannot afford this bill. Please send me your financial assistance policy, its plain-language summary, and an application, or tell me how to apply online. Please also screen me for Medicaid or any other program that could pay this bill${a.medicaid ? ', including coverage for past months' : ''}.
${a.household ? `\nHousehold: ${a.household}.` : ''}${a.income ? `\nApproximate household income: ${a.income}.` : ''}

While my application is being reviewed, please place this account on hold and do not send it to collections. Please confirm in writing.

Sincerely,
${who(ctx).name}   Phone: [your phone number]` }),

  collections_hold: (a, ctx) => ({ title: 'Request to hold collections while I apply for assistance', body:
`${today(ctx.now)}

To: ${a.to} — Patient Financial Services

Patient: ${who(ctx).name}   Account number: [from your bill]

I am applying for financial assistance for this account. Please place the account on hold and do not refer it to a collection agency, report it to a credit bureau, or take any other extraordinary collection action while my application is pending. If the account has already been referred, please recall it or tell the agency to stop collection while my application is reviewed.

For nonprofit hospitals, IRS rules on financial assistance and collections apply (${DEADLINES.charityCare.cite}).

Please confirm the hold in writing.

Sincerely,
${who(ctx).name}` }),

  fa_reconsideration: (a, ctx) => ({ title: 'Request for reconsideration of financial assistance decision', body:
`${today(ctx.now)}

To: ${a.to} — Financial Assistance

Patient: ${who(ctx).name}   Account number: [from your bill]

I received a decision on my financial assistance application. Please send me:
- the reason for the decision, in writing,
- a copy of your financial assistance policy and the income limits it uses,
- how to ask for reconsideration, and what extra information would help.

I am including [new or missing information, e.g. recent pay stubs or a hardship letter]. If any balance remains, I ask for an interest-free payment plan I can afford, and that the account stay out of collections while this is reviewed.

Sincerely,
${who(ctx).name}` }),

  hipaa_auth_request: (a, ctx) => ({ title: `Request for HIPAA authorization form — ${a.patient}`, body:
`${today(ctx.now)}

To: ${a.to}

Hello — I help my ${a.relation} with their care. Please send us your HIPAA authorization form (a release that lets your office talk with me and share information with me), or tell us where to find it.

My ${a.relation} will fill it in and sign it, naming me as a person you may share information with. Please add it to the chart once it is returned, and let me know if the office needs anything else.

Patient: ${a.patient}   Patient’s date of birth: [date of birth]
My name: ${who(ctx).name}   My phone: [your phone number]

Thank you,
${who(ctx).name}` }),

  portal_proxy_request: (a, ctx) => ({ title: `Request for patient-portal proxy access — ${a.patient}`, body:
`${today(ctx.now)}

To: ${a.to}

Hello — I help my ${a.relation} with their care. We would like to set up proxy (caregiver) access to the patient portal, so I can see messages, appointments and results and send messages for them.

Please send the proxy-access form, or tell us the steps. We understand the patient usually has to agree and sign.

Patient: ${a.patient}   Patient’s date of birth: [date of birth]
Proxy: ${who(ctx).name}   Email: [your email]   Phone: [your phone number]

Thank you,
${who(ctx).name}` }),
};

const LETTER_TITLES: Record<string, string> = {
  itemized_dispute: 'Request for itemized bill and correction', nsa: 'No Surprises Act letter', appeal: 'Internal appeal',
  lmn_request: 'Request for letter of medical necessity', retro_auth: 'Request for retroactive authorization',
  network_exception: 'Network exception request', renewal: 'Prescription renewal request', pa_request: 'Prior authorization request',
  cost_question: 'Question about medicine cost', referral_request: 'Referral request', records_request: 'Records request (HIPAA)',
  // appended
  pa_expedite: 'Expedited review request', medicaid_reconsideration: 'Reconsideration request',
  fsa_lmn_request: 'Request for letter of medical necessity (FSA/HSA)', fa_application_request: 'Financial assistance application request',
  collections_hold: 'Collections hold request', fa_reconsideration: 'Financial assistance reconsideration request',
  hipaa_auth_request: 'HIPAA authorization form request', portal_proxy_request: 'Patient-portal proxy access request',
};

const SCRIPTS: Record<string, (a: Record<string, unknown>) => string> = {
  hold_until_insurance: () => 'Hi, I’m calling about a bill. I don’t think my insurance has processed this claim yet. Can you confirm it was sent to my insurer, and hold the account until the Explanation of Benefits comes back? Can you note that on my account? (Write down the name of who you spoke with and the date.)',
  resubmit_claim: a => `Hi, my insurer denied the claim for ${a.service} for what looks like a coding or paperwork problem. Can you check the claim, correct it, and resubmit it? When should I expect it to be reprocessed?`,
  verify_eligibility: a => `Hi, I’m a member calling about a denied claim for ${a.service}. Can you confirm my coverage start and end dates, and whether I was covered on the date of service? If there was a gap, what caused it and how do I fix it?`,
  refill: a => `Hi, I’d like to refill my ${a.drug}. Can you tell me when it will be ready?`,
  stock_check: a => `Hi, do you have ${a.drug} in stock? If so, can you transfer my prescription from my current pharmacy?`,
  find_in_network: a => `Hi, I’m looking for an in-network ${a.specialty} who is taking new patients. Can you give me two or three names and their phone numbers?`,
  waitlist: a => `Hi, I’d like the earliest available appointment with the ${a.specialty}, and to be on your cancellation list. Is there a nurse practitioner or another doctor who could see me sooner?`,
  follow_up: a => `Hi, I’m following up: I was told ${a.what} by ${a.due}. I haven’t heard back yet. Can you tell me the status and when I should expect it?`,
  // ── appended: scripts for situations/more.ts ──
  pa_office_check: a => `Hi, my doctor ordered ${a.service} and my plan needs prior authorization. Has your office submitted the request to my plan yet? If so, on what date, and is there a reference number? If not, when will you send it? Could you let me know when the plan answers? (Write down who you spoke with and the date.)`,
  pa_plan_status: a => `Hi, I’m a member. My doctor’s office submitted a prior-authorization request for ${a.service}. Can you tell me the date you received it, its status, and when I should expect a decision? Is anything missing from my doctor? Can I have the reference number? (Write down who you spoke with and the date.)`,
  pa_expedite_office: a => `Hi, my plan is reviewing prior authorization for ${a.service}. Waiting the standard time worries me for my health. Could the doctor ask the plan for an expedited review, and tell the plan why it can’t wait? Please let me know once that has gone in.`,
  pa_denied_office: a => `Hi, my plan turned down the prior authorization for ${a.service}. Can the doctor request a peer-to-peer review with the plan’s doctor, or resubmit with more information? I may also file an appeal — can you send me what you sent the plan, and would the doctor write a letter of medical necessity?`,
  pa_schedule: a => `Hi, my plan approved ${a.service}. I’d like to schedule it. Can you confirm you have the approval (authorization) number and the dates it is good for, so the visit falls inside them? What is the earliest opening?`,
  discharge_followup: a => `Hi, I was just discharged from the hospital and my discharge papers say I need a follow-up visit${a.with ? ` with ${a.with}` : ''}${a.within ? ` within ${a.within} days` : ''}. What is the earliest appointment? Please make sure the doctor gets my hospital discharge summary before the visit.`,
  discharge_services: () => 'Hi, I was just discharged from the hospital and my papers say home care or equipment was arranged. Can you confirm what was ordered, the company or agency, and when they will come or deliver? Who do I call if it doesn’t arrive?',
  renewal_check: a => `Hi, I received a ${a.program} renewal letter. Can you tell me exactly what you still need from me, the date you need it by, and the best way to send it (online, upload, fax, mail or in person)? ${a.hours ? 'Do I need to report work, school, training or volunteer hours, how do I report them, and is there any exemption that might apply to me? ' : ''}Can you confirm when you receive it? (Write down who you spoke with, the date, and any reference number.)`,
  renewal_reinstate: a => `Hi, my ${a.program} coverage ended because my renewal wasn’t finished. If I send the renewal form and documents now, can my eligibility be reconsidered without a new application? What is the last date I can send it, and can coverage go back to the date it ended? (Write down who you spoke with and the date.)`,
  fsa_admin: a => `Hi, I have a question about my ${a.account}. What is the last day to incur expenses for this plan year, the last day to submit claims, and is there a grace period or carryover? For the request you sent me, what exactly do you need, and by what date? How should I send it?`,
  fa_status: a => `Hi, I applied for financial assistance for my bill at ${a.provider}. Can you tell me whether my application is complete, when I’ll get a decision, and confirm the account is on hold from collections while it is reviewed? (Write down who you spoke with and the date.)`,
};

function ics(title: string, at: string): string {
  const stamp = (d: string) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Iris//EN', 'BEGIN:VEVENT', `UID:${stamp(at)}-iris`, `DTSTAMP:${stamp(at)}`,
    `DTSTART:${stamp(at)}`, `SUMMARY:${title}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}

export const CAPABILITIES: Capability[] = [
  {
    name: 'send.care_team_message', effect: 'external', summary: 'Message your care team through their portal or by phone',
    title: () => 'Message to your care team',
    run(a, ctx) {
      const { lines, ids } = factLines(ctx, a.refs);
      const reasons = (a.reasons as string[]) ?? [];
      return { artifact: { kind: 'message', title: 'Message to your care team', factRefs: ids, body:
`Hello — this is ${who(ctx).name}. My care plan (${a.plan}) says to contact you when there is ${reasons.join(', or ')}.

Today:
${lines.join('\n')}

Could someone let me know what you’d like me to do? Thank you.` } };
    },
  },
  {
    name: 'send.letter', effect: 'external', summary: 'Send a letter (appeal, dispute, request) by portal, fax or mail',
    title: a => LETTER_TITLES[String(a.template)] ?? 'Letter',
    run(a, ctx) {
      const t = LETTERS[String(a.template)];
      if (!t) throw new Error(`no letter template ${a.template}`);
      const { title, body } = t(a, ctx);
      return { artifact: { kind: 'letter', title, body, factRefs: factLines(ctx, a.refs).ids } };
    },
  },
  {
    name: 'call.script', effect: 'external', byPerson: true, summary: 'A phone call you make, with the words written out',
    title: a => `Call ${String(a.to).replace(/^The /, 'the ')}`,
    run(a) {
      const s = SCRIPTS[String(a.purpose)];
      if (!s) throw new Error(`no script ${a.purpose}`);
      return { artifact: { kind: 'script', title: `Call ${a.to}`, body: `${s(a)}\n\nAfter the call, tell Iris what they said and when they said they’d get back to you.` } };
    },
  },
  {
    name: 'request.appointment', effect: 'external', byPerson: true, summary: 'Request an appointment (you call or use their portal)',
    title: a => `Appointment request — ${a.with}`,
    run(a) {
      return { artifact: { kind: 'script', title: `Appointment request — ${a.with}`, body:
`Hi, I’d like to make an appointment with the ${a.with}. I’m an existing patient / new patient [choose one]. My insurance is [plan name]. What is the earliest opening? Is there a cancellation list I can join?

When they give you a date and time, tell Iris — it will add it to your calendar and remind you.` } };
    },
  },
  {
    name: 'draft.pharmacist_question', effect: 'draft', summary: 'A question to ask your pharmacist',
    title: a => `Question for your pharmacist about ${a.product}`,
    run(a) {
      const meds = (a.meds as string[]) ?? [];
      return { artifact: { kind: 'message', title: `Question for your pharmacist about ${a.product}`, body:
`${a.question}

My current medicines: ${meds.length ? meds.join(', ') : '[list them, or bring the bottles]'}.` } };
    },
  },
  {
    name: 'draft.checklist', effect: 'draft', summary: 'A checklist for a task',
    title: a => (a.topic === 'drug_cost' ? `Ways to lower the cost of ${a.drug}` : 'Checklist'),
    run(a) {
      return { artifact: { kind: 'checklist', title: `Ways to lower the cost of ${a.drug}`, body:
`- Ask the pharmacist for the cash price with a free discount card, and compare it to your copay.
- Ask the prescriber if a generic or a lower-tier drug on your plan’s list would work for you.
- Ask whether a 90-day supply or mail order is cheaper on your plan.
- Look up the manufacturer’s patient assistance program for ${a.drug}.
- If you have Medicare, ask about Extra Help (the Part D Low-Income Subsidy).` } };
    },
  },
  {
    name: 'draft.visit_summary', effect: 'draft', summary: 'A one-page summary to bring to your next visit',
    title: () => 'Visit summary',
    run(_a, ctx) {
      const w = ctx.ledger.series('me', 'weight', 14, ctx.now);
      const meds = ctx.ledger.members('me', 'med.active');
      const otc = ctx.ledger.members('me', 'med.otc');
      const sym = ctx.ledger.series('me', 'symptom', 14, ctx.now);
      const body = [
        `Prepared ${today(ctx.now)} for ${who(ctx).name}`,
        '', 'Weights (last 14 days):', ...(w.length ? w.map(f => `- ${new Date(f.observedAt).toLocaleDateString()}: ${f.value} lb (${f.source.kind})`) : ['- none recorded']),
        '', 'Symptoms mentioned:', ...(sym.length ? sym.map(f => `- ${new Date(f.observedAt).toLocaleDateString()}: ${f.value}`) : ['- none']),
        '', `Prescription medicines: ${meds.join(', ') || 'none recorded'}`, `Over-the-counter: ${otc.join(', ') || 'none recorded'}`,
        '', 'My questions:', '- ', '- ',
      ].join('\n');
      return { artifact: { kind: 'summary', title: 'Visit summary', body, factRefs: [...w, ...sym].map(f => f.id) } };
    },
  },
  {
    name: 'reminder.set', effect: 'local', summary: 'A reminder on this device',
    title: a => `Reminder: ${a.what}`,
    run(a) {
      return {
        commitments: [{ owner: 'iris', what: `remind you: ${a.what}`, due: String(a.at), source: { kind: 'agent' } }],
        localEffect: `reminder for ${new Date(String(a.at)).toLocaleString('en-US')}`,
      };
    },
  },
  {
    name: 'calendar.export', effect: 'local', summary: 'A calendar file for an appointment',
    title: a => `Calendar: ${a.title}`,
    run(a) {
      const body = ics(String(a.title), String(a.at));
      return { artifact: { kind: 'calendar', title: String(a.title), body }, localEffect: 'calendar file created on this device' };
    },
  },
  // ── appended: a general checklist for situations/more.ts ──
  {
    name: 'draft.list', effect: 'draft', summary: 'A checklist for a task, written out',
    title: a => String(a.title ?? 'Checklist'),
    run(a, ctx) {
      const sections = (Array.isArray(a.sections) ? a.sections : []) as Array<{ heading?: string; items: string[] }>;
      const body = [
        ...(a.intro ? [String(a.intro), ''] : []),
        ...sections.flatMap(s => [...(s.heading ? [s.heading] : []), ...s.items.map(i => `- [ ] ${i}`), '']),
        ...(a.note ? [String(a.note)] : []),
      ].join('\n').trim();
      return { artifact: { kind: 'checklist', title: String(a.title ?? 'Checklist'), body, factRefs: factLines(ctx, a.refs).ids } };
    },
  },
];

export { RIGHTS };
