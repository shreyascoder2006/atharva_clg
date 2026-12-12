# One Shipment · One Digital Platform

**Team Outliers · Logithon 2026 · Problem statement: Digital Logistics Connectivity & Collaboration**

A 3D command centre where the Exporter, Freight Forwarder, Customs Broker (CHA) and Transporter all work on one live export shipment: **Chakan (Pune) → JNPT → Red Sea / Suez → Rotterdam → Duisburg**.

The Control Tower shows the real Earth from orbit, rendered from NASA imagery with day and night, clouds and an atmosphere. Two more live shipments share the globe with the main one:
- **SHP-2611-0519**: a cold-chain air shipment from Bengaluru to Frankfurt.
- **SHP-2611-0494**: a sea shipment from Surat via Mundra to Jebel Ali, held at customs.

Fourteen ambient trade corridors (sea, air and rail) run behind them across every continent. Six watch-list shipments ride those corridors.

The app works like an operating system with seven dashboards. A rail on the left switches between seven full-screen workspaces. All of them share one client-side store, so an action in one workspace shows up in every other immediately. There is no backend: every interaction runs on pre-seeded demo data in the browser.

- **Live prototype:** [round1atharva.vercel.app](https://round1atharva.vercel.app). This is the link on the pitch deck. It may lag behind the latest commit on this branch.
- **Submission material** (deck, videos, presenter script) is in [`deliverables/`](deliverables/README.md).

---

## Contents

- [Run it](#run-it)
- [Browser and GPU requirements](#browser-and-gpu-requirements)
- [URL options](#url-options)
- [Workspaces](#workspaces)
- [A two-minute demo](#a-two-minute-demo)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [What changed](#what-changed)
- [Architecture](#architecture)
- [Repository layout](#repository-layout)
- [Testing and verification](#testing-and-verification)
- [Troubleshooting](#troubleshooting)
- [Notes, data and credits](#notes-data-and-credits)

---

## Run it

Requires **Node 22.5+**.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:5173.

| Script | What it does |
| --- | --- |
| `npm run dev` | Vite dev server on port 5173 |
| `npm run build` | Typecheck (`tsc -b`) and production build into `dist/` |
| `npm run preview` | Serves the production build locally |
| `npm run typecheck` | TypeScript only |
| `npm run lint` | ESLint (typescript-eslint, react-hooks, react-refresh) |
| `npm test` | Vitest: 57 tests in 5 files (see [Testing](#testing-and-verification)) |
| `npm run gen:land` | Regenerates `src/data/land-paths.json` and `src/data/vectors.json` from Natural Earth (dev dependency) |
| `npm run gen:dots` | Regenerates the original globe's dot matrix |

To deploy, serve `dist/` from any static host. Configure an SPA fallback to `index.html`, because the workspaces use real paths (`/documents`, `/comms`, …).

## Browser and GPU requirements

- A browser with **WebGL 2**: current Chrome, Edge, Firefox or Safari.
- The Control Tower downloads about **23 MB** of Earth imagery on desktop. A 2k day map arrives first so the globe appears quickly, then the full 8k/4k set streams in. Phones and smaller GPUs get 4k maps.
- If the GPU can't draw the photoreal globe, the stage tells you so and offers a fix instead of going black. See [Troubleshooting](#troubleshooting).
- The six dashboards are ordinary DOM pages and run on any machine.

## URL options

| Parameter | Effect |
| --- | --- |
| *(none)* | The photoreal orbital stage: the dark Control Tower (default) |
| `?globe=classic` | The original light "porcelain" globe and Control Tower, for comparison or for weak GPUs |
| `?globe=orbital` | Forces the photoreal stage |
| `?perf=1` | Shows an overlay with fps, frame time, draw calls and `renderer.info`, to check the 55 fps target |

Parameters combine, e.g. `/?globe=classic&perf=1`. The dashboards always use the light theme, whichever stage is chosen.

## Workspaces

The rail is 72 px of icons, or 240 px with labels (toggle with the button at the bottom or `[`). On phones it becomes a bottom tab bar. It carries live badges:
- a red dot on Documents while a mismatch is open;
- the unread count on Comms;
- an amber dot on Financials while demurrage accrues;
- a crimson pulse on the Control Tower during a disruption.

On the dashboards, the role you are acting as sits at the bottom of the rail; click it to switch. On the Control Tower, the role picker is in the command bar.

| # | Workspace | URL | What it does |
| --- | --- | --- | --- |
| 1 | **Control Tower** | `/` | The real Earth from orbit (NASA day and night imagery, clouds, a thin atmosphere, stars), carrying the main shipment's arc, a rotating radar aura and a telemetry pin tethered to the cargo, plus the 14 ambient trade lanes. Around the globe are four surfaces only: a **command bar** (shipment switcher, role, clock, Simulate, overflow menu); a **context panel** (Next step, then Overview, Documents and Activity tabs); the **4D timeline**; and a **lens control** with Layers. |
| 2 | **Shipments & Fleet Command** | `/shipments` | A KPI strip with sparklines (active, 94.2% on-time, at-risk, cargo value), plus search and filters (All / Active / At Risk / Cleared). Shipments show as a table or as corridor cards. Each has a multi-modal progress bar, an expandable milestone stepper, its status, CO₂e, the baton holder and **Track on 3D Globe →**. **+ New Shipment** books one of four real lanes and draws the new corridor on the globe. |
| 3 | **Document Vault & AI X-Ray Studio** | `/documents` | The Invoice, Packing List and e-BL side by side, with live bezier connectors between their fields. Hover a field to trace it across all three documents. **Run AI Verification Scan** sweeps a beam over them and reports what it found. The seeded discrepancy pulses crimson until you click **Resolve with AI & Re-Sync**. Below sits an RBAC document matrix with OCR confidence, and the e-BL chain of custody with real, verifiable SHA-256 hashes (copy one to get a toast). |
| 4 | **Partner Marketplace & Quotes** | `/partners` | Priority sliders and presets (Lowest Cost, Fastest Transit, Greenest CO₂e) re-score and re-rank four forwarder bids live. Bids carry Best Value / Fastest Customs / Lowest Carbon / Most Reliable badges, radial gauges and a head-to-head scorecard. **Assign Partner** swaps the forwarder everywhere: the HUD, the escrow payee, the ledger and comms. |
| 5 | **Unified Comms & Escalation Hub** | `/comms` | Channels for each shipment, plus `#Customs-Alerts`. Threads are badged by role and carry clickable milestone, document, escrow and ETA chips that open the right workspace. The composer posts as the active role, with quick-inserts **+ Attach e-BL**, **+ Ping Driver** and **+ Escalate to CHA**. After a 1.2 s typing indicator, the relevant party answers. **Escalate** pings the baton holder with an SLA. The right column is a mini-brief with pinned documents and driver-app updates. |
| 6 | **Financials, Demurrage & Escrow** | `/financials` | A live demurrage exposure gauge, freight spend, escrow locked vs released, and cost per kg. An escrow pipeline (Gate-In Proof → Customs LEO → Shipped on Board → e-BL Surrender) has **Simulate Milestone Proof** buttons. They run the real workflow, so each payout flips Locked → Verified → Released everywhere. A demurrage what-if slider (+0–72 h) draws the cost curve, including the step where a box misses its cutoff. The page also has a hoverable cost breakdown and a filterable ledger with **Preview Invoice**. |
| 7 | **Sustainability & ULIP Hub** | `/integrations` | Per-leg GLEC CO₂e (carbon-heavy legs in amber) and fleet emissions by mode. A mode-shift simulator switches each leg to a greener mode (e.g. Truck → Electric rail) and recomputes the total and the % saved. The applied shifts feed **Generate EU CBAM Green Certificate**, which downloads hashed JSON. The ULIP topology streams emerald packets between FASTag, ICEGATE, VAHAN, JNPT Port Gate and e-Way Bill, with live latency, 30-day uptime and a JSON webhook stream. **Fire Live ULIP Webhook** sends one on demand. |

To see the sync, do one of these, then visit the other workspaces:
- resolve the document mismatch in `/documents`;
- assign a partner in `/partners`;
- post in `/comms`;
- simulate a disruption on the globe.

## A two-minute demo

1. **Exporter** (the opening view). Look at the global corridor. The compact pin rides the truck near Chakan. The command bar and the panel's **Next step** card say the shipment is blocked by a document mismatch.
2. **X-Ray** (the Next step button, or `⋯` → Document X-Ray). The Commercial Invoice says `12,400 kg` and the Packing List says `12,850 kg`, linked by a crimson connector. Click **Resolve with AI & Re-Sync**. The invoice is amended, every connector turns emerald, and the e-BL is stamped with a real SHA-256 of its reconciled content.
3. **Transporter** (press `4`). The camera flies down to the Pune → JNPT road. Open the **driver phone** (beside Layers; it shows for the Transporter only) and tap **Upload Gate-In Photo & Confirm Arrival**. The truck drives to the gate, an emerald sonar fires at JNPT, ₹18,500 is released from escrow, and the baton passes to the CHA.
4. **Customs Broker** (press `3`). This is a close-up of the JNPT gate. **File for clearance · LEO** releases the CHA escrow and hands the baton to the forwarder.
5. **Simulate → Red Sea Security Advisory**. Bab-el-Mandeb turns crimson and the demurrage counter starts ticking at $2,300/day. The AI Co-Pilot takes the top of the panel and compares two options:
   - *Cape of Good Hope*: +11 days, $1,850.
   - *Sea-air via Jebel Ali*: −13 days, $6,400, ×25 CO₂e.

   The engine calculates both options. **Execute** redraws the corridor and broadcasts the new ETA to all four roles.
6. **Lens control** (bottom left; its legend card opens above it). Switch between three lenses:
   - *Risk*: congestion pillars and the cutoff.
   - *Carbon*: an emerald-to-amber heatmap with a per-shipment badge.
   - *ULIP*: FASTag, ICEGATE, VAHAN and Port Gate beams feeding the platform hub.
7. **Timeline**. Drag into the forecast, or press **Play**. The ship sails, milestones turn pale emerald, and the chevron opens the escrow pipeline (*Releases on forecast*). With **Real sun** on (Layers or `⋯`), day and night sweep across the planet as you scrub.
8. **Twin**. Click the cargo marker. The camera dives from orbit into a wireframe 40′ HC container cutaway. Pallets are coloured by inspection state, with live temperature, humidity, shock and tilt readings.

### The network and zoom detail

9. **Shipment switcher** (the left of the command bar, or `⌘K` / `Ctrl+K`). Pick any of the three shipments, or click its route on the globe. The selected corridor lights up, with tracer pulses, waypoint rings and its vehicle, and the others fade to 35% opacity. The camera flies to the selected shipment. The right panel, top bar, timeline and pin all switch to its parties, documents, KPIs and escrow.
10. **Ambient lanes.** Hover a faint lane to see its mode, length, cargo and codes. It rises from a hairline to full opacity while hovered. Clicking a lane that carries a watch-list shipment tracks that shipment. Layers can switch the network on or off by mode (sea, air, rail).
11. **SHP-2611-0494 · Customs hold.** Mundra glows crimson. As the CHA (or the exporter), click **Answer RMS query** or **AI brief**. A sonar fires at Mundra, LEO (Let Export Order) is granted, and the box makes the 112E cutoff instead of rolling 48 hours.
12. **Zoom in.** Scroll down towards a port. Below a certain altitude the photoreal surface hands over to a detail surface, tinted to match. As you descend:
    - the ocean picks up a glossy sheen and a fine wave shimmer;
    - land gets matte relief;
    - shallow water over the continental shelf turns paler, and coastlines and borders sharpen;
    - the dot marker becomes a low-poly ship, aircraft or truck pointing along its route, with a wake or contrail.
13. **Port dioramas.** As the camera comes within about 480 km of a port, 3D terminal models fade in. They are fully visible by about 200 km. There are five:
    - JNPT;
    - Mundra;
    - Rotterdam;
    - Jebel Ali;
    - the Suez Canal, with a moving convoy.

    Each has piers, colour-coded container stacks, gantry cranes with moving trolleys, water ripples and small labels (`Berth 4 · JNPT`, `Gate-In Lane`, `Customs Yard`).

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| `Alt`/`Option` + `1`–`7` | Jump between workspaces |
| `[` | Toggle the rail between icons and labels |
| `1`–`4` | Switch role (Exporter, Forwarder, Customs Broker, Transporter) |
| `⌘K` / `Ctrl+K` | Shipment switcher |
| `F` | Focus mode: the globe only, for presenting |
| `Esc` | Close overlays or leave focus mode |
| `←` / `→` (timeline) | Step through time; hold `Shift` for 6 h steps |
| `Home` / `End` (timeline) | Jump to the start or end |
| `L` (timeline) | Back to live |

Menus support arrow keys and `Esc`, and focus returns to the control that opened them. Under `prefers-reduced-motion`, globe motion starts paused and camera flights become 0.35 s cuts.

## What changed

The project grew in phases. The newest changes are first.

### Graphics robustness (latest)

- **No more black globe on Windows GPUs.** Chrome on Windows runs WebGL through Direct3D, where `pow()` of a negative number returns NaN. Some shaders produced NaN pixels on the night side, and bloom spread them over the whole frame. Every `pow()` now takes a non-negative base, a zero-length normal is no longer normalised, and the surface clamps its output before bloom.
- **Graceful failure instead of a blank stage.** If the GPU driver resets, a shader won't compile, the browser has no WebGL 2, or the frame comes back solid black, the stage explains what happened and names the GPU. It offers **Reload globe** (remounts the canvas) or **Use the classic globe**.
- **Safety nets.** Bloom is skipped on GPUs that can't render to float buffers. A frame guard occasionally samples five pixels: if post-processing returns black, it's switched off for the session.
- **Dual-GPU laptops.** The canvas no longer requests the high-performance GPU, which on some Windows laptops renders on one adapter and composites on the other. The dark stage has its own deep-space background, so a canvas that isn't drawing never shows a white sweep.

### Site twins groundwork (switched off)

- The factories, warehouses (godowns) and ships behind the three live shipments are defined as data in `src/data/sites.ts`, with store state for entering and leaving one, and globe anchors that turn a close zoom into a walk-in.
- The building blocks for those scenes are in `src/components/sites/`: CC0 HDRIs for image-based lighting (in `public/textures/hdri/`), procedural PBR textures, a cutaway that dissolves walls and roofs as the camera passes through, and instanced props (pallets, racking, a forklift, a 40′ container, high-bay lights).
- `SITE_TWINS` is `false` until the scenes are finished, so the Control Tower behaves exactly as before.

### Control Tower redesign

The redesign started with an audit and ended with a photoreal globe and a decluttered HUD. The audit, before screenshots and measurements are in [`docs/redesign/AUDIT.md`](docs/redesign/AUDIT.md).

- **Audit.** An Impeccable design audit scored the old Control Tower 12/20. It measured screenshots at four viewports, label overlaps, draw calls, texture memory and the first frame.
- **Ten more trade corridors (14 in all).** These cover the Pacific, the Americas, Australia, Africa and the Arctic:
  - five sea lanes: Shanghai–Long Beach, Chancay–Shanghai, Mundra–Santos, Newcastle–Krishnapatnam, San Antonio–Philadelphia via Panama;
  - four air lanes: Hyderabad–Chicago over the pole, Nairobi–Amsterdam, Bogotá–Miami, Mumbai–Lagos;
  - the China–Europe rail line to Duisburg.

  Lanes are tinted by mode, drawn as hairlines, and brighten on hover. Three new watch-list shipments ride them. A test checks that every sea lane stays off land.
- **HUD restructure.** Nine floating surfaces became four persistent ones plus a small lens control. At 1366×768, the free area around the globe grew from 33.9% to 59.2%; at 1920×1080 it is 69.5%. Every action stays within two clicks. `shell/hudLayout.ts` is the single source of HUD geometry, so the globe re-centres whenever a panel opens. The context panel becomes a bottom sheet below 1100 px.
- **Accessibility.** The redesign added:
  - an `h1`, a `main` landmark and a proper heading structure;
  - real tabs, and a radio group for the role picker;
  - status text that passes AA contrast;
  - a pause control for globe motion.
- **Label priority and collision.** Every globe label has a priority (the telemetry pin first, ambient endpoints last). Every third frame, the projector places labels greedily. A label that would overlap another or sit under the HUD fades out. Measured at 1366×768 and 390×844: 0 overlapping labels and 0 under the HUD, down from up to 8 of each.
- **The real Earth from orbit.** This is now the default stage:
  - NASA *Blue Marble* day map (8k, or 4k on smaller GPUs), *Black Marble* night lights and relief normals;
  - a generated cloud layer, a single-scattering atmosphere, stars and threshold bloom;
  - one sun direction that drives the surface, clouds, atmosphere and light. It is either cinematic or, with **Real sun**, the true subsolar point for the timeline's hour;
  - textures in KTX2 (Basis) with WebP fallbacks, and the transcoder served locally.

  `?globe=classic` keeps the original porcelain globe.
- **Performance tools.** The `?perf=1` overlay, plus capture scripts that re-take the audit's views after a change (`scripts/redesign-*.cjs`).

### Polish and submission

- **UI polish.** Secondary text passes 4.5:1 contrast on every surface. Page headers are cleaner. Phones get a bottom tab bar. The Shipments table no longer clips, and it has an empty state for searches.
- **Logithon 2026 deliverables.** A 12-slide deck (PPTX and PDF) with presenter notes, an 89-second explainer video, and a 3-minute narrated video combining the explainer with a walkthrough of the deck and prototype. All are in [`deliverables/`](deliverables/README.md).
- **Project skills.** The Impeccable design skill and a set of motion-graphics skills live in `.claude/skills/`, for use with Claude Code.

### Earlier phases

- **Phase 9: Flagship polish and interactive dashboards.** Glass panels, a porcelain backdrop, counting numbers (`CountUp`) and the radar aura on the globe. Every dashboard gained its interactions: Shipments filters and **+ New Shipment**, the Documents trace and scan, the Partners sliders, Comms quick-inserts and replies, Financials milestone proofs and the what-if, and the mode-shift simulator and CBAM certificate.
- **Seven-workspace operating system.** The rail, real URLs, and the six dashboards around the Control Tower, all on one store.
- **Multi-route trade network and zoom level of detail.** Three live shipments, ambient corridors, route picking, vehicles, coastlines and port dioramas.
- **Command-centre HUD.** Document X-Ray, the cargo twin and the driver-phone simulator.
- **Light studio restyle** of the globe, and the logistics spatial layer.
- **Baseline.** The `fusion_earth` globe (the CLIMATRIX India globe), imported as the starting point. Its original climate modules are preserved in the first commit.

## Architecture

```
src/
  App.tsx                   Shell: rail, routing, the persistent globe, lazy dashboards
  data/shipment.ts          Seeded universe: parties, places, routes, milestones, documents,
                            escrow, disruptions + recovery options, ports, ULIP connectors
  data/fleet.ts             The three live shipments (parties, camera zones, docs, escrow)
                            and the 14 ambient corridors
  data/lanes.ts             The four bookable lanes behind "+ New Shipment"
  data/portfolio.ts         Watch-list shipments on the ambient corridors, KPI trends
  data/partners.ts          Marketplace partners, per-shipment quotes, badge logic
  data/comms.ts             Channels and the seeded conversation history
  data/finance.ts           Landed-cost lines, static invoices, FX
  data/xray.ts              Per-shipment document sets for the diff studio
  data/sites.ts             Factories, godowns and ships for the site twins (SITE_TWINS flag)
  data/vectors.json         Coastline / border polylines (lazy-loaded chunk)
  lib/schedule.ts           Pure time model: legs, cargo position at any hour, milestone
                            status, baton holder, escrow; unit-tested
  lib/fleet.ts              Schedules for the air shipment and the Mundra customs hold
  lib/route.ts              Dense route polylines with elevated hops between chokepoints
  lib/routes.ts             The seven workspaces and their URLs
  lib/stage.ts              Dark orbital vs classic stage (?globe=classic|orbital)
  lib/sun.ts                Subsolar point (NOAA) for the real-sun mode
  lib/iso6346.ts, hash.ts   Container check digits; SHA-256 with a fallback
  store/shipment.ts         Single Zustand store + actions: shipment workflow, navigation,
                            partner assignments, comms, site state; useSchedule / usePlan
  components/globe/         R3F scene: photoreal globe core (NASA maps, LOD hand-off to the
                            mask surface), clouds, scattering atmosphere, stars, bloom
                            (SpaceStage), the shared sun, camera rig, corridor arcs, vehicles,
                            route picking, vector lines, port dioramas, sonar, pillars, ULIP
                            pulse, the anchor projector with label priorities and collision,
                            GlobeHealth (graphics failure detection and recovery) and the
                            ?perf=1 probe
  components/overlay/       DOM labels, corridor tooltip and the telemetry pin, on 3D anchors
  components/hud/           Command bar, context panel (Next step + tabs, one panel model for
                            all shipments), lens control + Layers, timeline + escrow,
                            Co-Pilot, toasts, popover/menu primitive
  components/shell/         Navigation rail, layout constants, and hudLayout.ts: the one
                            source of HUD geometry for the panels and the globe's framing
  components/dash/          Dashboard kit (page frame, glass cards, gauges), portfolio hook,
                            multi-modal progress track, document status
  components/pages/         The six dashboards, each lazy-loaded as its own chunk
  components/xray/          Document X-Ray studio (modal on the globe, full page in /documents)
  components/twin/          Orbital-to-container cargo twin (lazy-loaded)
  components/phone/         Driver magic-link simulator
  components/sites/         Site-twin building blocks: textures, props, lighting, cutaway
```

Design decisions that matter:

- **One store, seven views.** Navigation, partner assignments and comms live in the same Zustand store as the shipment workflow. Workflow actions (resolving documents, gate-in, LEO, disruptions, recoveries) also post into the comms channels, so every dashboard reads the same facts.
- **The globe is never unmounted.** Leaving the Control Tower fades it out and sets the R3F `frameloop` to `never`, so a dashboard costs no GPU time and coming back is instant. On return, the clock delta is reset. That way a camera flight queued from a dashboard ("Track on 3D Globe") plays out on screen instead of jumping to its end.
- **One schedule, many views.** The globe, pin, timeline, escrow, baton, KPIs and Co-Pilot all derive from `buildSchedule()`, so a disruption or recovery can never leave two views disagreeing. The Co-Pilot runs each recovery option through the same function, so the trade-offs on its card are exactly what the arc shows after you execute one.
- **The camera moves; the planet stays put.** Geography is fixed in world space. Flights travel along great circles with an altitude bump. A screen-space `setViewOffset` keeps the globe centred in the space the HUD leaves free, using the geometry from `hudLayout.ts`.
- **Two stages, one scene.** The photoreal orbital stage and the classic light studio share the same arcs, vehicles, labels and dioramas. The photoreal layers tone-map inside their own shaders, so arcs and markers keep their exact token colours on both stages. Below an altitude of about 0.12, the photoreal surface cross-fades to the mask surface, so port scale keeps its detail patches.
- **Screen-space tubes.** The arcs are re-inflated to a fixed pixel width in the vertex shader, and the shadow pass uses the same inflation. Routes stay crisp from orbit down to the JNPT gate, and their shadows match.
- **No `<Html>` roots.** drei's `<Html>` creates a React root for each label, which React 19 reports as an error when it unmounts. Instead, overlays live in the normal DOM tree, and a single projector inside the canvas writes their positions.
- **Level of detail from altitude.** `frame.ts` computes the camera altitude once per frame, and every level-of-detail blend reads from it: vehicles, coastlines, borders, waves, fine relief, arc thinning and the height of ground legs. Each effect cross-fades rather than popping in.
- **A masked detail surface.** At port scale, a land/coast/shelf mask drives the globe material's roughness, shelf tint and relief. The mask is a global texture plus six high-resolution port patches, and a patch is sampled only when the camera is low enough to need it and the patch faces the camera.
- **Picking in screen space.** Because the arcs are inflated in the shader, raycasting their thin geometry would miss. Instead, route samples are projected to the screen and the pointer is tested against each segment in pixels, skipping anything behind the globe.
- **Fail visibly, not black.** `GlobeHealth` listens for context loss, shader compile errors and black frames, and `healthState.ts` shares the first failure with the stage notice. Shaders avoid undefined maths (`pow` of a negative base) that some drivers turn into NaN.

## Repository layout

| Path | What's there |
| --- | --- |
| `src/` | The app (see [Architecture](#architecture)) |
| `public/textures/earth/` | NASA-derived Earth maps (KTX2 + WebP fallbacks) |
| `public/textures/hdri/` | CC0 HDRIs for the site twins (Poly Haven via pmndrs/assets, licence included) |
| `public/basis/` | The Basis Universal transcoder for KTX2 textures |
| `scripts/earth-textures/` | `prepare.py` + `encode.mjs`: rebuild `public/textures/earth/` from the NASA sources |
| `scripts/gen-*.mjs` | Regenerate the land paths, vectors and globe dots |
| `scripts/redesign-*.cjs` | Playwright capture, metrics and perf scripts used by the redesign audit |
| `docs/redesign/` | The Control Tower audit and its before screenshots and metrics |
| `deliverables/` | Logithon 2026 deck (PPTX + PDF), the videos, narration scripts and their sources |
| `.claude/skills/` | Project skills for Claude Code (Impeccable design, motion graphics, sound effects) |
| `PLAN.md` | The build plan and its verification log |

## Testing and verification

```bash
npm test
```

There are 57 tests in five files:

| File | Covers |
| --- | --- |
| `src/lib/schedule.test.ts` | Baseline schedule, statuses, baton and escrow, disruptions and recovery, fleet schedules, ISO 6346, SHA-256 fallback, data integrity |
| `src/lib/dashboards.test.ts` | Routes, partner scoring, workflow actions from the dashboards, comms, finance |
| `src/lib/phase9.test.ts` | Lane templates, partner marketplace |
| `src/data/ambient.test.ts` | Ambient corridors, and every sea lane staying off land at 10 km steps |
| `src/lib/sun.test.ts` | The subsolar point |

`npm run typecheck` and `npm run lint` should also pass before a commit. The `scripts/redesign-*.cjs` scripts re-capture the audit's views and performance numbers with Playwright; `redesign-capture.cjs` fails if it finds overlapping labels.

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| The globe area is black or shows a notice | Click **Reload globe**. If it comes back, try **Use the classic globe** (`?globe=classic`) or update the graphics driver. The notice names the GPU in use. |
| "This browser cannot draw the 3D globe" | Use a current Chrome, Edge, Firefox or Safari, and check that hardware acceleration is on in the browser settings. |
| The globe is slow | Open `/?perf=1` to see the frame rate. On laptops, plug in the power. `?globe=classic` is lighter. |
| A dashboard URL gives 404 on a deployed copy | Configure the host's SPA fallback to `index.html`. |
| `npm install` fails | Check `node -v` is 22.5 or newer. |

## Notes, data and credits

- **The data is fictional:** companies, people, vessel and document numbers. Coordinates, UN/LOCODEs and ULIP connector names are real. The container number passes ISO 6346 check-digit validation.
- **Timing.** Demurrage accrues on a demo clock (1 s = 1 h) so the counter visibly moves. Everything else runs in real time from page load.
- **Terrain.** At port scale, the land relief is procedural noise shaped by the land mask, not a real elevation model. Container yards and cranes are stylised, not surveyed layouts.
- **Camera.** Zoom uses the `camera-controls` rig, damped through `smoothTime`. Orbit and dolly speeds scale with altitude, and the minimum distance stops 16–20 km above the surface.
- **Partners.** Partner names (Maersk India, BlueDart Global, Allcargo Multimodal, DHL Global Forwarding) are used for illustration only. Their quotes, scores, contacts and volumes are invented demo data, and the marketplace page says so.
- **Animated numbers.** KPIs, prices, ETAs and balances count up to new values (`CountUp`) by animating the text node directly, so a ticking number costs no React renders.
- **Illustrative figures.** The demurrage what-if tariff, the mode-shift factors (electric rail on an Indian grid mix, LNG −15%, 30% SAF −24%) and the lane rates are illustrative.
- **CBAM.** The CBAM statement is a voluntary embedded-emissions statement: CN 8708 is not in CBAM Annex I. The embedded-emission factors are illustrative; transport CO₂e comes from the schedule engine.
- **Earth imagery:** NASA Earth Observatory / Visible Earth, public domain. Please credit "NASA Earth Observatory".
  - Day: *Blue Marble: Next Generation*, July 2004, with topography and bathymetry (Reto Stöckli, NASA Earth Observatory).
  - Night lights: *Black Marble 2016* (NASA Earth Observatory, Suomi NPP VIIRS).
  - Relief normals: derived from the same Blue Marble release, by dividing its topography-shaded product by the unshaded one.
  - Clouds: generated (seamless 3D noise shaped by cloud climatology), because the Blue Marble cloud layer couldn't be downloaded in the build environment. Dropping NASA's cloud mosaic into `scripts/earth-textures/` replaces it.
- **HDRIs:** Poly Haven, CC0, via `@pmndrs/assets`; see `public/textures/hdri/LICENSE-pmndrs-assets.txt`.
- **Design skill:** Impeccable (github.com/pbakaus/impeccable, Apache-2.0), with its licence and notice in `.claude/skills/impeccable/`.
- **Origin:** built on the `fusion_earth` globe. The original CLIMATRIX climate modules are preserved verbatim in the repository's first commit.
