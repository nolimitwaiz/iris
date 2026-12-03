# Getting started

## Requirements

**Node 24 or newer.** That is all. Node runs the TypeScript directly, there are no
dependencies, and the engine is complete with no API key and no network.

```bash
node --version   # must be v24 or newer
```

## Run the agent

```bash
cd generation-2
node src/server/main.ts
```

Open http://localhost:4747. Add `?mute=1` to disable all audio and the microphone — voice is
off until you turn it on regardless.

The same engine runs on the server or entirely inside a browser tab. The server strips types
to serve the same files to the client.

## Run the tests

```bash
cd generation-2
node --test test/*.test.ts
```

28 tests, in memory, about one second, no network. They should all pass with no output.

## See what it does

```bash
node scenarios/run.ts            # every patient problem, as readable transcripts
node scenarios/run.ts bill       # just the bill scenarios
```

Each transcript shows the decision kernel's choice and the time it took per turn, which is
the quickest way to understand the system without reading the code.

## Type check

```bash
../generation-1/backend/node_modules/.bin/tsc -p tsconfig.json
```

Empty output means no errors. This borrows the TypeScript binary installed for generation
one; any `tsc` 5.x works.

## Optional: a language model

Iris works without one. Configured, a model only helps read messy pasted text and hold a
more natural conversation — it never authors a number, a decision, or an action, and the
claim checker runs on its output exactly as it does on a template's.

Set the provider in the environment before starting the server. Nothing in this repository
contains a key, and none is required to run anything above.

## Generation one

Generation one needs a Supabase project and a Gemini API key. See
[`generation-1/README.md`](../generation-1/README.md).
