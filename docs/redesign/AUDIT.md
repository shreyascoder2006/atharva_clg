# Control Tower redesign · step 1 audit

The first step of the master prompt (photoreal globe + decluttered Control Tower): an Impeccable `audit` of the Control Tower (`/`), the before screenshots and measurements, the HUD inventory, and the plan to confirm before any code changes.

- **Before screenshots:** `before/<viewport>-<n>-<view>.jpg`. That's 4 viewports × (the 4 role zones, keys `1`–`4`, plus port scale over JNPT).
- **Raw numbers:** `before/before-metrics.json` (per screenshot) and `before/before-perf.json` (production build).
- **Re-capture after a change:** `scripts/redesign-capture.cjs` and `scripts/redesign-perf.cjs`. The after shots go to `after/` with the same file names, so the two folders compare side by side.

## Audit health score

Scope: the Control Tower (`/`) only, at 1366×768, 1600×900, 1920×1080 and 390×844. Evidence comes from the code, the rendered page, the Impeccable detector (source scan and rendered scan) and the measurements below.

| # | Dimension | Score | Key finding |
| --- | --- | --- | --- |
| 1 | Accessibility | 2 | Status text fails AA contrast (amber 2.8:1, emerald 3.3–3.7:1); there are no headings, and nonstop globe motion can't be paused |
| 2 | Performance | 3 | Strong architecture, but the land masks already hold about 98 MB of GPU textures (163 MB in all), over the redesign's budget before any photoreal map |
| 3 | Theming | 2 | Tokens exist and are mirrored into WebGL, but `hud/` hard-codes 30 `bg-white/*`, 17 hex and 53 `rgb()` values, which block the scoped dark stage |
| 4 | Responsive design | 2 | At 1366×768 the HUD leaves 33.9% of the viewport free, the timeline covers the Shipments card, and the panel hides the Forwarder's focus area |
| 5 | Implementation integrity | 3 | A coherent, product-specific system; the drift is repetition (the mismatch is signalled 10 times), nested cards and eyebrows on almost every block |
| **Total** | | **12/20** | **Acceptable: significant work needed** |

## Implementation integrity verdict

**Pass.** This is a product-specific system, not a template:
- One token set in `src/index.css` is mirrored into `src/lib/palette.ts` so the WebGL layer matches the CSS.
- Glass surfaces, monospaced tabular figures and the role colours are applied consistently.
- Every screen element carries real domain content (UN/LOCODEs, an ISO 6346 container number, RBAC-scoped actions).

The source detector flagged one advisory: an overshoot easing token that nothing uses. The rendered scan's findings are about text size, contrast, overlap and nesting, not generic UI.

The weakness is density. The same fact is repeated across surfaces, and that weakens hierarchy rather than coherence.

## Executive summary

- **Score: 12/20 (Acceptable).**
- **15 issues:** 0 P0, 6 P1, 7 P2, 2 P3.
- **Top issues:**
  1. HUD surfaces collide, and the globe gets a third of a laptop screen.
  2. Status colours fail AA contrast at the sizes used.
  3. Continuous motion has no pause, and reduced-motion is ignored outside CSS.
  4. The existing textures already exceed the redesign's GPU memory budget.
  5. The page has no heading structure, and the Simulate menu isn't keyboard-complete.
- **Next step:** the master prompt's phases 2–7, with the Impeccable passes listed under "Recommended actions" folded into them. Most P1s are fixed by the HUD restructure itself (phase 5).

## Baseline measurements

Captured with `scripts/redesign-capture.cjs` (dev server) and `scripts/redesign-perf.cjs` (production build), in headless Chromium with SwiftShader. Raw data is in `before/before-metrics.json` and `before/before-perf.json`.

| Metric | 1366×768 | 1600×900 | 1920×1080 | 390×844 | Brief's target |
| --- | --- | --- | --- | --- | --- |
| Unobstructed viewport (all HUD surfaces) | **33.9%** | 42.5% | 53.2% | 63.2% (panel hidden) | ≥55% at 1366 (panel open), ≥65% at 1920 |
| Persistent HUD surfaces | 9 | 9 | 9 (+ clock) | 7 + tab bar | ≤4 + lens control |
| Mismatch signals at the default zone | 6 text + 4 markers | same | 6 text + 4 markers | 1 | 3 |
| Overlapping label pairs (worst zone) | 8 (Transporter) | 4 | 4 | 4 | 0 |
| Labels hidden under the HUD (worst zone) | 8 (Forwarder) | 6 | 3 | 2 | 0 |

