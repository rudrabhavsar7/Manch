# Manch Production Readiness Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. This is a prioritized roadmap: execute and review each independently testable task before expanding its implementation.

**Goal:** Establish an evidence-backed production release process and validate Manch at 10 simultaneous gigs with 20 musicians per gig.

**Architecture:** Keep the existing Next.js/Supabase/WebRTC architecture. Introduce isolated local/test, staging, and production environments, protected promotion branches, reproducible CI, constrained authorization boundaries, reliable mutations, and measured release gates. Keep `main` as the production branch; introduce no separate `production` branch.

**Tech Stack:** Next.js 15, React 19, TypeScript, Supabase/Postgres/Auth/Realtime/Storage, WebRTC, Dexie, Serwist, Vitest, Playwright, GitHub Actions, Vercel.

**Spec:** [Production audit and release requirements](../specs/2026-12-09-production-readiness-audit.md). [Recorded checks](../specs/2026-12-09-production-checks.json).

## Global constraints

- This document is a plan, not evidence that the controls already exist. No application/deployment changes are included in the audit deliverable.
- Capacity benchmark: **10 concurrent gigs × 20 musicians = 200 active clients**, approved as provisional by the user. Budget remains undecided.
- Retain `main` for production and `staging` for integration/acceptance; use short-lived `codex/<task>` branches for agent work and `feat/<task>` for human work.
- Preserve uncommitted Serena configuration and existing unrelated untracked assets. Never reset or stage the entire dirty checkout.
- Use Supabase and Postgres skills before SQL changes. Preserve migration history; generate new timestamped migrations through the installed CLI rather than editing old migrations or inventing filenames.
- Reproduce authorization problems in isolated synthetic fixtures. No production test seeding, password resets, exploit attempts, load traffic, or destructive resets.
- No service-role/deployment credentials in browser bundles, public PR jobs, logs, or uploaded artifacts. Production secrets are released only to approved environment jobs.
- No speculative migration to microservices, queue platforms, Redis, or another host. Scale based on measured constraints.
- Implement behavior fixes with a failing regression, minimal fix, focused verification, and review. Infrastructure/documentation checks should verify real gates, not mirror configuration.

## Target branch and environment workflow

| Stage | Git branch | Application | Backend/data | Promotion rule |
|---|---|---|---|---|
| Local work | `codex/<task>` / `feat/<task>` | Local Next.js; optional PR preview | Local Supabase/disposable test project; synthetic data | PR to `staging`; required CI |
| Integration | `staging` | Stable Vercel preview/custom staging environment | Dedicated staging Supabase project or persistent branch | Validate deployment, migrations, browser tests, acceptance |
| Release | `main` | Vercel production | Production Supabase only | PR from tested staging; controlled production deployment |

“Local” is a runtime location, not a permanent branch. A pushed feature branch can have a preview without becoming production. Persistent staging can use a branch-scoped Vercel Preview environment; custom environments are optional and depend on the account plan. Use distinct domains, Supabase URLs/keys, Auth redirects, storage, Realtime namespaces, and synthetic accounts. Do not point all previews at production.

### Normal development

1. Update `staging` from the remote. Create a task branch from current staging after synchronizing any production hotfixes.
2. Develop locally and run relevant tests. Open a draft PR into `staging`; publish for review when checks pass.
3. CI tests the PR merge candidate with the pinned runtime and frozen lockfile. Merge only after required checks and review policy pass.
4. On staging push, apply compatible migrations to staging, deploy that exact commit, then run deployment-bound smoke/E2E checks. Serialize deployments and record commit, tree hash, migration IDs, deployment URL, and results.
5. Freeze a tested staging candidate. Open a release PR `staging` into `main`. Any new source or migration change invalidates previous acceptance evidence.
6. Verify the release tree matches the accepted staging tree. A merge commit can have a different SHA; do not equate matching branch names with matching source. Re-run checks on the actual production candidate.
7. Approve the production environment job, apply compatible migrations, deploy the production build, and run read-only smoke tests. Record the production URL/version and last healthy deployment.
8. Tag the successful release, publish a short changelog, and merge `main` back into `staging` when needed. Delete merged task branches.

