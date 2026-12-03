# Iris 2 — client contract

Types live in `src/core/types.ts` (Surface, Block, TurnOutput, Refs, SpokenLine, Action, Fact, Commitment, Situation).
The same four operations exist over HTTP (server mode) and as direct calls on the in-browser engine (offline mode).

## Engine (offline, in the page)

```ts
import { createIris } from '/src/agent/iris.ts';          // served to the browser as JavaScript
import { browserPersistence } from '/src/core/persist-browser.ts';
const iris = createIris({ persistence: browserPersistence('iris2') });   // no keys, no network
await iris.turn({ text: 'my ankles are swollen and I gained 3 pounds since yesterday' }); // → TurnOutput
await iris.turn({ answer: { questionId, value } });                                        // → TurnOutput
await iris.turn({ document: { text, kind: 'bill' } });                                     // → TurnOutput
await iris.act(actionId, 'approve' | 'confirm' | 'cancel', note?);                         // → TurnOutput
await iris.tick(nowIso?);                                                                  // → TurnOutput (proactive)
iris.home();                                                                               // → TurnOutput (the standing home surfaces)
```

## HTTP (server mode, optional language model)

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/api/turn` | `TurnInput` | `TurnOutput` |
| POST | `/api/act` | `{ id, op: 'approve'\|'confirm'\|'cancel', note? }` | `TurnOutput` |
| POST | `/api/tick` | `{ now? }` | `TurnOutput` |
| GET | `/api/home` | — | `TurnOutput` |
| GET | `/api/events` | — | SSE; each `data:` line is a `TurnOutput` pushed proactively |
| GET | `/api/info` | — | `{ mode: 'offline'\|'llm', provider?: string, connectors: string[] }` |
| GET | `/src/**/*.ts`, `/web/**/*.ts` | — | TypeScript served as JavaScript (types stripped) |

## Rendering rules (non-negotiable)

1. A `fact` block shows `refs.facts[id].value` + `unit`, with `refs.facts[id].provenance` as a visible chip ("you said · 2 h ago"). Never render a number that is not resolved from `refs`.
2. An `action` block shows `refs.actions[id].words` as a status pill. Colour by status: done-with-connector-or-confirmed = solid; draft/awaiting/blocked = outlined. Never show a check mark for `artifact_hash` receipts ("drafted — not sent").
3. An `ask` block is the one question the decision kernel chose. Render the answer control from `answer.kind`; submitting calls `turn({ answer: { questionId, value } })`. Show `why` small and muted.
4. `belief` renders `refs.situations[id].hypotheses` as horizontal bars with labels and percentages.
5. `alert` with `call` renders a large call button (`tel:911` / `tel:988`). The person presses it; Iris never calls.
6. Voice and screen are the same: when speaking `spoken[i]`, highlight `surfaces[surfaceId].blocks[block]`.
7. Layout is stable between turns: emergency alerts on top, then the newest surface, then the home rail (open situations, what others owe you, what you owe).
