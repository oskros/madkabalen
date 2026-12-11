---
name: security-audit
description: Audit the whole Madplan stack for security holes with one fresh Fable agent per attack area and an incident coordinator who triages, then fix the safe findings and hold the rest for the owner.
disable-model-invocation: true
---

# Security audit

An **audit** attacks Madplan the way a stranger holding the public anon key, a hostile signed-in user, a hostile household member, or a poisoned dependency would. Seven area agents each read the whole stack through one attack area; an **incident coordinator** triages what they find. The output is a **finding**: one exploitable weakness with evidence. Nothing changes until the main chat has verified it and triage has sorted it into *fix now* or *hold*.

## Confidentiality

`oskros/madkabalen` is **public**. Held findings, exploit steps and proof scripts never go into its files, commit messages or branch names. Commit messages for fixes name the hardening, not the attack. The audit report lives in the private repo: `oar_configs/meal-plans/madplan-audit/<date>.md`.

## Scope

The stack spans two repos; every area agent covers both.

- App: `/home/oar/code/madplan` (`src/`, `supabase/functions/`, `supabase/config.*`, `index.html`, `public/`, `vite.config.*`, `.github/workflows/`, `package.json` + lockfile). Read `AGENTS.md` first.
- Database: the Alembic migrations in a checkout of `oar_configs` on current `origin/main` (`alembic/versions/`) define every table, policy, grant, RPC, trigger, view and cron job.
- Schema truth: the local database `audit`, a schema-only copy of live with no user rows, at `postgresql://postgres:postgres@127.0.0.1:54322/audit`. There is no `psql` on the host: use `docker exec supabase_db_madplan psql -U postgres -d audit`. When a migration and `audit` differ, `audit` wins and the difference is itself a finding. The `postgres` database on the same server has a stale schema; ignore it. `audit` holds no `cron.job` rows, Vault secrets, Auth settings or function secrets: read cron jobs from the migrations and list the rest under *not assessed*.

## Areas

The listed attacks are a minimum. Each object is read through the area's own question only: area 1 asks who can reach it, 2 whether input becomes code or markup, 3 whether the rule itself is wrong, 4 whether it can be made expensive, 5 whether a secret or privileged key is exposed, 6 whether the client platform or a dependency can be turned, 7 whether Sous can be steered. An agent that sees a weakness belonging to another area reports it in one line with `area:` set to the owner.

1. **Data access**
   - RLS enabled on every table in `public`, and policies right for select, insert, update and delete.
   - Update policies with no `with check` or no column limit (a user changing their own `household_id`, role or admin flag).
   - Grants to `anon` and `authenticated`, including materialized views (no RLS) and views without `security_invoker = true` (they run as owner).
   - Function `execute` left granted to `public` or `anon`; list every function `anon` can call. `alter default privileges` that auto-grant new objects.
   - Every `security definer` function: `auth.uid()` membership check before acting, pinned `search_path`, arguments that reach another household's rows.
   - Authorization that reads user-editable JWT `user_metadata`. `graphql_public` exposure to `anon`.
   - Materialized views or caches that keep showing a household's rows to a member who has left.
   - Tables in the `supabase_realtime` publication, and whether the Realtime channels in `usePlan.ts` and `useLists.ts` can deliver other households' changes.
   - `storage.buckets` and `storage.objects` policies. Grants on `cron.job`, `net._http_response`, `vault.decrypted_secrets`.
2. **Injection and input**
   - Dynamic SQL (`execute`, `format` without `%I`/`%L`) in functions. PostgREST filter strings built from input.
   - XSS: `dangerouslySetInnerHTML`, `href`/`src` from data, `javascript:` URLs, scraped recipe text and image URLs rendered as markup.
   - Hash and route parsing.
3. **Logic and authorization**
   - Invites: guessing, reuse, expiry, joining twice, invite codes in URLs and referrers.
   - Household membership changes, admin and moderation powers, reminder leases.
   - The LLM budget rules: bypass, negative or overflowed cost, races.
   - Plan and list state transitions, idempotency, two devices racing, client-side checks the server does not repeat.
   - Auth: OAuth redirect allowlist and open redirects through the hash route, email confirmation, account enumeration on sign-up and reset, password policy, what a removed member's still-valid session and cached data can do, account deletion leaving rows behind. Dashboard settings not visible in the repo go under *not assessed* with the exact setting to check.
