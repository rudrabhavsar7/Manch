# P0 implementation status — 2026-12-10

This work belongs to `codex/production-p0`. It does not certify the existing production deployment as remediated. Production source, application configuration, database, and deployment are unchanged.

## Implemented

- Reproducible Node 24/pnpm toolchain; Linux CI for types, strict lint, unit tests, build, dependency policy, disposable database authorization, historical migration checks, and critical browser flows.
- Owner-bound sharing and setlist references, immutable ownership/membership identifiers, server-assigned PINs, and server-owned rate-limited admission.
- Validated transport messages, database-checked control publishing, rejection of peer authority, and database-derived roster roles.
- Guarded local staging that rebuilds using verified local credentials, plus isolated hosted staging on a new free Supabase project and separate Vercel project.
- Feature-to-staging and staging-to-main workflows. Main promotion requires actual hosted staging deployment acceptance, not a skipped deployment.

## Decisions and costs

Local verification: 533 unit/component tests across 71 files; 30 database assertions; 19 critical Chromium tests with retries disabled; three staging-target validation tests. Typecheck, strict lint, fresh local production build, historical upgrade simulation, workflow validation, and the high/critical dependency gate pass. GitHub Actions provides separate Linux evidence on the pushed commit.

Hosted verification: ten migrations applied to new staging, security advisors reported no errors, read-only smoke passed, and browser/API checks passed private discovery denial, direct membership/forged share/privileged RPC denial, login, server PIN admission, chart access, cloud song changes, and rate limits despite forged transaction/identity inputs. Temporary staging fixtures were cleaned up. Six additional executable safety checks reject production, other backends/projects and lookalike deployment hosts before consuming credentials. Consult the Staging workflow for accepted deployment evidence on the current exact commit.

Routing rollback initially reproduced chunk 404s while changing an application alias. The free staging entry now redirects to an immutable application deployment. Sixty browser loads through rollback and restore passed without client exceptions or chunk 404s; callback paths/queries were preserved. Sixteen Node infrastructure checks include target restrictions, entry routing, independently inspected deployment readiness, credential destination/redirect restrictions, and both account-creation/cleanup failure regressions.

Hosted CI exposed a service-worker navigation that bypassed Playwright's injected deployment headers and reached Vercel login. This was reproduced on the exact failed deployment. Test contexts now establish Vercel's bypass cookie through an origin-restricted request with redirects disabled. Hosted acceptance explicitly waits for an active service-worker controller before navigating to PIN admission; the same deployment then passed admission, cloud controls, rate limits, cleanup and both smoke checks.

1. Production delivery remains disabled during this phase. This preserves the owner's safety boundary; existing production vulnerabilities remain until a separately tested and approved rollout.
2. Cloud is the temporary authority transport. LAN-only channels cannot control a gig; a cloud outage interrupts control changes until authenticated peer identity is implemented.
3. The authorization patch also blocks attaching another user's private song to an owned setlist. Existing workflows that depended on that bypass require legitimate sharing first.
4. Admission uses a verified same-origin server route and a service-role-only RPC. Future deployments require a server-only `SUPABASE_SERVICE_ROLE_KEY`; missing configuration fails admission closed.
5. PIN assignment and activation limits are database-owned. Clients cannot select/change a PIN, and rapid repeated activations are limited.
6. Ambiguous historical cross-owner gigs block migration for explicit review. This may delay rollout; no user data is deleted automatically. Invalid-attribution shares become unreadable.
7. Control messages check current roles in a database RPC. Existing projects must invalidate old Realtime authorization caches during rollout; receiving revocation still follows the provider's socket/session boundary.
8. E2E always rebuilds with verified disposable credentials. This costs build time and prevents tests from using a stale hosted browser bundle.
9. Test workers are bounded to two on this 16 GB workstation. Local runs take longer but avoid competing with Supabase for memory.
10. Hosted staging initially waited for free project capacity. The owner paused an unrelated project; a new free staging backend is now provisioned. No paid resource or upgrade is authorized.
11. The feature branch is based on the remote production commit, excluding four unrelated local documentation commits. The staging bootstrap contains deployment suppression only; application changes remain reviewable in the feature PR.
12. Free staging uses a redirect-only stable entry and immutable application origins because paid platform version locking is unavailable. New staging URLs may require a fresh login; there is no hosting upgrade or framework-major migration. This routing decision is confined to staging.

## Remaining release gates

Complete the staging delivery/rollback acceptance record and review historical production data read-only before a separately reviewed production release workflow is introduced. The 10-gig/200-client capacity benchmark, email delivery, reliability work, observability, backup/restore exercises, and remaining P1/P2 roadmap are not completed by this P0 patch. Budget remains undecided. Production is not certified as remediated by staging verification.

Capacity follow-up on 10 December reached 200 authenticated staging connections. The soak failed its delivery cutoff after 140.5 seconds; launch capacity remains unqualified. All synthetic fixtures were cleaned. See [measured results and bottlenecks](capacity.md).

The subsequent [scroll-fix rerun](capacity-rerun-2026-12-10.md) passed the 200-client quiet checkpoint but failed sustained channel stability. Provider logs confirmed connection-limit reconnect rejections; the initial transport failure remains unresolved. Full-rate scrolling and the longer soak were blocked by that failure. All 200 synthetic accounts were cleaned; production and paid plans remain unchanged.

Five moderate dependency advisories remain under a dated [triage record](dependency-triage.md). No high/critical production dependency advisory remains in the branch scan.

See [release operations](releasing.md), [local staging commands](../../CONTRIBUTING.md#disposable-local-staging-powershell), and the [full roadmap](../superpowers/plans/2026-12-09-production-readiness.md).
