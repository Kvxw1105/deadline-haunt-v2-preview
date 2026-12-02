/**
 * tests/visual-engine.test.mjs
 * Tests for deriveVisual: hysteresis, key-event bypass, tick idempotence,
 * overdue-crossing uniqueness.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveVisual } from '../js/visual-engine.js';

// ── Helpers ───────────────────────────────────────────────────────────────────

function risk(rawIntensity, phase = 'active') {
  return { rawIntensity, phase };
}

function prevState(prevPhase, prevVisualBand) {
  return { prevPhase, prevVisualBand };
}

// ── Hysteresis tests ──────────────────────────────────────────────────────────

test('hysteresis: tick does not downgrade band 1→0 until intensity ≤ 0.32', () => {
  // Start in band 1 (intensity was 0.35)
  const prev = prevState('active', 1);

  // intensity = 0.33 — above threshold-hysteresis (0.35 - 0.03 = 0.32), stays at 1
  const v1 = deriveVisual(risk(0.33), prev, 'tick');
  assert.equal(v1.visualBand, 1, 'should stay at band 1 at intensity 0.33');

  // intensity = 0.31 — clearly below the hysteresis threshold (0.32), should downgrade to 0
  const v2 = deriveVisual(risk(0.31), prev, 'tick');
  assert.equal(v2.visualBand, 0, 'should downgrade to band 0 at intensity 0.31');
});

test('hysteresis: tick does not downgrade band 2→1 until intensity ≤ 0.57', () => {
  const prev = prevState('active', 2);

  // intensity = 0.58 — above 0.60 - 0.03 = 0.57, stays at 2
  const v1 = deriveVisual(risk(0.58), prev, 'tick');
  assert.equal(v1.visualBand, 2, 'should stay at band 2 at intensity 0.58');

  // intensity = 0.57 — at boundary, should downgrade to 1
  const v2 = deriveVisual(risk(0.57), prev, 'tick');
  assert.equal(v2.visualBand, 1, 'should downgrade to band 1 at intensity 0.57');
});

test('hysteresis: tick does not downgrade band 3→2 until intensity ≤ 0.77', () => {
  const prev = prevState('active', 3);

  // intensity = 0.78 — above 0.80 - 0.03 = 0.77, stays at 3
  const v1 = deriveVisual(risk(0.78), prev, 'tick');
  assert.equal(v1.visualBand, 3, 'should stay at band 3 at intensity 0.78');

  // intensity = 0.77 — at boundary, should downgrade to 2
  const v2 = deriveVisual(risk(0.77), prev, 'tick');
  assert.equal(v2.visualBand, 2, 'should downgrade to band 2 at intensity 0.77');
});

test('hysteresis: tick upgrades immediately (no hysteresis on upgrade)', () => {
  const prev = prevState('active', 0);

  // intensity crosses 0.35 → upgrade to band 1 immediately
  const v = deriveVisual(risk(0.36), prev, 'tick');
  assert.equal(v.visualBand, 1, 'should upgrade immediately to band 1');
});

test('hysteresis: multi-band downgrade skips intermediate bands if thresholds met', () => {
  // Band 3, intensity drops to 0.20 (below all hysteresis thresholds)
  const prev = prevState('active', 3);
  const v = deriveVisual(risk(0.20), prev, 'tick');
  // 0.20 ≤ 0.77 → step to 2; 0.20 ≤ 0.57 → step to 1; 0.20 ≤ 0.32 → step to 0
  assert.equal(v.visualBand, 0, 'should downgrade all the way to band 0');
});

// ── Key-event bypass tests ────────────────────────────────────────────────────

const KEY_EVENTS = [
  'init', 'task_reset', 'restore',
  'step_completed', 'step_reopened', 'step_scoped_out',
  'estimate_changed', 'deadline_changed', 'overdue_crossed',
];

for (const event of KEY_EVENTS) {
  test(`key-event bypass: ${event} places band immediately (no hysteresis)`, () => {
    // Prev band 3, intensity 0.33 — on a tick this would stay at 3 (0.33 > 0.32)
    const prev = prevState('active', 3);
    const v = deriveVisual(risk(0.33), prev, event);
    // On key event: immediate placement → band 0 (0.33 < 0.35)
    assert.equal(v.visualBand, 0, `${event} should bypass hysteresis → band 0`);
  });
}

// ── Tick idempotence ──────────────────────────────────────────────────────────

test('tick idempotence: same phase ticks produce no new phaseTransition', () => {
  let state = deriveVisual(risk(0.5, 'uneasy'), { prevPhase: null, prevVisualBand: 0 }, 'init');
  assert.equal(state.phaseTransition, false, 'init should not fire phaseTransition');

  // 60 ticks in the same phase
  for (let i = 0; i < 60; i++) {
    const prev = { prevPhase: state.prevPhase, prevVisualBand: state.prevVisualBand };
    state = deriveVisual(risk(0.5, 'uneasy'), prev, 'tick');
    assert.equal(state.phaseTransition, false,
      `tick ${i + 1}: phaseTransition should be false (same phase)`);
  }
});

test('tick idempotence: same phase ticks produce no new stepPurifyFx', () => {
  let state = { prevPhase: 'uneasy', prevVisualBand: 1 };
  for (let i = 0; i < 60; i++) {
    const v = deriveVisual(risk(0.5, 'uneasy'), state, 'tick');
    assert.equal(v.stepPurifyFx, false,
      `tick ${i + 1}: stepPurifyFx should be false for tick`);
    state = { prevPhase: v.prevPhase, prevVisualBand: v.prevVisualBand };
  }
});

test('tick idempotence: same phase ticks produce no finalRitual', () => {
  // Already purified, then further ticks
  let state = deriveVisual(risk(0, 'purified'), { prevPhase: 'active', prevVisualBand: 2 }, 'step_completed');
  // First step_completed fires finalRitual if transitioning into purified
  // Now tick — should not fire again
  for (let i = 0; i < 10; i++) {
    const prev = { prevPhase: state.prevPhase, prevVisualBand: state.prevVisualBand };
    const v = deriveVisual(risk(0, 'purified'), prev, 'tick');
    assert.equal(v.finalRitual, false,
      `tick ${i + 1} in purified: finalRitual should be false`);
    state = v;
  }
});

// ── Overdue-crossing uniqueness ───────────────────────────────────────────────

test('overdue-crossing: exactly one phaseTransition on the crossing event', () => {
  // Before crossing: phase=possessed
  let state = { prevPhase: 'possessed', prevVisualBand: 2 };

  // The overdue_crossed event fires once → phase changes to haunted
  const v = deriveVisual(risk(1.0, 'haunted'), state, 'overdue_crossed');
  assert.equal(v.phaseTransition, true, 'overdue_crossed should fire phaseTransition');
  assert.equal(v.prevPhase, 'haunted');
  state = { prevPhase: v.prevPhase, prevVisualBand: v.prevVisualBand };

  // Subsequent ticks in haunted → no new phaseTransition
  for (let i = 0; i < 10; i++) {
    const tick = deriveVisual(risk(1.0, 'haunted'), state, 'tick');
    assert.equal(tick.phaseTransition, false,
      `tick ${i + 1} after overdue_crossed: should not fire again`);
    state = { prevPhase: tick.prevPhase, prevVisualBand: tick.prevVisualBand };
  }
});

// ── stepPurifyFx only from step_completed ────────────────────────────────────

test('stepPurifyFx fires only on step_completed event', () => {
  const prev = { prevPhase: 'uneasy', prevVisualBand: 1 };
  const riskVal = risk(0.4, 'uneasy');

  for (const event of ['tick', 'init', 'task_reset', 'restore', 'step_reopened',
    'step_scoped_out', 'estimate_changed', 'deadline_changed', 'overdue_crossed']) {
    const v = deriveVisual(riskVal, prev, event);
    assert.equal(v.stepPurifyFx, false, `${event} should not fire stepPurifyFx`);
  }

  const vCompleted = deriveVisual(riskVal, prev, 'step_completed');
  assert.equal(vCompleted.stepPurifyFx, true, 'step_completed should fire stepPurifyFx');
});

// ── finalRitual fires on transition into purified ─────────────────────────────

test('finalRitual fires on transition into purified (not on init/restore)', () => {
  // Via a real transition (step_completed transitions to purified)
  const prev = { prevPhase: 'uneasy', prevVisualBand: 1 };
  const v = deriveVisual(risk(0, 'purified'), prev, 'step_completed');
  assert.equal(v.finalRitual, true, 'step_completed transitioning to purified should fire finalRitual');

  // Via init into purified — should NOT fire
  const v2 = deriveVisual(risk(0, 'purified'), { prevPhase: null, prevVisualBand: 0 }, 'init');
  assert.equal(v2.finalRitual, false, 'init into purified should not fire finalRitual');

  // Via restore into purified — should NOT fire
  const v3 = deriveVisual(risk(0, 'purified'), { prevPhase: 'purified', prevVisualBand: 0 }, 'restore');
  assert.equal(v3.finalRitual, false, 'restore in purified should not fire finalRitual');
});

// ── Determinism ───────────────────────────────────────────────────────────────

test('deriveVisual is deterministic: same inputs → same outputs', () => {
  const r = risk(0.65, 'possessed');
  const p = prevState('uneasy', 1);
  const v1 = deriveVisual(r, p, 'tick');
  const v2 = deriveVisual(r, p, 'tick');
  assert.deepEqual(v1, v2, 'same inputs must produce same outputs');
});
