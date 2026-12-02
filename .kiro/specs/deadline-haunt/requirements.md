# Requirements — Deadline Haunt (Skeleton Crew, Kiroween 2026)

## Introduction
A Halloween-themed, single-page "deadline guardian" web app. One human plus AI agents (a skeleton crew) built it with Kiro's spec-driven workflow. No backend, no API keys, no build step.

## Requirements

### Requirement 1 — Create a deadline task
**User Story:** As a user, I want to enter a task name and a deadline, so I can start tracking it.
#### Acceptance Criteria
1. WHEN the user enters a task name and a future date/time and clicks "Set deadline", THEN the app SHALL show a live countdown.
2. WHEN the deadline is in the past, THEN the app SHALL reject it with a plain message and SHALL NOT start the countdown.
3. WHEN no task exists, THEN the app SHALL show the empty state with one clear call to action.

### Requirement 2 — Break the task into three steps
**User Story:** As a user, I want the big task split into three small steps, so the work feels doable.
#### Acceptance Criteria
1. WHEN a deadline is set, THEN the app SHALL show exactly three editable step fields.
2. WHEN a step is checked off, THEN the app SHALL mark it done and SHALL persist the state in localStorage.
3. WHEN all three steps are checked, THEN the app SHALL show the celebration state.

### Requirement 3 — Haunted / celebration states
**User Story:** As a user, I want the page to react when time runs out or when I finish, so the deadline feels real.
#### Acceptance Criteria
1. WHEN the countdown reaches zero with steps unfinished, THEN the page SHALL switch to the haunted state (ghost appears, page shakes once, colours shift).
2. WHEN all steps are checked before the deadline, THEN the page SHALL switch to the celebration state (pumpkin animation, congratulatory line).
3. WHEN the user resets, THEN the app SHALL return to the empty state and SHALL clear localStorage for this task.

### Requirement 4 — Fully static and offline-persistent
**User Story:** As a user, I want the app to work from a static page with no account, so I can open the public URL and use it immediately.
#### Acceptance Criteria
1. THE app SHALL be a single HTML file plus one CSS file and one JS file, with no server calls.
2. WHEN the page is reloaded, THEN the task, deadline, steps and checked state SHALL be restored from localStorage.
3. THE app SHALL work on a phone-sized viewport (360px wide) without horizontal scrolling.
