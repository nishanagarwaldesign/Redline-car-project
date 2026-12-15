# Redline — what the current artifact actually is

Read-only analysis of `reference/redline-source/`. Nothing in that folder was changed.

## 1. What ships today

| File | Size | What it is |
|---|---|---|
| `index.html` | 57,438 B | Page shell + ~340 lines of inline CSS + a 46 KB base64 Michroma woff2 data URI |
| `app.js` | 744,151 B | esbuild bundle: three.js r169, GLTFLoader, meshopt decoder (WASM), Lenis, all app code |
| `model/CarConcept.glb` | 9.8 MB | Original Khronos model, CC BY 4.0, KTX2 textures, 640k render vertices |
| `car-model.js` | **missing** | ~4.4 MB, `window.__CAR_GLB__ = "<base64 glb>"` |

Plus Google Fonts (`Geist 300..700`), two preconnects. Total over the wire today ≈ **5.3 MB**.

### How the model is loaded

`CarModel.load("./car-model.js")`:
1. `fetch()` the JS file, read the body as a stream so the progress bar can tick (`content-length`, falling back to a hard-coded 4,450,000).
2. Take the text between the **first** and **last** `"` — that is the base64.
3. `atob` → `Uint8Array` → `GLTFLoader.parse(buffer, "")` with `setMeshoptDecoder`.
4. If the fetch fails, fall back to injecting a `<script>` tag and reading `window.__CAR_GLB__`.

No `KTX2Loader` is ever registered. The original model has `KHR_texture_basisu` in `extensionsRequired`, and GLTFLoader throws on the first KTX2 texture without one — so **the shipped compressed model had every texture removed**.

I reconstructed it to confirm: strip all textures → `dedup()` + `prune()` → `EXT_meshopt_compression` (QUANTIZE) gives **3.23 MB**, and base64-wrapped **4.30 MB**. The README says 3.3 MB and 4.4 MB. That is the pipeline.

With that file in place the page runs correctly (verified in the browser: garage opens, car renders, facts strip reads 4.36 m / 2.22 m / 1.15 m / 2.80 m from the model).

---

## 2. The boot sequence ("open the garage")

A full-screen `#boot` overlay: a rolled-steel shutter (two layered repeating gradients), a dark plate with the Redline name, a progress bar, `Opening the garage N%`, a disabled **Open the garage** button and "Best with sound on".

When the model finishes parsing: facts strip is measured from the model, `body.loaded`, message becomes "Ready", the button enables and takes focus.

Clicking it resumes the AudioContext, plays a 2.7 s shutter sound and sets `body.ready`. Two timelines then run in parallel:

**CSS** — `@keyframes rise` lifts the shutter over 2.7 s in nine uneven steps (it judders like a real roller door), then the top drum rolls up at 2.75 s, and `#boot` goes `visibility:hidden` at 3.4 s.

**Scene** — driven off `boot.t0` in seconds:

| t | what happens |
|---|---|
| 0.3 | starter motor sound |
| 0.7–1.15 | headlamps flicker (square wave at 64 Hz) |
| 0.8 | headlamps allowed on |
| 1.3–2.9 | spot light fades in (ambient `a` ramp) |
| 1.9, 2.6 | two rpm blips (gaussian bumps on the engine note) |
| 3.1 | `lightOn()` thunk; key light + white background start fading up |
| 3.7–6.3 | camera dollies from a low, close three-quarter to the hero framing |
| 4.3–5.8 | `e` ramp: full key light, environment to 0.77, background to white |
| 4.3 | four-note "rise" chord |
| 4.6 | `body.lit` → header, hero copy, facts, HUD fade and slide in; headline words rise out of their overflow masks with a 45 ms stagger |

`prefers-reduced-motion`: `t0` is set 20 s in the past so the whole sequence is already over on the first frame, and the CSS animations and transitions are removed.

---

## 3. The scroll timeline — 14 beats

`#story` is filled with 14 empty `<section>`s whose heights set the scroll length. Scroll position is turned into a float `u` across beats, eased, then smoothed (`_i(…, 7, dt)`); every beat has a camera pose and a model state, and the two are lerped between the floor and ceiling beat.

