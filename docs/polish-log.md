# Polish log — Deadline Haunt 2.0 (huashu-design polish loop)

## Round 1 — 2026-12-03 00:2x CST
Screenshots reviewed: docs-evidence shot-safe/possessed/haunted desktop + 375px (pre-polish).
Worst three found:
1. Ghost was a 👻 emoji glyph — flat, platform-dependent, no material.
2. Visual strip was mostly empty black — whitespace without composition.
3. Cards/buttons flat — no light source, no pressable feel (owner preference: material layering, tactile buttons).
Changes (Kiro slice kiro-build7, tokens unchanged, transform/opacity only):
- Inline SVG ghost with gradient body, wavy hem, rim light; driven by --ghost-scale/--ghost-opacity.
- Scene composition in the strip: moon + halo, horizon light pool with falloff, two drifting mist layers (killed under reduced motion), z-order scene<glow<erosion<ghost<seals.
- Material depth: stacked card shadows + inset top highlight; primary button gold gradient + bottom edge + :active press; seal badges inset (unlit) / inner glow (lit); input inset shadows.
Re-render verdict: all three fixed in shot-possessed-desktop.png / shot-safe-desktop.png (post-polish). Tests 69/69.
Remaining nits (accepted for now): mist/horizon read subtle in stills; ghost scale delta between adjacent bands is modest.
