# Staging capacity — 10 December 2026

**Follow-up:** Scroll fixes were deployed and a new 200-client run completed later the same day. The quiet gate passed, but sustained scrolling failed channel stability and provider logs confirmed connection-limit reconnect rejections. Capacity remains unqualified. See the [rerun report](capacity-rerun-2026-12-10.md); the original baseline below remains unchanged.

**Release gate: FAIL.** Ten isolated gigs reached 20 authenticated participants each (200 concurrent sockets, 600 private channel subscriptions). The 60-minute soak stopped after 140.5 seconds because a control delivery remained unobserved at the phase cutoff. This does not establish permanent message loss. Do not advertise the benchmark as supported production capacity.

Run: 21:19–21:36 IST. [Machine-readable evidence](capacity-2026-12-10.json). Feature branch: `codex/staging-capacity`.

## Target and method

Tested immutable staging deployment `dpl_772HaWZMjjMbZ9zQjhhUEumNvTzr`, commit `5fa22c5`, Vercel project `prj_es3uCLPZdbVSuY2scmBC3N0euhHh`; backend `jptintgbtccevxbczfud` in Mumbai. No deployment, migration, configuration, quota or plan was changed. Production remained on commit `5e9f0e9`, deployment `dpl_2u3FHRuxGaGzqu2aLW5EN54AGLrg`.

Each gig contained one host and 19 musicians. Accounts used normal password authentication; admission used the deployed same-origin `/api/gigs/join` route. Every SDK participant subscribed to the same three private channels as the application: control, member sync and signaling. Control publishing used the host's authenticated `broadcast_gig_control` RPC, never service-role publishing. Provisioning and cleanup alone used staging administrative credentials.

Accounts/admission were staggered to respect shared-IP authentication limits. Two browser samples, at 20 and 200 participants, temporarily replaced one SDK connection and asserted actual chart rendering and cloud song changes. This is a transport/fanout benchmark with sampled UI checks. It is not a 200-browser, full WebRTC signaling/mesh, simultaneous join-wave or mobile benchmark. Synthetic libraries contained two charts per gig; large-library query scaling remains untested.

## Measured results

Latency includes client-to-cloud publish and receipt, measured on one generator clock. Percentiles cover received samples; missing samples remain explicit failures.

| Scenario | Clients | Delivery samples | Delivery p95 | Delivery p99 |
| --- | ---: | ---: | ---: | ---: |
| 1 gig, one scroll every 5 s, 30 s | 20 | 120 / 120 | 117 ms | 127 ms |
| 5 gigs, one scroll/gig every 5 s, 30 s | 100 | 600 / 600 | 247 ms | 283 ms |
| 10 gigs, one scroll/gig every 5 s, 30 s | 200 | 1,200 / 1,200 | 314 ms | 324 ms |
| 10 gigs, requested 1 Hz; achieved about 0.88 Hz/host, approximately 31 s publishing | 200 | 5,400 / 5,400 | 562 ms | 4,431 ms |
| Attempted soak, one scroll/gig every 5 s; stopped at 140.5 s | 200 | 5,399 / 5,400 at cutoff | 776 ms | 7,329 ms |

All 200 sockets remained subscribed at the failed checkpoint. No channel errors, cross-gig deliveries or duplicate tracked controls were observed. The harness exited **1**, then cleaned fixtures. No repeated run or successful 60-minute soak is claimed.

- Admission: 190/190 successful; p95 **847 ms**, p99 **2.59 s**, maximum **5.45 s**. Host memberships were created as fixtures, not counted as admissions.
- Password login: 200/200 successful; p95 **173 ms**. Initial subscriptions: p95 **194 ms** including the reconnect samples.
- Browser song-change render: **150 ms** at 20 participants; **84 ms** at 200. These are individual samples, not browser p95. Initial page readiness took 4.47 s and 3.99 s.
- Single musician transport reconnect plus setlist control: **218 ms**, 20/20 recipients. Full-cohort recovery, durable hydration and leader-loss recovery were not tested.
- The proposed longer scroll companion correctly refused to start after the primary run failed. It sent **zero** extra control RPCs. Sustained high-rate scroll testing remains pending.

## Bottlenecks and prioritized work