| # | id | height | camera (target / radius / az / el) | model state | card |
|---|---|---|---|---|---|
| 0 | hero | 150svh | −2.2, 0.55, 0 / 2L / 0.78 / 0.12 | — | hero block |
| 1 | front | 145 | L/2−1 / 6.6 / 0.42 / 0.12 | select `bonnet` | "The face does the hard work." |
| 2 | side | 145 | 0 / 2.15L / π/2 / 0.06 | — | "Pillars hold the roof up." + dimension lines |
| 3 | wheel | 145 | front axle / 4.6 / −1.15 / 0.12 | select `wheels` | "Four patches of rubber…" |
| 4 | rear | 145 | −L/2+1 / 6.6 / π−0.5 / 0.18 | select `boot` | "The back is about being seen…" |
| 5 | dash | 145 | 9.6 / π+0.62 / 0.70 | `cabin:1` (roof & glass fade out) | "Inside, everything faces the driver." |
| 6 | controls | 145 | 6.4 / π+0.2 / 0.86 | `cabin:1` | "Three ways to talk to the car." |
| 7 | seats | 145 | 9.4 / 0.75 / 0.90 | `cabin:1` | "Seats are safety equipment." |
| 8 | xray | 145 | 1.95L / 0.72 / 0.40 | `xray:.93 organs:1 interior:.12` | "Under the skin, the organs." |
| 9 | engine | **320** | engine / 8.6 / 0.95 / 0.50 | `xray:1 engine:1 organs:.25` | "Suck, squeeze, bang, blow." + live cycle readout |
| 10 | drive | 150 | 1.95L / 0.50 / 0.95 | `xray:.93 organs:1 flow:1` | "Follow the power." + layout chips |
| 11 | ev | 150 | 1.95L / 0.55 / 0.50 | `+ ev:1` | "Same body, different heart." + regen toggle |
| 12 | explode | 210 | 0,0.95,0 / 2.95L / 0.95 / 0.36 | `explode:1 interior:1` | "Every part, laid out." |
| 13 | finale | 100 | 6,0,0 / 44 / π / 1.49 | — | "Now drive it." + Play the chase |

Between beats the camera swings out on a small arc (±0.2 rad) and the radius bulges 20 % mid-transition, so it arcs rather than cutting. Within the engine beat, scroll progress drives the crank angle directly (`0 → 1440°`).

**Explode** is driven by a per-part direction vector and a per-part delay, so panels peel off in sequence: bonnet first, then glass, roof, boot, doors, wheels, engine last.

**Cabin** fades out anything flagged `top` — glass, roof panel, interior cage, rear hatch, gaskets, wipers — so you can look down into the interior.

---

## 4. Everything the user can touch

1. **Sound** toggle in the header (and a second one in the hero, hidden by CSS). Everything is synthesised; there are no audio files.
2. **Units** metric/imperial — wired to the facts strip and the game speedo, but the control is `display:none !important`, so it is always metric.
3. **Chapters** nav — 5 links (Exterior, Cabin, Mechanics, Electric, Exploded), Lenis `scrollTo` with a 2.2 s smoothstep; `aria-current` follows the active range.
4. **Credits** `<details>` — the CC BY 4.0 attribution for the model.
5. **Start the tour** → scrolls to beat 1 over 3.2 s.
6. **Drag the canvas** to orbit (azimuth free, elevation clamped −0.5…0.9); pointer position also gives a subtle parallax; cursor switches `grab`/`grabbing`.
7. **Click a part** → raycast against `#car`, skipping anything invisible or under 0.25 opacity, read `userData.pk`, open the caption panel with the part's name and one line.
8. **Hover a label or a parts-list row** → the matching callout and row both highlight; the model highlights the matching group (and, outside x-ray, isolates it).
9. **Explode** / **X-ray** toggles; **Rotate** (auto-spin, hidden by CSS); **Reset**, which only appears once something is off-default.
10. **Go deeper** per card → "How it works" / "For the expert".
11. **Drive layout** chips (front / rear / all-wheel) on the drive card — moves and rotates the engine between transverse and longitudinal, cross-fades the gearbox, diff and shafts, and re-routes the flow dots.
12. **Regenerative braking** toggle on the EV card — reverses the flow dots and swaps the caption line.
13. **Engine readout** — a 4-segment cycle bar with a moving mark, a row per cylinder showing which stroke it is on, the power stroke in red, and `Crank at N°, cycle N° of 720°`. Firing order 1-3-4-2.
14. **Ticks** rail bottom-left, one mark per beat.
15. **Keyboard** — Space/Enter starts the chase from the finale, Esc exits, V or C switches camera, arrows/WASD drive.
16. **The chase** (below).
17. Passive: `prefers-reduced-motion`, a `prefers-color-scheme` listener and a `data-theme` MutationObserver (both dead — the dark branch is hard-coded off).

---

## 5. The chase game

Overlay `#game`; `body.playing` hides the cards, HUD, labels, chapters and credits.