| Performance (production, 1600×900, median of 3) | Value |
| --- | --- |
| First frame | 1.37 s (CPU rendering) |
| Draw calls per frame | 58 at orbit; 131–137 at port scale |
| GPU texture memory (estimated) | 163 MB in 11 textures, of which the land masks are 98.4 MB (global 4096×2048 = 42.7 MB, 6 detail patches = 55.7 MB) |
| Shader programs | 15 |
| Transferred on load | 775 KB, with 0 image bytes (the surface is painted at runtime) |
| Frame time | 367 ms median (SwiftShader CPU; only comparable before vs after on this machine) |

## Detailed findings

### P1: major

**[P1] Status colours fail AA contrast**
- **Location:** `hud/ui.tsx:36–60` (`Chip`, 10px text on a 10% tint of the same hue); `hud/TopBar.tsx` (`Stat` sub-lines at 9.5px); the timeline's LIVE chip.
- **Category:** Accessibility.
- **Impact:**
  - The most important states are the hardest to read: "Doc mismatch" (amber) is 2.8:1, "on plan" and "LIVE" (emerald) 3.3–3.7:1, "In flight" (sky) 3.6:1, "Customs hold" (crimson) 4.1:1.
  - The rendered detector reports 9 failures and 3 near misses (cobalt at 4.4:1).
- **Standard:** WCAG 1.4.3 (AA).
- **Fix:** derive chip text from a darker step of each hue (or use ink text with a coloured dot), and re-tune for the dark stage.
- **Command:** `/impeccable colorize`.

**[P1] HUD surfaces collide and hide the globe's focus**
- **Location:** `App.tsx:248–278` (the left column, top bar and timeline offsets); `globe/Studio.tsx:104–109` (`ViewOffset` hard-codes right 404, left rail + 340, top 70, bottom 200).
- **Category:** Responsive.
- **Impact:**
  - **At 1366×768:**
    - The timeline sits on top of the Shipments card and covers its corridor list. The detector reports "Chennai → Colombo → Felixstowe" 87% occluded.
    - Only 33.9% of the viewport is free of HUD.
  - **The globe is framed for insets that don't match the real HUD.** The left column actually ends at rail + 390, so:
    - in the Forwarder zone, JNPT and 7 other labels sit under the panel;
    - at 390×844, the Workspace button overlaps the shipment card.
- **Fix:** one layout source of truth (`shell/hudLayout.ts`) that drives `ViewOffset`, the toasts and the CSS, plus the command-bar layout from the brief.
- **Commands:** `/impeccable layout`, `/impeccable adapt`.

**[P1] Continuous motion can't be paused, and reduced-motion only reaches CSS**
- **Location:**
  - `index.css:224` (a global 0.01ms kill);
  - Motion animations throughout `hud/` and `App.tsx`, with no `MotionConfig reducedMotion="user"`;
  - the WebGL layer (`CameraRig` idle sway and flights, comets, sonar, ULIP packets).
- **Category:** Accessibility.
- **Impact:**
  - The globe animates indefinitely next to the content, with no pause control.
  - Users who ask for reduced motion still get the camera flights, panel slides and blur transitions.
  - The CSS kill also removes useful state feedback, such as panel and chip transitions.
- **Standard:** WCAG 2.2.2 Pause, Stop, Hide (A); 2.3.3 (AAA).
- **Fix:**
  - Add a `reducedMotion` store flag that reads the media query.
  - Under it: shorten camera flights to fades, stop the idle sway and comet loops, and set `MotionConfig` to `user`.
  - Replace the global kill with targeted reductions that keep state changes visible.
  - Focus mode or the Layers popover gets a "Pause globe motion" toggle.
- **Command:** `/impeccable animate`.

**[P1] Texture memory is already over the redesign's budget**
- **Location:** `globe/landTexture.ts:75–93` (RGBA `CanvasTexture` masks with mipmaps).
- **Category:** Performance.
- **Impact:**
  - The brief caps GPU textures at about 150 MB including the masks. The masks alone are 98.4 MB and the scene totals about 163 MB.
  - An 8k day map (about 43 MB transcoded, with mips) plus 4k normal, night and cloud maps would push the total past 250 MB, which risks eviction or context loss on integrated GPUs and phones.
