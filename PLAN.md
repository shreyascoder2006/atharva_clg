# One Shipment, One Digital Platform: Implementation Plan

A light-themed command centre that connects the Exporter, Freight Forwarder, Customs Broker (CHA) and Transporter around a single live export shipment: **Chakan (Pune) → JNPT → Red Sea / Suez → Rotterdam → Duisburg**.

## Phase 0: What already exists

| Area | Finding |
| --- | --- |
| Build | Vite 7, React 19.2, TypeScript 5 (strict, `noUnused*`), Tailwind v4 via `@tailwindcss/vite`, alias `@/* → src/*` |
| 3D engine | three 0.186 + @react-three/fiber 9 + drei 10 (`CameraControls`, `Html`, `Stars`) + @react-three/postprocessing (Bloom, Vignette) |
| State | Zustand 5 (`store/ui.ts` for UI state and the playhead, `store/sim.ts` for the climate engine) |
| Globe core | `GlobeScene.tsx` holds the Canvas and a globe group with `GlobeCore` (opaque sphere), `Graticule` (wireframe sphere) and `LandDots` (9,796 Fibonacci land dots from `data/globe-dots.json`, custom point shader), plus `Atmosphere` (BackSide Fresnel rim shader). `lib/geo.ts` has `latLonToVector3`. The arcs use TubeGeometry with a shader-driven reveal and comet. |
| Domain layers | `CompanyMarkers`, `HazardFootprint`, `PropagationArcs` and `HoverLabel` all depend on the CLIMATRIX climate engine (`src/engine`). |
| Unreachable code | `pages/`, `layout/`, `workspace/`, `components/graph/`, `ScenarioConsole`, `PresentationOverlay`, `store/useScenarioStore` and most of `lib/` are never imported from `main.tsx`. |
| Baseline health | `npm run build` **fails**: TS6133 unused imports in the orphaned `workspace/` module. There is no lint script and no test script. |

## Decisions

1. **Keep the globe core and restyle it** for the light studio look:
   - `GlobeCore` becomes a lit, matte ice-blue sphere carrying an off-white land texture. The texture is generated at runtime from precomputed Natural Earth paths, plus a high-resolution detail texture for the Western India region where the Customs Broker and Transporter camera zones sit.
   - `Graticule` becomes clean latitude/longitude line loops instead of a triangulated wireframe.
   - `LandDots` keeps its geometry and shader structure but uses normal blending, a slate tint and LOD fading.
   - `Atmosphere` uses normal blending and a soft cobalt-white rim.
   - Stars, Bloom and Vignette are removed. They read as "dark space" and wash out a light background. Native MSAA comes back now that the composer is gone.
2. **Replace the climate domain** (engine, climate layers, pages and data) with the logistics domain. The verbatim original stays in the first commit (`d23708b`), so nothing is lost.
3. **Camera choreography**: the globe group stops spinning. Geography is fixed in world space and the camera moves instead, which keeps `geo → world` deterministic for flights, pins and labels. `CameraControls` stays as the input layer. A custom tween flies the camera between role zones along great circles with an altitude bump. A screen-space `setViewOffset` keeps the globe centred in the area the HUD leaves free.
4. **One Zustand store** (`store/shipment.ts`) holds the role, lens, clock, scrub time, actual milestone completions, document state, disruption and recovery state, escrow, the sonar queue, toasts and the activity feed. **Pure functions** in `lib/schedule.ts` derive the leg schedule, the cargo position at any hour, milestone states, the baton holder and escrow states. They are unit-tested with Vitest.
5. **No backend.** All data is pre-seeded in `data/shipment.ts`: fictional parties, real UN/LOCODEs and coordinates, an ISO 6346-valid container number and GLEC-style emission factors.

## Phased file-level plan

