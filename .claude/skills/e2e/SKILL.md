---
name: e2e
description: Back up live, run the full Madplan e2e suite against the test household, run the catalogue probes, generate about 150 unsaved plans, review the screenshots, data, plan quality and load time, and write e2e-output/REPORT.md.
disable-model-invocation: true
---

# E2E run

`e2e/PLAN.md` owns the conventions, the review briefs, the severities and the report format. This skill only orders the steps. Stop at the first failed step and report it.

Paths: `PRIVATE=/home/oar/code/oar_configs` (holds `.env`, `.venv` and `scripts/meal-plans/e2e/`), run from the madplan checkout. Never read `.env` or print secrets.

## 1. Backup

```bash
bash $PRIVATE/scripts/meal-plans/e2e/backup.sh
```

Go on only if it printed a new `/home/oar/backups/madplan/madplan-<date>.dump` from this minute.

## 2. Run

Specs touch the one live test household, so only one run at a time (global setup holds `e2e/.auth/run.lock`). Free port 4173 first.

```bash
npm run e2e
```

Type-check, global setup (wipe), all specs in `phone-light`, `desktop-light`, `phone-dark`, `desktop-dark`, then teardown (Sous cost line, wipe). Sous runs once, in `desktop-light`, at about $0.003; any other LLM spend needs the owner.

A failure in a test marked `test.fail` is a known app bug and counts as passed. For a new failure, open its trace in `e2e-output/results/` before judging: fix test-side timing with a wait or retry in the spec, never by hiding an app bug. A real app bug gets `test.fail(true, '<what is wrong>')` and a finding.

Counts per project come from `e2e-output/results.json` (`suites[].specs[].tests[]`, `projectName`, `status`: `expected`, `unexpected`, `skipped`, `flaky`).

## 3. Probes

```bash
$PRIVATE/.venv/bin/python $PRIVATE/scripts/meal-plans/e2e/probes.py e2e/probes e2e-output/probes.json
```

Compare each count with `e2e/probes/BASELINE.md`. A rise is a finding; a fall should match a known fix.

## 4. Plan quality

```bash
npm run plan-quality
```

Generates about 150 plans with the app's planner as e2e-1 and saves none (PLAN.md, "Plan quality layer"). It writes `e2e-output/plans/*.json` and `summary.md`. A failure lists clear-cut rule violations (diet, avoid, include, duplicate dish, meal type, side on a complete main); each is a finding, so go on to the reviews instead of stopping. Lines under "Known bug" are the diet label bug and stay in the report while they reproduce.

## 5. Reviews

Four subagents in parallel, each given its PLAN.md brief and told to return findings in the report format with evidence paths:

- **Design, phone** and **design, desktop**: `e2e-output/shots/manifest.jsonl` filtered to their size class, the PNGs in light and dark, `src/styles.css`, the copy rules in `AGENTS.md`. They load the `frontend-design:frontend-design` skill and run the full designer critique in PLAN.md, not only the contrast and overlap checks; each finding carries a proposal.
- **Plan quality**: `e2e-output/plans/*.json` and `summary.md`, the rubric in PLAN.md, `src/planner.ts`, `src/api.ts` (`loadPools`) and the latest `plan_candidates` in `$PRIVATE/alembic/versions/`. It reads as a demanding home cook and food editor, skims every plan, reads at least 60 closely, scores each rubric dimension, names the 10 best and 10 worst weeks, and traces each finding to code or data with a fix that never matches on dish names. No LLM calls: the agent is the judge.
- **Data**: `e2e-output/observed/<project>/*.json`, `e2e-output/probes.json` against the baseline, the settings each spec set. Classify each finding as a mapping bug in our code (name the file) or a source-data issue (name the host and ids).

Load time is in `e2e-output/observed/{phone,desktop}-light/cold-load.json` (browser-side ms from navigation start, median of 3 cold loads of `#opskrifter`, cache cleared, service worker blocked).

The orchestrator does the spec review itself: failed and flaky tests, their traces and the `page-errors` attachments.

## 6. Report

Write `e2e-output/REPORT.md` in PLAN.md's format, with the plan quality scores and stats in their own section: findings merged across projects, ranked blocker, major, minor, nit, each with a screenshot path, observed rows, probe ids or spec line. Known bugs from `test.fail` stay in the report while they still reproduce.

Then check read-only that the wipe held (no plans, lists, reviews or chat messages, exactly two members):

```bash
$PRIVATE/.venv/bin/python $PRIVATE/scripts/meal-plans/e2e/check.py
```
