# Design — Deadline Haunt

## Overview
Single static page. `index.html` (structure), `style.css` (Halloween theme, two states), `app.js` (countdown timer, step state machine, localStorage).

## Architecture
- No framework, no build. State lives in one object: `{ task, deadlineISO, steps: [{text, done}] }`.
- Timer: `setInterval` 1s, recomputes remaining time from `Date.now()` vs deadline (no drift accumulation).
- State machine: `empty -> tracking -> haunted | celebrated`, driven by (time left, all steps done).

## Components
- Header: title "Deadline Haunt", subtitle line, ghost emoji art (CSS, no image assets).
- Countdown card: days/hours/mins/secs, updates every second.
- Step list: three rows, checkbox + editable text, persisted on every change.
- State overlays: `.haunted` (dark purple, ghost floats up, one shake animation) and `.celebrated` (pumpkin glow, warm orange).
- Reset button: clears state, returns to empty.

## Visual language
- Dark background (#1a1025), pumpkin orange (#ff7518) accent, ghost white.
- One font stack (system fonts only, no webfont download).
- All motion is CSS keyframes; page never freezes (no animation loops in JS).

## Testing
- Manual checklist (see `checklists/manual-test.md` in prep): past deadline rejected, reload restores state, all-steps-done celebrates, zero-countdown haunts, 360px layout clean.
- No test framework; verification is the checklist plus a screen recording for the demo video.