### Phase 1: Foundation and cleanup
- Delete the climate-only modules: `src/engine`, `src/pages`, `src/workspace`, `src/layout`, `src/components/graph`, `ScenarioConsole`, `PresentationOverlay`, `PageHeader`, the old climate stores and libs, the climate JSON, `public/geo`, `data/` and the climate `docs/`.
- `package.json`: drop unused dependencies (maplibre, react-map-gl, xyflow, dagre, echarts, recharts, router, postprocessing, fontsource, duplicate framer-motion). Add the `typecheck`, `lint` and `test` scripts and the ESLint flat config.
- `src/index.css`: light design tokens (`#F4F7FB → #E6EEF8` studio gradient, ink and slate text, cobalt, emerald, amber and crimson) and `.glass` liquid-glass surfaces.
- `index.html`: title and metadata.

### Phase 2: Data, schedule and store
- `src/data/shipment.ts`: parties, nodes, leg geometry (route variants: expressway / NH-48 / rail; Suez / Cape / sea-air), milestones, documents (with the seeded **12,400 kg vs 12,850 kg** gross-weight discrepancy), escrow, port congestion, ULIP connectors, disruption scenarios and AI recovery options.
- `src/lib/geo.ts` (extended): slerp, great-circle densify, haversine distance.
- `src/lib/route.ts`: dense route polylines with an altitude profile (elevated hops between chokepoints, and road and rail hugging the ground).
- `src/lib/schedule.ts`: pure schedule and position logic. `src/lib/schedule.test.ts` covers it.
- `src/store/shipment.ts`: the store and all actions (role, lens, scrub, resolve documents, gate-in, clearance, disruption, recovery, reset).

### Phase 3: Globe spatial layer
- `components/globe/GlobeScene.tsx`: Canvas, studio lights with camera-following key-light shadows, and layer composition.
- `globe/landTexture.ts` and `scripts/gen-land-paths.mjs` → `data/land-paths.json`: the land and coastline textures.
- `globe/CameraRig.tsx`: role-zone flights, constraints, view offset, idle sway and the dive.
- `globe/CorridorArcs.tsx`: luminous multi-modal arcs (core plus halo tubes), tracer comets, completed and forecast colouring, crimson alert ranges, the carbon heatmap and a draw-on reroute.
- `globe/SonarField.tsx`: expanding concentric surface ripples.
- `globe/CongestionPillars.tsx`: translucent light columns whose height follows dwell time and whose colour follows congestion.
- `globe/CargoMarker.tsx`: the cargo marker and the 3D-anchored frosted telemetry pin.
- `globe/UlipPulse.tsx`: API connector nodes and data beams feeding a platform hub.
- `globe/PlaceLabels.tsx`: hub labels with horizon occlusion.

### Phase 4: HUD
- `hud/TopBar.tsx` (shipment card, toolbar), `hud/RoleSwitcher.tsx` (frosted pill with a sliding indicator).
- `hud/WorkspacePanel.tsx`: the role-morphing, RBAC-filtered actions, documents and KPIs, and the live feed.
- `hud/LensDock.tsx` and `hud/LensCard.tsx`: Operations, Risk / Demurrage, Carbon (Scope 3) and ULIP / API Pulse.
- `hud/TimelineScrubber.tsx` (−48h → LIVE → +96h) and `hud/EscrowBar.tsx`.
- `hud/DisruptionMenu.tsx`, `hud/DemurrageCounter.tsx`, `hud/CoPilotCard.tsx`, `hud/Toasts.tsx`.

### Phase 5: Modals and simulators
- `xray/DocXrayModal.tsx`: three paper cards, measured SVG Bézier connectors, the discrepancy pulse, and "Resolve with AI & Re-Sync" with a real SHA-256 (WebCrypto) e-BL stamp.
- `twin/CargoTwinModal.tsx` and `twin/ContainerScene.tsx`: the orbital-to-container dive, a 40′HC wireframe cutaway on a studio grid, pallets by inspection status, and live IoT sparklines.
- `phone/DriverPhone.tsx`: the magic-link driver chat. Gate-in sends an emerald sonar at JNPT, passes the baton to the CHA and releases the escrow.

### Phase 6: Verification
- `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`.
- Start the dev server and run a Playwright smoke script that walks through each role, the X-Ray fix, a disruption and its recovery, the driver gate-in and the twin. It fails on any console error and takes screenshots for visual tuning.

