/**
 * tests/regression.test.mjs
 * Regression for the V1 defect: entrance animations fired on every tick.
 *
 * Spec: "60 same-phase ticks produce 0 entrance triggers; one real phase change
 * produces exactly 1; 60 further ticks still 1."
 *
 * "Entrance triggers" = phaseTransition flag being true.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveVisual } from '../js/visual-engine.js';

function risk(rawIntensity, phase) {
  return { rawIntensity, phase };
}

test('V1 regression: 60 same-phase ticks produce 0 phaseTransition triggers', () => {
  // Start with init into 'uneasy'
  let state = deriveVisual(risk(0.5, 'uneasy'), { prevPhase: null, prevVisualBand: 0 }, 'init');
  assert.equal(state.phaseTransition, false, 'init should not trigger phaseTransition');

  let transitionCount = 0;
  for (let i = 0; i < 60; i++) {
    const prev = { prevPhase: state.prevPhase, prevVisualBand: state.prevVisualBand };
    state = deriveVisual(risk(0.5, 'uneasy'), prev, 'tick');
    if (state.phaseTransition) transitionCount++;
  }
  assert.equal(transitionCount, 0,
    `expected 0 entrance triggers in 60 same-phase ticks, got ${transitionCount}`);
});

test('V1 regression: one real phase change produces exactly 1 phaseTransition', () => {
  // Start in uneasy
  let state = deriveVisual(risk(0.5, 'uneasy'), { prevPhase: null, prevVisualBand: 0 }, 'init');

  // 60 ticks in uneasy
  for (let i = 0; i < 60; i++) {
    state = deriveVisual(
      risk(0.5, 'uneasy'),
      { prevPhase: state.prevPhase, prevVisualBand: state.prevVisualBand },
      'tick'
    );
  }
  assert.equal(state.phaseTransition, false, 'no transitions during 60 same-phase ticks');

  // One real phase change: uneasy → possessed
  const transitionState = deriveVisual(
    risk(0.75, 'possessed'),
    { prevPhase: state.prevPhase, prevVisualBand: state.prevVisualBand },
    'tick'
  );
  assert.equal(transitionState.phaseTransition, true,
    'phase change uneasy→possessed should produce phaseTransition=true');

  let totalTransitions = transitionState.phaseTransition ? 1 : 0;

  // 60 more ticks in possessed — still exactly 1 total
  state = transitionState;
  for (let i = 0; i < 60; i++) {
    state = deriveVisual(
      risk(0.75, 'possessed'),
      { prevPhase: state.prevPhase, prevVisualBand: state.prevVisualBand },
      'tick'
    );
    if (state.phaseTransition) totalTransitions++;
  }
  assert.equal(totalTransitions, 1,
    `expected exactly 1 total phaseTransition, got ${totalTransitions}`);
});

test('V1 regression: 60 further same-phase ticks after change still produce total=1', () => {
  // Combined: init → 60 ticks → one phase change → 60 ticks → total transitions = 1
  let state = deriveVisual(risk(0.5, 'uneasy'), { prevPhase: null, prevVisualBand: 0 }, 'init');
  let totalTransitions = 0;

  for (let i = 0; i < 60; i++) {
    state = deriveVisual(
      risk(0.5, 'uneasy'),
      { prevPhase: state.prevPhase, prevVisualBand: state.prevVisualBand },
      'tick'
    );
    if (state.phaseTransition) totalTransitions++;
  }
  assert.equal(totalTransitions, 0, 'no transitions during pre-change ticks');

  // Real phase change
  state = deriveVisual(
    risk(0.75, 'possessed'),
    { prevPhase: state.prevPhase, prevVisualBand: state.prevVisualBand },
    'tick'
  );
  if (state.phaseTransition) totalTransitions++;
  assert.equal(totalTransitions, 1, 'exactly 1 transition after the phase change');

  for (let i = 0; i < 60; i++) {
    state = deriveVisual(
      risk(0.75, 'possessed'),
      { prevPhase: state.prevPhase, prevVisualBand: state.prevVisualBand },
      'tick'
    );
    if (state.phaseTransition) totalTransitions++;
  }
  assert.equal(totalTransitions, 1,
    `expected totalTransitions=1 after 60 more same-phase ticks, got ${totalTransitions}`);
});
