# Local observability and compatible versioning

The owner requested implementation and selected local Grafana/Loki in Docker plus application, API and live-sync protocol versioning. Use the existing isolated checkout on `codex/observability-versioning`, based on tested PR #9 head `5336c3c`. This is a stacked feature; PR #9 and its pending staging credential rotation remain separate.

## Design and constraints

Use structured, allowlisted JSON logs and a local file collector feeding Loki/Grafana. Bind all published ports to loopback, require a generated local Grafana admin password, restrict collector mounts to this checkout's ignored log directory, set retention and container memory limits, and provision a useful dashboard. Never forward arbitrary console output, tokens, credentials, PINs, song content, URLs/queries or user payloads. No Docker socket mount. No cloud accounts, paid services, hosted writes, production access or deployment. The Docker stack is local development tooling, not a hosted production collector.

Application version starts at `0.1.0` in package.json. Build metadata includes the actual commit/source state where available and is shared by logs and a public version endpoint. API v1 adds `/api/v1/gigs/join` while preserving `/api/gigs/join` and its authorization behavior. Responses identify API version. Live-sync protocol v1 adds an explicit version to new messages; old messages without a version remain v1, and unsupported versions are rejected before processing. No database migration or wire-format contraction. Preserve chart sequencing, authority, retries and existing 100 ms scroll behavior.

## Tasks

- [x] Task 1: Implement package/build metadata, API v1 compatibility, live protocol versioning, focused regression tests and release/versioning documentation. Own version modules, next.config.ts, package.json, route wrappers and sync version changes. Do not tag, publish, deploy or mutate a database.
- [x] Task 2: Implement the pinned local Grafana/Loki/Alloy stack, safe provisioned datasource/dashboard and local operations documentation. Own observability infrastructure files only; coordinate log-file path and schema with Task 3. Validate Compose configuration without starting unrelated containers.
- [x] Task 3: Implement allowlisted structured logger, admission outcome/duration logging and a cross-platform local Next launcher capturing only validated structured logs into `.superpowers/observability/logs/manch.jsonl`. Version metadata is attached to every application record. Test credential exclusion and failure isolation before implementation. Browser console logs are not automatically exported; any future browser ingestion endpoint needs separate authorization/rate-limit design.
- [x] Task 4: Start only the dedicated local stack, verify dashboard provisioning and actual app-to-collector flow. Run focused and full local repository gates and obtain task/branch review. Keep production and accepted staging deployments unchanged. Runtime, query, browser and Linux permission evidence is recorded in [verification status](../../operations/observability-status-2026-12-11.md).

Delivery follows the verified implementation: commit the feature and open a draft stacked PR into `codex/staging-capacity`. Do not merge or deploy it automatically; protected CI must verify the pushed commit. This plan does not authorize production promotion.

## Verification and rollback

Tests cover legacy/new API paths, unsupported API/protocol versions, legacy unversioned sync, outgoing version stamps, build/version consistency, sensitive-field exclusion, log capture filtering and errors that must not disrupt requests. Verify Grafana/Loki readiness and a real Loki query after emitting an application record. Run typecheck, strict lint, unit/component suite, build, repository agent checks and 38 safety-hook tests. Existing protected CI remains authoritative for DB/browser checks; do not reset local databases merely for observability.

Rollback consists of reverting this isolated feature and stopping only its named Compose project. Preserve named log/data volumes by default; no volume deletion or unrelated Docker cleanup. Existing API clients and unversioned sync clients continue to work during mixed-version rollout. Git tags/releases remain owner-triggered operations after staging validation; this task creates no production release.
