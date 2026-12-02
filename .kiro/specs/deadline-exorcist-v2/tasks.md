# Tasks — Deadline Haunt 2.0 (check only after real acceptance)

## T01 — State engine, estimates and fallback
- [x] js/state-engine.js: deriveRisk per design decision order 1–9
- [x] Estimate validation (integer 1–10080; missing allowed; invalid → invalid status)
- [x] Deadline-only fallback with t-based phases and correct UI labeling contract
- [x] Intensity computation incl. terminal overrides, no NaN/Infinity

## T02 — Task lifecycle and storage isolation
- [ ] js/store.js: deadline_haunt_v2 load/save, corruption-safe, V1 key untouched
- [ ] Three rescue actions with separate events (step_completed / step_scoped_out / deadline_changed)
- [ ] Completion record (original/final deadline, counts, deadline-changed flag, on-time flags)
- [ ] Reopen step restores active computation; scope-cleared state per contract

## T03 — Five-phase presentation and rune causality
- [x] js/visual-engine.js: bands, 0.03 hysteresis on tick, bypass on key events, one-shot flags
- [ ] Atmosphere layer (tokens, lamp, ghost, vignette, erosion layers, seals) with data-* root contract
- [ ] Rune flight executor (≤3 concurrent, cancel on reopen, final ritual ≤1400ms, non-blocking)
- [ ] Single-scene sample for the 12-03 12:00 visual gate (desktop + 375px renders)

## T04 — Mobile, keyboard, audio, degradation
- [ ] 375×667 first-screen budget, ≥44px targets, 16px inputs, visible focus, aria-live discipline
- [ ] prefers-reduced-motion substitutions
- [ ] js/audio-synth.js: three cues, off by default, silent degradation
- [ ] Demo mode (js/demo-clock.js): memory-only, DEMO · Simulated Time label, scripted numbers verify

## T05 — Property tests, edge paths, defect regression
- [x] tests/state-engine.property.test.mjs (seeded, ~500 inputs per major property)
- [x] tests/visual-engine.test.mjs (hysteresis, bypass, idempotence, overdue-crossing uniqueness)
- [ ] tests/store.test.mjs (isolation, corruption)
- [x] tests/regression.test.mjs (60-tick shake regression from the V1 Kiro fix)

## T06 — Deployment, evidence index, version acceptance
- [ ] Independent preview deployment (preview repo), main untouched until 12-04 14:00 decision
- [ ] docs/kiro-journey.md evidence index linked from README within 3 clicks
- [ ] Kiro agent hook: run node --test on stop/post-tool-use (actual CLI mechanism, difference documented)
- [ ] Screenshots S01–S06 from the actual submitted version
