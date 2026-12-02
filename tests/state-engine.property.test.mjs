/**
 * tests/state-engine.property.test.mjs
 * Property-based tests for deriveRisk using a seeded PRNG.
 * Node native test runner: node --test
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveRisk } from '../js/state-engine.js';

// ── Seeded PRNG (xorshift32) ──────────────────────────────────────────────────
function makePrng(seed) {
  let s = seed >>> 0;
  if (s === 0) s = 1;
  return {
    next() {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      return (s >>> 0) / 4294967296;
    },
    nextInt(lo, hi) { // inclusive
      return lo + Math.floor(this.next() * (hi - lo + 1));
    },
    nextBool(p = 0.5) { return this.next() < p; },
    seed,
  };
}

// ── Task builders ─────────────────────────────────────────────────────────────
let _nextId = 1;
function uid() { return String(_nextId++); }

function makeStep(rng, overrides = {}) {
  const hasEst = rng.nextBool(0.7);
  return {
    id: uid(),
    text: 'step',
    estMinutes: hasEst ? rng.nextInt(1, 10080) : undefined,
    status: 'pending',
    ...overrides,
  };
}

function makeTask(rng, stepCount, overrides = {}) {
  const startAt = 0;
  const deadlineAt = rng.nextInt(1, 10080) * 60000; // 1–10080 minutes ahead
  const steps = Array.from({ length: stepCount }, () => makeStep(rng));
  return { startAt, deadlineAt, steps, ...overrides };
}

function taskAllEstimated(rng, stepCount) {
  const startAt = 0;
  const deadlineAt = rng.nextInt(1, 10080) * 60000;
  const steps = Array.from({ length: stepCount }, () => ({
    id: uid(), text: 'step',
    estMinutes: rng.nextInt(1, 10080),
    status: 'pending',
  }));
  return { startAt, deadlineAt, steps };
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function allFiniteOrNull(obj) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === null) continue;
    if (typeof v === 'number' && (!Number.isFinite(v) || Number.isNaN(v))) {
      return { ok: false, key: k, value: v };
    }
  }
  return { ok: true };
}

function runProperty(label, seed, N, fn) {
  test(label, () => {
    const rng = makePrng(seed);
    for (let i = 0; i < N; i++) {
      fn(rng, i);
    }
  });
}

// ── Properties ────────────────────────────────────────────────────────────────

// P1: Completion priority — if all effective steps are completed and ≥1 effective step exists
//     → status=completed, phase=purified.
runProperty('completion priority', 0xDEAD_BEEF, 500, (rng) => {
  const stepCount = rng.nextInt(1, 10);
  const task = makeTask(rng, stepCount);
  // Mark all effective steps completed
  for (const s of task.steps) {
    if (s.status !== 'scoped_out') s.status = 'completed';
  }
  const now = rng.nextInt(0, task.deadlineAt / 60000) * 60000;
  const r = deriveRisk(task, now);
  assert.equal(r.status, 'completed',
    `seed ${rng.seed} step#${stepCount} expected completed got ${r.status}`);
  assert.equal(r.phase, 'purified');
});

// P2: Zero-step guard — no steps → status=empty, phase=null.
runProperty('zero-step guard', 0xCAFE_BABE, 500, (rng) => {
  const task = { startAt: 0, deadlineAt: 60000, steps: [] };
  const r = deriveRisk(task, rng.nextInt(0, 120) * 1000);
  assert.equal(r.status, 'empty');
  assert.equal(r.phase, null);
});

// P3: Scope-cleared — all steps scoped_out, none completed → scope-cleared.
runProperty('scope-cleared', 0xFEED_FACE, 500, (rng) => {
  const stepCount = rng.nextInt(1, 10);
  const task = makeTask(rng, stepCount);
  for (const s of task.steps) s.status = 'scoped_out';
  const now = rng.nextInt(0, 120) * 60000;
  const r = deriveRisk(task, now);
  assert.equal(r.status, 'scope-cleared');
  assert.equal(r.phase, null);
  // Terminal overrides: rawIntensity = 0
  assert.equal(r.rawIntensity, 0);
});

// P4: Partial complete then scope-out — some completed, rest scoped_out → purified.
runProperty('partial complete then scope-out', 0xBAAD_F00D, 500, (rng) => {
  const stepCount = rng.nextInt(2, 10);
  const task = makeTask(rng, stepCount);
  // Complete at least one, scope out the rest
  task.steps[0].status = 'completed';
  for (let i = 1; i < task.steps.length; i++) {
    task.steps[i].status = 'scoped_out';
  }
  const now = rng.nextInt(0, 120) * 60000;
  const r = deriveRisk(task, now);
  assert.equal(r.status, 'completed');
  assert.equal(r.phase, 'purified');
});

// P5: Threshold R=2W — phase should be safe (at the boundary R=2W exactly → safe per R≥2W).
runProperty('threshold R=2W → safe', 0xABCD_1234, 500, (rng) => {
  const stepCount = rng.nextInt(1, 5);
  const task = taskAllEstimated(rng, stepCount);
  const W = task.steps.reduce((a, s) => a + s.estMinutes, 0); // all pending
  // Set R = 2W exactly
  const nowMs = task.deadlineAt - W * 2 * 60000;
  if (nowMs < task.startAt) return; // skip if would need clock before start
  const r = deriveRisk(task, nowMs);
  assert.equal(r.phase, 'safe',
    `W=${W} R=${(task.deadlineAt - nowMs) / 60000} expected safe got ${r.phase}`);
});

// P6: Threshold R=W — phase should be uneasy (W ≤ R < 2W at R=W).
runProperty('threshold R=W → uneasy', 0x1234_ABCD, 500, (rng) => {
  const stepCount = rng.nextInt(1, 5);
  const task = taskAllEstimated(rng, stepCount);
  const W = task.steps.reduce((a, s) => a + s.estMinutes, 0);
  // R = W exactly
  const nowMs = task.deadlineAt - W * 60000;
  if (nowMs < task.startAt) return;
  const r = deriveRisk(task, nowMs);
  assert.equal(r.phase, 'uneasy',
    `W=${W} R=${W} expected uneasy got ${r.phase}`);
});

// P7: Threshold R=0 → haunted (overdue, pending steps).
runProperty('threshold R=0 (overdue) → haunted', 0x9876_5432, 500, (rng) => {
  const stepCount = rng.nextInt(1, 5);
  const task = taskAllEstimated(rng, stepCount);
  // nowMs = deadlineAt exactly → R = 0
  const r = deriveRisk(task, task.deadlineAt);
  assert.equal(r.phase, 'haunted',
    `expected haunted at deadline, got ${r.phase}`);
  assert.equal(r.rawIntensity, 1,
    `expected rawIntensity=1 when overdue (h=1,u=1), got ${r.rawIntensity}`);
});

// P8: Time monotonicity — increasing now should not decrease rawIntensity (non-strict).
runProperty('time monotonicity', 0x1111_2222, 500, (rng) => {
  const stepCount = rng.nextInt(1, 5);
  const task = taskAllEstimated(rng, stepCount);
  const W = task.steps.reduce((a, s) => a + s.estMinutes, 0);
  // Sample two times t1 < t2 within the task span
  const t1 = rng.nextInt(0, task.deadlineAt / 1000 - 1) * 1000;
  const t2 = rng.nextInt(t1 / 1000 + 1, task.deadlineAt / 1000 + 1000) * 1000;
  if (t1 >= t2) return;
  const r1 = deriveRisk(task, t1);
  const r2 = deriveRisk(task, t2);
  assert.ok(r2.rawIntensity >= r1.rawIntensity - 1e-9,
    `time monotonicity failed: t1=${t1} I=${r1.rawIntensity} t2=${t2} I=${r2.rawIntensity}`);
});

// P9: Work monotonicity — completing a step (reducing W) should not increase rawIntensity.
runProperty('work monotonicity', 0x3333_4444, 500, (rng) => {
  const stepCount = rng.nextInt(2, 6);
  const task = taskAllEstimated(rng, stepCount);
  const now = rng.nextInt(1, task.deadlineAt / 60000 - 1) * 60000;
  if (now >= task.deadlineAt) return;
  const r1 = deriveRisk(task, now);
  // Complete one pending step
  const task2 = { ...task, steps: task.steps.map((s, i) => i === 0 ? { ...s, status: 'completed' } : s) };
  const r2 = deriveRisk(task2, now);
  // If both active, r2.rawIntensity ≤ r1.rawIntensity
  if (r1.status === 'active' && r2.status !== 'completed') {
    assert.ok(r2.rawIntensity <= r1.rawIntensity + 1e-9,
      `work monotonicity failed: before=${r1.rawIntensity} after=${r2.rawIntensity}`);
  }
});

// P10: Invalid-input safety — no unhandled exceptions, status=invalid.
test('invalid-input safety', () => {
  const cases = [
    [null, 0],
    [undefined, 0],
    [{}, 0],
    [{ startAt: 'x', deadlineAt: 100000, steps: [] }, 0],
    [{ startAt: 0, deadlineAt: -1, steps: [] }, 0],
    [{ startAt: 0, deadlineAt: 0, steps: [] }, 0],     // zero span
    [{ startAt: 100, deadlineAt: 50, steps: [] }, 0],  // negative span
    [{ startAt: 0, deadlineAt: 60000, steps: [{ id: '1', status: 'pending', estMinutes: 0 }] }, 0],      // est=0 invalid
    [{ startAt: 0, deadlineAt: 60000, steps: [{ id: '1', status: 'pending', estMinutes: -1 }] }, 0],    // est<0
    [{ startAt: 0, deadlineAt: 60000, steps: [{ id: '1', status: 'pending', estMinutes: 10081 }] }, 0], // est>10080
    [{ startAt: 0, deadlineAt: 60000, steps: [{ id: '1', status: 'pending', estMinutes: 1.5 }] }, 0],   // non-integer
    [{ startAt: 0, deadlineAt: 60000, steps: [] }, NaN],
    [{ startAt: 0, deadlineAt: 60000, steps: [] }, Infinity],
  ];
  for (const [task, now] of cases) {
    let r;
    assert.doesNotThrow(() => { r = deriveRisk(task, now); },
      `threw on input ${JSON.stringify(task)} now=${now}`);
    assert.equal(r.status, 'invalid',
      `expected invalid for ${JSON.stringify(task)} now=${now}, got ${r.status}`);
  }
});

// P11: No NaN/Infinity in outputs (random inputs).
runProperty('no NaN/Infinity in outputs', 0x5555_6666, 500, (rng) => {
  const stepCount = rng.nextInt(0, 10);
  const task = makeTask(rng, stepCount);
  const now = rng.nextInt(0, task.deadlineAt / 60000 + 500) * 60000;
  const r = deriveRisk(task, now);
  const check = allFiniteOrNull(r);
  assert.ok(check.ok,
    `NaN/Infinity in output key=${check.key} val=${check.value}`);
});

// P12: Scope-cleared → rawIntensity=0 (terminal override).
runProperty('scope-cleared rawIntensity=0', 0x7777_8888, 200, (rng) => {
  const stepCount = rng.nextInt(1, 10);
  const task = makeTask(rng, stepCount);
  for (const s of task.steps) s.status = 'scoped_out';
  const r = deriveRisk(task, 0);
  assert.equal(r.rawIntensity, 0);
});

// P13: Purified → rawIntensity=0, unfinishedRatio=0.
runProperty('purified rawIntensity=0 no divide-by-zero', 0x9999_AAAA, 200, (rng) => {
  const stepCount = rng.nextInt(1, 10);
  const task = makeTask(rng, stepCount);
  for (const s of task.steps) {
    if (s.status !== 'scoped_out') s.status = 'completed';
  }
  if (task.steps.every(s => s.status === 'scoped_out')) return; // skip pure scope-clear
  const r = deriveRisk(task, 0);
  assert.equal(r.rawIntensity, 0);
  assert.equal(r.unfinishedRatio, 0);
});
