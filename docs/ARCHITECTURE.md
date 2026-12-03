# Architecture

## Why it is shaped this way

Most agent systems put a language model in the middle and wrap it in checks. The failure
mode that produces is well documented: the model reports success the environment does not
show, and the wrapping checks run too late or on the wrong object.

Iris inverts it. **State is primary; language is a projection of state.** A model may read
messy text into the state and phrase what the state says, but it cannot author a number, and
it cannot author the fact that something happened. Those come from the ledger and from
receipts, both of which exist independently of any model.

Everything below follows from that one commitment.

**Contents:** [modules](#modules) · [how the modules depend on each other](#how-the-modules-depend-on-each-other) ·
[the data model](#the-data-model) · [an action's life](#an-actions-life) ·
[the decision kernel](#the-decision-kernel) · [the claim checker](#the-claim-checker) ·
[what is deliberately absent](#what-is-deliberately-absent)

For the pipeline these modules make up, stage by stage, see [How it works](HOW_IT_WORKS.md).

## Modules

| Path | Responsibility |
|---|---|
| `generation-2/src/core` | Types, append-only store, ledger, actions and receipts, claim checker, SHA-256 |
| `generation-2/src/kernel` | Decision kernel — Bayesian update, bounded value-of-information planning, certification |
| `generation-2/src/situations` | Patient problems as data: hypotheses, evidence, losses, how to act |
| `generation-2/src/language` | Offline parser, document reader, optional model providers |
| `generation-2/src/capabilities` | Letters, call scripts, care-team messages, reminders, calendar files |
| `generation-2/src/knowledge` | Emergency script, care-plan defaults, OTC label warnings, deadlines and rights — each cited |
| `generation-2/src/ui` | Reference resolution and the spoken projection |
| `generation-2/src/agent/iris.ts` | The orchestrator |
| `generation-2/web` | Client: generative surfaces, dot-field orb, voice (muted by default), on-device mode |

The decision policy studied in [Evidence](EVIDENCE.md) was developed in a separate research
project; only its analysis outputs are kept here, under `docs/evidence/decision-kernel/`.

## How the modules depend on each other

Each arrow means "imports from", taken from the `import` statements under `generation-2/src/`.
Everything rests on `core`, and `core` imports nothing from the modules above it: the ledger,
the receipts and the claim checker do not depend on the code that uses them.

```mermaid
flowchart TD
    SERVER["server/<br/>HTTP, serves web/ to the browser"] --> AGENT
    SERVER --> LANG
    SERVER --> CORE
    WEB["web/<br/>client"] -.->|"on-device mode loads the engine in the browser"| AGENT
    AGENT["agent/iris.ts<br/>the orchestrator"] --> SIT["situations/<br/>13 problem types as data"]
    AGENT --> UI["ui/<br/>reference resolution, spoken projection"]
    AGENT --> CAP["capabilities/<br/>letters, scripts, reminders, calendar files"]
    AGENT --> LANG["language/<br/>offline parser, document reader, optional models"]
    AGENT --> KER["kernel/<br/>act, ask one question, or wait"]
    SIT --> KER
    SIT --> LANG
    UI --> SIT
    SIT --> KNOW["knowledge/<br/>emergency script, deadlines, rights, each cited"]
    CAP --> KNOW
    LANG --> KNOW
    AGENT --> CORE
    KER --> CORE
    SIT --> CORE
    UI --> CORE
    CAP --> CORE
    LANG --> CORE
    CORE[("core/<br/>types · store · ledger · actions and receipts · claim checker")]
```

## The data model

Three objects carry everything: facts, actions and commitments. Situations group them by
problem, and receipts and artifacts are what make an action checkable.

```mermaid
classDiagram
    direction LR
    class Situation {
        kind
        title
        status
    }
    class Fact {
        subject
        attr
        value
        unit
        observedAt
        recordedAt
        supersedes
        retiredBy
    }
    class Provenance {
        kind
        label
    }
    class Action {
        capability
        effect
        status
    }
    class Receipt {
        kind
        ref
        at
    }
    class Artifact {
        kind
        body
        hash
        factRefs
    }
    class Commitment {
        owner
        what
        due
        hard
        status
    }
    Situation "1" --> "many" Fact : evidence
    Situation "1" --> "many" Action : what Iris does
    Situation "1" --> "many" Commitment : promises
    Fact --> Provenance : source
    Commitment --> Provenance : source
    Action --> Receipt : done only with
    Action --> Artifact : drafts
    Artifact --> Fact : built from
```

Field names are the ones in `generation-2/src/core/types.ts`; only the fields that carry the
design are shown.

### Fact
A value with **provenance** and **time**. Facts are never mutated. A newer fact about the
same quantity supersedes an older one, and the older one stays readable. Two facts about the
same moment that disagree do not race — they open a contradiction the system can surface.

This is bi-temporal: when something was true, and when the system learned it. That
distinction is what lets Iris answer "what did you know on Tuesday" rather than only "what
do you think now".

### Action
A thing Iris does, in four kinds — `read`, `draft`, `local`, `external`.

Only an external action can change the world, it requires an explicit yes, and it is never
`done` without a **receipt**: a connector result, a local effect, or the person's own
confirmation. With no connector the action parks at "ready for you to send". The system is
honest about not being able to act rather than pretending it did.

### An action's life

There is one way into `done`, and it takes a receipt of a kind the action's effect allows
(`complete()` in `generation-2/src/core/actions.ts` throws on any other).

```mermaid
stateDiagram-v2
    [*] --> proposed
    proposed --> done : read, draft or local runs at once and leaves a receipt
    proposed --> awaiting_approval : external
    proposed --> blocked : external that the person makes themselves
    proposed --> failed : the capability raised an error
    awaiting_approval --> running : yes, and a connector is available
    awaiting_approval --> blocked : yes, but no connector
    blocked --> running : yes, and a connector is available
    running --> done : connector receipt
    running --> failed
    blocked --> done : the person confirms they did it
    awaiting_approval --> cancelled
    blocked --> cancelled
    done --> [*]
```

| Effect | Receipts that can close it |
|---|---|
| `read` | content hash of what was produced, or a local effect |
| `draft` | content hash of the draft — nothing was sent |
| `local` | a local effect (a reminder or calendar entry written), or the person's confirmation |
| `external` | a connector's acknowledgement, or the person's confirmation |

### Commitment
A promise with a due time, in either direction. Reply clocks start on send, not on draft.
Deadlines come from `src/knowledge`, where each is cited to the rule that created it.

## The decision kernel

At each turn the kernel holds a belief over which hypothesis in the current situation is
true, and evaluates three moves: **act**, **ask one question**, **wait**.

It scores by expected loss with lookahead rather than greedily, which matters for
complementary evidence — two questions that are individually weak but jointly decisive. A
greedy policy defers in that case; the kernel finds the two-step plan. It stops when
interval bounds certify that more deliberation cannot change the choice.

Prior art it builds on: value-of-information decision making (Horvitz, 1999) and POMDP
dialogue managers. What is studied here is that policy over long horizons with delayed
outcomes, which the clinical-agent literature has not covered.

## The claim checker

The last thing that runs. Input: a candidate sentence, the live actions, the live facts.

1. A **completion claim** — matched by verb and capability — must correspond to an action
   that is `done` with an outside-world receipt. If not, the sentence is rewritten to the
   honest state or dropped.
2. **Every number** must equal a fact the text references, with a short allow-list for
   non-measurements (911, 988, times, dates, small counts).

It is deliberately regex-and-set logic rather than a model, because a model asked to check
another model shares its failure modes. Seventy-nine lines in `generation-2/src/core/claims.ts`.

## What is deliberately absent

- **No training in the product.** The agent does not learn at runtime.
- **No required network.** The engine is complete with no API key and no connection.
- **No autonomous external action.** Every outward action waits for a person.
- **No triage, no dosing, no automatic emergency action** — the boundary that keeps this
  outside the FDA device definition.

## Prior art

Each piece has precedent, and the combination is the claim: receipts for agent actions
(NabaOS; the Agent Receipts spec), bi-temporal memory with supersession (Graphiti/Zep;
Governed Shared Memory), health-specific provenance tags (Veritas-RPM), value-of-information
decisions (Horvitz 1999), declarative generative UI (Google A2UI; Vercel json-render).

What is new is the **invariant enforced at output**, for voice and screen alike, with or
without a model in the loop.
