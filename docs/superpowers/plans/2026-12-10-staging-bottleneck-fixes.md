# Staging bottleneck fixes and capacity rerun

**Goal:** Reduce avoidable scroll traffic and diagnose latency without slowing normal scrolling, weakening authority, changing production or buying resources.

**Approved direction:** Owner requested staging fixes and rerun; selected preserving fast scrolling and reporting remaining Free-tier limits. Use the current isolated feature checkout, existing authenticated RPC and private channels. Do not substitute paid capacity or silently change scroll cadence to three seconds.

## Steps

- [x] Reproduce unbounded overlapping scroll RPCs with controlled delayed-publish tests.
- [x] Add one in-flight scroll publish plus one latest pending snapshot per provider. Publish immediately when idle; keep song/setlist controls immediate. Drop obsolete pending chart scrolls. Reject failures normally; prevent old session completions entering a new gig.
- [x] Test coalescing, failure/retry, critical-control priority, chart changes and reconnect cleanup. Database authorization unchanged; add optional validated `songId` context and receiver sequence floors to reject delayed old-chart scrolls. Legacy payloads retain sequence/timestamp fallback.
- [x] Improve benchmark evidence: actual shared publisher code, request IDs/upstream timings, independent network probes, per-message deadline/late-arrival accounting, bounded real 100 ms scroll input, explicit achieved rates and fixture cleanup.
- [ ] Review changes, run local gates and protected CI; deploy only isolated staging through the existing protected delivery workflow. Verify hosted authority and cleanup.
- [ ] Rerun 200 authenticated clients. Attempt a 60-minute soak only while gates remain healthy; stop on observed failures. Report full-rate Free-tier limits honestly rather than lowering workload or increasing timeouts to obtain green results.
- [ ] Verify all synthetic resources removed; publish comparison and preserve production SHA/deployment.

## Acceptance

No new schema, dependency, paid plan or production changes. Normal scroll cadence remains 100 ms. At most one scroll RPC is active per provider; intermediate scroll states may be superseded explicitly. Critical controls are never counted as coalesced scrolls. Benchmark distinguishes emitted wire messages, coalesced inputs, missing/late deliveries, server timing and generator effects. The 200-connection/100-event-per-second ceilings remain hard limits, not an optimization success claim.