- **Fix:**
  - Pack the mask into fewer channels: R = land, B = shelf; the G and A channels can go to a separate small texture or be dropped.
  - Shrink or crop the two largest detail patches (westIndia and mumbaiPune, 41 MB together).
  - Defer the high-res patches until the camera is near.
  - Decide this before phase 2 encodes anything.
- **Command:** `/impeccable optimize`.

**[P1] No heading structure or main landmark on the Control Tower**
- **Location:** `hud/`, `overlay/`, `phone/`, `App.tsx`: there are zero `h1`–`h6` elements. Section titles are `Eyebrow` divs (`WorkspacePanel.tsx:162`).
- **Category:** Accessibility.
- **Impact:** screen-reader users can't jump between the shipment, Next step, KPIs and documents. The dashboards have `<main>`; the tower doesn't.
- **Standard:** WCAG 1.3.1 and 2.4.6.
- **Fix:**
  - A visually hidden `h1` ("Control Tower · SHP-2611-0482").
  - `h2` for the panel sections.
  - A `main` landmark around the globe region.
- **Command:** `/impeccable harden`.

**[P1] The Simulate menu and the tab strips aren't keyboard-complete**
- **Location:** `hud/TopBar.tsx:335–383` (`DisruptionMenu`); `TopBar.tsx:187` (`RoleSwitcher`); `LensDock.tsx:72` (`SidebarCard`).
- **Category:** Accessibility.
- **Impact:**
  - Below 1024px, the Simulate trigger is an icon and a chevron with no accessible name.
  - `Esc` doesn't close the menu, focus doesn't move into it, and it has no `aria-haspopup` or menu semantics.
  - Both tab strips use `role="tab"` without tab panels or arrow-key roving.
- **Standard:** WCAG 4.1.2 and 2.1.1.
- **Fix:**
  - Give the menu trigger a name, add `aria-haspopup="menu"`, close on `Esc`, and manage focus.
  - Make the role switcher a radio group (the role is a mode, not a tab).
- **Command:** `/impeccable harden`.

### P2: minor

**[P2] One fact, many places**
- **Category:** Implementation integrity.
- **Impact:**
  - The document mismatch shows as 6 text mentions plus 4 markers at the default zone.
  - Shipment ID, route and ETA appear 4 times each; the active role 3 times; escrow and CO₂e twice each.
  - X-Ray and Twin each have 3 entry points.
  - The detector also found 6 cards nested inside cards in the panel.
  - Nothing reads as most important, because everything is said everywhere.
- **Fix:** the inventory below gives every fact one home (the mismatch keeps 3).
- **Command:** `/impeccable distill`.

**[P2] Globe labels collide and hide under the HUD**
- **Location:** `globe/anchors.ts` (no collision handling); `globe/placeSpecs.ts`.
- **Category:** Responsive.
- **Impact:**
  - At orbit, the telemetry pin covers Jebel Ali and Mundra (the detector reports Jebel Ali 86% occluded).
  - In the Transporter zone at 1366×768, 8 label pairs overlap: Talegaon, Lonavala and Khandala under the pin, plus the three diorama micro-labels with each other.
- **Fix:** priorities and a greedy screen-space overlap test, as in brief §2.3.6.
- **Command:** `/impeccable layout`.

**[P2] Type is too small and too flat**
- **Location:** 72 sub-11px size classes in `hud/`, `overlay/` and `phone/`; the rendered scan counts 143 text nodes under 12px, some as small as 6.8px (scaled diorama labels).
- **Category:** Implementation integrity.
- **Impact:**
  - At 9–10.5px, uppercase tracked eyebrows open almost every block.
  - Six status hues compete, so hierarchy comes from colour noise rather than size and weight.
- **Fix:** an 11–12px floor for data and 13px for body; one eyebrow per section; neutral normal states.
- **Commands:** `/impeccable typeset`, `/impeccable quieter`.

**[P2] Hard-coded colours block the dark stage**
- **Location:**
  - In `hud/`: 30 `bg-white/*`, 17 hex literals, 53 `rgb()` values;
  - in `phone/`: 6, 19 and 9;
  - inline `#0f172a` and `#475569` in `RoleSwitcher` (`TopBar.tsx:197`);
  - the `Chip` and `Stat` inline styles.
