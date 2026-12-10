# Release operations

## Current safety boundary

The P0 feature branch is `codex/production-p0`. Production `main`, existing hosted application configuration, and production data must remain unchanged during implementation. There is intentionally no production deployment workflow in this phase. After the owner paused an unrelated project, a free slot became available and isolated hosted staging was provisioned without upgrading either provider.

## CI

`CI` runs `quality` (frozen install, types, lint, unit tests, build, high/critical dependency gate) and `integration` (disposable Supabase, database authorization and historical-upgrade tests, fresh local production build, critical Chromium flows). No hosted credentials are available to these jobs. Browser coverage includes anonymous routing, authentication views, real host/member join, hostile admission preferences, and a third musician attempting direct peer control. Standalone E2E always rebuilds with verified local Supabase credentials, so an older browser bundle cannot point at a hosted backend.

PRs into `main` additionally require `staging-acceptance`: the source must be staging, match the merge candidate's source tree, and have a successful **deploy job** for that exact staging SHA. A skipped deploy does not qualify. This gate intentionally fails while hosted staging is disabled.

The disposable CI stack excludes the optional Mailpit service, avoiding an unnecessary host-port binding. Test users are explicitly confirmed; email delivery is outside this gate and requires separate staging verification.

## Staging

Staging uses Supabase `jptintgbtccevxbczfud` and Vercel `prj_es3uCLPZdbVSuY2scmBC3N0euhHh`, with the stable application address `https://manch-staging.vercel.app`. Production remains Supabase `uedphvuuunnaeaopadfz` and Vercel `prj_A9tVaQahTH4aVmwHQewlD2H4SqGz`. Target guards check these exact identities before any migration. Do not reuse production credentials. Staging is a stable integration branch; feature work uses short-lived branches.

The Staging workflow first calls the same CI gates. Delivery is disabled by default. Enable repository variable `STAGING_DEPLOY_ENABLED=true` only after configuring the GitHub `staging` environment:

| Kind | Names |
|---|---|
| Environment variables | `STAGING_SUPABASE_PROJECT_REF`, `PRODUCTION_SUPABASE_PROJECT_REF`, `VERCEL_ORG_ID`, `STAGING_VERCEL_PROJECT_ID`, `PRODUCTION_VERCEL_PROJECT_ID`, `STAGING_SUPABASE_ANON_KEY` |
| Environment secrets | `SUPABASE_ACCESS_TOKEN`, `STAGING_SUPABASE_DB_PASSWORD`, `VERCEL_TOKEN`, `VERCEL_AUTOMATION_BYPASS_SECRET`, `STAGING_SUPABASE_SERVICE_ROLE_KEY` |

Set the staging Vercel project's Preview `NEXT_PUBLIC_SUPABASE_URL`, public anon/publishable key, and **server-only `SUPABASE_SERVICE_ROLE_KEY`** to staging. Never prefix the server key with `NEXT_PUBLIC_`. Admission uses this server credential only after verifying the requesting session; authenticated browser clients cannot call the admission RPC directly. Auth callbacks must point to staging. The workflow requires canonical IDs, resolves the Vercel project/team before migrations, rejects production targets, and checks the backend embedded in the build. Store no production database password in this environment. Prefer project-scoped deployment credentials; validate scopes before enabling delivery.

After CI succeeds, migrations run on the explicit staging project, then the staging preview is built/deployed. Read-only smoke and `pnpm test:staging` run against its immutable URL. The latter creates three random, confirmed synthetic accounts and their own charts/gig, verifies RLS denials, real browser login and PIN admission, cloud song control, and committed admission limits, then deletes only those fixtures. It refuses every backend/project/domain except this isolated staging setup. Never run disposable local reset helpers against hosted staging. Deployment bypass headers are attached only to the staging origin. Credentials are scoped to the steps that need them.

Browser test contexts establish a deployment bypass cookie with an origin-restricted request and no redirect following. Route-injected headers alone miss service-worker navigation requests. Hosted acceptance waits for the actual service worker to control the member page before PIN admission; service workers and deployment protection remain enabled. See [Vercel's automation bypass documentation](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation).

Only after hosted acceptance passes does CI publish a tiny redirect-only entry at `manch-staging.vercel.app`, with another current-head check. It returns a temporary redirect to the accepted immutable application URL and preserves paths and query strings. The application HTML, scripts, and API requests then stay on that immutable origin. Staging users may need to sign in again when opening a new deployment URL. The workflow summary records source commit/tree and application deployment. A green pre-deployment build alone is not acceptance. Staging Auth uses the stable entry site URL and exact staging redirect hosts; no production or broad Vercel wildcard redirect is allowed. Password login is tested; email delivery and confirmation/reset messages require separate acceptance.

A concurrent rollback test reproduced missing JavaScript chunks when an application alias switched builds. [Vercel Skew Protection](https://vercel.com/docs/skew-protection) requires Pro/Enterprise, and upgrading is outside the free-only authorization. The staging entry therefore redirects to immutable deployments instead of serving changing application builds on the stable origin. Rehearsing rollback and restore with 60 concurrent browser navigations produced no chunk errors after this change. This validates routing rollback between compatible application builds; it does not validate a database restore or arbitrary schema downgrade.

Vercel requires the first deployment of a new project in that project's default environment. Default-environment entry deployments belong only to `manch-staging`; the separate live Manch project is never targeted. Application delivery uses Preview deployments, while the entry contains only static redirects and no application bundle or backend client. Windows builder installation required unavailable symlink privileges, so the initial staging application used Vercel's remote Linux build. Normal CI uses the Linux runner and prebuilt output. Source uploads exclude credentials, agent configuration and test tooling while retaining every tracked application source and asset.

`vercel.json` on this feature branch disables competing Git-triggered deployments for the feature, staging, and future main commits containing this configuration. The workflow owns staging order and rejects stale staging reruns. The existing production deployment and current main checkout remain unchanged. When these changes eventually reach main, automatic production Git deployment will be disabled; a separately approved release workflow must own production promotion.

## Production promotion — not enabled

After every P0 blocker is verified, add and review a protected production release job. It must verify the accepted staging source tree, test the actual main candidate, apply compatible migrations before deployment, and build with production environment variables. Never promote a preview artifact containing staging credentials.

Use expand/contract migrations. Application rollback restores the last healthy deployment, not an older database schema. A database restore is a separate incident operation requiring explicit recovery approval and a stated data-loss window. Synchronize production hotfixes back into staging.

Before applying the P0 migration to any existing project, run the read-only `supabase/preflight/production-p0.sql` inventory. Ambiguous historical cross-owner gigs block the migration until explicitly reviewed; do not delete user data automatically. Invalid-attribution shares become unreadable. After applying control-channel policy changes to an existing Realtime project, invalidate pre-migration socket authorization caches using the provider's approved Realtime restart/disconnect procedure before sign-off. This task does not perform that production operation. New authoritative sends check the current role in a database RPC, so subsequent promotions/demotions do not depend on cached send permissions. Receiving membership authorization still follows the provider's socket/token refresh boundary; immediate removal of already-open readers requires the corresponding session/disconnect operation.

Authenticated control connectivity is reported as Cloud. An open LAN peer channel alone does not mean live controls are available. Independent LAN-only authority is deferred until peer identities are securely bound.

Configure PR-only protections, no force pushes/deletion, and required `quality`/`integration` checks only after their first successful run. Set independent reviewer requirements to actual team size. Keep deployment credentials away from PR jobs and untrusted branch workflows.
