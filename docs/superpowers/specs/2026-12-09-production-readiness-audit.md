# Manch production-readiness audit

Date: 2026-12-09 (user's session date, Asia/Calcutta)

Baseline: `main` at `2a18452`. The checkout includes uncommitted Serena setup and pre-existing untracked assets. This audit did not commit, push, change branches, modify application code, apply database migrations, or change deployed settings.

## Decision

Production readiness is **not demonstrated**. Unit tests and the production build pass, but source-confirmed authorization defects, an unprotected release path, failing standalone typechecking, and missing integration/operational evidence block a production-readiness sign-off.

The approved provisional capacity benchmark is **10 concurrent gigs with 20 musicians each (200 active clients)**. This is a test target, not a measured capacity claim. Monthly infrastructure budget is undecided.

## Scope and confidence

- Reviewed application configuration, current source, all nine SQL migrations in sequence, offline/sync flows, test infrastructure, dependency audit, and GitHub repository configuration through read-only authenticated APIs.
- SQL findings describe the policies reconstructed from repository migrations. Production policy definitions, grants, schema drift, Supabase settings, and exploitability against deployed accounts were not tested. Findings assume the Data API grants needed by the application exist. Validate against an isolated database first, then compare deployed schema read-only.
- No destructive browser tests, load seeding, production database queries, or live attack attempts ran. No local Supabase listener was found on ports 54321/54322 during inspection. E2E helpers can mutate whichever database `DATABASE_URL` selects.
- Vercel project linkage exists in `.vercel/project.json`, but Vercel CLI is unavailable. Deployment branch tracking, environment variables, logs, metrics, costs, quotas, preview protection, and deployment status remain unverified. The installed `vercel-optimize` metrics audit was not run; repository observations are not metric-backed Vercel recommendations.
- No exhaustive secret-history scan, formal threat model, penetration test, accessibility audit, backup restoration, or clean-room install was performed. No `.env.local` or `SSl/` contents were inspected.

## Verification evidence

Machine-readable results and dependency advisories: [production checks](2026-12-09-production-checks.json).

| Check | Current result | Interpretation |
|---|---|---|
| `pnpm test` | PASS: 69 files, 515 tests | Useful regression coverage; not E2E or RLS integration proof |
| `pnpm build` | PASS: Next.js 15.5.25 | Production compilation succeeds with lint warnings |
| `pnpm lint` | PASS with warnings | Deprecated `next lint`, plugin detection warning, image and unused-variable warnings |
| `pnpm exec tsc --noEmit --incremental false` | FAIL: 2 TS2353 diagnostics | Test fixtures do not match current database types |
| `pnpm audit --prod --json` | FAIL: 20 advisories | 1 critical, 7 high, 12 moderate; requires applicability review |
| GitHub main protection API | `Branch not protected` | No branch protection on `main` |
| GitHub repository rulesets API | 0 | No repository rulesets returned |
| GitHub Actions workflows API | 0 | No registered Actions workflows |
| GitHub branches API | `main`, `feat/manch-mvp` | No remote staging branch |
| Browser E2E / load / live metrics | NOT RUN | Cannot establish release or capacity readiness |

Runtime observed locally: Node 24.19.0, pnpm 11.22.0. No checked-in runtime/package-manager pin exists in `package.json`. Local results do not prove Linux CI or Vercel configuration matches.

## Priorities

**P0** blocks the next production promotion. **P1** blocks broad launch at the stated benchmark. **P2** follows measured needs or an explicitly scoped product commitment. Priority is release urgency; security severity is recorded separately.

### P0-01 — Private setlists can be self-shared (High security severity)

**Evidence:** `supabase/migrations/002_fix_rls_recursion.sql:18-23` allows share mutations when `auth.uid() = shared_by` or the caller owns the setlist. The caller can supply `shared_by`. The downstream share-read policies at `supabase/migrations/001_initial_schema.sql:179-190`, `:204-210`, and `:242-248` grant access from that row.

**Impact:** An authenticated account knowing another private setlist UUID can grant itself access without the owner's consent. Blind UUID discovery was not demonstrated.

**Required change:** Bind share creation, updates, and deletion to actual setlist ownership; derive attribution from authenticated identity. Test insert and update independently. PostgreSQL reuses `USING` as an implicit `WITH CHECK` when omitted; the defect is the permissive predicate, not omission alone.

**Acceptance:** A second user cannot create, retarget, or delete shares for the owner's private setlist even with its own `shared_by`; legitimate owner sharing and recipient reads work.

### P0-02 — Forged gig setlist references expose private content (High)

**Evidence:** `supabase/migrations/001_initial_schema.sql:255-257` validates gig `admin_id` but not authorization to its referenced `setlist_id`. Gig membership then satisfies private-song and setlist read policies at `:168-175`, `:213-219`, and `:233-238`. Related photo access follows the gig relation in `supabase/migrations/005_song_photos.sql:75-84` and `supabase/migrations/006_fix_song_photo_storage_policy.sql:7-23`.

**Impact:** A caller can create its own gig pointing at a known victim setlist, add itself as a member, and gain content access. This is a separate path from self-sharing.

**Required change:** Enforce an explicit ownership/authorized-use rule whenever a gig's setlist reference is created or changed. Preserve the existing owner check on queue insertion in `supabase/migrations/007_gig_setlists.sql:40`.

**Acceptance:** Creating/updating a gig with another user's private setlist fails without intended authorization. Owned and deliberately authorized selections remain usable. Test photos as well as song rows.

### P0-03 — PIN admission is bypassable through the Data API (High)

**Evidence:** `supabase/migrations/001_initial_schema.sql:267-269` exposes all live gig rows, including PINs. Self-membership insertion at `:286-288` checks only user identity and musician role. Membership update at `supabase/migrations/003_fix_gig_members_rls.sql:10-13` allows changing `gig_id` while retaining those predicates. Neither requires a valid PIN or live state. Client checks cannot restrict direct API clients.

**Impact:** A signed-in account can discover live sessions and join without the intended invitation. A known draft/ended gig ID also lacks a policy-level admission check.

**Required change:** Replace broad discovery and direct membership writes with an authenticated, rate-limited join operation that validates PIN/invite, state, identity, and concurrency. Return minimal metadata. Define credential expiration and repeated-join behavior.

**Acceptance:** Direct unrelated gig enumeration/PIN reads fail; wrong PIN, arbitrary UUID, draft/ended joins, and membership moves fail. Valid admission is idempotent. Limits work across fresh clients, not only one browser.

### P0-04 — Co-admins can change ownership identifiers (High)

**Evidence:** `supabase/migrations/001_initial_schema.sql:259-261` permits gig updates based on co-admin membership without restricting mutable columns. Changing `admin_id` to oneself retains that membership predicate, then enables owner permissions at `:255-257` and `:274-279`.

**Impact:** A delegated operator can seize ownership, delete a session, or manage roles beyond its intended authority. A legitimate co-admin foothold is required.

**Required change:** Keep ownership identifiers immutable to delegated clients; expose constrained operations for permitted controls and enforce corresponding column privileges/policies.

**Acceptance:** A co-admin can perform intended song/status controls but cannot transfer ownership, grant admin, remove the original owner, or delete the gig. Original-host permissions continue working.

### P0-05 — WebRTC recipients accept unbound authority (High)

**Evidence:** `src/lib/sync/signaling.ts:20-24` trusts payload identity; `src/lib/sync/webrtc-provider.ts:150-158` accepts targeted offers without binding them to the authorized host. Authority rejection at `:224-227` applies only to host recipients. `src/hooks/use-sync.ts:82-138` applies incoming authority events. Migration `supabase/migrations/20261004173728_secure_gig_realtime.sql:29-45` legitimately permits member signaling.

**Impact:** A malicious admitted member can establish a direct peer channel to another musician and inject song, status, role, or state changes. The private cloud control channel does not protect this separate transport.

**Required change:** Establish a verifiable authority boundary on every receiving path. A safe interim option is cloud-authorized control events while WebRTC carries only explicitly allowed member events; this trades away offline authority and requires an explicit product decision. Restoring LAN authority requires authenticated peer identity/host binding, not a comparison against an untrusted `from` string. Validate message schemas and sizes before application.

**Acceptance:** A third musician's direct OFFER plus authority events cannot alter another musician's state. Legitimate host controls, stale-event handling, cloud fallback, malformed payloads, oversized messages, and reconnection have regression coverage.

### P0-06 — Release controls and test gates are missing

**Evidence:** Read-only GitHub APIs returned unprotected `main`, zero rulesets/workflows, and no staging branch. `package.json:9` uses `next lint`; `tests/components/mobile-landscape.test.tsx:48,57` triggers standalone type errors.

**Impact:** Code can reach the production branch without reproducible checks or staging approval. A successful build currently does not establish the standalone test-fixture type gate.

**Required change:** Implement the branch/environment workflow in the companion plan; fix fixture/schema mismatches without suppressing typechecking. Move to ESLint CLI and record intentional image exceptions. Establish CI before enforcing named required checks.

**Acceptance:** A deliberately failing PR cannot merge to staging/main; direct and force pushes are denied; all required gates pass on the release candidate. Configure review requirements to actual team size so a sole maintainer is not locked out.

### P0-07 — Dependency findings require triage and a reproducible install

**Evidence:** The production audit returned 20 advisories, including Next.js 15.5.25 and Zod 4.6.5. `package-lock.json:1-15` locks only the old Playwright MCP setup (four package records), while `pnpm-lock.yaml` describes the application. `package.json:20` includes development browser tooling in runtime dependencies.

**Important qualification:** The critical image-optimization advisory [GHSA-2464-fhr4-w9xw](https://github.com/advisories/GHSA-2464-fhr4-w9xw) documents `sharp >=0.35.5` as a workaround. Both root and Next.js resolve **sharp 0.35.5 locally**. Do not report a confirmed exploitable RCE from the scanner count. Verify the deployed Linux artifact before accepting that mitigation. Other advisories also have runtime/configuration prerequisites; build-time dependencies are not automatically remotely exploitable.

**Required change:** Standardize on pnpm; remove the stale npm lock through a reviewed change; pin runtime/package manager; patch compatible affected packages and verify nested resolutions. The audit reports Next.js 15.5.29 as the minimum fixed 15.5 release for its listed later advisories; recheck current advisories at implementation time. Review Zod [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5). Move MCP tooling out of the application runtime unless its inclusion is intentional.

**Acceptance:** A fresh Linux checkout installs with the frozen pnpm lock, builds, and passes gates. No untriaged critical/high advisory remains; any accepted exception has applicability evidence, an owner, and an expiry. Avoid automatic force upgrades.

### P0-08 — E2E setup is not isolated from arbitrary databases

**Evidence:** `tests/e2e/test-helpers.ts:3-28` accepts `DATABASE_URL` and updates authentication passwords, gig status, and memberships. `playwright.config.ts:11,17-24` allows independent frontend/backend targets. No local Supabase listeners were observed during this audit.

**Impact:** Running the suite with mismatched environment variables can modify shared or production data; current E2E results are therefore unknown.

**Required change:** Assert an explicit disposable test environment before database writes, verify frontend/backend project alignment, refuse production project identifiers, use per-run fixtures, and keep public PR jobs free of privileged credentials. Separate read-only production smoke tests from seeded integration tests.

**Acceptance:** A deliberately non-test database URL is rejected before connecting/writing. An isolated CI Supabase instance starts from migrations, seeds synthetic accounts, executes the critical E2E suite, and is disposed. External PRs cannot obtain deployment/DB secrets.

### P1-01 — Profile privacy and roster integrity

`supabase/migrations/001_initial_schema.sql:7-14,156-159` combines email and display fields and permits all authenticated users to select every profile row. Narrow frontend projections do not constrain direct API queries. Separate private fields or enforce column-safe access. Test that user B cannot read A's email while permitted names/instruments still render.

`src/hooks/use-sync.ts:102-105` accepts member-supplied user IDs and roles in `MEMBER_JOIN`. `src/lib/sync/message-types.ts:26-34` does not classify this as authority. This can spoof roster roles; `src/stores/gig-store.ts:86-91` does not change `myRole`, so DB privilege escalation is not demonstrated. Derive roles from authoritative membership and test forged joins.

### P1-02 — Offline/online annotation changes can be lost

`src/hooks/use-annotations.ts:93,110,121` queues offline mutations, but no production caller invokes `WriteQueue.flush()` defined at `src/lib/offline/write-queue.ts:52`. `src/hooks/use-offline.ts:19` only updates connectivity. Online updates/deletes at `src/hooks/use-annotations.ts:108,119` discard mutation errors; optimistic UI can imply persistence without confirmation.

Implement durable, user-scoped replay on authenticated startup/reconnect with ordered dependencies, idempotency, visible pending/failure state, and retry. Browser connectivity does not prove backend reachability. Test create/edit/delete offline, reload, interrupted acknowledgements, repeated reconnects, online HTTP 500s, and account switching; final DB and UI must converge without lost/duplicate writes.

### P1-03 — Gig creation is not atomic

`src/components/gigs/create-gig-form.tsx:89,106,117` performs separate gig, membership, and queue writes. Errors are logged at `:112,126`; navigation still occurs at `:131`. The gig route requires membership at `src/app/gigs/[id]/page.tsx:55`.

Implement one authenticated, transaction-safe creation operation with idempotent retry and validated setlist permissions. Fault-inject each write and assert either one complete gig with ordered queue or no partial rows; a failed creation must not navigate as success.

### P1-04 — Failed song hydration can leave persistent wrong live state

`src/hooks/use-sync.ts:31-45` retains old songs after fetch failure but commits new IDs. A repeat message with the same IDs skips fetching. `src/stores/gig-store.ts:74` can select an active ID absent from current song content.

Apply matching IDs/content atomically or retain explicit incomplete hydration state with retry/cached fallback. Preserve generation checks. Test failed disjoint setlist fetch followed by the identical state message after recovery; the correct chart must load without another setlist change or reload.

### P1-05 — Capacity and operability have no current release evidence

Historical `docs/superpowers/specs/2026-09-24-load-testing-results.md` reports 20-client song-switch p95 of **5,010 ms** against a **2,000 ms** target. It used localhost frontend plus remote backend, predates current code, and is not a current capacity measurement.

`scripts/load-test-20-clients.mjs:225,235,254-260` does not enforce a fully ready transport barrier, can skip missing selectors, and does not verify all displayed outcomes. Missing measurements can remain non-failing at `:42,67-74`.

Repair the harness before running the 200-client benchmark. Require all expected recipient samples, repeated actions, multiple gigs, soak/reconnect cases, and nonzero failure on missing scenarios. Collect Realtime throughput/connections, DB query latency/CPU, Vercel requests/errors, client memory, host bandwidth, and costs. No checked-in central error-reporting/instrumentation or recovery runbook was found; platform-side monitoring may exist but is unverified.

### P2-01 — Unbounded library loading and unclear fetch failures

`src/app/songs/page.tsx:23-27,48`, `src/app/setlists/page.tsx:27-33`, and `src/components/setlists/song-picker.tsx:50-54,83-88` fetch whole collections, serialize content, and/or paginate only client-side. Data API row limits can hide records from client search. Actual deployed row caps and payload latency were not measured. Several query errors are treated as empty results.

Implement stable server pagination/search and minimal list projections; show explicit error/retry states. A 5,000-song isolated fixture must be fully searchable beyond the configured row cap, with bounded request sizes and no skipped/duplicated records. Promote to P1 if launch libraries are already large.

### P2-02 — Offline product guarantees and PWA updates need definition

`src/lib/offline/db.ts:17` caches minimal gig metadata; cache getters have no production restore consumer. `src/app/gigs/[id]/page.tsx:16,34` depends on backend reads. `src/lib/sync/webrtc-provider.ts:76` bootstraps via cloud signaling; `src/lib/sync/signaling.ts:59` contains a mock QR helper. Existing established LAN channels can survive some cloud failures; this does not establish cold offline join/reload behavior.

`src/app/sw.ts:14-19` enables immediate activation and default runtime caching. Test deployed PWA updates, authenticated cache partition/logout cleanup, stale bundles, offline reload, and update during an active gig. Do not claim every offline reload fails without a browser reproduction. Either implement independent offline entry/signaling and co-admin authority, or narrow the documented support contract. This becomes P1 if venue operation without internet is a launch promise.

### P2-03 — Frontend security/performance hardening needs browser evidence

`next.config.ts:10-12` contains no application-defined security headers; Vercel/edge headers remain unverified. Confirm live responses, introduce a compatible CSP in report-only mode before enforcement, and test storage/media/auth flows. No claim of a proven XSS is made.

Current build reports `/gigs/join` first-load JS **337 kB** and `/gigs/[id]` **275 kB**. These are build estimates, not observed Core Web Vitals. Profile low-end mobile before prioritizing lazy QR-scanner loading, photo delivery, and component work. Do not replace all image tags merely to clear warnings; signed/private images need a deliberate delivery strategy.

## Existing controls worth preserving

- Verified JWT claims in session middleware rather than trusting a raw session object (`src/lib/supabase/middleware.ts:45`).
- RLS is enabled on core tables; migration 003 explicitly blocks direct musician-to-admin updates with its role check. Private Realtime cloud control channels constrain publishers.
- Private photo bucket, ownership paths, MIME/10 MB limits, and signed URLs. Rotation RPC includes identity/role checks, fixed search path, and execution restrictions.
- Parallel transport startup, cloud send acknowledgement/retry/backoff, bounded deduplication, sequence ordering, and generation protection for asynchronous state.
- 515 passing tests and a successful production build. These are foundations for remediation, not release sign-off.

## Outstanding production verification

Before sign-off, record actual Vercel production branch/runtime/build settings, environment isolation and domains; Supabase deployed policy/grant diff, migration history, Auth redirects/SMTP/rate limits, public exposure, Realtime limits, backups and storage recovery; monitoring/alerts, restore drill, operational owner, and approved monthly budget. Do not buy capacity or paid observability without a concrete requirement and owner decision.

## Skills installed

Installed under `C:/Users/Rudra/.codex/skills/`: `security-best-practices`, `security-threat-model`, `react-best-practices` (declares `vercel-react-best-practices`), and `vercel-optimize`. Official sources: [OpenAI skills](https://github.com/openai/skills), [Vercel agent skills](https://github.com/vercel-labs/agent-skills). Installation and `SKILL.md` presence were verified. Automatic discovery is available next turn. No standalone formal threat model or metrics-backed Vercel optimization report is implied by installation.

## Reference baseline

- [Supabase production checklist](https://supabase.com/docs/guides/deployment/going-into-prod)
- [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Supabase Realtime authorization](https://supabase.com/docs/guides/realtime/authorization)
- [Supabase environments](https://supabase.com/docs/guides/deployment/managing-environments)
- [Vercel Git deployment workflow](https://vercel.com/docs/git)
- [GitHub protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)

Execution plan: [production-readiness implementation plan](../plans/2026-12-09-production-readiness.md).