- **Category:** Theming.
- **Impact:** a `[data-stage="dark"]` token override can't reach these, so dark glass would render with white islands.
- **Fix:** semantic surface and text tokens (`--surface-glass`, `--text-strong`, …) consumed through classes, before the dark override.
- **Command:** `/impeccable colorize`.

**[P2] The panel re-renders every second**
- **Location:** `WorkspacePanel.tsx:280` (`RoleActions`), `WorkspacePanel.tsx:415` (`RoleKpis`), `FleetWorkspace.tsx:21`: each calls `useShipment()` with no selector.
- **Category:** Performance.
- **Impact:** every store change re-renders the action list and KPIs. That includes the 1 s clock tick and every ULIP event (every 5–8 s).
- **Fix:** selectors with `useShallow`.
- **Command:** `/impeccable optimize`.

**[P2] Compositing cost over a live canvas**
- **Location:**
  - 23 `.glass` and 8 `.glass-strong` surfaces (`backdrop-filter: blur(24–28px) saturate(1.5)`) over a canvas that redraws every frame;
  - animated `filter: blur()` on the panel body (`WorkspacePanel.tsx:74–76`) and on the whole globe container (`App.tsx:240`);
  - permanent `will-change: transform, opacity` on every anchor (`anchors.ts`, `useAnchorRef`).
- **Category:** Performance.
- **Impact:** every frame, the compositor re-blurs every glass region; integrated GPUs pay for it in frame time.
- **Fix:** fewer persistent surfaces (the redesign does this), no animated blur, and `will-change` only on anchors that are moving.
- **Command:** `/impeccable optimize`.

**[P2] The land edge stair-steps at port scale**
- **Location:** the JNPT close-ups (`before/*-3-broker.jpg`, `before/*-5-jnpt-port.jpg`).
- **Category:** Implementation integrity.
- **Impact:** the mask's land edge shows pixel steps, with a second, smooth vector coastline offset beside it. Acceptance #7 asks for coastlines within about 2px.
- **Note:** seen in the SwiftShader render; to verify on a GPU before phase 2 changes the hand-off.
- **Command:** `/impeccable polish`.

### P3: polish

**[P3] Unused overshoot easing token**
- **Location:** `index.css:36`, `--ease-spring`.
- **Detail:** the source detector's only finding. Nothing uses it.
- **Fix:** remove it.
- **Command:** `/impeccable polish`.

**[P3] "Go live" reads as broken while live**
- **Location:** `hud/Timeline.tsx`.
- **Detail:** the disabled state is white on pale emerald, about 1.5:1. Disabled controls are exempt from contrast rules, but it looks like an error.
- **Fix:** hide it while live, or show a neutral "Live" state.
- **Command:** `/impeccable polish`.

## Patterns and systemic issues

- **Every status hue is used as text.** It's used for 10px text on its own 10% tint, which fails AA by construction. The fix is one rule in `Chip` and `Stat`, not 30 edits.
- **Layout constants are duplicated in four places:** `ViewOffset`, the App toast container, the timeline wrapper and the panel classes. They drifted apart (404 vs 400, 340 vs 390), which causes both the collisions and the off-centre framing.
- **Surface colour is written as literals instead of tokens across the HUD.** It works for one theme and blocks the second.
- **Facts are pushed to every surface** instead of having one home each.

## Positive findings

- **Architecture worth keeping.**
  - The globe is never unmounted, and `frameloop` is `'never'` off-route.
  - Dashboards are lazy-loaded.
  - `CountUp` writes the text node directly.
  - One `AnchorProjector` writes transforms only when they change.
  - Picking is in screen space.
  - 0 console errors or warnings in all 20 captures.
- **Accessibility groundwork.**
  - A global `:focus-visible` ring.
  - The timeline is a real slider (`role="slider"`, value text, arrow / `Shift` / `Home` / `End` / `L` keys).
  - Toasts are `aria-live`, icon buttons carry labels, and the rail badges are in the `aria-label`s.
  - The hidden tower is `inert` and `aria-hidden`.
  - `CountUp` honours reduced motion.
- **The token system is mirrored into WebGL** (`palette.ts`), so a colour change can't split the 2D and 3D layers.
- **Load is light:** 775 KB transferred and no image downloads.

## Recommended actions

Each maps to a phase of the plan below.

