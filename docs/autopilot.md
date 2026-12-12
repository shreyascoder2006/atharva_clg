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

## Partner portals: the other side of a request

Right after the transporter request, the export-clearance request and the ocean RFQ go
out, the replay cuts to the partner's own system for a few seconds, so the audience sees
what One Platform's request looks like when it lands and how the reply comes back:

| After this send | Portal | What it shows |
|---|---|---|
| First-mile transport | **Kathiawar Haul Co. · Dispatch Desk** (road, green and saffron, side rail) | Inbox → transport request → lorry-receipt draft per truck → "Accept 20 trucks" → LR numbers and a trip-status stepper |
| Export customs | **Arvind Clearing House · Clearance Desk** (customs, plum header, ledger cards) | Job queue → the shipping bill draft the platform prepared (header, exporter, invoice, items, scheme, licences), its documents and filing steps, the JSON as received → "Accept job"; filing held while a licence is open |
| Ocean freight | **Orion Meridional Line · Booking Portal** (ocean, teal and coral, top nav) | Quote inbox → booking request with route, vessel and voyage, ETD/ETA → shipment events → "Send quote" |

The window takes the space between the side rail and the Autopilot panel (full screen on
a phone). Its strip says which side you are on, and every portal carries a
**Simulated · fictional company** pill and `.example` addresses. The companies are fictional
demo providers from `src/data/providers.ts`; no portal copies any real company's look or
name, and the broker's desk is the broker's own software, deliberately unlike ICEGATE.

The partner's cursor (accent coloured, labelled "Dispatcher (simulated)", "Broker
(simulated)" or "Sales desk (simulated)") opens the request and presses the reply button, but those buttons are not
real controls: the reply itself comes from `SimulatedTransport`, as before, and the portal
only shows it. What the portal shows is limited to the request's `shared` fields; the
`withheld` ones appear under **Not shared with you**.

The data follows real API shapes, so a live connection could fill the same screens:

- **Road**: field names from a public B2B freight API's manifest call (Delhivery B2B,
  `POST /v2/manifest`): `pickup_location`, `dropoff_location`, `d_mode`, `weight` in grams,
  `dimensions[]`, `suborders[].description`, `invoices[].n_value` and `.ewaybill`,
  `seller_gst_tin` and `consignee_gst_tin`. One lorry receipt per truck.
- **Ocean**: shipment events use DCSA Track & Trace event codes (`RECE`, `CONF`, `GTOT`,
  `GTIN`, `LOAD`, `DEPA`, `ARRI`, `DISC`) and the ISO 6346 size-type `22G1` for a 20′ dry box.
  The ETD is the next Friday sailing at least 10 days out; the ETA adds the line's transit days.
- **Controlled cargo** shows as it would on the partner's side: pickup is locked until the
  export licence clears, and the booking confirmation (`CONF`) is held.

- **Customs**: the shipping bill is grouped the way one is filed, with ICEGATE's port code
  (`INNSA1`), and the platform's JSON is shown as the broker receives it. Its field names are
  our own until ICEGATE's SB CACHE01 schema is added (see Connectors below).

After a run, **Their portal** next to a transporter, customs-broker or shipping-line request
in the summary reopens that partner's view with its reply. The ocean RFQ always includes the best-scoring
shipping line alongside the two best forwarders, so there is a carrier portal to show.

## Connectors: outside systems in the replay

Besides the partners, the replay shows the outside systems a real shipment touches. Each
one says on screen how real it is, and the mission summary lists them under **Connectors**
with the same badges.

