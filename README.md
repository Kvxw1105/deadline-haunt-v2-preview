# Deadline Haunt — The Deadline Exorcist

**A haunted deadline workspace you can save through real progress.**

Deadline Haunt is a single-task deadline guardian with a twist: it tracks
*time debt*. The app continuously compares the time you have left (R) with the
work you still owe (W, the sum of your unfinished step estimates). While R
covers W, the room stays calm. The moment your remaining work outgrows your
remaining time, the haunting begins — and the only way out is real progress.
Checking off genuine steps purifies the room, even after the deadline has
passed. Removing scope and moving the deadline are recorded honestly and
never pretend to be progress.

Built for the **Kiroween** hackathon, **Costume Contest** category: the whole
interface wears the costume — a growing ghost, an eroding room, and a row of
seals that light up only for real work — while staying a usable tool
underneath.

## Features

- **Time-debt engine** — five phases (Safe, Uneasy, Possessed, Haunted,
  Purified) derived from R vs W, with a continuous intensity score.
- **Real-progress purification** — completing steps lowers the haunting even
  while overdue; scope-outs and deadline changes are tracked separately and
  never light a seal.
- **Honest completion record** — finished on time, finished after exorcism,
  or finished with reduced scope: the record says which.
- **Signature rune animation** — completing a step sends a rune flying from
  the checkbox to its seal.
- **Demo mode** — a scripted, memory-only walkthrough of the full haunting
  arc (safe → possessed → haunted → purified). It never touches your saved
  task.
- **Synthesized sound cues** — optional, off by default, generated with
  WebAudio. No audio files.
- **Private by design** — everything runs locally in your browser;
  localStorage only, no account, no backend, no tracking.

Steps without estimates are supported too: the app falls back to a clearly
labeled deadline-only reminder mode.

## Run it

Open `index.html` in any modern browser, or serve the folder statically:

```bash
python3 -m http.server
```

No build step, no dependencies — vanilla HTML/CSS/ES modules.

## Tests

The risk engine, visual engine, storage layer, and demo clock are covered by
property-based and regression tests (Node's built-in runner):

```bash
node --test
```

## How it was built with Kiro

Spec-first, with a dedicated Kiro agent, an agent hook that runs the test
suite every turn, and a regression suite born from a defect Kiro's own review
caught in v1. Full story and evidence index:
[docs/kiro-journey.md](docs/kiro-journey.md).

## License

MIT — see [LICENSE](LICENSE).
