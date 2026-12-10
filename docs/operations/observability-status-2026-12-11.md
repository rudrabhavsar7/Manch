# Local logging and versioning verification — 11 December 2026

The local Grafana/Loki stack is running and received real structured application records. This feature does not deploy the application, change a database, configure a cloud account or purchase resources.

## Runtime evidence

- Grafana `13.4.0` at `http://localhost:3300`, Loki `3.7.11` at loopback port `3101`, Alloy `v1.22.1` on the dedicated `manch-observability` Compose network. Grafana authentication is enabled; the generated password remains in the ignored `.superpowers/observability/grafana-admin.secret` file. No credential is included here.
- Loki readiness and Grafana health returned HTTP 200. Authenticated Grafana requests confirmed datasource `manch-loki` and dashboard `manch-local` were provisioned.
- A headless browser signed in locally, rendered the dashboard and displayed actual `http.request.completed` records. All four observed dashboard query responses returned HTTP 200 without query errors; three returned data frames. No page exceptions were observed. A private screenshot remains ignored.
- The actual application served `/api/version` with app `0.1.0`, API `1`, sync protocol `1` and build/source metadata. Both join paths carried `X-Manch-API-Version: 1`. Runtime requests verified HTTP 403 for an invalid origin, HTTP 401 for anonymous same-origin admission, and HTTP 400 for an unsupported requested API version.
- Real `app.started` and admission/version-rejection records traveled through the local Next launcher, validated JSON file, read-only Alloy collector, Loki and Grafana. Loki queries returned the observed 400/401/403 events with version metadata. PINs, credentials, request bodies and arbitrary error text were absent from collected records.

The development build correctly reported `sourceDirty: true` while this feature was being edited. Build identity is captured when Next configuration runs; restart local development after source changes to refresh it. A commit identifier alone is not a clean-source certification.

## Verification gates

- 597 application tests passed across 80 files.
- 51 Node tooling checks: 49 passed and two Windows-specific skips. The skipped file-symlink/POSIX cases were separately exercised in an isolated, network-disabled Linux Node `24.19.0` container: all 13 setup/capture tests passed with no skips.
- Typecheck, strict lint, version consistency, repository/no-emoji checks and 38 safety-hook tests passed.
- A full Next production build passed. No new application dependency was added.
- Task and whole-feature reviews completed; the final hardlink-permission finding was fixed with failing/passing regressions and approved on scoped re-review.

The Linux test container mounted only the five test/helper/schema files read-only, with a temporary filesystem and bounded resources. It did not receive the checkout's private credentials or Docker socket. The local stack keeps capabilities dropped; Alloy runs as UID/GID `473:473`. Grafana, Loki and Alloy usage reporting is disabled. Logs remain bounded to 10 MiB plus one local backup; Loki retention is 24 hours.

## Compatibility and remaining boundaries

API v1 is additive; the legacy join URL remains available. The admission handler retains its verified-user and same-origin checks. Anonymous API responses now use JSON HTTP 401 instead of page login redirects, and unexpected session/stream failures produce one safe generic HTTP 500 outcome. Page authentication behavior is unchanged. New live messages carry protocol v1; legacy unversioned messages remain accepted and unsupported versions are rejected before processing/deduplication. No authority, retry or scroll-cadence change is included.

This collector covers local server logs, not deployed Vercel logs or browser console export. Release preparation is local and defaults to preview; no Git tag, published release or production promotion was created. Hosted staging credential rotation and the unresolved seven-socket capacity investigation remain separate work.

Production branch remains `5e9f0e9014fefb52f322c15dae0688540bc5116c`; staging remains `0dfe20741be6c75f34729bd5f381e1562b73dc4b`. No production database was accessed or changed. See [local operations](observability.md), [versioning rules](versioning.md) and the [implementation plan](../superpowers/plans/2026-12-11-observability-versioning.md).