### Phase 7: Multi-route network and zoom detail
- **Fleet model.** `data/fleet.ts` and `lib/fleet.ts` add SHP-2611-0519 (BLR → FRA by air) and SHP-2611-0494 (Surat → Mundra → Jebel Ali, under a customs hold), plus four ambient corridors. `lib/schedule.ts` is generalised over shipments, and the store holds a `selected` id.
- **Selection.** The left sidebar gets a Shipments tab, and `RoutePicker` does screen-space route picking. Selecting a shipment flies the camera and re-targets the right panel, top bar, timeline, escrow and pin.
- **Rendering.**
  - `frame.ts` derives the altitude-driven LOD blends.
  - Arcs carry emphasis-weighted width and opacity.
  - `ShipmentMarkers` cross-fades dots into oriented low-poly vehicles with wakes and contrails.
  - The globe shader adds roughness, shelf tint, relief and wave bumps.
  - `VectorLines` draws coastlines and borders.
  - `PortDioramas` builds JNPT, Mundra, Rotterdam, Jebel Ali and Suez.
- **Camera.** The minimum distance is lowered to terminal level. Orbit and dolly speeds scale with altitude.

### Phase 8: Multi-dashboard operating system
- **Shell.** A collapsible navigation rail (72/240px) with an animated active pill, live badges and the active role. Routing is a store field kept in step with `history`. The Control Tower stays mounted, hidden with CSS, with its render loop paused off-route. Its HUD is offset by the rail width.
- **Dashboards.** Six lazily loaded pages on a shared kit: Shipments & Fleet Command, the Document Vault & AI X-Ray Studio (the X-Ray modal generalised to any shipment), the Partner Marketplace, the Comms & Escalation Hub, Financials (Demurrage & Escrow), and Sustainability & ULIP.
- **State.** New store slices for navigation, corridor focus, partner assignments and comms. Workflow actions now also post to comms. `partyOf` and `payeeOf` resolve reassigned forwarders for every view.

### Phase 9: Flagship polish and interactive dashboards

Phase 0 inspection for this brief: most of it is already shipped (phases 1–8). The 7 corridors, vehicles, dioramas, sonar, pillars, the HUD, twin, phone, rail, globe persistence and six dashboards exist. This phase covers only the gaps.

- **9a · Aesthetic tokens** (`index.css`, `dash/kit.tsx`, `shell/Sidebar.tsx`, `App.tsx`, `globe/LandDots.tsx`, `globe/CorridorArcs.tsx`)
  - Backdrop `#FAFCFF` → `#E6EFFA`.
  - Glass: `bg-white/80`, blur-xl, hairline border, specular inset edge + `0 12px 32px` shadow, on every panel.
  - Cobalt sliding nav pill; pulsing badges.
  - 6px fast page transitions.
  - Ocean roughness 0.3, land 0.92; ambient corridors at 0.28 opacity.
  - Amber for carbon-heavy legs.
  - A `CountUp` component for KPIs, ETAs and currency.
- **9b · Globe hero aura** (`globe/GlobeShadow.tsx`, `globe/ShipmentMarkers.tsx`, `overlay/GlobeOverlay.tsx`)
  - A diffused contact shadow under the globe, tracked in screen space.
  - A rotating radar ring on the surface beneath the selected vehicle.
  - A hairline tether from the telemetry pin.
- **9c · Shipments** (`pages/ShipmentsPage.tsx`, `dash/usePortfolio.ts`, `data/lanes.ts`, `lib/route.ts`, `globe/CorridorArcs.tsx`)
  - Filters: All / Active / At Risk / Cleared.
  - An expandable milestone mini-stepper per row.
  - A **+ New Shipment** modal that registers a runtime route and draws it on the globe.
- **9d · Documents** (`xray/DocXrayModal.tsx`, `pages/DocumentsPage.tsx`)
  - Hovering a field highlights its twins and connectors.
  - A **Run AI Verification Scan** beam.
  - A copy-hash toast.
- **9e · Partners** (`pages/PartnersPage.tsx`)
  - Priority sliders and presets (Lowest Cost / Fastest Transit / Greenest CO₂e) that re-score and re-rank the bids live.
