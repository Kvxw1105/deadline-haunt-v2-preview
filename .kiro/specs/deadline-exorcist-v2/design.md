# Design — Deadline Haunt 2.0

## Architecture
Pure static site, no build. Modules (ESM):
- `js/state-engine.js` — pure `deriveRisk(task, nowMs)`. No clock, DOM or storage access.
- `js/visual-engine.js` — pure `deriveVisual(risk, previousVisualState, event)`.
- `js/store.js` — load/save for key `deadline_haunt_v2`, corruption-safe.
- `js/app.js` — DOM wiring, tick loop, event detection (incl. overdue crossing).
- `js/scene.js` — atmosphere layer + optional single-scene rendering, rune flight executor.
- `js/audio-synth.js` — Web Audio cues, off by default.
- `js/demo-clock.js` — demo mode simulated clock and scripted task.

## deriveRisk(task, nowMs) output
```
{ status, phase, riskMode, remainingMinutes, remainingWorkMinutes,
  deficitMinutes, unfinishedRatio, timePressure, rawIntensity, nextStepId }
```
status ∈ empty | invalid | scope-cleared | active | completed.
phase ∈ safe | uneasy | possessed | haunted | purified | null.
riskMode ∈ estimated | deadline-only | null.

### Decision order (first match wins)
1. Invalid input → invalid / null.
2. No task or no steps → empty / null.
3. Steps exist, all scoped_out, none completed → scope-cleared / null.
4. ≥1 effective step and all effective steps completed → completed / purified.
5. Pending steps and R ≤ 0 → active / haunted.
6. Estimates complete and R ≥ 2W → safe.
7. Estimates complete and W ≤ R < 2W → uneasy.
8. Estimates complete and 0 < R < W → possessed.
9. Pending steps, estimates incomplete → deadline-only fallback (t-based phases).

Never use `[].every(...)` to detect completion: require effective step count > 0 first.
For empty/invalid/scope-cleared, non-applicable numeric outputs are null; visual intensity uses the terminal overrides (0). No NaN/Infinity anywhere.

### Intensity
u = unfinished ratio: if all effective steps have valid estimates, unfinished estimated minutes / total effective estimated minutes; else unfinished effective count / effective count.
- estimated mode, R>0, W>0: q = R/W; h = 1 − q/(q+1).
- deadline-only: t = clamp((now−startAt)/(deadlineAt−startAt), 0, 1); h = t·(0.4+0.6u).
- overdue with pending: h = 1.
- I_raw = 0.65h + 0.35u. Purified / scope-cleared: u = h = I_raw = 0.
Clock rollback (now < startAt): clamp t to [0,1] and surface a time-anomaly note in the app layer.

## deriveVisual(risk, prev, event)
prev = { prevPhase, prevVisualBand }. Events: tick (hysteresis), init / task_reset (direct placement), restore (placement per history validity), step_completed / step_reopened / step_scoped_out / estimate_changed / deadline_changed / overdue_crossed (bypass hysteresis).
Bands: thresholds 0.35/0.60/0.80; downgrade needs I ≤ threshold − 0.03. Multi-band jumps allowed.
Outputs: current band, continuous intensity, flags: phaseTransition (fire once), stepPurifyFx (only from a real step_completed), finalRitual (only on the actual transition into purified — not on init/restore/repeated ticks).
Same inputs + same history → same outputs. No DOM/clock/global reads.

## Visual mapping (atmosphere layer, P0)
- Lamp glow opacity = 0.32 − 0.26h (purified/scope-cleared override 0.32); purified adds a separate 0.38 halo layer.
- Ghost scale = 0.45 + 0.55u; opacity = 0.25 + 0.65u; both 0 in purified/scope-cleared.
- Vignette opacity = 0.55 × I_raw (0 in terminal states). Erosion layers 0–3 by band.
- Seals light per actually completed step; scope-cleared lights none.
- Design tokens: --bg-canvas #14110F, --bg-surface #211C18, --text-primary #EFE6D2, --text-muted #ADA18F, --accent-lamp #D9B47A, --accent-ghost #B9C7B7, --accent-danger #DF8875, --accent-purified #F4CB8B, --border-subtle rgba(239,230,210,0.12), radius 10px, focus 2px. Serif headings (Georgia fallback), system-ui body, tabular mono countdown. Texture opacity fixed 0.04, never animated.
- Single-scene (P1, gated 12-03 12:00): desk lamp + one ghost + seal, ≥900px two-column (visual 44% / work 56%, max 1120px); below that single column; atmosphere-only layout is single column max 720px with a ≤96px visual strip on mobile. If the scene is cut, no empty scene column remains.

## Rune flight timing
0ms data commit; 0–100ms checkbox confirm + strikethrough; 100–180ms rune spawns at checkbox rect; 180–480ms flight along a preset curve (transform only); 480–650ms seal lights, ghost recedes; 500–1100ms local lamp recovery; 1100ms temp nodes removed. Reopening a step cancels its pending purification animation. Risk-up transition: 450ms one-shot; shake 180ms ≤2px on phase change only, decorative layer only.

## Storage schema (key deadline_haunt_v2)
```
{ schemaVersion: 2,
  task: { id, title, createdAt, startAt, originalDeadlineAt, deadlineAt, completedAt,
          steps: [{ id, text, estMinutes, status, completedAt, scopedOutAt }],
          events: [] },
  preferences: { soundEnabled: false },
  visualHistory: { prevPhase: null, prevVisualBand: 0 } }
```
Step status ∈ pending | completed | scoped_out. Events record only this task's lifecycle actions. V1 key is never touched. Demo mode is memory-only.

## Testing
Node native test runner (`node --test`), seeded PRNG, ~500 generated inputs per major property, failures print seed + replayable input. Properties: completion priority, zero-step guard, scope-cleared, partial-complete-then-scope, scope-cleared visuals, purified visuals (no divide-by-zero), time monotonicity, work monotonicity, visual monotonicity, haunted purification, overdue final completion record, thresholds R=2W / R=W / R=0, hysteresis stability, key-event no-hysteresis placement, overdue-crossing uniqueness, tick idempotence, refresh restore without replayed animation, cross-deadline restore, storage isolation, invalid-input safety. Regression: 60 same-phase ticks → 0 entrance triggers; one real phase change → exactly 1; 60 more ticks → still 1 (the V1 shake-restart defect, originally fixed by Kiro in V1).
