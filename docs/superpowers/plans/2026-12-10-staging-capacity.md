# Staging capacity execution plan

> Execute inline with executing-plans. Review harness before hosted writes.

**Goal:** Measure 10 isolated gigs with 20 authenticated musicians each without changing production.

**Architecture:** Independent staging-only Node harness uses normal password sessions, actual Vercel admission, three private Realtime channels per participant and the application's authority RPC. Sample browser clients replace transport clients; they do not add hidden connections. Private durable fixture manifests allow scoped cleanup after interruption. Secrets and raw infrastructure metrics stay ignored.

- [x] Inspect deployed staging identity, effective quotas and existing test safety.
- [x] Reproduce legacy production-default vulnerability with import-only tests; remove fallback credential and require disposable local targets.
- [x] Test target guards, delivery accounting and cleanup behavior. Independent review completed before execution.
- [x] Ramp 1, 5, 10 gigs; measure actual admission, control fanout, isolation and one musician recovery. Infrastructure and generator metrics captured.
- [x] Attempt 60-minute soak; stop at failed delivery cutoff. Failed after 140.5 seconds; full soak remains a release gate.
- [x] Sample browser rendering at 20 and 200 participants. Full-cohort recovery and host-loss tests remain pending after failed soak.
- [x] Delete only this run's fixtures, verify zero residue; publish redacted results with missing coverage explicit.

See [capacity evidence and prioritized next steps](../../operations/capacity.md). Measured 200 connections; no production-readiness certification.

Proposed diagnostic gates: join p95 <= 5 s, cloud delivery/render p95 <= 2 s, recovery <= 15 s; no cross-gig delivery or lost controls. Transport fanout measurements are not browser rendering measurements. No schema, provider quota, deployment, production or paid-plan changes.