### Protection and delivery controls

- Both long-lived branches: PR-only changes, no force pushes/deletion, resolved discussions, required unique CI job names. Require up-to-date merge-candidate checks or a compatible merge queue.
- `main`: require staging acceptance linked to the candidate source tree. Define a documented break-glass path with audit trail; do not give automation unrestricted branch bypass.
- Decide reviewer count from team size. If only one maintainer exists, self-approval cannot satisfy an independent-review requirement; retain CI and explicit release acknowledgement until another reviewer exists.
- Do not let a Vercel Git push deployment race the gated production job or database migrations. Proposed `vercel.json` addition retains `regions: ["bom1"]` and disables only automatic **Git-triggered** `main` deployments:

```json
{
  "regions": ["bom1"],
  "git": {
    "deploymentEnabled": {
      "main": false
    }
  }
}
```

- Use one delivery owner per environment. CI owns staging migration/deploy/test ordering and production promotion. Disable any competing automatic staging Git deployment once CI delivery is enabled. Feature previews can stay automatic if they use isolated backend data and cannot bypass migration ordering.
- A protected GitHub `production` environment restricts deployment branches to `main` and controls credentials/approval according to account capabilities. Verify actual capabilities before relying on the gate. The release job verifies successful candidate CI even when manually dispatched.
- Production deploy sequence uses a pinned Vercel CLI after checking its installed help: production environment pull, production build, prebuilt deployment. Do not promote a staging build with embedded staging `NEXT_PUBLIC_*` credentials to production. The source tree is accepted; the production-environment artifact is separately built and smoke-tested.

### Hotfix and rollback

- Branch `codex/hotfix-<issue>` from `main`; reproduce/fix/test the issue, pass equivalent checks, and use the protected release path. After release, merge the fix into `staging` before more development. Emergency expedited acceptance must be recorded explicitly.
- For app failure, restore the last healthy deployment and run read-only smoke checks. Existing installed PWAs and open WebRTC sessions may still run the earlier client; maintain backward-compatible messages/API behavior during rollout.
- Database changes use expand/contract. Do not assume app rollback reverses schema/data changes. Restore from backup only under a separate incident procedure with explicit recovery approval and acknowledged data-loss window.

## Priority and dependency order

| Task | Priority | Depends on | Exit evidence |
|---|---|---|---|
| 1. Reproducible checks and test isolation | P0 | None | Clean Linux gates and safe disposable integration tests |
| 2. Staging and controlled release foundation | P0 | 1 | Branch protections, isolated staging, rejected bad promotion |
| 3. Data authorization and admission | P0 | 1; staging verification via 2 | Multi-user SQL/Data API negative tests |
| 4. Transport authority and validation | P0 | 1, 3 | Adversarial three-client browser tests |
| 5. Dependency remediation | P0 | 1 | Resolved/triaged advisories, frozen clean install |
| 6. Atomic creation and recoverable live hydration | P1 | 3, 4 | Fault-injection and identical-state recovery |
| 7. Durable annotations and privacy | P1 | 3 | Offline/reconnect/account-switch convergence |
| 8. Observability, backup, and incident readiness | P1 | 2 | Alert delivery and recovery drill |
| 9. Capacity, pagination, mobile verification | P1/P2 | 4, 6, 8 | Validated 200-client benchmark and bounded queries |
| 10. Offline/PWA support contract | P2; P1 if promised | 4, 7, 8 | Browser-tested published support boundaries |

P0 tasks block the next production promotion. P1 tasks block broad launch at the benchmark. Task 5 can run alongside authorization work after Task 1. Keep unrelated fixes in separate reviewable PRs.

## Task 1 — Reproducible checks and isolated integration tests (P0)

