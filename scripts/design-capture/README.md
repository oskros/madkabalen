# Design capture

`scripts/design-capture/run.sh <outdir>` shoots every screen of the app on the mocked backend of `e2e/visual` (phone 390x844 and desktop 1440x900, light and dark), records the key flows as numbered frames on phone (light and dark), and writes labelled contact sheets and `index.md` into `<outdir>`.

- Screens: the visual harness screens (`e2e/visual/harness.ts`) plus `EXTRA` in `capture.ts`. Every screen needs a line in `ABOUT`, which also picks its contact sheet.
- Flows: `FLOWS` in `flows.spec.ts`. Each tap gives three frames: the target ringed, about 60 ms after the tap, and settled.
- No live data: every Supabase call is answered by the mock; unanswered calls and page errors are listed in each screen's `.json` and each flow's `log.json`.
- Measurements: each screen also writes `measure/<project>/<screen>.json.gz` (tap targets on phone, the controls the pattern gate counts, and a curated computed style of every visible element); each flow writes `motion.json` (layout movement after every tap and while idle).

## Gates

`run.sh` ends with `gates.sh <outdir> [previous-round-dir]`, which writes `<outdir>/gates.md` and exits non-zero when a gate fails:

- a. `tsc -b`, `tsc -p e2e` and vitest with empty `VITE_SUPABASE_*`, including `src/contrast.test.ts` (Filt, light and dark).
- b. Every interactive element on every phone screen has a hit area of at least 44x44 CSS px. A control partly under a fixed, sticky or stacked layer (tab bar, sheet footer, dropdown) or partly scrolled out of its container is skipped, like a covered one; it is measured where a screen shows it whole.
- c. Distinct heights, sizes, radii, font sizes and backgrounds per control type; fails above the limits in `limits.json`, which follow the decision log.
- d. No colour literal in `src/**/*.css` outside `src/tokens.css`.
- e. No element the user did not touch moves more than 24 px between 60 ms after a tap and settled, nor while nothing is tapped.
- f. Every element whose computed style changed since the previous round's capture, grouped by class (`gates-style-diff.md`). Informational. Without a second argument the newest sibling capture with `measure/` dumps is the baseline.
