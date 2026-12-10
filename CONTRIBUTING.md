# Contributing to Manch

Use Node 24 and pnpm 11.22.0. Install with `pnpm install --frozen-lockfile`.

Create `codex/<task>` or `feat/<task>` from `staging`. Open a PR into `staging`; require the `quality` and `integration` CI jobs. Release through a separate PR from tested staging into `main`. Do not push directly to either long-lived branch. Hotfixes start from `main` and must be merged back into staging.

Run `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build` before review. SQL changes require new migrations and `pnpm test:db` against the disposable local Supabase stack. Do not modify historical migrations.

Run `pnpm version:check` to validate the package/changelog version. `pnpm release:prepare <semver>` previews a local version change; applying it does not create tags or publish a release. Review the [versioning rules](docs/operations/versioning.md) before changing API or sync protocol versions.

Local structured logging uses the optional [Grafana/Loki stack](docs/operations/observability.md). Run `pnpm observability:setup`, `pnpm observability:up`, and `pnpm dev:observability`; add `--port 3200` when port 3000 is occupied. Use `pnpm observability:stop` to stop only this stack while preserving its data. Keep log fields in the shared allowlist; never log request bodies, authentication headers, PINs, song content or arbitrary exception messages.

The seeded E2E suite only supports the disposable loopback stack: API port 54321, DB port 54322, application port 3100. Set `MANCH_E2E_RESET=local-disposable` explicitly. Never use a hosted database or production credentials. `pnpm test:smoke` is a separate read-only staging check.

See [release operations](docs/operations/releasing.md) and the [production plan](docs/superpowers/plans/2026-12-09-production-readiness.md).

## Disposable local staging (PowerShell)

Start Docker Desktop first. From the feature checkout, run:

```powershell
pnpm install --frozen-lockfile
pnpm dlx supabase@3.5.0 start --exclude studio,postgres-meta,edge-runtime,logflare,vector,supavisor,mailpit
$env:MANCH_E2E_RESET = 'local-disposable'
$env:DATABASE_URL = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
$env:NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54321'
$env:PLAYWRIGHT_TEST_BASE_URL = 'http://127.0.0.1:3100'
$env:CI = 'true'
pnpm test:db
pnpm test:upgrade
pnpm exec playwright install chromium
pnpm test:e2e tests/e2e/home.spec.ts tests/e2e/auth.spec.ts tests/e2e/protected-routes.spec.ts tests/e2e/admission-security.spec.ts tests/e2e/authority-security.spec.ts tests/e2e/two-devices-parallel.spec.ts
```

`test:upgrade` resets only the explicitly guarded disposable local database. The test server reads local credentials in memory and rebuilds the browser bundle before serving it; do not supply hosted keys. After the tests exit, `pnpm e2e:server` starts the same production-mode local preview at `http://127.0.0.1:3100`. Stop it with Ctrl+C. Stop this checkout's disposable stack with `pnpm dlx supabase@3.5.0 stop --no-backup` when finished.