1. **P1: cloud publish/delivery tail latency.** The failure is measured; its complete cause is unresolved. During the short scroll stage, Supabase gateway logs showed upstream origin time reaching **4,452 ms** (minute p95 4,241 ms). This establishes a server-side contribution to some delay. Cumulative database statement statistics showed a 14.9 ms mean and 913 ms maximum for the main control query; these include earlier acceptance calls and cannot establish run-specific SQL p95. Separate queue/commit, replication and network delay before changing schema or transport. Add request IDs/traces, per-message deadline/late-arrival records, replication-lag measurements and an independent network probe; repeat the failing stage before a full soak. Do not increase retries to hide missed controls.
2. **P1: configured Realtime budget is incompatible with active target load.** Effective limits are 200 connections, 100 events/s, 100 channel joins/s and 100,000 bytes/s. The application permits scroll sends every 100 ms and continues cloud publishing when LAN works. Ten gigs at 1 Hz require approximately **200 recipient events/s**; at 10 Hz, approximately **2,000/s**, before other traffic. The provider defines events using recipient fanout and a previous-minute average. The short burst did not produce a recorded quota rejection; do not attribute the observed latency failure to throttling without further evidence. Coalesce transient scroll state, budget aggregate fanout, then repeat sustained realistic scrolling. A larger provider allowance requires an explicit budget decision; none was purchased. [Provider settings](https://supabase.com/docs/guides/realtime/settings), [plan limits](https://supabase.com/docs/guides/realtime/limits).
3. **P1: zero connection headroom.** The target consumes all 200 allowed sockets. An additional device, tab or reconnect overlap can exceed that ceiling. Set a supported envelope with operational margin, or approve larger limits after measurement. Three channels share one socket; channel count does not multiply the connection budget. Join bursts and signaling traffic still require separate tests.
4. **P1: I/O and observability investigation.** Sampled non-idle CPU peaked at 25.7%, including 19.1% I/O wait; available memory stayed above approximately 144 MiB, sampled DB backends peaked at 20, and no deadlock increase or PgBouncer waiting clients were observed. These do not prove CPU exhaustion. Checkpoint activity and I/O wait warrant tracing; neither establishes causation alone. No matching Vercel error/fatal logs were returned for the staging test window. Per-query p95, browser memory, bandwidth and full application recovery remain evidence gaps.

Primary generator RSS peaked at **203 MiB**, CPU at **5.61% of one core**, and maximum sampled event-loop p99 at **35.6 ms**. These cover the primary Node process, not browser subprocesses or whole-machine utilization. No generator CPU saturation was observed; shared-network effects remain possible. Infrastructure scrapes were approximately one minute apart, with some cached repeats.

## Budget model

No paid resources or quota changes were made. Illustrative delivery counts for ten continuously active gigs are approximately 720,000/hour at 1 Hz and 7.2 million/hour at 10 Hz. These exclude signaling, ingress and other events and assume the requested rate can be sustained. Free includes 2 million monthly Realtime messages; Pro includes 5 million, with published overage pricing. The hard throughput limit must be resolved before extrapolating an operating bill. Monthly operating hours, duty cycle and budget remain undecided. [Realtime pricing](https://supabase.com/docs/guides/realtime/pricing).

## Safety and cleanup

Cleanup verified zero owned gigs, setlists, songs and public user rows. All 200 synthetic Auth accounts were individually verified absent. No unrelated rows were deleted. Private manifests/metrics stay ignored; fixture passwords were removed from the successful-cleanup archive. Raw credentials are not part of the evidence artifact.

**P0 security finding:** The legacy seeder contained a production database password and defaulted to production; the old phase runner also defaulted to the production app. They were never executed. This branch removes the embedded DSN and rejects unset/hosted targets, including Postgres query-string host overrides. The old tools now require explicit disposable-local configuration. Credential exposure remains in Git history: the owner must rotate that password through separately reviewed production maintenance. No rotation or production change was performed here.

## Reproduction and remaining gates

`node tooling/staging-load.mjs` requires explicit isolated staging environment variables: `STAGING_SUPABASE_PROJECT_REF`, `VERCEL_PROJECT_ID`, `STAGING_DEPLOYMENT_URL`, `STAGING_SUPABASE_ANON_KEY`, `STAGING_SUPABASE_SERVICE_ROLE_KEY`, optional `STAGING_METRICS_SECRET_KEY`, and protected deployment access when needed. `MANCH_STAGING_LOAD=10x20` acknowledges the fixed workload, not a safety-hook bypass. Owner authorization or the protected operator workflow is still required for hosted execution. Obtain credentials privately; never paste them into commands committed to Git or chat.

The tool persists its owned IDs before proceeding. If interrupted, use the same reviewed staging configuration with `node tooling/staging-load.mjs --cleanup` before another run. Never use the legacy local seeders for hosted testing. A concurrent `staging-scroll-stress.mjs` publisher is bounded to 90 seconds and refuses a stale/failed primary; its controls are not individually counted by the primary tracker, so only primary canary delivery is measurable in that mode.

Release remains blocked on tail-latency diagnosis, sustainable event/connection margin, realistic join/signaling/scroll workloads, full-cohort recovery/leader loss, a complete 60-minute soak and accepted operating cost. Existing short samples do not define a supported launch envelope.
