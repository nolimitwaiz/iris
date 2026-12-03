# Iris 2 web client

Plain TypeScript, no dependencies, no build: the Iris server serves `web/*.ts` with types stripped. Open `/` (or `/web/index.html`) on the Iris server.

- `app.ts` picks an engine at startup: `?mode=server|device|demo`, else the saved choice, else auto (server, then on-device, then demo). The rail's On-device / Server switch changes it.
- **Server**: `/api/turn`, `/api/act`, `/api/tick`, `/api/home`, `/api/info`, plus `/api/events` (SSE) for proactive surfaces.
- **On-device**: dynamically imports `/src/agent/iris.ts` and `/src/core/persist-browser.ts`; no network, no keys.
- **Demo**: if neither loads, `fixtures.ts` is shown with a "Demo data" badge. Every operation there fails visibly; nothing is faked.
- `render.ts` turns each Surface into DOM, one function per Block type. Every number is resolved from `refs` with its provenance chip; missing ids render as a visible error.
- `voice.ts`: Web Speech recognition (`processLocally = true` where supported) and speechSynthesis. The page starts muted: spoken replies play only after the person turns on Voice. Hold or tap the mic. "Hey Iris" is opt-in on each visit. `?mute=1` turns off all speech in and out (use it for tests). Without speech support the client works as text only.
- While speaking, each `spoken[i]` line highlights its block and is mirrored into the polite live region. Talking, Stop or Esc cancels speech.
- `orb.ts`: a canvas field of dots. Grey idle, green listening, blue thinking, orange speaking, red error. It shows a still frame under reduced motion.
- Layout: emergency alerts are pinned on top, the newest 6 surfaces come next (newest first), and the home rail sits on the right (it drops below the surfaces under 860px).
- "Simulate tomorrow" moves a client clock forward one day (stored in localStorage), then calls `tick(now)`. Later turns send that `now`.
