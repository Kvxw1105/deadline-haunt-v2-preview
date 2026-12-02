# Implementation Plan — Deadline Haunt

- [ ] 1. Scaffold static files
  - Create `index.html`, `style.css`, `app.js`, `README.md`, `LICENSE` (MIT)
  - Add `.gitignore` that does NOT ignore `.kiro`
  - _Requirements: 4.1, 4.3_

- [ ] 2. Build the empty state and task creation form
  - Task name input, deadline datetime-local input, "Set deadline" button, past-deadline validation
  - _Requirements: 1.1, 1.2, 1.3_

- [ ] 3. Build the live countdown
  - 1-second interval, days/hours/mins/secs display, zero triggers haunted state
  - _Requirements: 1.1, 3.1_

- [ ] 4. Build the three-step list with persistence
  - Three editable step rows, checkbox state, localStorage save on every change, restore on load
  - _Requirements: 2.1, 2.2, 4.2_

- [ ] 5. Build haunted and celebration states
  - Haunted CSS (ghost + shake) on timeout with steps unfinished; celebration CSS (pumpkin glow) on all-steps-done; reset button clears state
  - _Requirements: 2.3, 3.1, 3.2, 3.3_

- [ ] 6. Mobile pass and manual test checklist
  - 360px viewport check, run `checklists/manual-test.md`, fix layout issues
  - _Requirements: 4.3_

- [ ] 7. Deploy to GitHub Pages and verify public URL
  - Push to new public repo, enable Pages, open URL in a fresh browser, confirm countdown works
  - _Requirements: 4.1_