1. **[P1] `/impeccable layout`** (phase 5): `hudLayout.ts`, the command bar, the 360px context panel and the 56px timeline. This fixes the collisions and framing, and phase 6 adds label priorities and collision.
2. **[P1] `/impeccable harden`** (phase 5): headings and a `main` landmark; the Simulate menu's name, `Esc` and focus; the role radio group.
3. **[P1] `/impeccable colorize`** (phases 3 and 5): contrast-safe status text, semantic surface tokens, then the `[data-stage="dark"]` override.
4. **[P1] `/impeccable optimize`** (before phase 2): pack and crop the land masks to make room under the texture budget. Later: selector subscriptions, no animated blur, scoped `will-change`.
5. **[P1] `/impeccable animate`** (phases 3 and 7): a reduced-motion path for the WebGL layer and Motion, plus a pause control.
6. **[P2] `/impeccable distill`** (phase 5): one home per fact; flatten the nested cards.
7. **[P2] `/impeccable typeset`** (phase 5): the type floor, one eyebrow per section, neutral normal states.
8. **[P3] `/impeccable polish`** (phase 7): the final pass, including the port-scale coastline check and "Go live".

Re-run `/impeccable audit` after phase 7 and compare it with this score.

## HUD inventory: what each surface shows, and where it moves

Every element on the Control Tower today, the fact it carries, and its home in the target layout (master prompt §2.2–2.3). Nothing is dropped; "→ overflow" means the `⋯` menu in the command bar.

### Persistent surfaces today (9)

