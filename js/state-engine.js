/**
 * state-engine.js
 * Pure function: deriveRisk(task, nowMs) → RiskState
 * No Date.now, no DOM, no storage access.
 */

/** Clamp a number to [lo, hi]. */
function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Validate a single estMinutes value.
 * Valid: undefined/null (missing) or integer 1–10080.
 * Returns true if valid.
 */
function isValidEstimate(est) {
  if (est === undefined || est === null) return true;
  if (typeof est !== 'number') return false;
  if (!Number.isInteger(est)) return false;
  if (est < 1 || est > 10080) return false;
  return true;
}

/**
 * Validate task-level date fields.
 * Returns true if all required numeric timestamps are finite numbers and the
 * time span (deadlineAt − startAt) is positive.
 */
function isValidDates(task) {
  const { startAt, deadlineAt } = task;
  if (typeof startAt !== 'number' || !Number.isFinite(startAt)) return false;
  if (typeof deadlineAt !== 'number' || !Number.isFinite(deadlineAt)) return false;
  if (deadlineAt - startAt <= 0) return false;
  return true;
}

/**
 * deriveRisk(task, nowMs)
 *
 * task shape:
 *   { startAt: number, deadlineAt: number,
 *     steps: [{ id, estMinutes?, status }] }
 *
 * Returns:
 *   { status, phase, riskMode, remainingMinutes, remainingWorkMinutes,
 *     deficitMinutes, unfinishedRatio, timePressure, rawIntensity, nextStepId }
 */
