# How Kiro was used — Deadline Haunt

Deadline Haunt was built spec-first with Kiro at every stage: a Kiro-generated
spec and review pass shaped v1, and v2 ("The Deadline Exorcist") was written as
a full Kiro spec (requirements / design / tasks) plus steering files, then
implemented by a dedicated Kiro CLI agent working slice by slice against that
spec, with an agent hook running the test suite at the end of every turn.

## Spec-driven development

- `.kiro/specs/deadline-haunt/` — the v1 spec (requirements, design, tasks)
  generated in Kiro from the product idea, then implemented from it.
- `.kiro/specs/deadline-exorcist-v2/` — the v2 spec. The normative contract
  lives here: the time-debt model (remaining time R vs remaining work W),
  the five phases (safe / uneasy / possessed / haunted / purified), the
  decision order in `deriveRisk`, intensity formulas, visual-band hysteresis,
  the storage schema, and the property-test list. The implementation was
  accepted against these documents, not against vibes.
- `.kiro/steering/product.md`, `.kiro/steering/architecture.md`,
  `.kiro/steering/experience-constraints.md` — steering rules loaded for every
  build: zero-build vanilla ESM, pure-function engines, no backend, English UI,
  and the honesty rules (scope-out and deadline changes never light seals).

## The agent and its hook

`.kiro/agents/deadline-exorcist.json` defines the workspace agent used for all
v2 implementation slices. Its `stop` hook runs `node --test` when a turn ends,
so every slice closed with a fresh test run.

One honest difference, recorded rather than papered over: Kiro CLI hooks are
agent-lifecycle hooks — there is no IDE-style "on file save" event in the CLI.
The plan's intent (tests run automatically as part of the build loop) is
implemented with the `stop` hook, which is the mechanism the CLI actually
provides.

## What Kiro built (v2 slices)

1. `js/state-engine.js` + `js/visual-engine.js` — the pure engines, plus the
   property / visual / regression test suites.
2. `js/store.js` — the isolated `deadline_haunt_v2` storage layer + tests.
3. `index.html`, `css/`, `js/scene.js`, `js/app.js` — the atmosphere UI.
4. `js/audio-synth.js` + `js/demo-clock.js` — synthesized cues and the
   memory-only scripted demo mode.
5. A design-review polish pass (SVG ghost, scene composition, material depth).

Every slice was independently re-verified outside Kiro: the full suite
(69 tests) re-run locally, engine outputs spot-checked against the spec's
worked example numbers, and the UI exercised in a real browser across the
safe / possessed / haunted phases and a 375px viewport. Two defects found by
that acceptance (setup and tracker visible at once; seal row not matching the
step count) were sent back and fixed, then re-verified in the DOM.

## The v1 moment that justified the regression suite

During v1, a Kiro review pass over its own spec caught a real defect:
requirement 3.1's haunted shake re-triggered on every countdown tick because
there was no phase tracking. The fix introduced explicit phase tracking. In v2
that lesson is a permanent regression test: 60 same-phase ticks produce zero
entrance triggers, one real phase change produces exactly one, and 60 further
ticks still produce one.

## Evidence index

- Specs and steering: `.kiro/specs/`, `.kiro/steering/`
- Agent config + hook: `.kiro/agents/deadline-exorcist.json`
- Tests: `tests/` — run with `node --test` (69 passing at submission time)
- Design polish record: `docs/polish-log.md`
- Rendered phase screenshots: project documentation (safe / possessed /
  haunted, desktop + 375px)
