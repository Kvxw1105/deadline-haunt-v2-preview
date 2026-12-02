/**
 * visual-engine.js
 * Pure function: deriveVisual(risk, previousVisualState, event) → VisualState
 * No DOM, no clock, no global reads.
 *
 * Bands: 0–3
 *   0: I < 0.35
 *   1: 0.35 ≤ I < 0.60
 *   2: 0.60 ≤ I < 0.80
 *   3: I ≥ 0.80
 *
 * Hysteresis (tick only): downgrade requires I ≤ threshold − 0.03.
 *   band 1→0: I ≤ 0.32
 *   band 2→1: I ≤ 0.57
 *   band 3→2: I ≤ 0.77
 */

const THRESHOLDS = [0.35, 0.60, 0.80];
const HYSTERESIS = 0.03;

/**
 * Compute raw band from intensity, with no hysteresis (immediate placement).
 */
function rawBand(intensity) {
  if (intensity >= THRESHOLDS[2]) return 3;
  if (intensity >= THRESHOLDS[1]) return 2;
  if (intensity >= THRESHOLDS[0]) return 1;
  return 0;
}

/**
 * Compute band with downgrade hysteresis applied.
 * On a tick, upgrading is immediate; downgrading requires I ≤ threshold − 0.03.
 */
function bandWithHysteresis(intensity, prevBand) {
  const target = rawBand(intensity);
  if (target >= prevBand) {
    // Upgrade (or same band): immediate.
    return target;
  }
  // Downgrade: check hysteresis for each step down.
  // We step down one level at a time; each step requires the intensity to be
  // below (threshold − HYSTERESIS) for that step boundary.
  let band = prevBand;
  while (band > target) {
    // The boundary between band and band−1 is THRESHOLDS[band−1].
    const boundary = THRESHOLDS[band - 1] - HYSTERESIS;
    if (intensity <= boundary) {
      band -= 1;
    } else {
      // Can't step down further.
      break;
    }
  }
  return band;
}

/**
 * Key events that bypass hysteresis and place band immediately.
 */
const KEY_EVENTS = new Set([
  'init',
  'task_reset',
  'restore',
  'step_completed',
  'step_reopened',
  'step_scoped_out',
  'estimate_changed',
  'deadline_changed',
  'overdue_crossed',
]);

/**
 * deriveVisual(risk, prev, event) → VisualState
 *
 * risk: output of deriveRisk — specifically uses { phase, rawIntensity }
 * prev: { prevPhase, prevVisualBand }  (may be null/undefined for first call)
 * event: string — one of the event names above, or 'tick'
 *
 * Returns:
 *   { visualBand, intensity, phaseTransition, stepPurifyFx, finalRitual,
 *     prevPhase, prevVisualBand }
 *
 * One-shot flags:
 *   phaseTransition: true only when phase changes from previous (not on init/restore).
 *   stepPurifyFx: true only when event === 'step_completed'.
 *   finalRitual: true only on the actual transition into 'purified' (not init/restore/repeated ticks).
 */
export function deriveVisual(risk, prev, event) {
  // Normalize prev
  const prevPhase = (prev && prev.prevPhase !== undefined) ? prev.prevPhase : null;
  const prevVisualBand = (prev && prev.prevVisualBand !== undefined) ? prev.prevVisualBand : 0;

  // Intensity from risk; use 0 for terminal/null states
  const intensity = (typeof risk.rawIntensity === 'number' && Number.isFinite(risk.rawIntensity))
    ? risk.rawIntensity
    : 0;

  const currentPhase = risk.phase ?? null;

  // Determine visual band
  let visualBand;
  if (KEY_EVENTS.has(event)) {
    // Immediate placement, no hysteresis
    visualBand = rawBand(intensity);
  } else {
    // 'tick' (or unknown): apply hysteresis on downgrade
    visualBand = bandWithHysteresis(intensity, prevVisualBand);
  }

  // ── One-shot flags ────────────────────────────────────────────────────────

  // phaseTransition: fires when phase changes.
  // Does NOT fire on init, restore (these are placement events, not transitions).
  const isPlacementEvent = (event === 'init' || event === 'restore');
  const phaseTransition = !isPlacementEvent && (currentPhase !== prevPhase);

  // stepPurifyFx: only from a real step_completed event.
  const stepPurifyFx = (event === 'step_completed');

  // finalRitual: only on the actual transition into purified.
  // Not on init/restore (even if phase is purified on first load).
  const finalRitual = !isPlacementEvent && (currentPhase === 'purified') && (prevPhase !== 'purified');

  return {
    visualBand,
    intensity,
    phaseTransition,
    stepPurifyFx,
    finalRitual,
    prevPhase: currentPhase,
    prevVisualBand: visualBand,
  };
}
