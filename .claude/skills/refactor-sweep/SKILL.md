---
name: refactor-sweep
description: Sweep the whole codebase with fresh agents for refactors, report the findings for approval, then apply the approved ones.
disable-model-invocation: true
---

# Refactor sweep

A **sweep** reads the entire repo (`src/`, `supabase/functions/`, tests, CSS) through five lenses, one fresh agent per lens, so no lens inherits another's blind spots. The output is a **finding**: one concrete change with evidence. Nothing is changed until the owner approves.

## Lenses

Each agent gets exactly one lens and the whole repo.

1. **Duplication**: the same logic, query, formatting rule or UI pattern implemented in more than one place instead of sharing one component, hook, helper or CSS class. Near-duplicates count when they differ only by accident.
2. **Scattered constants**: magic numbers, strings, colours, durations, limits, labels and URLs buried inline that belong in one named place (a tokens block in CSS, a constants module, a shared copy file).
3. **Dead code**: unused exports, files, props, CSS rules, branches that can no longer run, stale feature flags, commented-out code, test helpers no test uses.
4. **Overcomplication**: logic that a simpler shape achieves equally well: needless state, effects that should be derived values, generic layers with one caller, hand-rolled versions of something the platform or an existing helper already does.
5. **Naming**: files, components, functions, variables, CSS classes and SQL/RPC names that mislead or no longer match what the thing does, and the same concept named differently in different places.

## Steps

1. **Brief.** Write one brief per lens. Each brief carries: the lens text above; the repo path; "read-only, change nothing"; "read `AGENTS.md` first; its rules define what correct looks like"; and the finding format below. Exhaustiveness bar: every file in scope has been looked at through the lens.
2. **Fan out.** Launch the five agents in parallel (Agent tool, fresh context, not forks). Done when all five have reported.
3. **Verify.** For each finding, open the cited code and confirm it is real and the proposal keeps behaviour identical. Drop false positives; merge findings that two lenses reported about the same code. Done when every surviving finding is one you checked yourself.
4. **Report.** Rank the surviving findings by value (bug risk removed and lines saved, against blast radius). Put them to the owner with AskUserQuestion, in English, batched four per question, each option naming the files and the change. Recommend; let the owner pick.
5. **Apply.** Group approved findings into independent clusters (no two clusters touch the same file) and give each cluster to one agent in its own git worktree, briefed with the repo rules in `AGENTS.md`. Behaviour must not change: no copy, layout or data changes ride along.
6. **Check.** Per cluster: `npx tsc -b` and `npx vitest run` green; for any UI-touching cluster, Playwright screenshots of the affected screens before and after, light and dark, 390x844, which must match. Merge and push cluster by cluster. No changelog bullet unless users can see a difference.

## Finding format

```
- lens: <1-5>
  where: <file:line, file:line, ...>
  what: <the problem in one sentence>
  change: <the concrete refactor>
  gain: <lines removed / places unified / bug risk removed>
  risk: <what could break, and how to check it>
```
