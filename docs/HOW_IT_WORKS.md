# How it works

**This describes generation two (`generation-2/`)** — the state-led rebuild, which is the
architecture the project is betting on. Generation one (`generation-1/backend/`, `generation-1/frontend/`, `generation-1/ios/`) is a
model-led agent: a language model plans and calls 29 tools, and a separate evaluator reviews
its output. That system still runs and is documented in
[`generation-1/backend/ARCHITECTURE.md`](../generation-1/backend/ARCHITECTURE.md). The diagram below is not it.

Everything flows one direction, and the last step is a gate. A language model may help read
messy text and hold a conversation. It is never in charge of a number, a decision, or an
action.

<img src="figures/generation-2-pipeline.svg" width="640" alt="The Iris pipeline, ten stages from input to output; blue outlines mark the three places the system can refuse">

Blue outlines are the three places the system can refuse: the kernel refuses to act when
asking or waiting costs less, the receipt gate refuses to call an action done, and the claim
checker refuses any sentence that does not resolve to a fact or a receipt. The same flow as a
plain diagram:

```mermaid
flowchart TD
    IN["Input — text · voice · photo or pasted document · a tap"]
    FLOOR["Safety floor — fixed public warning signs"]
    CALL["Call button the person presses<br/>(Iris never dials)"]
    UND["Understand — offline parser, optional model"]
    LED[("LEDGER<br/>facts · provenance · time · supersession")]
    SIT["Situations — 13 patient problems as data"]
    KER{"DECISION KERNEL<br/>act · ask one question · wait"}
    ACT["Actions — read · draft · local · external"]
    REC["Receipt required before 'done'"]
    COM["Commitments — promises with due times"]
    SURF["Surfaces — UI built from ledger ids"]
    GATE{"CLAIM CHECKER<br/>every sentence"}
    OUT["Output — screen and voice, same blocks"]

    IN --> FLOOR
    FLOOR -->|emergency| CALL
    FLOOR -->|otherwise| UND
    UND --> LED
    LED --> SIT --> KER
    KER -->|act| ACT --> REC --> COM
    KER -->|ask| SURF
    KER -->|wait| COM
    COM --> SURF --> GATE
    GATE -->|resolves to a fact or receipt| OUT
    GATE -->|does not| SURF
```

How the code behind these stages is organised, the data model, and the life of an action are
drawn in [Architecture](ARCHITECTURE.md).

---

## The stages

### 1. Input
One entry point for every modality. Voice is off until switched on, and `?mute=1` disables
audio and the microphone entirely.

### 2. Safety floor
**Deliberately dumb, and deliberately first.** Fixed public warning signs produce a fixed
script and a call button. There is no deliberation here, and Iris never places the call —
the person presses it. This is what keeps the product outside the FDA device definition:
no personal triage, no dose changes, no automatic emergency action.

### 3. Understand
An offline parser extracts numbers, units, stated changes, dates, money, medicines and
promises deterministically. A language model, if configured, **may add but never overwrite**
a parsed number. The engine is complete without one.

### 4. The ledger
The spine of the system. Every fact carries where it came from and when it was true.

- Newer facts **supersede** older ones rather than overwriting them, so history survives.
- Two sources disagreeing about the same moment open a **contradiction** instead of one
  silently winning.
- Nothing downstream may reference a value that is not a live fact here.

This is what makes the invariant checkable: there is always something to check against.

### 5. Situations
Each patient problem is data, not a script: a set of hypotheses, the evidence that bears on
them, and the losses attached to being wrong. Thirteen types — bills, denials, prior
authorisation, refills, records requests, discharge, benefits renewal, FSA substantiation,
charity care, caregiver access, care plan, OTC reconciliation, appointments.

### 6. The decision kernel
Every turn poses the same question: **act now, ask one more question, or wait.**

The kernel holds a belief over what is going on in the task, scores each choice by expected
loss with lookahead, and stops once interval bounds *certify* that further deliberation
cannot change the answer. It is not a confidence threshold and not a prompt.

Measured against baselines in [Evidence](EVIDENCE.md).

### 7. Actions and receipts
Four kinds: read, draft, local, external.

An external action — sending, calling, filing — waits for an explicit yes **and requires a
receipt** before it is ever marked done. With no connector configured it becomes "ready for
you to send", and only the person's own confirmation closes it. An action without a receipt
is never `done`, and the gate in stage 10 enforces what that means for language.

### 8. Commitments
Every promise, in either direction: yours, the clinic's, the insurer's. Each carries a due
time, checked against real regulatory deadlines — the 7-day prior-auth window, the 180-day
appeal deadline, the 240-day charity-care window.

A reply clock starts **only once something is actually sent**, not when it is drafted.
Overdue promises generate follow-up.

### 9. Surfaces
The interface is generated from ledger ids, not from model prose. Speech is derived from the
same blocks, line by line, which is why **screen and voice cannot disagree** — they are two
projections of one state rather than two generations.

### 10. The claim checker
The gate. It runs on every sentence before it reaches the person, whether the text came from
a template or a model.

1. **Completion claims** — "I've booked", "it's been sent", "I alerted your care team" —
   must match an action that is `done` with an outside-world receipt. Otherwise the sentence
   is rewritten to the honest state, or dropped.
2. **Every number** must equal the value of a fact the text references, with a short
   allow-list for things that are not measurements (911, 988, times, dates, counts).

Seventy-nine lines, in `generation-2/src/core/claims.ts`. It is the smallest file in the system and
the reason the rest is shaped the way it is.