- **9f · Comms** (`pages/CommsPage.tsx`, `store/shipment.ts`)
  - Clickable chips that route to the right workspace.
  - Composer quick-inserts: + Attach e-BL, + Ping Driver, + Escalate to CHA.
  - A 1.2s typing indicator and replies from the relevant role.
- **9g · Financials** (`pages/FinancialsPage.tsx`, `store/shipment.ts`)
  - **Simulate Milestone Proof** on the escrow pipeline, driving the real workflow actions.
  - A demurrage what-if slider (+0–72h) with an SVG cost curve.
  - A hoverable cost breakdown.
  - A **Preview Invoice** modal.
- **9h · Sustainability & ULIP** (`pages/IntegrationsPage.tsx`)
  - A per-leg mode-shift carbon simulator.
  - The **Generate EU CBAM Green Certificate** modal.
  - Emerald packets on the topology map.
  - A **Fire Live ULIP Webhook** button.
- **9i · Verification:** typecheck, lint, unit tests, build, the dashboard and Control Tower smoke tests, zero console warnings.

## Status

All nine phases are complete.

| Check | Result |
| --- | --- |
| `npm run typecheck` | clean |
| `npm run lint` | 0 errors, 0 warnings |
| `npm test` | 41/41 passing (schedule engine, fleet schedules, ISO 6346, SHA-256, routes, marketplace badges and priority presets, party reassignment, comms unread state and quick-insert replies, lane routes, new bookings, escrow proofs and their document gate) |
| `npm run build` | passes; vendors split into `three`, `r3f`, `motion` and `vendor`; twin, coastline vectors and each dashboard lazy-loaded |
| Dashboard OS smoke (Playwright, 28 checks: every route, back button, globe pause/resume, nothing covering the globe canvas, document resolve, partner assignment, comms posting as a role, disruption reaching Financials and Comms, Track on 3D Globe for live and watch-list shipments, rail toggle, keyboard navigation, mobile) | all pass · 0 console errors, 0 warnings |
| Phase 9 interaction checks (Playwright, 22): filters, milestone stepper, New Shipment → globe corridor → track, hover-linked fields, AI scan, priority presets, comms attach / ping driver / escalate to CHA / chip links, the four escrow proofs, what-if slider, invoice preview, mode shifts → CBAM Green Certificate, Fire Live ULIP Webhook | all pass · 0 console errors, 0 warnings |
| Control Tower smoke (Playwright, 42 UI steps across every role, lens, disruption, recovery, X-Ray, phone, twin, multi-route selection and zoom) | all 42 steps pass · 0 console errors, 0 warnings · route click selects 0519, wheel zoom reaches r = 1.0032 |

The verification surfaced and fixed these deviations from the plan:
- drei `<Html>` was replaced by a single-root anchor projector. React 19 logs an error when `<Html>` unmounts its per-label root.
- `PCFSoftShadowMap` was removed in three r183+. The scene uses `shadows="percentage"` with `shadow.radius`.
- `THREE.Clock` is deprecated in three r183+ and constructed inside R3F 9. Exactly that one warning is filtered through three's `setConsoleFunction`.
- Phase 7: sampling all six high-resolution land patches on every pixel halved the software-rendered frame rate. Patches are now switched by a uniform weight (altitude and facing), and anisotropy is capped at 8x.
- Phase 8: a fixed-position dialog inside the page transition wrapper (which is transformed) was positioned against the wrapper, not the viewport; the CBAM dialog is portalled to `document.body`.
- Phase 8: the empty dashboard container sat over the globe on the Control Tower and swallowed its drag, zoom and route clicks (HUD buttons, layered above it, still worked). The Control Tower smoke caught it. The container is now click-through, and the dashboard smoke asserts the canvas is on top.
- Phase 9: the first priority presets were too gentle. "Lowest Cost" and "Greenest CO₂e" each ranked Harbourline first on near-ties, because the secondary weights outvoted the named criterion. A unit test caught it, and the presets now lead decisively. For each shipment, the test checks that the winner is the best on the preset's own criterion.