**Files:** Modify `package.json`, `pnpm-lock.yaml`, `eslint.config.mjs`, `tests/components/mobile-landscape.test.tsx`, `playwright.config.ts`, `tests/e2e/test-helpers.ts`; review/remove stale `package-lock.json`; create `.nvmrc`, `.github/workflows/ci.yml`, and focused test-environment validation helpers/tests. Update `.env.example` with names and safe example values only.

- [ ] Align fixtures with `src/types/database.ts`; do not hide TS2353 using casts or disable typechecking. Run `pnpm exec tsc --noEmit --incremental false` and confirm zero diagnostics.
- [ ] Pin pnpm 11.22.0 initially, Node major `24.x` in `engines`, and local Node 24.19.0 in `.nvmrc`; validate on Linux and Vercel. Vercel controls runtime patches, so do not promise identical patch versions everywhere.
- [ ] Use one application lockfile, `pnpm-lock.yaml`. Confirm a clean frozen install after reviewing the obsolete npm lock and runtime MCP dependency placement.
- [ ] Replace the lint script with `eslint src --max-warnings 0`, resolve warnings or document narrow intentional exceptions, and confirm Next rules are active. Add `typecheck` as `tsc --noEmit --incremental false`.
- [ ] Add tests proving non-test backend targets are rejected before database mutation, including mismatched frontend/database targets and a production project reference. Use disposable local Supabase with per-run fixtures for positive cases.
- [ ] Add CI for PRs to `staging`/`main`, pushes to both, and merge-queue candidates if enabled. Use read-only job permissions, pinned Actions revisions, timeouts, cancellation for superseded PR checks, and no privileged `pull_request_target` execution of untrusted code.
- [ ] Required independent gates: frozen install, typecheck, lint, unit tests, production build, isolated database policy tests, critical browser tests, dependency policy. Upload redacted failure traces only; never environment files.

**Verification commands after implementation:**

```text
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm test:e2e
pnpm audit --prod --json
```

Run E2E only after the target guard and disposable database are established. Acceptance is a clean Linux run plus deliberate failing-PR and wrong-database rejection evidence. Name stable check jobs before turning them into required checks.

## Task 2 — Isolated staging and controlled production delivery (P0)

**Files/settings:** Create `CONTRIBUTING.md`, `SECURITY.md`, `.github/pull_request_template.md`, `.github/workflows/staging.yml`, `.github/workflows/release.yml`, `docs/operations/releasing.md`; modify `vercel.json`. Configure GitHub branch rules/environments, Vercel branch/domain/runtime settings, and isolated Supabase staging credentials.

- [ ] Inventory current deployed commit, Vercel production branch and Node runtime, Supabase migration history, regions, and environment-variable **names/scopes**, without recording secret values. Resolve drift before promotion.
- [ ] Create remote `staging` from the chosen reviewed `main` baseline. Use an isolated worktree for implementation when the shared checkout remains dirty; attach it using the desktop worktree workflow.
- [ ] Provision staging backend with synthetic data; validate distinct project IDs, Auth redirects, private buckets, and Realtime authorization. Select a separate project or persistent branch based on capabilities and budget; do not create paid resources silently.
- [ ] Implement serialized staging jobs: candidate CI, migrations, Vercel deployment, smoke/browser tests, immutable acceptance record. Never test the stable staging alias after a later deployment has replaced the candidate; test the recorded deployment URL.
- [ ] Implement protected release job restricted to `main`, successful candidate checks, accepted source tree, and approved production environment. Serialize releases without canceling an in-progress migration/deployment halfway through.
- [ ] Disable competing Git-triggered production deployment using the configuration above. Store production credentials only in the approved release environment. Ensure no feature/PR job can request those credentials.
- [ ] Test negative paths: failed CI, unaccepted source tree, stale staging result, wrong branch, failed migration, denied approval, and failed deployment. Each must prevent production promotion.
- [ ] Test a normal release and app rollback on a disposable/staging deployment first. Record deployment IDs, source tree, migration versions, and reviewer/releaser.

**Exit:** A traceable feature PR reaches staging, passes acceptance, then reaches production only through the defined gate. Branch rules reject direct/force pushes. No duplicate deployment owner exists.

