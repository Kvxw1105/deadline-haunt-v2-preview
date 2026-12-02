/**
 * audio-synth.js
 * WebAudio-synthesized sound cues. No external audio files, no loops.
 *
 * createAudio({ isEnabled }) → { playSeal, playWarn, playPurify, enable, disable }
 *
 * AudioContext is created lazily on first actual play attempt, which must
 * follow a user gesture. All calls are wrapped in try/catch so any failure
 * is silent and never breaks the app.
 *
 * Cue specs:
 *   playSeal()   — short soft chime (step completed)
 *   playWarn()   — one low tone (entering haunted phase)
 *   playPurify() — warm major chord (purified)
 *
 * Gain cap: 0.12 per R10.
 */

const MAX_GAIN = 0.12;

/**
 * Build a lazily-initialized AudioContext container.
 * Returns { ctx } where ctx may be null before first use.
 */
function makeContextHolder() {
  let ctx = null;

  function getCtx() {
    if (ctx) return ctx;
    // AudioContext may not exist in test environments (Node.js).
    // Guard with typeof check.
    if (typeof AudioContext !== 'undefined') {
      ctx = new AudioContext();
    } else if (typeof webkitAudioContext !== 'undefined') {
      // eslint-disable-next-line new-cap
      ctx = new webkitAudioContext();
    }
    return ctx;
  }

  return { getCtx };
}

/**
 * Play a single sine-wave tone.
 *
 * @param {AudioContext} ctx
 * @param {number} frequency  Hz
 * @param {number} gain       peak gain (≤ MAX_GAIN)
 * @param {number} startTime  AudioContext time to start
 * @param {number} duration   seconds
 * @param {number} attack     seconds for linear ramp up
 * @param {number} release    seconds for linear ramp down (from duration end)
 */
function playTone(ctx, frequency, gain, startTime, duration, attack = 0.01, release = 0.08) {
  const osc = ctx.createOscillator();
  const env = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(frequency, startTime);

  const peakGain = Math.min(gain, MAX_GAIN);
  env.gain.setValueAtTime(0, startTime);
  env.gain.linearRampToValueAtTime(peakGain, startTime + attack);
  env.gain.setValueAtTime(peakGain, startTime + duration - release);
  env.gain.linearRampToValueAtTime(0, startTime + duration);

  osc.connect(env);
  env.connect(ctx.destination);

  osc.start(startTime);
  osc.stop(startTime + duration + 0.01);
}

/**
 * Resume the context if it was suspended (e.g. auto-play policy).
 * Returns a Promise that resolves when the context is running.
 */
async function ensureRunning(ctx) {
  if (ctx.state === 'suspended') {
    await ctx.resume();
  }
}

// ── Cue implementations ───────────────────────────────────────────────────────

/**
 * Short soft chime: two stacked sine partials, E5 + B5, ~220ms.
 * Signals step completion — bright but gentle.
 */
async function _playSeal(ctx) {
  await ensureRunning(ctx);
  const t = ctx.currentTime;
  playTone(ctx, 659.25, 0.09, t,        0.22, 0.008, 0.12); // E5
  playTone(ctx, 987.77, 0.06, t + 0.02, 0.18, 0.008, 0.10); // B5
}

/**
 * One low warning tone: single sine at D3, ~380ms.
 * Signals entering the haunted phase — ominous but not jarring.
 */
async function _playWarn(ctx) {
  await ensureRunning(ctx);
  const t = ctx.currentTime;
  playTone(ctx, 146.83, 0.11, t, 0.38, 0.015, 0.20); // D3
}

/**
 * Warm major chord: C4 + E4 + G4, staggered entry, ~600ms.
 * Signals purification — resolved, satisfying.
 */
async function _playPurify(ctx) {
  await ensureRunning(ctx);
  const t = ctx.currentTime;
  playTone(ctx, 261.63, 0.09, t,        0.60, 0.015, 0.20); // C4
  playTone(ctx, 329.63, 0.08, t + 0.03, 0.56, 0.015, 0.20); // E4
  playTone(ctx, 392.00, 0.07, t + 0.06, 0.52, 0.015, 0.20); // G4
}

// ── Public factory ────────────────────────────────────────────────────────────

/**
 * createAudio({ isEnabled })
 *
 * Returns a facade with:
 *   playSeal()   — step completed chime
 *   playWarn()   — haunted phase warning tone
 *   playPurify() — purified major chord
 *   enable()     — enable audio
 *   disable()    — disable audio
 *   isEnabled()  — current state
 *
 * All play methods are no-ops when disabled or when AudioContext is unavailable.
 * All failures are caught silently.
 */
export function createAudio({ isEnabled: initialEnabled = false } = {}) {
  let enabled = initialEnabled;
  const holder = makeContextHolder();

  /**
   * Wraps a cue function: gets/creates context, calls fn, catches all errors.
   */
  function withCtx(fn) {
    return async function () {
      if (!enabled) return;
      try {
        const ctx = holder.getCtx();
        if (!ctx) return; // AudioContext unavailable (e.g. Node.js / test env)
        await fn(ctx);
      } catch {
        // Audio failure is silent — never propagate.
      }
    };
  }

  return {
    playSeal:   withCtx(_playSeal),
    playWarn:   withCtx(_playWarn),
    playPurify: withCtx(_playPurify),

    enable()  { enabled = true; },
    disable() { enabled = false; },
    isEnabled() { return enabled; },
  };
}