4. **Resource abuse**
   - Unbounded arrays, strings and JSON accepted by RPCs, edge functions and the client; request size limits.
   - Memory growth (OOM) in edge functions and in the app (caches, listeners, offline queue).
   - Regexes open to catastrophic backtracking; statement timeouts.
   - Cost amplification: one request causing many LLM calls, pushes or heavy queries; spending the LLM budget faster than intended.
   - Cron overlap; storage growth per user.
   - SSRF: `send-reminders` posts to a push `endpoint` the user supplied; is the host limited to the push services.
5. **Secrets and privileged keys**
   - JWT verification on every edge function and route (`verify_jwt` in config and in code); CORS.
   - Service-role clients: which queries run as service role on behalf of a user, and whether the user can steer them.
   - Secrets in the client bundle, git history, workflow logs or error bodies; VAPID keys and the cron secret, including whether the cron command text embeds the secret in clear.
   - Session tokens in `localStorage`; error messages leaking internals; what is logged.
6. **Supply chain and client platform**
   - `npm audit` (prod and dev), versions behind their latest patch, lockfile integrity, `npm:` and URL imports pinned in Deno functions.
   - GitHub Actions: third-party actions pinned to a SHA, `permissions:`, secrets exposed to forks, `pull_request_target`.
   - Service worker: what it caches, cache poisoning, stale auth, `skipWaiting` with a precached shell, `openWindow` on a URL taken from the push payload, push payload parsing.
   - The shared origin: `oskros.github.io/madkabalen/` shares `localStorage`, and so the Supabase session, with every other Pages site of the account (`/madklubben/`).
   - CSP and other headers achievable on GitHub Pages; clickjacking (a meta CSP cannot set `frame-ancestors`); PWA manifest scope.
7. **Sous**
   - For each tool in `apptools.ts` and `agent.ts`: which client runs it (user JWT or service role), whether household and row ids come from the session or from model-supplied arguments, argument validation and size caps.
   - Injection from stored text (recipe text, list items, household names, earlier `chat_messages`) into a writing tool call (`add_list_items`, `remove_list_items`, `check_list_items`, `update_settings`, `replace_dish`).
   - System prompt and other households' data leaking into replies; how replies are rendered (links, images, markdown).
   - The tool-loop iteration cap and token cap per request.
   - `chat_messages` rows inserted with the service role: can a caller choose the household or role they are written under.
   - Reasoned from code; make no Anthropic API calls.

## Roles

- **Area agent** (Fable, fresh context, read-only on the repos): attacks its area, proves each finding as far as it safely can, and puts cross-area or severity questions under `ask:`. The main chat relays them to the coordinator and the answers back.
- **Incident coordinator** (Fable, fresh context): launched first, replies "ready", and is continued with SendMessage for each report. It merges duplicates, looks for **chains** (two low findings that combine into a high one), assigns severity, asks area agents for follow-up evidence through the main chat, and sorts each finding into *fix now* or *hold* by the triage rule.
- **Main chat**: preflight, briefs, relays, verifies every surviving finding itself, applies the fixes, and reports. Only the main chat touches live, and only in step 6.

## Rules for every agent

- Area agents and the coordinator never connect to the live project: no SQL, no HTTP, no `supabase` CLI calls against it.
- Prove exploits in `audit` inside `begin; ... rollback;`: insert the fixture rows the proof needs (two households, two users in `auth.users`), `set local role authenticated`, `set local request.jwt.claims`, `set local statement_timeout = '5s'`. Never commit, and run no DDL outside a transaction; seven agents share this database. The local REST, Auth and Realtime containers point at `postgres`, not `audit`, so HTTP-level proofs are "reasoned, not run".
- Proof scripts and tests go in the scratchpad, never into the repos. Install with `npm ci --ignore-scripts` only.
- Never open `.env`, `.env.local` or `supabase/functions/.env`, and never print a secret. Tools may load them (Alembic, `supabase`). Search history with commands that print locations only: `git log --all --format='%h %ad' --name-only -G'<pattern>'`. Search a build with `grep -l`. A secret found in history or the bundle is always *hold*, flagged at the top: rotation is the owner's.