## Task 3 — Data authorization, admission, and delegated ownership (P0)

**Files:** New generated migrations under `supabase/migrations/`; new SQL authorization tests under `supabase/tests/`; modify `src/components/gigs/join-gig-form.tsx`, `src/hooks/use-gig.ts`, `src/components/gigs/create-gig-form.tsx`, sharing callers, and `src/types/database.ts` as interfaces change.

- [ ] Rebuild an isolated database from migrations and create owner A, unrelated user B, musician C, co-admin D, and anonymous contexts. Record grants as well as RLS policies. Reproduce P0-01 through P0-04 without live accounts.
- [ ] Lock share mutations to owner authorization; test hostile `shared_by`, target user, and setlist changes. Verify legitimate sharing/revocation and song/photo reads.
- [ ] Enforce the agreed setlist-use permission on gig creation and updates. Test both base active-setlist and queue relations; a fix to one must not leave the other path open.
- [ ] Define a constrained join operation that validates PIN/invite, live status, caller identity, replay/idempotency, rate limits, and minimal result fields. Revoke broad discovery/direct membership changes that bypass it. Client throttling alone is insufficient.
- [ ] Restrict co-admin mutations to intended controls, preserving immutable owner/gig identifiers. Test deletion, ownership reassignment, role escalation, and membership movement separately.
- [ ] Inspect every privileged function for fixed search path, authorization, narrow execution grants, and interaction with RLS. Generate types and update callers from the actual schema.
- [ ] Run the negative/positive authorization matrix against local SQL and Data API. Compare production schema/grants read-only; apply reviewed migrations through staging and the controlled release path.

**Exit:** Every source-confirmed unauthorized access path fails in integration tests while owner/member/co-admin happy paths pass. No claim of remediation until deployed policy verification is recorded.

## Task 4 — Transport authority, schema validation, and roster integrity (P0)

**Files:** Modify `src/lib/sync/message-types.ts`, `signaling.ts`, `webrtc-provider.ts`, `supabase-provider.ts`, `sync-engine.ts`, `src/hooks/use-sync.ts`; extend `tests/unit/webrtc-provider.test.ts`, `supabase-provider.test.ts`, `use-sync.test.ts`, and add three-client security E2E coverage.

- [ ] Add regressions for a musician's targeted OFFER and forged authority messages to another musician, including role/status/full-state/scroll changes. Also test malformed and oversized payloads and spoofed member roster roles.
- [ ] Select a documented authority strategy: constrained cloud control immediately, or cryptographically authenticated host-bound peer control if offline authority is required. Do not claim an untrusted payload identity establishes authority.
- [ ] Validate incoming discriminated message shapes, numeric bounds, collection sizes, and authority before mutating stores. Derive roster identity/roles from authenticated membership rather than `MEMBER_JOIN` assertions.
- [ ] Preserve ordering/generation/deduplication protections and existing cloud authorization. Run transport unit tests, three-client negative cases, legitimate host controls, fallback, and reconnect browser tests.

**Exit:** An admitted malicious musician cannot change another client's authoritative state or roster role. Document resulting offline/co-admin behavior in Task 10.

## Task 5 — Dependency remediation and supply-chain gate (P0)

**Files:** Modify `package.json`, `pnpm-lock.yaml`, CI dependency policy; create `.github/dependabot.yml` or equivalent reviewed update automation.

- [ ] Triage all 20 recorded advisories by actual dependency path and runtime exposure. Verify the deployed `sharp` workaround; do not infer RCE from severity alone.
- [ ] Recheck the latest compatible fixes, update affected packages intentionally, and keep Next/ESLint compatibility. Separate framework-major migrations from patch remediation. Verify all nested versions, including build-only dependencies.
- [ ] Run clean frozen Linux install, typecheck, tests, build, and current production audit. Add expiring, owned exceptions only when documented applicability justifies them; no permanent blanket audit suppression.
- [ ] Establish recurring dependency PRs and secret-scanning checks; review script/development tooling placement. Audit tracked history separately without printing discovered credentials.

