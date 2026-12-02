# Requirements — Deadline Haunt 2.0 "The Deadline Exorcist"

Category: Kiroween 2026 — Costume Contest. Product name: Deadline Haunt. Subtitle: The Deadline Exorcist.
UI language: English only. Zero build, vanilla ES modules, localStorage, GitHub Pages.

## R1 — Time debt (R/W model)
- A task has 1–10 steps; each step may carry an estimate `estMinutes` (integer 1–10080) or none.
- Remaining time R = (deadlineAt − now) in minutes. Remaining work W = sum of estMinutes over effective pending steps (effective = status ≠ scoped_out).
- Deficit D = max(0, W − R), shown in minutes only when estimates are complete for all pending steps.
- The UI always shows: remaining time, remaining estimated work, next pending step.

## R2 — Five semantic phases
- Phases: safe, uneasy, possessed, haunted, purified, or null (no applicable phase).
- With complete estimates and pending steps: R ≥ 2W → safe; W ≤ R < 2W → uneasy; 0 < R < W → possessed; R ≤ 0 → haunted.
- All effective steps completed (and at least one exists) → purified.
- Completing a step while haunted must visibly reduce the haunting (non-strict monotone) while the phase stays haunted until all effective steps complete.

## R3 — Deadline-only fallback
- If any pending step lacks an estimate, W is not computed; the phase is derived from time progress t = clamp((now − startAt)/(deadlineAt − startAt), 0, 1): t < 0.50 safe; 0.50 ≤ t < 0.85 uneasy; 0.85 ≤ t < 1 possessed; now ≥ deadlineAt → haunted.
- The UI permanently labels this mode "Deadline-only reminder" and must never claim the work fits or does not fit.

## R4 — Three rescue actions, separately accounted
- Complete a step → event `step_completed`; lights a completion seal; may trigger the rune flight.
- Scope out a step → event `step_scoped_out` after explicit confirmation; the step's mark dims, never lights a completion seal; completed steps cannot be reclassified.
- Change the deadline → event `deadline_changed`; keeps originalDeadlineAt and deadlineAt; UI warns it should only reflect a real extension.

## R5 — Terminal and edge states
- All steps scoped out and none completed → status `scope-cleared`, phase null, copy "Scope cleared — no work completed", no celebration, no completion record.
- Some steps completed and the rest scoped out → purified, with completed and scoped-out counts both disclosed.
- A task with no steps → status `empty`. Invalid input (bad dates, NaN/negative/non-integer/out-of-range estimates, non-positive time span) → status `invalid`, no unhandled exceptions, no NaN/Infinity in any computed output.
- Reopening a completed step returns the task to active risk computation; the completion record of that moment is not reused as current state.

## R6 — Completion record
- On entering purified, record: originalDeadlineAt, final deadlineAt, actual completion time, completed count, scoped-out count, whether the deadline was changed, on-time vs original deadline and vs final deadline.

## R7 — Persistence and isolation
- V2 storage key: `deadline_haunt_v2` (schemaVersion 2). V1 key `deadline-haunt-v1` is never read, written, migrated or deleted by V2.
- Corrupt JSON or schema mismatch → show a "data could not be read" notice, continue in memory, never silently overwrite the unreadable raw value, never white-screen.
- prevPhase / prevVisualBand persist only when they actually change.

## R8 — Visual contract
- Root element carries data-status, data-phase, data-visual-band, data-risk-mode; CSS variable --haunt-intensity holds the normalized intensity.
- Intensity: u = unfinished ratio (by estimated work when all effective steps have estimates, else by step count). With complete estimates and R,W > 0: q = R/W, h = 1 − q/(q+1). Deadline-only: h = t·(0.4 + 0.6u). Overdue with pending steps: h = 1. Raw intensity I = 0.65h + 0.35u. Purified and scope-cleared override to 0.
- Visual bands 0–3 with thresholds 0.35 / 0.60 / 0.80 and 0.03 downgrade hysteresis on ordinary ticks; key events (step_completed, step_reopened, step_scoped_out, estimate_changed, deadline_changed, overdue_crossed, task_reset, init) reposition the band immediately without hysteresis.
- Repeated ticks in the same phase never re-trigger entrance animations; the overdue crossing produces exactly one overdue_crossed event.
- Decorative animation uses transform and opacity only; no periodic flicker; shake at most once per phase change, ≤2px, never on text/countdown/controls.

## R9 — Signature causal animation
- Completing a step flies a copper-gold rune from the checkbox to the seal (Web Animations API / CSS transforms, coordinates read once via getBoundingClientRect), then the seal lights and the ghost locally recedes. Data updates immediately, never waits for animation. At most 3 concurrent runes. Final completion adds a ≤1400ms purification ritual, non-blocking.

## R10 — Audio
- Muted by default; AudioContext created/resumed only after the user enables sound. Three synthesized cues only (step complete, risk up, all complete), sine waves, gain ≤ 0.12. No external audio files, no loops. Failure degrades silently with a "sound unavailable" note.

## R11 — Demo mode
- Demo mode uses in-memory state only, never touches the real storage key, and always displays "DEMO · Simulated Time". It supports time scrubbing and reset, and restores the real task and real clock on exit.
- Demo script numbers: create task R=45, W=20 (steps 8/7/5) → Safe; advance to R=12 → Possessed (deficit 8); complete step 1 → W=12, Uneasy; advance to R=−1 → Haunted; complete step 2 → W=5, still Haunted with visible purification; complete step 3 → Purified with an overdue completion record.

## R12 — Accessibility and mobile
- 375×667 first screen shows task title, countdown, risk reason and at least one actionable step. Touch targets ≥44×44px, inputs 16px, visible 2px focus, tabular numbers, aria-live="polite" announces only important state changes (never per-second), decorative layers aria-hidden, prefers-reduced-motion disables flight/shake/float and substitutes static seal changes. Page zoom must remain usable at 200%.