| Connector | Where in the replay | How real | For a live connection |
|---|---|---|---|
| **Invoice from Tally** | Compliance: "Import demo voucher" fills the invoice; the drafts, the e-way bill and the shipping bill use it | **File import, real.** `integrations/tally.ts` reads a TallyPrime sales-voucher XML export (UTF-16 or UTF-8): voucher, buyer, lines, HSN, foreign amounts with the rate of exchange. The demo voucher is fictional, in the same XML shape | Upload your own export with **Upload XML** (in Tally: open the voucher, Export, XML). Read in the browser, nothing uploaded |
| **Vehicle checks (VAHAN)** | After the transporter accepts: a window checks three of its trucks (registration, fitness, permit, insurance, PUC) | **Simulated.** ULIP's VAHAN API needs an approved account; the results are generated for "DEMO" plates and say so | ULIP credentials on the server, and a server route like the others |
| **E-way bill** | Same window: Part A from the Tally invoice and the brief, Part B (the vehicle) at dispatch, validity at one day per 200 km | **Official format, draft.** Real generation goes through a GST Suvidha Provider; the number is shown only when generated, as `SIM-…` | A GSP account and the exporter's credentials |
| **Shipping bill (ICEGATE)** | The broker's clearance desk, after the export-customs send | **Official structure, simulated filing.** Only a registered filer with a Class 3 digital signature may file on ICEGATE, so the platform drafts and the broker files. SB number and LEO are `SIM-` values, held while a licence is open | Add ICEGATE's SB CACHE01 JSON schema to the repo and map `platformJson` to it field by field. The site's terms forbid scraping; use only its published API documents |
| **Sailings (Maersk)** | Partners → Freight forwarders / Shipping lines: a sailings card before the ocean gate | **Live API when a key is set**, otherwise sample sailings named "Sample vessel A/B/C" with an amber **Sample data** badge and the reason | `MAERSK_CONSUMER_KEY` on the server (below) |
| **Booking email** | After the ocean quotes: Orion's space-hold email, read into booking ref, vessel, dates, three cut-offs and the licence condition | **Claude when the server has credentials**, else the offline reader (labelled lines), with the reason. The email itself is simulated and says so | Same credentials as the brief parser |
| **Lorry receipts (road)** | The transporter's dispatch desk | Field names follow Delhivery B2B's manifest API (see above); simulated | A carrier account with that API |

**Maersk key.** Create an app at developer.maersk.com and copy its Consumer Key. Give it to
the dev server as `MAERSK_CONSUMER_KEY` (never a `VITE_` variable; the browser only calls
`/api/maersk/sailings`). `MAERSK_SCHEDULES_URL` overrides the endpoint if the portal lists a
different path. The route has not yet been run against the live API; without a key it
answers `no_credentials` and the card shows samples. Respect Maersk's API licence terms: no
reselling or sharing the data, nothing that replaces Maersk's own service.

**Hosting.** The three server routes (`/api/parse-requirement`, `/api/extract-booking`,
`/api/maersk/sailings`) are Vite middlewares, so they run under `npm run dev` and
`npm run preview`. A static deployment has none of them, and the browser falls back
(offline parser, offline reader, sample sailings) with the reason shown.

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
                         effects: ghost cursor, spotlight, scroll, partner portal, connector window
                                     │
                         connectors: sailings (Maersk, else samples), email reader (Claude, else offline)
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
| Script | `src/autopilot/script.ts` | The storyboard: a pure list of steps, each `send` preceded by its `approve` and, where the gate has a portal, followed by a `portal` step |
| Registry | `src/autopilot/registry.ts`, `targets.ts` | The only way the autopilot touches the UI |
| Engine | `src/autopilot/engine.ts` | Plays the script; pause, stop, skip; refuses ungated sends |
| Transport | `src/autopilot/transport.ts` | `RequestTransport`; `SimulatedTransport` is the seeded demo network |
| Controller | `src/autopilot/controller.ts` | Starts a run, wires the transport and on-screen effects |
| Store | `src/autopilot/store.ts` | `useAutopilot`: brief, run state, log, outbound requests, and the workspace the pages read |
| Portal model | `src/autopilot/portals.ts` | Which gates have a partner portal, each partner's name and `.example` host, and the pure views of a request as the road and ocean partner see it |
| Integrations | `src/autopilot/integrations/*` | Pure models: Tally XML reader (`tally.ts`, `xml.ts`), VAHAN checks and e-way bill (`roadChecks.ts`), shipping bill draft (`shippingBill.ts`), booking email and extraction schema (`booking.ts`), sailings (`sailings.ts`), what each connector shows (`connectorData.ts`) and the browser clients with their fallbacks (`clients.ts`) |
| Connector routes | `server/maersk.ts`, `server/extractBooking.ts` | Maersk schedules with the server-held key; booking-email extraction with Claude. Typed errors, no key in the browser |
| Connector UI | `TallyImport.tsx`, `SailingsCard.tsx`, `ConnectorWindow.tsx`, `ConnectorSummary.tsx` in `src/components/autopilot/` | The Tally card, the sailings card, the truck-check and email windows, the summary's Connectors section |
| UI | `src/components/autopilot/*` | Launcher and panel, chat, brief card, mission log, controls, gate, cursor, spotlight, summary |
| Partner portals | `src/components/portals/*` | The three fictional partner systems (`RoadPortal`, `CustomsPortal`, `OceanPortal`), their window, palettes and cursor |