export function deriveRisk(task, nowMs) {
  // ── Terminal null output helpers ──────────────────────────────────────────
  const nullNumeric = {
    remainingMinutes: null,
    remainingWorkMinutes: null,
    deficitMinutes: null,
    unfinishedRatio: null,
    timePressure: null,
    rawIntensity: 0,
    nextStepId: null,
  };

  // ── Decision 1: Invalid input ─────────────────────────────────────────────
  if (
    task === null ||
    task === undefined ||
    typeof task !== 'object' ||
    typeof nowMs !== 'number' ||
    !Number.isFinite(nowMs)
  ) {
    return { status: 'invalid', phase: null, riskMode: null, ...nullNumeric };
  }

  // Date validation
  if (!isValidDates(task)) {
    return { status: 'invalid', phase: null, riskMode: null, ...nullNumeric };
  }

  // Validate estimate values on all steps (if steps exist)
  const rawSteps = Array.isArray(task.steps) ? task.steps : [];
  for (const step of rawSteps) {
    if (!isValidEstimate(step.estMinutes)) {
      return { status: 'invalid', phase: null, riskMode: null, ...nullNumeric };
    }
  }

  // ── Decision 2: No task / no steps ───────────────────────────────────────
  if (rawSteps.length === 0) {
    return { status: 'empty', phase: null, riskMode: null, ...nullNumeric };
  }

  // ── Classify steps ───────────────────────────────────────────────────────
  // effective steps: status ≠ 'scoped_out'
  const effectiveSteps = rawSteps.filter(s => s.status !== 'scoped_out');
  const completedEffective = effectiveSteps.filter(s => s.status === 'completed');
  const pendingEffective = effectiveSteps.filter(s => s.status === 'pending');

  // ── Decision 3: All scoped out, none completed ────────────────────────────
  if (effectiveSteps.length === 0 && completedEffective.length === 0) {
    // All steps are scoped_out and there are no completed steps
    const noneCompleted = rawSteps.every(s => s.status !== 'completed');
    if (noneCompleted) {
      return { status: 'scope-cleared', phase: null, riskMode: null, ...nullNumeric };
    }
  }

  // ── Decision 4: ≥1 effective step and all effective steps completed ───────
  // Require effectiveSteps.length > 0 (guard against [].every trap)
  if (effectiveSteps.length > 0 && pendingEffective.length === 0) {
    // All effective steps are completed → purified
    return {
      status: 'completed',
      phase: 'purified',
      riskMode: null,
      remainingMinutes: null,
      remainingWorkMinutes: 0,
      deficitMinutes: 0,
      unfinishedRatio: 0,
      timePressure: null,
      rawIntensity: 0,
      nextStepId: null,
    };
  }

  // From here we have pending effective steps.
  const { startAt, deadlineAt } = task;
  const remainingMinutes = (deadlineAt - nowMs) / 60000;

  // ── Decision 5: R ≤ 0 (overdue) with pending steps ───────────────────────
  if (remainingMinutes <= 0) {
    // Compute unfinished ratio for intensity
    const allHaveEst = pendingEffective.every(
      s => s.estMinutes !== undefined && s.estMinutes !== null
    );
    let u;
    if (allHaveEst && effectiveSteps.length > 0) {
      const totalEst = effectiveSteps.reduce(
        (acc, s) => acc + (s.estMinutes !== undefined && s.estMinutes !== null ? s.estMinutes : 0),
        0
      );
      const unfinishedEst = pendingEffective.reduce(
        (acc, s) => acc + (s.estMinutes || 0),
        0
      );
      u = totalEst > 0 ? unfinishedEst / totalEst : pendingEffective.length / effectiveSteps.length;
    } else {
      u = effectiveSteps.length > 0
        ? pendingEffective.length / effectiveSteps.length
        : 1;
    }
    const h = 1; // overdue with pending → h = 1
    const rawIntensity = 0.65 * h + 0.35 * u;
    const remainingWork = pendingEffective.reduce(
      (acc, s) => (s.estMinutes ? acc + s.estMinutes : acc),
      0
    );
    const nextStep = pendingEffective[0] ?? null;
    return {
      status: 'active',
      phase: 'haunted',
      riskMode: allHaveEst ? 'estimated' : 'deadline-only',
      remainingMinutes,
      remainingWorkMinutes: allHaveEst ? remainingWork : null,
      deficitMinutes: allHaveEst ? Math.max(0, remainingWork - remainingMinutes) : null,
      unfinishedRatio: u,
      timePressure: h,
      rawIntensity,
      nextStepId: nextStep ? nextStep.id : null,
    };
  }

  // ── Decisions 6–9: R > 0, pending steps exist ────────────────────────────

  // Check if all effective pending steps have estimates
  const allPendingHaveEst = pendingEffective.every(
    s => s.estMinutes !== undefined && s.estMinutes !== null
  );
  // "estimates complete" means all effective steps (including completed) have estimates
  const allEffectiveHaveEst = effectiveSteps.every(
    s => s.estMinutes !== undefined && s.estMinutes !== null
  );

  const nextStep = pendingEffective[0] ?? null;

  if (allEffectiveHaveEst) {
    // Estimated mode (decisions 6–8)
    const totalEst = effectiveSteps.reduce((acc, s) => acc + (s.estMinutes || 0), 0);
    const unfinishedEst = pendingEffective.reduce((acc, s) => acc + (s.estMinutes || 0), 0);
    const W = unfinishedEst; // remaining work in minutes
    const R = remainingMinutes;

    // Unfinished ratio by estimated work
    const u = totalEst > 0 ? unfinishedEst / totalEst : 0;

    // h: time pressure factor
    const q = R / W; // R/W ratio (W > 0 since there are pending steps with estimates)
    const h = 1 - q / (q + 1);

    const rawIntensity = 0.65 * h + 0.35 * u;
    const deficitMinutes = Math.max(0, W - R);

    let phase;
    if (R >= 2 * W) phase = 'safe';
    else if (W <= R && R < 2 * W) phase = 'uneasy';
    else phase = 'possessed'; // 0 < R < W (R>0 already established above)

    return {
      status: 'active',
      phase,
      riskMode: 'estimated',
      remainingMinutes: R,
      remainingWorkMinutes: W,
      deficitMinutes,
      unfinishedRatio: u,
      timePressure: h,
      rawIntensity,
      nextStepId: nextStep ? nextStep.id : null,
    };
  } else {
    // Decision 9: deadline-only fallback
    const span = deadlineAt - startAt;
    const elapsed = nowMs - startAt;
    const t = clamp(elapsed / span, 0, 1);

    // Unfinished ratio by step count
    const u = effectiveSteps.length > 0
      ? pendingEffective.length / effectiveSteps.length
      : 1;

    const h = t * (0.4 + 0.6 * u);
    const rawIntensity = 0.65 * h + 0.35 * u;

    let phase;
    if (t < 0.5) phase = 'safe';
    else if (t < 0.85) phase = 'uneasy';
    else phase = 'possessed'; // t < 1; t === 1 caught by R ≤ 0 above (now >= deadlineAt)

    return {
      status: 'active',
      phase,
      riskMode: 'deadline-only',
      remainingMinutes,
      remainingWorkMinutes: null,
      deficitMinutes: null,
      unfinishedRatio: u,
      timePressure: h,
      rawIntensity,
      nextStepId: nextStep ? nextStep.id : null,
    };
  }
}
