# Staging capacity rerun — 10 December 2026

Follow-up: [socket investigation and tested harness fixes](socket-investigation-2026-12-11.md). The original failed run below remains unchanged.

**Release gate: FAIL.** The scroll fixes are deployed to isolated staging. All 200 clients passed the quiet checkpoint, but sustained scrolling produced 21 channel errors across seven sockets. Subsequent reconnects were rejected by the provider's connection limit. The first transport failure's cause remains unresolved. This run does not qualify 200-client production capacity.

Run `1fd79ea9-cc0e-4206-ba37-8531978917c1`, 23:15:53–23:28:35 IST. See [aggregate evidence](capacity-rerun-2026-12-10.json) and [original baseline](capacity.md).

## Changes and deployment

The shared scroll publisher now permits one active RPC and one latest pending snapshot. Idle publishing remains immediate; the existing 100 ms UI cadence remains unchanged. Song/setlist changes bypass the scroll queue, obsolete chart scrolls are discarded, and asynchronous callbacks from previous sessions cannot replay into a new gig. Validated optional chart context and receiver sequence floors reject delayed old-chart scrolls. Database authorization and the authenticated control RPC are unchanged.

The tested feature commit is `f6e2986a6a8f6174d96141691c7a45c7653a70c7`. With the owner's approval, failed draft conversion was resolved by closing PR #7 and creating [ready PR #8](https://github.com/rudrabhavsar7/Manch/pull/8) at that exact commit. It merged into staging as `0dfe20741be6c75f34729bd5f381e1562b73dc4b`. [Protected staging workflow 48604080647](https://github.com/rudrabhavsar7/Manch/actions/runs/48604080647) passed build, smoke, hosted admission/authority checks and cleanup. Required CI and branch protections were retained.