**Road** — four lanes at z = ±4.5, ±1.5, drawn in a single fragment shader: tarmac, pavement, dashed lane lines, kerb edge, side streets every 96 m, zebra crossings either side of each junction, and a red pulse on the lane a police car is coming up. The whole world is bent on a parabola (`z += bend * x²`) to fake a curve.

**City** — instanced boxes both sides with a procedural façade shader (per-cell windows, randomly lit, shop fronts, the occasional dark tower); instanced tree trunks and crowns. Buildings grow out of the ground as the finale scrolls in.

**Vehicle** — steering angle with a speed-dependent limit and counter-steer, yaw rate clamped to a grip limit, slip, lateral/longitudinal acceleration feeding spring-damped roll, pitch and hop, 6 gear bands with rpm, kerb bounce.

**Traffic** — car / van / truck / bus, and a roadworks barrier every 7th spawn. Each spawns ahead in a lane different from the last, moving at 0.4–0.62 of your speed, and slows for whatever is in front of it. Police spawn behind every 6–13 s in your lane, close at speed+10, flash red/blue, and sound a siren while the lane pulses.

**Rules** — a side swipe nudges you and adds damage; a front tap under 8 m/s closing speed just slows you; over that, or any barrier, is a crash. Police catching you is a crash. Damage ≥ 100 % is a wreck. Four crash screens with their own explanation: Wrecked / Crashed (traffic) / Busted (police) / Crashed (barrier).

**Score** — metres travelled plus 50 per near miss ("Close call +50"). Best kept in `localStorage["redline-best"]`.

**Damage** — the real car deforms. On a hit the exterior geometry is cloned once and every vertex inside a radius is pushed toward the car's centre, scaled by distance² and a hash-based jitter, then normals are recomputed. `undent()` restores the originals on restart.

**Effects** — spark points, instanced debris boxes with per-instance colour, smoke sprites, screen flash, screen shake, 3-2-1-Go countdown, toast.

**Camera** — top-down by default, a 3D chase view on `V`, remembered in `localStorage["redline-view"]`; the FOV widens with speed.

**Touch** — hold the left or right half of the screen to steer.

First run shows the full key legend; after that `localStorage["redline-played"]` collapses it.

---

## 6. Audio

One `Vo` class, Web Audio only, no files. A compressor bus, a looping white-noise buffer, and:

- **Engine**: two detuned sawtooths + a square sub through a waveshaper and a tracking low-pass, amplitude-modulated at half the firing frequency, plus a band-passed noise intake that opens with rpm.
- **EV**: a sine plus a triangle third harmonic, pitch following "speed".
- **Room tone**: low-passed noise at 2 %.
- **One-shots**: shutter (2.7 s motor + rattle + end thunk), starter, light-on thunk, rise chord, click, tick, relay, whoosh (explode), shimmer (x-ray), siren, crash, thud, scrape, squeal, near-miss, gear shift.

---

## 7. In the bundle but never seen

Worth knowing before rebuilding, because a faithful rebuild does not need to carry it:

- **The entire procedural car.** `ko` builds a 170 × 44 lathe body from a spline roof profile, splits it into 16 named panels with their own index buffers, and has a full car-paint shader (glasshouse, A/B/C pillar masks, headlights, DRL strip, grille, sill, tail bar, shut lines) plus a procedural interior. Then `hideBody = true` and `hideInterior = true` are set before the first frame. **Only its organs and flow dots are ever drawn.** Its section solver is still needed, though — the organs are positioned against it.
- **The "shape" beat** — nine morphing body types, with copy written for it — is in the content array and filtered out of the running order.
- **Dead CSS**: `.after`, `#types`, `.types-head`, `table`/`thead`/`tbody`, `.stack`, `.outro`, `footer`. No matching markup exists anywhere, in the HTML or the JS. Roughly 40 lines.
- **Hidden but still computed every frame**: `#progress`, `#streaks` (the speed-streak canvas), `.hud-l` (speedo and step counter), the hero sound button, the units toggle, every `.parts` list, the rotate control, `#scrim`.
- **Dead branches**: the dark theme (`t = !1`), the light-cone mesh (`visible = false` every frame).
- **Unused glossary entries**: `grille`, `screen`, `airbags`, `fenders`, `floor`, `body`, `exhaustTip`.

---

## 8. Open questions and decisions