**Exit:** Zero untriaged critical/high advisories, a single authoritative lockfile, and green clean-room gates.

## Task 6 — Atomic gig creation and reliable live hydration (P1)

**Files:** New generated SQL migration and tests; modify `src/components/gigs/create-gig-form.tsx`, `src/lib/live/setlist-queue.ts`, `src/hooks/use-sync.ts`, relevant stores/types; extend sync and creation tests.

- [ ] Fault-inject admin-membership and each queue write; prove partial-success navigation/rows with a regression.
- [ ] Introduce one authenticated transactional creation operation validating selected-setlist authorization and duplicate retries. Fail cleanly or return one complete gig/membership/ordered queue.
- [ ] Reproduce disjoint setlist fetch failure followed by the identical state response. Apply IDs and corresponding content coherently, retain generation protection, and retry incomplete hydration after recovery.
- [ ] Verify rollback on every injected creation failure, idempotent duplicate request, correct queue order, chart recovery, and no stale asynchronous overwrite.

**Exit:** Users never enter a partially created gig or remain permanently stuck on mismatched song content after a transient fetch error.

## Task 7 — Durable annotations and profile privacy (P1)

**Files:** Modify `src/hooks/use-annotations.ts`, `use-offline.ts`, `src/lib/offline/write-queue.ts`, `db.ts`, auth/logout coordination; new privacy migration and integration tests; extend `write-queue.test.ts`, `use-annotations.test.ts`, and offline browser tests.

- [ ] Add failing tests for online HTTP 500s and offline create/update/delete with reload, failed acknowledgements, and repeated reconnects.
- [ ] Serialize durable, authenticated, user-scoped replay on startup/reconnect; preserve dependent operation order, retry failed work safely, and surface pending/error state. Define conflict handling explicitly.
- [ ] Partition or clear sensitive local data on account switch/logout without discarding unacknowledged edits silently. Test that user B never replays or sees user A's writes.
- [ ] Split private email fields from safe display access, or enforce equivalent column-safe grants/views. Verify all direct and joined profile queries under unrelated users.

**Exit:** Server state and UI converge without lost/duplicate writes; failed persistence is visible; unrelated accounts cannot retrieve email or local cached private data.

## Task 8 — Monitoring, recovery, and operational ownership (P1)

**Files/settings:** Add version-compatible client/server error instrumentation, redaction tests, `docs/operations/incident-response.md`, `backup-and-restore.md`, and `capacity.md`. Configure platform alerts and backup settings after owner review.

- [ ] Capture release version, errors, join failures, transport/reconnect state, missing song hydration, queue backlog, and latency. Never log lyrics, annotations, email, PINs, or tokens by default.
- [ ] Confirm actual backend quota/retention/SMTP/Auth settings and region alignment. Inspect Vercel/Supabase metrics under the correct account/project; use `vercel-optimize` only after its prerequisites and metric scope are satisfied.
- [ ] Record an operational owner, alert destination, monthly budget decision, database/storage recovery objectives, and runbook. No budget approval means cost readiness remains open.
- [ ] Trigger a synthetic error and outage alert to verify delivery. Restore a database backup into an isolated project and verify application/RLS access; restore sample photo objects separately because database backup alone does not establish object recovery.
- [ ] Demonstrate app rollback with current schema and a compatible previous client. Record measured recovery time and recoverable data window, then obtain owner acceptance.

**Exit:** Monitoring catches a deliberate failure, alerts reach the owner, and a restore/rollback drill produces usable data and application access.

## Task 9 — Capacity, bounded queries, and mobile release evidence (P1/P2)

**Files:** Modify `scripts/load-test-20-clients.mjs` or create a tracked replacement, `src/app/songs/page.tsx`, `src/app/setlists/page.tsx`, `src/components/setlists/song-picker.tsx`; add integration/browser coverage and update `docs/operations/capacity.md`.

