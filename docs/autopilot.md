# Shipment Autopilot

Describe a shipment in plain English. The autopilot turns it into a plan of legs,
partners and compliance items, then plays that plan out in the real screens with a
ghost cursor, stage by stage. Anything that would leave the platform stops at an
approval gate first. The partner network is simulated, and the UI says so everywhere.

## Try it

```bash
npm run dev
```

- Open the app and press **Autopilot** (bottom right). Pick an example or type your own.
- Or open `http://127.0.0.1:5173/?autopilot=demo`, which plays the golden sentence with a
  fixed seed. Add `&speed=8` to run it fast (this is what the tests use).

Controls during a run: **Space** pauses and resumes, **Esc** stops (after a confirm),
**Skip** jumps to the next stage, and the speed switch offers 0.25×, 0.5×, 1×, 2× and 4×.
1× is paced for presenting (every step takes `PACE` = 1.8 times its raw timing; see
`store.ts`); 0.25× is slow enough to talk through each click.
A click anywhere outside the autopilot's own UI pauses the run: it always yields to you.

### Voice mode

Press the microphone in the autopilot panel's header (Chrome or Edge; the browser asks
for microphone access once). The assistant then reads each stage, narration and approval
aloud, and listens for:

| Say | Does |
|---|---|
| A shipment description ("I want to export 20 tonnes of…") | Parses it into a brief, then asks the follow-ups aloud |
| "Electronics", "containerised", "no explosives", "CIF"… | Answers the follow-up on screen |
| "Start autopilot" / "run the demo" | Starts the run |
| "Approve" / "approve and send", "skip", "edit" | Decides the **one** open gate, like its button |
| "Pause", "resume", "stop" (then "yes") | Controls the run; stop asks for a spoken yes |
| "Slower", "faster", "quarter speed", "half speed", "normal speed" | Changes speed |
| "Summary", "close summary", "new shipment", "repeat", "help", "voice off" | As named |

"Approve all" is refused: approval stays one stage at a time, and the engine still
refuses any send without its gate's approval. Short commands interrupt the narration; the
assistant ignores its own voice coming back through the microphone (`isEcho` in
`src/autopilot/voice/speech.ts`). In voice mode the engine waits for each narration to
finish before moving on, so the cursor never races ahead of the voice.

Speech recognition is the browser's own (Chrome sends the audio to Google's speech
service to transcribe it); speech output uses the voices installed on the computer.
Commands are interpreted by `src/autopilot/voice/commands.ts` (pure, tested), and
`src/components/autopilot/voiceAssistant.ts` connects them to the same actions as the
buttons (`src/autopilot/briefActions.ts`).

### Parsing with Claude (optional)

The chat posts to `POST /api/parse-requirement`, a Vite middleware (`server/parseRequirement.ts`).
It calls Claude through the Anthropic SDK on the server and validates the structured
output with zod. To enable it, give the dev server credentials:

```bash
ant auth login
```

Or set `ANTHROPIC_API_KEY` in the dev server's environment. Without credentials, or if
Claude is slow (6 s), refuses, or returns something that doesn't validate, the browser
falls back to the offline parser (`src/autopilot/localParser.ts`) and the brief shows an
**Offline parser** badge with the reason. The demo always uses the offline parser so it
replays identically.

The key never reaches the browser: nothing in `src/` may import the SDK (a lint rule
enforces this), and no `VITE_` variable carries a key. The request opts into the
server-side fallback beta (`fallbacks: "default"`), so a declined request is retried on a
fallback model chosen by the API.

## Architecture

```
chat ─► parseRequirement (Claude, else offline) ─► ShipmentIntent ─► brief card (edit, answer chips)
                                                                         │
                                       planner ─► compliance engine ─► matching ─► script (pure)
                                                                         │
           registry (targets) ◄── engine ──► transport (simulated) ──► replies ─► log, cards, summary
                                     │
                         effects: ghost cursor, spotlight, scroll
```

