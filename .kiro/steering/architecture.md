# Steering — Architecture

- Zero build. Vanilla ES modules, HTML, CSS, inline SVG, localStorage. No CDN, no external fonts, no external audio, no server API in production.
- package.json exists only to declare ESM and the test command (`node --test`). No production dependencies, no bundler, no install step.
- State and visual engines are pure functions: time is an explicit argument; engines never read the system clock, the DOM, or localStorage.
- Storage isolation is a hard rule: V2 uses only `deadline_haunt_v2`. The V1 key `deadline-haunt-v1` is never read, written, migrated, or deleted.
- Demo mode is memory-only and visibly labeled; it never writes the real storage key.
- All browser asset paths are relative (GitHub Pages project subpath).
- Every task in the spec is checked only after its behavior is actually verified by a test or a rendered check.
