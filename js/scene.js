/**
 * scene.js
 * Applies a deriveVisual result + risk state to the DOM.
 *
 * Responsibilities:
 *  - Set root data-* attributes and CSS vars
 *  - Toggle erosion layers and seals
 *  - Play rune flight on stepPurifyFx (max 3 concurrent; skips under reduced-motion)
 *  - Play final ritual class on finalRitual
 *  - Play one-shot shake on phaseTransition
 *
 * Never reads the clock.
 * All DOM references are looked up once at module load (cached).
 */

// ── Cached DOM references ─────────────────────────────────────────────────────

const root      = document.getElementById('app');
const stripEl   = document.querySelector('.visual-strip');
const ghostEl   = document.querySelector('.ghost-el');
const lampGlow  = document.querySelector('.lamp-glow');
const vignetteEl = document.querySelector('.vignette');
const sealRowEl = document.querySelector('.seal-row');
const runeLayer = document.querySelector('.rune-layer');

// Live array of seal badges — rebuilt whenever step count changes.
let sealBadges = [];
let _lastSealCount = -1;

// Rune flight state
let activeRunes = 0;
const MAX_RUNES = 3;

// Rune symbols (copper/gold occult feel)
const RUNE_SYMBOLS = ['ᚠ', 'ᚢ', 'ᚦ', 'ᚨ', 'ᚱ', 'ᚲ', 'ᚷ', 'ᚹ', 'ᚺ', 'ᚾ'];

function pickRune() {
  return RUNE_SYMBOLS[Math.floor(Math.random() * RUNE_SYMBOLS.length)];
}

/**
 * Returns true when the user prefers reduced motion.
 */
function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// ── Visual mapping helpers ────────────────────────────────────────────────────

/**
 * Compute lamp opacity from haunt pressure h.
 * Formula: 0.32 − 0.26h, clamped to [0, 1].
 * Purified / scope-cleared override to 0.32 (from design.md).
 */
function lampOpacityFor(risk, visualState) {
  const { status, phase } = risk;
  if (status === 'scope-cleared' || phase === 'purified') {
    return 0.32;
  }
  const h = typeof risk.timePressure === 'number' ? risk.timePressure : 0;
  return Math.max(0, Math.min(1, 0.32 - 0.26 * h));
}

/**
 * Compute ghost scale from unfinished ratio u.
 * Formula: 0.45 + 0.55u
 */
function ghostScaleFor(risk) {
  const u = typeof risk.unfinishedRatio === 'number' ? risk.unfinishedRatio : 0;
  return 0.45 + 0.55 * u;
}

/**
 * Compute ghost opacity from unfinished ratio u.
 * Formula: 0.25 + 0.65u
 */
function ghostOpacityFor(risk) {
  const u = typeof risk.unfinishedRatio === 'number' ? risk.unfinishedRatio : 0;
  return 0.25 + 0.65 * u;
}

/**
 * Compute vignette opacity from rawIntensity.
 * Formula: 0.55 × I_raw (0 in terminal states).
 */
function vignetteOpacityFor(risk) {
  const { status, phase } = risk;
  if (status === 'scope-cleared' || phase === 'purified') return 0;
  const i = typeof risk.rawIntensity === 'number' ? risk.rawIntensity : 0;
  return 0.55 * i;
}

// ── Main applyScene entry point ───────────────────────────────────────────────

/**
 * applyScene(risk, visualState, completedStepIds, totalStepCount)
 *
 * @param {object} risk        - output of deriveRisk
 * @param {object} visualState - output of deriveVisual
 * @param {string[]} completedStepIds - ordered list of completed step ids
 * @param {number} totalStepCount - total number of steps in the task (determines
 *                                  how many seal badges are shown)
 */
export function applyScene(risk, visualState, completedStepIds, totalStepCount) {
  if (!root) return;

  const { status, phase, riskMode, rawIntensity } = risk;
  const { visualBand, intensity, phaseTransition, stepPurifyFx, finalRitual } = visualState;

  // ── Root data-* attributes ──────────────────────────────────────────
  root.dataset.status      = status ?? '';
  root.dataset.phase       = phase ?? '';
  root.dataset.visualBand  = String(visualBand);
  root.dataset.riskMode    = riskMode ?? '';

  // ── CSS vars ────────────────────────────────────────────────────────
  const intValue = typeof rawIntensity === 'number' ? rawIntensity : 0;
  root.style.setProperty('--haunt-intensity', String(intValue.toFixed(4)));

  const lampOp = lampOpacityFor(risk, visualState);
  root.style.setProperty('--lamp-opacity', String(lampOp.toFixed(4)));

  const gScale = ghostScaleFor(risk);
  const gOpacity = ghostOpacityFor(risk);
  root.style.setProperty('--ghost-scale', String(gScale.toFixed(4)));
  root.style.setProperty('--ghost-opacity', String(gOpacity.toFixed(4)));

  const vigOp = vignetteOpacityFor(risk);
  if (vignetteEl) vignetteEl.style.opacity = String(vigOp.toFixed(4));

  // ── Seals ────────────────────────────────────────────────────────────
  // Maintain exactly one badge per step; rebuild children when step count changes.
  // scope-cleared lights none. completedStepIds is ordered by completion index.
  const stepCount = (typeof totalStepCount === 'number' && totalStepCount > 0)
    ? totalStepCount
    : 0;

  if (stepCount !== _lastSealCount && sealRowEl) {
    sealRowEl.innerHTML = '';
    sealBadges = [];
    for (let i = 0; i < stepCount; i++) {
      const badge = document.createElement('span');
      badge.className = 'seal-badge';
      badge.setAttribute('aria-label', `Completion seal ${i + 1}`);
      badge.textContent = '⬡';
      sealRowEl.appendChild(badge);
      sealBadges.push(badge);
    }
    _lastSealCount = stepCount;
  }

  for (let i = 0; i < sealBadges.length; i++) {
    const badge = sealBadges[i];
    const shouldLight = status !== 'scope-cleared' && i < completedStepIds.length;
    badge.classList.toggle('is-lit', shouldLight);
  }

  // ── Shake — decorative layer only, one-shot per phase transition ─────
  if (phaseTransition && stripEl && !prefersReducedMotion()) {
    stripEl.classList.remove('deco-shake');
    // Force reflow so removing and re-adding fires the animation fresh
    void stripEl.offsetWidth;
    stripEl.classList.add('deco-shake');
    setTimeout(() => stripEl.classList.remove('deco-shake'), 180);
  }

  // ── Rune flight on step_completed ────────────────────────────────────
  if (stepPurifyFx) {
    _maybeFireRuneFlight(risk.nextStepId, completedStepIds);
  }

  // ── Final ritual ─────────────────────────────────────────────────────
  if (finalRitual && stripEl) {
    if (!prefersReducedMotion()) {
      stripEl.classList.remove('final-ritual-active');
      void stripEl.offsetWidth;
      stripEl.classList.add('final-ritual-active');
      setTimeout(() => stripEl.classList.remove('final-ritual-active'), 1400);
    }
  }
}