The actual rerun used immutable deployment `dpl_DjR5TGFLHMr3pCEMgPZ4gd38cEFp`, [staging application](https://manch-staging-c7ns2h2gl-rudra-bhavsars-projects.vercel.app), with backend `jptintgbtccevxbczfud`. No database migration, provider setting, quota or paid plan changed.

## Method and harness corrections

Ten gigs each contained one host and 19 musicians: 200 normal password-authenticated clients, using 600 private channels across 200 sockets. Admission used `/api/gigs/join`; publishing used the host's authenticated `broadcast_gig_control` RPC. Administrative credentials only provisioned and removed owned fixtures. Logins were staggered to respect shared-IP limits.

The harness executes the actual shared publisher source and records its hash, input-to-delivery time, wire publishes, per-message five-second deadlines, HTTP request IDs, independent health probes and infrastructure samples. It stops on channel failure. Browser samples replace an SDK socket rather than adding a 201st connection. Async transport shutdown is awaited before replacement or fixture deletion; administrative fetches have a 15-second deadline.

An initial attempt stopped at 20 clients because the harness treated a visible “Cloud” label as readiness while the application was still connecting. All 20 fixtures were cleaned. A separate 20-client diagnostic pilot passed and was cleaned. The final run requires the connected, non-pulsing Cloud badge before sending browser controls; no assertion timeout was increased. The final run below reached all 200 clients.

## Results

Percentiles below measure input-to-delivery on one generator clock. Durations include the three-second delivery grace. Quiet stages target one scroll per gig every five seconds.

| Scenario | Connected at gate | Deliveries | p95 | p99 | Channel errors |
| --- | ---: | ---: | ---: | ---: | ---: |
| Quiet, 1 gig | 20/20 | 140/140 | 134 ms | 135 ms | 0 |
| Quiet, 5 gigs | 100/100 | 600/600 | 340 ms | 343 ms | 0 |
| Quiet, 10 gigs | 200/200 | 1,200/1,200 | 259 ms | 289 ms | 0 |
| Requested 1 Hz/gig for 90 seconds; stopped at 31.1 seconds including grace | 193/200 | 5,600/5,600 | 94 ms | 209 ms | 21 |

The sustained stage published 280 messages during approximately 28.1 seconds of active publishing. All tracked messages arrived within their five-second deadline; there were no tracked cross-gig deliveries, duplicates or RPC errors. Nevertheless, seven sockets lost their three channels, so the stability gate failed. Complete delivery of already emitted messages does not establish continuing service availability. At this rate no overlapping RPCs needed coalescing; the test does not measure the coalescing benefit under 100 ms input.

The 100 ms input stage and 60-minute soak were **not run** after that failure. The baseline's short 1 Hz stage had delivery p95 562 ms and p99 4,431 ms. The new sample has lower measured latency, but different durations, achieved rates and provider conditions prevent a causal performance claim. Neither run passed the full release gate.

Password login p95 was 163 ms. Admission p95 was 798 ms, p99 5.11 seconds and maximum 14.37 seconds: a remaining tail-latency concern despite successful admissions. Initial/replacement subscription p95 was 133 ms. At 200 participants, one browser song-change sample rendered in 62 ms after readiness in 3.77 seconds. A single musician recovery sample at 20 participants completed in 201 ms with 20/20 deliveries. These are individual UI/recovery samples, not population percentiles or full-cohort recovery proof.

## Remaining bottlenecks and next steps

1. **P1: connection headroom and recovery.** Client transport failures started at `17:57:57.595Z`. Read-only provider logs for `17:57:45Z`–`17:58:05Z` returned six `ConnectionRateLimitReached: Too many connected users` errors from `17:57:59.470Z` through `17:58:01.913Z`. Reconnect rejection is confirmed; the initial disconnect trigger is not. The configured 200-connection ceiling leaves no allowance for reconnect overlap, another tab or operational clients. Keep 200-client capacity unqualified. Diagnose the initial socket closure using narrower transport/provider evidence before changing recovery behavior.
2. **P1: message budget remains incompatible with continuous fast scrolling.** Effective Free settings are 200 connections and 100 events/second. Ten gigs with 20 recipients at 1 Hz imply about 200 recipient deliveries/second; 100 ms input implies about 2,000/second before other traffic. Provider accounting uses recipient fanout and previous-minute averaging. No message-rate rejection was observed in the fetched failure window, so it is not established as the initial failure's cause. Coalescing avoids obsolete queued snapshots, but cannot guarantee compliance when RPCs complete faster than incoming input. Preserving fast scrolling under the existing allowance still needs a measured transport/budget decision. No paid change is authorized. [Settings](https://supabase.com/docs/guides/realtime/settings), [limits](https://supabase.com/docs/guides/realtime/limits).
3. **P1: admission tails and longer reliability proof.** Trace the 14.37-second admission outlier and compare independent network/upstream timings. No server/query p95 can be inferred from client timing. Repeat smaller diagnostic stages before another 200-client run; attempt full-rate input and the 60-minute soak only after all earlier gates pass.

Fourteen infrastructure snapshots showed peak sampled non-idle CPU 16.0%, including 9.89% I/O wait; at least 128.7 MiB available memory, 16 backends, zero pool waiting clients and no deadlock increase. Scrapes were approximately one minute apart with cached repeats. These samples do not establish CPU exhaustion or exclude brief spikes. The generator's primary process peaked at 8.76% of one core and 235.5 MiB RSS; maximum sampled event-loop p99 was 40.6 ms. Browser subprocesses and whole-machine/network utilization are not included. SQL percentile evidence remains absent.

## Scope, verification and safety

This is an SDK transport/fanout benchmark with sampled browsers, not certification of 200 browsers, mobile clients, WebRTC mesh, simultaneous admission, large libraries, leader loss or full-cohort recovery. A standalone manual preview acceptance attempt also hit the existing service-worker readiness timeout; the canonical protected staging workflow subsequently passed its complete acceptance checks without waiving gates.

Before deployment, local verification passed 545 tests across 72 files, typecheck, strict lint and build. Protected Linux CI also passed database assertions, historical upgrade checks and critical browser tests. Later harness-only changes add async shutdown regressions and browser readiness diagnostics. Final local verification passed all 32 tooling tests, all 38 safety-hook tests, repository agent/no-emoji checks, Node syntax checks and `git diff --check`. Source hashes in the published evidence match the exact harness and publisher used by the final rerun.

Cleanup verified zero owned gigs, setlists, songs and public user rows, and individually verified all 200 synthetic Auth accounts absent. Cleanup errors were empty; the active manifest was removed. Earlier pilot fixtures were also cleaned. Private raw logs, metrics, fixture identities and credentials remain ignored; the published JSON contains aggregates and selected sanitized provider errors.

Production branch remained `5e9f0e9014fefb52f322c15dae0688540bc5116c`; production deployment remained `dpl_2u3FHRuxGaGzqu2aLW5EN54AGLrg`, verified after the rerun through deployment metadata and remote Git refs. No production database access or writes were performed for this verification. No paid resources were created or upgraded. The pre-existing production credential exposure documented in the baseline still requires a separate owner-reviewed rotation; this staging exercise did not rotate production credentials.