| # | Surface (file) | What it shows | Moves to |
| --- | --- | --- | --- |
| 1 | **Rail** (`shell/Sidebar.tsx`) | 7 workspace links, live badges (Documents red dot = mismatch, Comms unread, Financials amber dot = demurrage, Tower crimson pulse = disruption), active-role avatar, `[` collapse | **Stays.** Cross-fades dark/light **[A]**. On the Control Tower only: hide the Documents dot (mismatch is said elsewhere) and the role avatar (the command bar owns role). Both stay on the dashboards. |
| 2 | **Shipment card** (`hud/TopBar.tsx → ShipmentCard`) | Brand title block; selected ID + status chip + route; six-field summary (container, HS code, gross, ETA, legs, CO₂e) | Brand block **deleted** (the rail logo carries it). ID, status and route go to the **command-bar shipment switcher**. The six fields go to the **panel Overview tab**. |
| 3 | **Lens dock** (`hud/LensDock.tsx → LensDock`) | Ops / Risk / CO₂e / ULIP lens buttons | **Horizontal lens control**, bottom-left above the timeline, with a **Layers** popover beside it. |
| 4 | **Shipments / lens card** (`hud/LensDock.tsx → SidebarCard`) | Tab 1: 3 shipment rows (chip, ETA, progress), Network corridors toggle and the 4 ambient lanes. Tab 2: the active lens body (Ops: baton relay and mode legend; Risk: congestion metrics; Carbon: per-leg CO₂e; ULIP: event stream). | Shipment rows go to the **switcher popover** (⌘K). Network corridors go to **Layers**, grouped by mode (14 lanes after Part 3). The lens bodies go to a **legend card** (at most 280px) above the lens control, shown only for non-Ops lenses. The Ops legend opens by clicking the active Ops segment. |
| 5 | **Role switcher** (`TopBar.tsx → RoleSwitcher`) | 4 roles, the active label, a baton-holder dot | **Command bar, centre.** Active avatar and name; the other three as avatars with tooltips; keys `1`–`4`. |
| 6 | **Toolbar** (`TopBar.tsx → Toolbar`) | IST clock (≥1600px only), X-Ray (with a mismatch badge "1"), Twin, Simulate menu, Reset | Clock and **Simulate** stay visible on the command bar's right. X-Ray, Twin, Reset → **overflow** (the X-Ray badge is dropped). The overflow also gains Driver phone, Real-sun toggle and Focus mode. |
| 7 | **Workspace panel** (`hud/WorkspacePanel.tsx`, `hud/FleetWorkspace.tsx`), 384px | Header (role, party, "0482 · Global corridor"); baton card; alert strip (disruption / mismatch with an X-Ray button); RBAC actions; 4–5 role KPIs including the escrow line; RBAC document list; live activity feed | **Context panel, 360px**, with an edge handle. One-line header. A **Next step** card merges baton, top alert (+N more) and **one** primary button. Tabs: **Overview** (at most 4 role KPIs, the six summary fields, secondary actions under "More actions"), **Documents** (summary line, expands to today's list), **Activity** (the feed). `FleetWorkspace` (0519 / 0494) gets the same shape, including "Answer RMS query" and "AI brief". |
| 8 | **Timeline + escrow** (`hud/Timeline.tsx`) | 4D timeline header (LIVE chip, timestamp, Play forecast, Go live), scrubber with milestone diamonds and the cutoff marker; the 4-payout escrow bar | **56px strip** by default: LIVE chip, scrubber, Play forecast. Escrow sits behind an expand chevron, and payouts appear as currency ticks on the scrubber with tooltips. |
| 9 | **Driver-phone button** (`phone/DriverPhone.tsx`) | Opens the magic-link phone; badge "1" | Visible **only in the Transporter role**; for every other role it is in the overflow. |

Transient surfaces keep their behaviour and get new homes:
- **Co-Pilot** (`hud/CoPilot.tsx`) takes the panel's top slot during a disruption (today it replaces the left card).
- **Toasts** are positioned from `hudLayout.ts` (today the insets are hard-coded in `App.tsx`).
- The **X-Ray** and **Twin** modals are unchanged. Their entry points become the Next step button or the overflow, plus the cargo pin for Twin.

### Globe overlay (`overlay/GlobeOverlay.tsx`, `globe/anchors.ts`, `globe/placeSpecs.ts`)

| Layer | Today | Target |
| --- | --- | --- |
| Place labels | Strong and ambient sets by altitude range, no collision handling | Priority 3, collision-tested, about 8 on screen at once |
| Port congestion cards (Risk lens) | Glass cards per port | Priority 2 when alerting |
| ULIP connector pills (ULIP lens) | Glass pills with latency | Priority 4 |
| Diorama micro-labels | `Berth 4 · JNPT`, `Gate-In Lane`, `Customs Yard` | Priority 5 |
| Hub label | "One Platform · ULIP gateway" | Priority 4 |
| Cargo telemetry pin | Compact or full, flips near the right edge | Unchanged; it is the hero's label (priority 1) |
| Selected-route nodes | Part of the place labels | Priority 1 |

### Where the document mismatch is said today (8 places, target 3)

| Place | Keep? |
| --- | --- |
| Shipment-card status chip | → becomes the command-bar status (**keep, 1 of 3**) |
| Shipments-list chip | Inside the switcher popover only (not persistent) |
| X-Ray badge "1" | Drop |
| Rail Documents dot | Hide on the Control Tower |
| Alert strip | → Next step card (**keep, 2 of 3**) |
| Primary action label "Resolve mismatch…" | Merged into the Next step card's button |
| Commercial Invoice row dot | → Documents tab (**keep, 3 of 3**) |
| Packing List row dot | Merged into the same Documents summary line |

Consequences of the mismatch also show: the escrow bar's "Blocked" chip on ₹14,200, and blocked action reasons. These are effects, not the fact itself. They stay where their own fact lives.

### Keyboard shortcuts that must survive

`Alt/Option + 1–7` workspaces · `[` rail · `1–4` roles · `Esc` closes overlays · timeline `←/→` (with `Shift` for 6h steps), `Home/End`, `L` · new: `F` focus mode, `⌘K`/`Ctrl+K` shipment switcher.

## Plan to confirm

The master prompt's order of work, with what this audit adds to each phase. After every phase, `typecheck`, `lint`, `test` and `build` must pass with zero console issues, and the work is committed to `claude/nice-tesla-t7zdgv`.

| Phase | Work | Impeccable pass | Notes from the audit |
| --- | --- | --- | --- |
| 1 · Audit | This document, the before screenshots and metrics, the HUD inventory | `audit` ✓ | Done |
| 2 · Globe surface | Textures → KTX2 (`public/textures/earth/`), Basis transcoder in `public/basis/`, surface shader, tone mapping, all behind `?globe=classic` | — | **Blocked on textures:** the NASA hosts are denied by this environment's network policy (see "Blockers"). The KTX2 encoder comes from npm (`ktx2-encoder`, MIT); GitHub release binaries are also blocked. |
| 3 · Sky | Clouds, the scattering atmosphere, sun modes (cinematic / real), backdrop, stars, post (`@react-three/postprocessing`) | — | Bloom must respect reduced motion and be off on low-end devices. The current dpr cap is `[1, 2]`; the brief wants `[1, 1.75]`. |
| 4 · Corridors | 10 lanes, `stepKm`, mode tints, comet speeds, `ambient.test.ts` with the land-crossing check | — | `world-atlas`, `topojson-client` and `d3-geo` are already dev dependencies |
| 5 · HUD | `shell/hudLayout.ts` first (it replaces the hard-coded insets in `Studio.tsx:104–109`, `App.tsx` toasts and timeline). Then the command bar, context panel, lens control + Layers, timeline strip, focus mode, and the scoped dark tokens | `layout`, `distill`, `colorize`, `typeset`, `harden` | Fixes the P1 collisions, chip contrast, headings and the Simulate menu, plus the P2 repetition and type findings |
| 6 · Labels | Anchor priorities, greedy overlap test, about 8 labels on screen, dark glass pills, corridor hover tooltip | `layout` | Baseline overlap counts are in "Baseline measurements" |
| 7 · Polish | Polish pass, then a re-audit, after screenshots, perf write-up, acceptance checklist; remove the flag on sign-off | `polish`, `audit`, `optimize` | Reduced-motion handling for the WebGL layer (camera flights, sway, comets) lands here if it hasn't already |

Defaults I'll follow unless you say otherwise:
- **Stage A** (dark orbital), as the brief recommends.
- On the Control Tower only, the rail hides its Documents mismatch dot and its role avatar, so acceptance #3 ("no fact more than twice") can hold. Both stay on the dashboards.
- Every role keeps its own 4 KPIs in the Overview tab. The brief's list (invoice value, buyer ETA, escrow, CO₂e) is the Exporter's set.
- The before/after capture script is committed as `scripts/redesign-capture.cjs`, so the after shots are taken the same way. The label-overlap assertion is added to it (acceptance #4).
- A `?perf=1` overlay shows fps and `renderer.info`. That lets you check the 55 fps target on a real GPU, which this container doesn't have.

## Blockers and limits

1. **Earth textures.** `eoimages.gsfc.nasa.gov` (Blue Marble NG, Black Marble, clouds) returns *403 · no rule or network setting allows this host* from this environment's proxy. `solarsystemscope.com` is blocked too. Either the host is allowed in the environment's network settings, or the texture files are uploaded into the session. Phases 3–6 don't depend on it and can go first.
2. **Frame rate.** This container renders with SwiftShader on the CPU, so "≥55 fps on a mid-range integrated GPU" can't be measured here. Draw calls, texture memory, first-frame time and CPU frame time are measured before and after; fps needs a real machine (the `?perf=1` overlay).
3. **Texture budget.** An 8k UASTC day map is about 32 MB before supercompression. Meeting the 25 MB download cap likely needs UASTC with RDO and Zstandard, or ETC1S for the day map. The encode step will report the real sizes before anything is committed.

## Screenshot index

| Viewport | 1 · Exporter | 2 · Forwarder | 3 · Customs Broker | 4 · Transporter | Port scale · JNPT |
| --- | --- | --- | --- | --- | --- |
| 1366x768 | [before](before/1366x768-1-exporter.jpg) | [before](before/1366x768-2-forwarder.jpg) | [before](before/1366x768-3-broker.jpg) | [before](before/1366x768-4-transporter.jpg) | [before](before/1366x768-5-jnpt-port.jpg) |
| 1600x900 | [before](before/1600x900-1-exporter.jpg) | [before](before/1600x900-2-forwarder.jpg) | [before](before/1600x900-3-broker.jpg) | [before](before/1600x900-4-transporter.jpg) | [before](before/1600x900-5-jnpt-port.jpg) |
| 1920x1080 | [before](before/1920x1080-1-exporter.jpg) | [before](before/1920x1080-2-forwarder.jpg) | [before](before/1920x1080-3-broker.jpg) | [before](before/1920x1080-4-transporter.jpg) | [before](before/1920x1080-5-jnpt-port.jpg) |
| 390x844 | [before](before/390x844-1-exporter.jpg) | [before](before/390x844-2-forwarder.jpg) | [before](before/390x844-3-broker.jpg) | [before](before/390x844-4-transporter.jpg) | [before](before/390x844-5-jnpt-port.jpg) |