// ── Rune flight ───────────────────────────────────────────────────────────────

/**
 * Attempt to fire a rune flight from the most recently completed step's checkbox
 * to the next available seal badge.
 *
 * @param {string|null} nextStepId       - id of the next pending step (unused — we
 *                                         find the source from last-completed step)
 * @param {string[]} completedStepIds    - ordered completed step ids; last entry is
 *                                         the step just completed
 */
function _maybeFireRuneFlight(nextStepId, completedStepIds) {
  if (prefersReducedMotion()) return;
  if (activeRunes >= MAX_RUNES) return;
  if (!runeLayer) return;

  // Source: checkbox of the last-completed step
  const lastCompletedId = completedStepIds[completedStepIds.length - 1];
  if (!lastCompletedId) return;

  const sourceEl = document.querySelector(
    `[data-step-id="${CSS.escape(lastCompletedId)}"] .step-check`
  );
  // Target: the seal badge corresponding to this completion index
  const sealIndex = completedStepIds.length - 1;
  const targetSeal = sealBadges[sealIndex] ?? sealBadges[sealBadges.length - 1];

  if (!sourceEl || !targetSeal) return;

  const srcRect = sourceEl.getBoundingClientRect();
  const dstRect = targetSeal.getBoundingClientRect();

  if (!srcRect || !dstRect) return;

  // Create rune element
  const rune = document.createElement('span');
  rune.className = 'rune-el';
  rune.setAttribute('aria-hidden', 'true');
  rune.textContent = pickRune();
  runeLayer.appendChild(rune);

  // Position at source (fixed coordinates)
  const startX = srcRect.left + srcRect.width / 2;
  const startY = srcRect.top + srcRect.height / 2;
  rune.style.left = `${startX}px`;
  rune.style.top  = `${startY}px`;
  rune.style.transform = 'translate(-50%, -50%)';

  activeRunes++;

  // Compute translation deltas to target
  const dx = dstRect.left + dstRect.width / 2 - startX;
  const dy = dstRect.top  + dstRect.height / 2 - startY;

  // Arc control point: midpoint offset upward / to the right
  const arcOffsetX = dx * 0.3 + (Math.random() - 0.5) * 60;
  const arcOffsetY = Math.min(dy * 0.3, -40) - 40;

  // Web Animations API — transform only
  const animation = rune.animate([
    {
      transform: 'translate(-50%, -50%) scale(1)',
      opacity: 0,
      offset: 0,
    },
    {
      // 100-180ms: appear
      transform: 'translate(-50%, -50%) scale(1.2)',
      opacity: 1,
      offset: 0.1,
    },
    {
      // 180-480ms: arc flight midpoint
      transform: `translate(calc(-50% + ${arcOffsetX}px), calc(-50% + ${arcOffsetY}px)) scale(1)`,
      opacity: 0.9,
      offset: 0.5,
    },
    {
      // Arrive at seal
      transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.6)`,
      opacity: 0.4,
      offset: 0.85,
    },
    {
      transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0)`,
      opacity: 0,
      offset: 1,
    },
  ], {
    duration: 950,  // 100ms spawn delay + ~850ms flight (within 100–1100ms window)
    delay: 100,
    easing: 'ease-in-out',
    fill: 'forwards',
  });

  animation.addEventListener('finish', () => {
    rune.remove();
    activeRunes--;
  });

  // Safety cleanup in case finish event doesn't fire
  setTimeout(() => {
    if (rune.parentNode) rune.remove();
    activeRunes = Math.max(0, activeRunes - 1);
  }, 1200);
}

/**
 * cancelRuneFlights()
 * Cancels and removes any in-progress rune elements (e.g. on step reopen).
 */
export function cancelRuneFlights() {
  if (!runeLayer) return;
  for (const child of Array.from(runeLayer.children)) {
    child.remove();
  }
  activeRunes = 0;
}
