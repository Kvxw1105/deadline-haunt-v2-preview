# Steering — Experience constraints

- Design tokens are fixed (see spec design.md). No competing palette. At most 3 non-neutral colors in any one state; danger color is for risk information only.
- Decorative animation uses transform and opacity only. Never animate filter, box-shadow, width, height, top, left, or stroke-dashoffset.
- No periodic flicker (hard cap 3/s, design target zero). No looping lamp blackouts, no periodic text jitter.
- Shake: at most once per semantic phase change, 180ms, ≤2px, decorative layer only — never on task text, the countdown, or controls.
- Entrance animations fire on real state transitions only; repeated ticks in the same phase must never restart them (V1 regression).
- Accessibility floor: ≥44×44px targets, 16px inputs, 2px visible focus, aria-live="polite" for important changes only, decorative layers aria-hidden, full task completion possible under prefers-reduced-motion.
- Never punish the user for the app's own pressure model: no reverse-usability tricks, no locked buttons when overdue, no forced restart.
- English UI everywhere in the product; user-entered text is unrestricted Unicode.