- [ ] Make missing selectors/scenarios/peer samples fail the harness. Require authenticated, connected transport barriers and actual rendered-result assertions. Confirm dropped sync produces nonzero exit before trusting a green load test.
- [ ] Build 10 isolated synthetic gigs with 20 clients each. Ramp 1, 5, then 10 gigs; repeat actions per gig; include joins, song/setlist switches, scroll, disconnect/reconnect, leader loss, and a 60-minute soak. Use staging only and account for generator bottlenecks.
- [ ] Proposed initial acceptance thresholds for owner review: p95 song-change render latency <=500 ms on established LAN and <=2,000 ms on cloud; p95 normal join <=5 seconds; recovery <=15 seconds after network restoration. Require zero cross-gig events, unauthorized changes, acknowledged-write loss, and missing recipient samples. Record failures/timeouts separately instead of excluding them from percentiles. These are proposed gates, not approved service-level promises.
- [ ] Record Realtime messages/connections, DB p95/CPU/slow queries, Vercel errors/latency, host/client memory and bandwidth, generator utilization, and projected monthly cost. Optimize the measured bottleneck, rerun only affected scenarios, and state headroom.
- [ ] Add server pagination/search and minimal list projections. A 5,000-song fixture must return the last matching record beyond the API cap with bounded page requests and stable ordering. Test backend failure as error/retry, not empty success. Move this before benchmarking if the test libraries are large.
- [ ] Profile `/gigs/join` and live view on representative low-end mobile; use bundle analysis to confirm scanner/photo costs before changing loading strategy. Validate keyboard/accessibility and Chrome, Safari/iOS PWA, and Android target flows.

**Exit:** The recorded candidate meets agreed thresholds at 200 clients, the harness demonstrably detects failures, no authorization cross-talk exists, and projected cost is accepted. Otherwise publish the smaller measured supported envelope and unresolved bottleneck.

## Task 10 — Offline/PWA contract and update safety (P2, or P1 when promised)

**Files:** Modify `src/app/sw.ts`, relevant offline entry/cache/auth flows, signaling/sync components if needed; update `README.md`, `STATE.md`, `docs/known-gaps.md`, and product documentation; add production-build browser tests.

- [ ] Decide whether launch promises only already-connected LAN continuity or cold offline join/reload/restoration. State co-admin/cloud dependencies accurately.
- [ ] Reproduce production-build behavior for internet loss, backend outage, offline reload, app reopen, expired login, and account switch. Test supported behavior before adding new signaling infrastructure.
- [ ] Verify service-worker cache privacy, old/new client compatibility, and an app update during an active gig. Avoid forcibly replacing an active performance client without a tested transition.
- [ ] Implement only missing behavior required by the agreed support contract; independent offline signaling needs its own approved design and threat review.

**Exit:** Published promises match browser evidence; unsupported outage flows show clear recovery guidance; an update cannot silently interrupt the active performance or expose another user's cached content.

## Release sign-off record

- [ ] All P0 findings are remediated and verified against intended deployed configuration.
- [ ] P1 checks pass for the supported launch envelope; any exception has owner, impact, mitigation, and expiry.
- [ ] Candidate source tree, migration IDs, test runs, deployment IDs, and approval are linked.
- [ ] Production secrets/data are isolated from previews and PRs; SMTP/Auth/Storage/Realtime policies verified.
- [ ] Backup restoration, app rollback, alerts, and incident ownership are demonstrated.
- [ ] Budget and supported capacity are accepted. Provisional benchmark is not advertised as capacity before measurement.
- [ ] Release notes describe supported offline behavior and remaining limitations.

## Sources and capability checks

Reviewed 2026-12-09; recheck before implementing service-specific settings:

- [Vercel Git workflow](https://vercel.com/docs/git)
- [Vercel Git deployment configuration](https://vercel.com/docs/project-configuration/git-configuration)
- [Vercel Node runtime versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)
- [Supabase environment management](https://supabase.com/docs/guides/deployment/managing-environments)
- [Supabase production checklist](https://supabase.com/docs/guides/deployment/going-into-prod)
- [GitHub protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)