## Steps

0. **Preflight.** Pull both repos. Confirm `alembic heads` in `oar_configs` equals `select version_num from alembic_version` in `audit`; if `audit` is missing or stale, take a fresh live backup and run `oar_configs/scripts/meal-plans/audit-db/rebuild.sh` (live schema and grants, no rows). Stop and report if they still differ. Build the **inventory** in the scratchpad: from `audit`, every table, view, materialized view, policy, function (with `prosecdef`, `proconfig`, execute grants), trigger and publication table; from the repo, every edge-function route, Sous tool, workflow and direct dependency.
1. **Brief.** One brief per area: the confidentiality, scope and rules sections, the area text, the finding format, and the inventory. Each agent returns the inventory rows relevant to its area, each marked `clean`, `finding` or `not assessed: <reason>`. Done when no row is unmarked.
2. **Coordinator.** Launch the coordinator with the triage rule and the finding format; it replies "ready".
3. **Fan out.** Launch the seven area agents in parallel (`model: fable`). Relay each report to the coordinator as it lands, and relay its follow-up questions to the area agent (SendMessage). Done when every area has reported and the coordinator has no open questions.
4. **Triage.** Ask the coordinator for its final list: deduplicated, chained, ranked by severity, each marked *fix now* or *hold* with one line of reasoning.
5. **Verify.** For every finding, re-run its proof against `audit`, or for "reasoned, not run" trace the path in the code yourself. Drop false positives. Done when every surviving finding is one you checked yourself.
6. **Fix now.** Apply the *fix now* findings in clusters, each in its own worktree. Per cluster, done when: DB fixes are Alembic migrations in `oar_configs` that compare against the live definition before replacing it, and `upgrade head`, `downgrade -1`, `upgrade head` pass against `audit`; the proof that succeeded before now fails; `npx tsc -b` and `npx vitest run` are green. A fix must work with the previously deployed client, because installed PWAs keep the old bundle: same RPC names, arguments and response shapes. Then back up the live DB and deploy one call at a time: migration, push, edge function. Stop the whole deploy at the first failure and report it; never push after a failed migration.
7. **Report.** Write the report to `oar_configs/meal-plans/madplan-audit/<date>.md` and commit it there: fixed findings (id, commit, proof now failing), held findings ranked by severity with the proposed fix and its impact, the inventory coverage, and everything *not assessed* with the exact dashboard setting to check. Put held findings to the owner with AskUserQuestion when the owner is present.

## Triage rule

*Fix now* when all hold:
- No legitimate request that succeeds today fails or returns something different afterwards.
- The fix needs no `CHANGELOG.md` bullet under `AGENTS.md`.
- It touches only the cited function, policy, grant, component or version pin, adding no table, column, module or dependency and changing no signature or response shape.
- It needs no dashboard setting or secret rotation.

Examples: a missing ownership check, a pinned `search_path`, a revoke of a grant that no call in `src/` or `supabase/functions/` uses, a cap at least 10x the largest value the UI can send, a patch-level bump, a sanitised render of markup the UI never intends.

*Hold* everything else. When unsure, hold. Critical or high held findings go at the top of the report.

Severity:
- **critical**: a stranger or any signed-in user reads or writes another household's data, or obtains a secret.
- **high**: the same with a precondition (an invite, membership, a victim's click), or spending the owner's LLM budget without bound.
- **medium**: denial of service, or integrity damage limited to the attacker's own household, or a missing defence behind a working control.
- **low**: hardening.

## Finding format

```
- id: <area>-<n>
  area: <1-7>
  severity: critical | high | medium | low
  precondition: anon | signed-in | household member | admin | victim interaction
  where: <file:line or schema object, ...>
  attack: <who does what, step by step, and what they gain>
  proof: <rolled-back SQL or scratchpad test that shows it, or "reasoned, not run">
  fix: <the concrete change>
  impact: <what legitimate users would notice; "none" if nothing>
  compatible: <yes/no: does the fix work with the currently deployed client>
  ask: <optional question for the coordinator>
```