| Piece | File | What it does |
|---|---|---|
| Types | `src/autopilot/types.ts` | zod schemas for the intent, answers and parse request/response; stage and gate ids |
| Gazetteer | `src/autopilot/gazetteer.ts` | Places, regions and UN/LOCODEs the offline parser and matching understand |
| Offline parser | `src/autopilot/localParser.ts` | Rules-based parse; `applyAnswers` is shared by both parser paths |
| Client parser | `src/autopilot/parseRequirement.ts` | Fetch with a 6 s timeout, zod validation, offline fallback |
| Server route | `server/parseRequirement.ts` | SDK call, stop-reason checks, typed errors |
| Planner | `src/autopilot/planner.ts` | Stages, units (`ceil(t / 20)` × 20ft), up to four follow-up questions |
| Compliance | `src/autopilot/compliance/rules.ts`, `engine.ts` | Rules as data; red/amber/green; blocking items; "Guidance only" |
| Matching | `src/autopilot/matching.ts`, `src/data/providers.ts` | Hard filters, weighted score, `whyRecommended` from the provider's own data, truck coverage |
| Script | `src/autopilot/script.ts` | The storyboard: a pure list of steps, each `send` preceded by its `approve` |
| Registry | `src/autopilot/registry.ts`, `targets.ts` | The only way the autopilot touches the UI |
| Engine | `src/autopilot/engine.ts` | Plays the script; pause, stop, skip; refuses ungated sends |
| Transport | `src/autopilot/transport.ts` | `RequestTransport`; `SimulatedTransport` is the seeded demo network |
| Controller | `src/autopilot/controller.ts` | Starts a run, wires the transport and on-screen effects |
| Store | `src/autopilot/store.ts` | `useAutopilot`: brief, run state, log, outbound requests, and the workspace the pages read |
| UI | `src/components/autopilot/*` | Launcher and panel, chat, brief card, mission log, controls, gate, cursor, spotlight, summary |

The pages the autopilot drives are ordinary pages. Their controls register as targets
and read their state from the autopilot store's workspace (`ws`), so a page can unmount
mid-run (the dashboards are lazy) and come back as it was. The engine waits for a target
to register; if it doesn't appear in time, the run pauses with **Retry / Skip stage / Stop**.

### Safety rules, and where they are enforced

| Rule | Enforced in |
|---|---|
| Nothing is sent unless its gate was approved in this run | `engine.ts` `send()` throws `UngatedSendError`; covered by `engine.test.ts` |
| One approval per stage, no "approve all" | `ApprovalGate.tsx` shows one gate at a time; the engine opens one gate per `approve` step |
| A gate only sends to providers of its own party type | `controller.ts` `liveRequest`; picks are cleared on skip and on tab change |
| The autopilot acts only through registered targets | `registry.ts`: the engine calls handlers, it never queries the DOM |
| It yields to the user | `AutopilotLayer.tsx`: any pointer-down outside `[data-autopilot-ui]` pauses |
| Controlled cargo can be quoted, never booked or dispatched while blocking items are open | `compliance/engine.ts` `canBook`; the summary's Book and Dispatch stay disabled with the reason |
| Simulated partners are labelled | Every reply note starts "Simulated partner response"; the panel shows "Demo network: simulated partners" whenever the simulated transport is in use |
| No invented licences, real prices or real-company statistics | Providers are fictional with "DEMO" plates; prices are indicative ranges; licences are "Upload pending" until uploaded |
| Credentials stay on the server | `server/` only; lint blocks `@anthropic-ai/*` imports in `src/` |

## Adding a stage

1. Add its id to `STAGE_IDS` (and a gate id to `GATE_IDS` if it sends anything) in `types.ts`,
   and a title in `src/components/autopilot/ui.ts`.
2. Make the planner include it when the intent calls for it (`planner.ts`).
3. If a page needs new controls, register them with `useAutopilotTarget(T.something, handlers)`
   and add the ids to `targets.ts`. Keep their state in `ws` if the page can unmount mid-run.
4. Write its steps in `buildScript` (`script.ts`): a `chapter`, then `navigate`, `type`,
   `select` and `click` steps, then `gate({...})`, which pushes the review click, the
   `approve` and the `send`. Fill `shared` with only what that party needs and list the rest
   in `withheld`.
5. Add a case to `logic.test.ts` (the script test checks that every send follows its approve)
   and, if it adds a gate, update the expected gate order in `engine.test.ts` and
   `scripts/autopilot-smoke.cjs`.

## Swapping in a real transport

`RequestTransport` is the seam between an approved request and the outside world:

```ts
export interface RequestTransport {
  readonly simulated: boolean;
  send(request: GateRequest): OutboundRequest[];          // one record per recipient, status "sent"
  onReply(cb: (id: string, patch: Partial<OutboundRequest>) => void): () => void;
  dispose(): void;
}
```

An `ApiTransport` would POST each recipient's request to a server route (never straight
from the browser with a partner key), return the records at once, and call the `onReply`
listeners as replies arrive (a poll, SSE or a webhook relayed by the server). Set
`simulated = false`, and in `controller.ts` construct it in `startRun` instead of
`SimulatedTransport`. The engine's gate check does not change: it runs before the
transport is called. Remove the "Demo network" badge only when no simulated transport is
in use (`simulatedActive()`).

## Tests

```bash
npm test                    # unit tests: parser, planner, compliance, matching, script, engine, both parse paths
npm run dev                 # then, in another terminal:
npm run smoke:autopilot     # Playwright: approve all gates; then skip the transporter gate and check nothing went to transporters
```

The smoke test needs Playwright with Chromium (`npm i -D playwright && npx playwright install chromium`
if it isn't installed). Screenshots of every gate and both summaries go to
`test-results/autopilot/`. `SPEED=1 npm run smoke:autopilot` runs it in real time.