The pages the autopilot drives are ordinary pages. Their controls register as targets
and read their state from the autopilot store's workspace (`ws`), so a page can unmount
mid-run (the dashboards are lazy) and come back as it was. The engine waits for a target
to register; if it doesn't appear in time, the run pauses with **Retry / Skip stage / Stop**.

### Safety rules, and where they are enforced

| Rule | Enforced in |
|---|---|
| Nothing is sent unless its gate was approved in this run | `engine.ts` `send()` throws `UngatedSendError`; covered by `engine.test.ts` |
| One approval per stage, no "approve all" | `ApprovalGate.tsx` shows one gate at a time; the engine opens one gate per `approve` step |
| A gate only sends to providers of its own party type | `controller.ts` `liveRequest`; picks are cleared on skip and on tab change (except between forwarders and shipping lines, which share the ocean RFQ) |
| The autopilot acts only through registered targets | `registry.ts`: the engine calls handlers, it never queries the DOM |
| It yields to the user | `AutopilotLayer.tsx`: any pointer-down outside `[data-autopilot-ui]` pauses |
| Controlled cargo can be quoted, never booked or dispatched while blocking items are open | `compliance/engine.ts` `canBook`; the summary's Book and Dispatch stay disabled with the reason |
| Simulated partners are labelled | Every reply note starts "Simulated partner response"; the panel shows "Demo network: simulated partners" whenever the simulated transport is in use |
| No invented licences, real prices or real-company statistics | Providers are fictional with "DEMO" plates; prices are indicative ranges; licences are "Upload pending" until uploaded |
| Credentials stay on the server | `server/` only; lint blocks `@anthropic-ai/*` imports in `src/` |
| Partner portals are fictional, labelled and send nothing | `components/portals/brands.ts` has fictional names and `.example` hosts; every window shows "Simulated · fictional company"; their buttons are not controls, and the replies come from the transport |
| Sample and simulated data say so | Sample sailings are "Sample vessel A/B/C" with a **Sample data** badge; VAHAN results, e-way bill and SB numbers are `SIM-`/"DEMO" and badged **Simulated**; the email ends "This is a simulated email from a fictional company" |
| Connector keys stay on the server | `MAERSK_CONSUMER_KEY` is read only in `server/maersk.ts`; the browser calls `/api/…` routes and falls back when they fail |
| No filing is pretended | `shippingBill.ts` holds filing while a licence is open and issues only `SIM-SB-…` numbers; the platform drafts, the licensed broker files |
| A partner portal shows only what was shared | `portals.ts` `roadView` / `oceanView` read the request's `shared` fields and list `withheld` ones as not shared; covered by `portals.test.ts` |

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
5. To cut to the partner's side after the send, add the gate to `PORTAL_GATES` in
   `portals.ts` with a portal kind (`road`, `customs` or `ocean`, or a new kind with its view,
   component and palette in `components/portals/brands.ts`), and its featured provider's
   name and host to `KNOWN_PARTNERS` in `portals.ts`.
6. Add a case to `logic.test.ts` (the script test checks that every send follows its approve)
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
npm test                    # unit tests: parser, planner, compliance, matching, script, engine, partner portals, connectors, server routes
npm run dev                 # then, in another terminal:
npm run smoke:autopilot     # Playwright: approve all gates (three partner portals, Tally import, sailings, truck checks, email); then skip the transporter gate and check nothing went to transporters
```

The smoke test needs Playwright with Chromium (`npm i -D playwright && npx playwright install chromium`
if it isn't installed). Screenshots of every gate, each partner portal, each connector and both summaries go to
`test-results/autopilot/`. `SPEED=1 npm run smoke:autopilot` runs it in real time.
