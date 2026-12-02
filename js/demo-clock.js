/**
 * demo-clock.js
 * Demo session factory for Deadline Haunt 2.0.
 *
 * createDemoSession() → { task, clock, reset }
 *
 * The demo task is defined by R11:
 *   title:   'Hackathon submission'
 *   steps:   'Write the project description'  8 min
 *            'Record the demo video'           7 min
 *            'Submit on Devpost'               5 min
 *   window:  45 minutes
 *
 * Virtual clock:
 *   clock.now()              — returns simulated milliseconds (starts at session epoch)
 *   clock.advanceBy(minutes) — move simulated time forward by N minutes
 *   clock.advanceTo(target)  — set simulated time to epoch + target ms (must not go backwards)
 *
 * Demo state lives ONLY in memory; this module never reads or writes any
 * storage key.
 *
 * The task object returned is a standard task shape that deriveRisk consumes.
 * Step IDs are stable string identifiers.
 */

/** Counter for stable IDs inside a session (resets per createDemoSession call). */
let _sessionIdCounter = 0;

function demoId(prefix) {
  _sessionIdCounter += 1;
  return `${prefix}_demo_${_sessionIdCounter}`;
}

/**
 * createDemoSession()
 *
 * Returns:
 *   task   — a live task object (mutate step statuses to complete steps, as the
 *            normal completeStep path does)
 *   clock  — { now(), advanceBy(minutes), advanceTo(targetMs) }
 *   reset  — function that restores the task and clock to their initial state
 */
export function createDemoSession() {
  // R11 script numbers:
  //   W = 8 + 7 + 5 = 20 min; R = 45 min → R = 2.25W → safe
  const WINDOW_MS = 45 * 60 * 1000;

  // Epoch is a fixed reference point; using a fixed past timestamp so the
  // virtual clock is fully deterministic and isolated from real Date.now().
  // We pick a round value; callers never see the absolute value.
  const EPOCH = 1_700_000_000_000; // arbitrary fixed epoch (ms)

  let _simNow = EPOCH; // current simulated time

  const clock = {
    /** Returns current simulated time in ms. */
    now() {
      return _simNow;
    },

    /**
     * Advance simulated time by `minutes` (may be fractional).
     * Negative values are ignored (time does not go backwards).
     */
    advanceBy(minutes) {
      if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes < 0) return;
      _simNow += minutes * 60 * 1000;
    },

    /**
     * Advance simulated time to `targetMs` (absolute simulated ms, relative to
     * the same epoch). Silently ignored if targetMs < current _simNow.
     */
    advanceTo(targetMs) {
      if (typeof targetMs !== 'number' || !Number.isFinite(targetMs)) return;
      if (targetMs > _simNow) {
        _simNow = targetMs;
      }
    },
  };

  /**
   * Build a fresh task from the R11 script. Steps are recreated each call so
   * reset() can hand back a clean copy.
   */
  function buildTask() {
    const startAt    = EPOCH;
    const deadlineAt = EPOCH + WINDOW_MS;

    return {
      id:                 demoId('task'),
      title:              'Hackathon submission',
      createdAt:          EPOCH,
      startAt,
      originalDeadlineAt: deadlineAt,
      deadlineAt,
      completedAt:        null,
      steps: [
        {
          id:          demoId('step'),
          text:        'Write the project description',
          estMinutes:  8,
          status:      'pending',
          completedAt: null,
          scopedOutAt: null,
        },
        {
          id:          demoId('step'),
          text:        'Record the demo video',
          estMinutes:  7,
          status:      'pending',
          completedAt: null,
          scopedOutAt: null,
        },
        {
          id:          demoId('step'),
          text:        'Submit on Devpost',
          estMinutes:  5,
          status:      'pending',
          completedAt: null,
          scopedOutAt: null,
        },
      ],
      events: [],
      _isDemo: true, // marker so app.js can guard saves
    };
  }

  let _task = buildTask();

  function reset() {
    _simNow = EPOCH;
    _task   = buildTask();
  }

  /**
   * session.task always returns the current task object (even after reset()).
   * app.js should read this property each time it needs the task rather than
   * caching the reference at session creation.
   *
   * We also expose a plain `task` getter so destructuring works with
   * the understanding that the reference updates after reset().
   */
  const session = {
    get task() { return _task; },
    clock,
    reset,
  };

  return session;
}
