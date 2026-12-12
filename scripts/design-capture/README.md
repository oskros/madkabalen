# Design capture

`scripts/design-capture/run.sh <outdir>` shoots every screen of the app on the mocked backend of `e2e/visual` (phone 390x844 and desktop 1440x900, light and dark), records the key flows as numbered frames on phone (light and dark), and writes labelled contact sheets and `index.md` into `<outdir>`.

- Screens: the visual harness screens (`e2e/visual/harness.ts`) plus `EXTRA` in `capture.ts`. Every screen needs a line in `ABOUT`, which also picks its contact sheet.
- Flows: `FLOWS` in `flows.spec.ts`. Each tap gives three frames: the target ringed, about 60 ms after the tap, and settled.
- No live data: every Supabase call is answered by the mock; unanswered calls and page errors are listed in each screen's `.json` and each flow's `log.json`.