1. **Textures.** The brief says "WebP or KTX2 textures", but today's site has none, and adding them back changes the look — baked AO and normal detail the current render does not have — and costs a KTX2Loader plus basis transcoder (~250 KB). *Recommendation: strip them, to match the current site exactly. Keep the step in the pipeline so it is one flag to change.*
2. **The hidden UI.** Speedo, step counter, units toggle, progress bar, parts lists, speed streaks and the rotate control are all built and updated but never shown. *Recommendation: drop them from the rebuild rather than port dead code — say the word if any of them should come back instead.*
3. **The procedural body.** Reduce `ko` to a profile/anchor solver plus the organ builder, dropping the panel geometry, the paint shader and the interior. Same pixels, roughly a third of the code.
4. I can reproduce every number in the camera and timing tables, but not the reasoning behind them (why `ra = -2.2`, why the hero width is hard-coded 2.28 while the facts strip shows the measured 2.22). They are kept as-is.
5. **localStorage keys** `redline-best`, `redline-view`, `redline-played` are kept so anyone's best score survives.
6. Nothing in `app.js` is genuinely unreadable. The parts I spent longest on — the meshopt WASM blob and the GLTFLoader — are stock library code and get replaced by npm packages.

---

## 9. Proposed modules

```
astro.config.mjs            static output
wrangler.jsonc              Worker + static assets; noindex header on preview
scripts/compress-model.mjs  gltf-transform build step: dedup, prune, meshopt

src/pages/index.astro       the page shell and all static markup

src/styles/
  tokens.css                colours, type, --g gutter, the rivet mixin
  base.css  header.css  hero.css  cards.css  hud.css  labels.css
  boot.css  game.css  responsive.css

src/content/
  beats.ts                  the 13 sections: copy, parts, control, length
  parts.ts                  the part glossary
  camera.ts                 per-beat camera pose and model state

src/scene/
  renderer.ts               renderer, resize, fov and view offset, shadow dirty key, mirrored floor pass
  lighting.ts               key, hemisphere, spot, PMREM environment, boot ramp
  ground.ts                 floor shader scene, shadow plane, blob shadow
  wordmark.ts               Michroma words rasterised to canvas, parented to the camera, LRU cache

src/car/
  load-model.ts             fetch the .glb with progress, meshopt decoder, GLTFLoader
  car.ts                    part grouping, wheel pivot solving, material overrides, x-ray shells, anchors, halos, spin/steer, apply(state)
  denting.ts                crash deformation and undo

src/diagram/
  profile.ts                body-section solver the organs are positioned against
  organs.ts                 engine, gearbox, diff, shafts, radiator, tank, exhaust, suspension, rack, battery, motor, inverter
  engine-cycle.ts           crank, piston, rod, valve and spark kinematics; stroke per cylinder
  flow.ts                   instanced flow dots and the four path sets

src/scroll/
  lenis.ts                  smooth scroll, reduced-motion fallback
  beats.ts                  measuring, eased position, active beat
  model-state.ts            the interpolated xray/organs/engine/flow/ev/explode/cabin state

src/ui/
  boot.ts                   garage shutter timeline and its cues
  cards.ts  chapters.ts  controls.ts  caption.ts  labels.ts  facts.ts  ticks.ts  engine-readout.ts

src/audio/synth.ts          the Web Audio engine, EV, room tone and one-shots

src/game/
  world.ts                  road shader, city, trees
  vehicle.ts                handling model
  traffic.ts                spawning, police, collisions, scoring, damage
  effects.ts                sparks, debris, smoke
  hud.ts  input.ts

src/app.ts                  the single rAF loop

public/
  model/CarConcept.glb      the original, kept in the repo
  fonts/geist-*.woff2  fonts/michroma.woff2
  poster.webp               hero still, shown until the model is ready
```

`labels.ts` is worth calling out: the callout placer is not trivial. It projects each anchor, drops anything off-screen or behind the camera or overlapping the card, sorts by screen Y, then tries six vertical offsets on each side looking for a rectangle that does not collide with anything already placed.

The current `Te()` frame function is ~600 lines. It splits cleanly into ordered passes, but **the order matters** — state, then camera, then labels (they need the projected camera), then audio, then the three render passes — so the rebuild keeps that order.

### Changes the brief asks for, on top of matching the current site

- Self-host Geist and Michroma as woff2 with `font-display: swap`, preload, matched fallback metrics; drop Google Fonts and the 46 KB data URI from the HTML.
- Load the model as a plain `.glb` after first paint rather than base64 inside JS. Same experience — the shutter is up immediately and the model streams behind it — and it saves the 33 % base64 tax plus a full copy in JS memory.
- A poster image of the car behind the canvas until the model is ready. There is none today.
- Pause rendering when the tab is hidden. There is no `visibilitychange` handler today.
- Keep the CC BY 4.0 credit visible — already satisfied by the Credits disclosure.
