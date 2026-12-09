# Release operations

## Current safety boundary

The P0 feature branch is `codex/production-p0`. Production `main`, existing hosted application configuration, and production data must remain unchanged during implementation. There is intentionally no production deployment workflow in this phase. Hosted staging is pending because the account has exhausted its free Supabase project allowance; the owner requested CI and local staging only until a free slot is available.

## CI

`CI` runs `quality` (frozen install, types, lint, unit tests, build, high/critical dependency gate) and `integration` (disposable Supabase, database authorization and historical-upgrade tests, fresh local production build, critical Chromium flows). No hosted credentials are available to these jobs. Browser coverage includes anonymous routing, authentication views, real host/member join, hostile admission preferences, and a third musician attempting direct peer control. Standalone E2E always rebuilds with verified local Supabase credentials, so an older browser bundle cannot point at a hosted backend.

PRs into `main` additionally require `staging-acceptance`: the source must be staging, match the merge candidate's source tree, and have a successful **deploy job** for that exact staging SHA. A skipped deploy does not qualify. This gate intentionally fails while hosted staging is disabled.

The disposable CI stack excludes the optional Mailpit service, avoiding an unnecessary host-port binding. Test users are explicitly confirmed; email delivery is outside this gate and requires separate staging verification.

## Staging

Create a separate Supabase project with synthetic data and a separate Vercel staging project. Do not reuse production project IDs or backend credentials. Staging is a stable integration branch; feature work uses short-lived branches.

The Staging workflow first calls the same CI gates. Delivery is disabled by default. Enable repository variable `STAGING_DEPLOY_ENABLED=true` only after configuring the GitHub `staging` environment:

| Kind | Names |
|---|---|
| Environment variables | `STAGING_SUPABASE_PROJECT_REF`, `PRODUCTION_SUPABASE_PROJECT_REF`, `VERCEL_ORG_ID`, `STAGING_VERCEL_PROJECT_ID`, `PRODUCTION_VERCEL_PROJECT_ID` |
| Environment secrets | `SUPABASE_ACCESS_TOKEN`, `STAGING_SUPABASE_DB_PASSWORD`, `VERCEL_TOKEN`, optional `VERCEL_AUTOMATION_BYPASS_SECRET` |

Set the staging Vercel project's Preview `NEXT_PUBLIC_SUPABASE_URL`, public anon/publishable key, and **server-only `SUPABASE_SERVICE_ROLE_KEY`** to staging. Never prefix the server key with `NEXT_PUBLIC_`. Admission uses this server credential only after verifying the requesting session; authenticated browser clients cannot call the admission RPC directly. Auth callbacks must point to staging. The workflow requires canonical IDs, resolves the Vercel project/team before migrations, rejects production targets, and checks the backend embedded in the build. Store no production database password in this environment. Prefer project-scoped deployment credentials; validate scopes before enabling delivery.

After CI succeeds, migrations run on the explicit staging project, then the staging preview is built/deployed and read-only smoke tests run against its immutable URL. The workflow summary records source commit/tree and deployment. A green pre-deployment build alone is not acceptance.

`vercel.json` on this feature branch disables competing Git-triggered deployments for the feature, staging, and future main commits containing this configuration. The workflow owns staging order and rejects stale staging reruns. The existing production deployment and current main checkout remain unchanged. When these changes eventually reach main, automatic production Git deployment will be disabled; a separately approved release workflow must own production promotion.

## Production promotion — not enabled

After every P0 blocker is verified, add and review a protected production release job. It must verify the accepted staging source tree, test the actual main candidate, apply compatible migrations before deployment, and build with production environment variables. Never promote a preview artifact containing staging credentials.

Use expand/contract migrations. Application rollback restores the last healthy deployment, not an older database schema. A database restore is a separate incident operation requiring explicit recovery approval and a stated data-loss window. Synchronize production hotfixes back into staging.

Before applying the P0 migration to any existing project, run the read-only `supabase/preflight/production-p0.sql` inventory. Ambiguous historical cross-owner gigs block the migration until explicitly reviewed; do not delete user data automatically. Invalid-attribution shares become unreadable. After applying control-channel policy changes to an existing Realtime project, invalidate pre-migration socket authorization caches using the provider's approved Realtime restart/disconnect procedure before sign-off. This task does not perform that production operation. New authoritative sends check the current role in a database RPC, so subsequent promotions/demotions do not depend on cached send permissions. Receiving membership authorization still follows the provider's socket/token refresh boundary; immediate removal of already-open readers requires the corresponding session/disconnect operation.

Authenticated control connectivity is reported as Cloud. An open LAN peer channel alone does not mean live controls are available. Independent LAN-only authority is deferred until peer identities are securely bound.

Configure PR-only protections, no force pushes/deletion, and required `quality`/`integration` checks only after their first successful run. Set independent reviewer requirements to actual team size. Keep deployment credentials away from PR jobs and untrusted branch workflows.
