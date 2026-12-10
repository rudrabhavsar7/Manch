# Manch architecture and agent orientation

## Start here

Manch is an installable Next.js PWA for live musicians. A leader chooses songs and controls a gig; members follow with personal transposition and display controls. Run `git branch --show-current` and `git status --short` before changing code. The original `D:\Manch` checkout and linked worktrees can contain different branches and unrelated local changes. Do not assume a memory from another checkout describes this source tree.

## Current deployment boundaries

- Next.js on Vercel owns UI rendering, session middleware and privileged application HTTP endpoints.
- Supabase separately owns Postgres, Auth, Storage and Realtime. Browser clients also access Supabase under RLS; not all data access passes through a custom API.
- `src/app/api/gigs/join/route.ts` verifies sessions and same-origin requests before server-only admission. Database RPCs own PIN allocation, committed throttling and membership authorization.
- Cloud transport is authoritative for live controls. LAN peer channels do not grant control authority.
- Production and staging have separate Supabase and Vercel projects. See `docs/operations/releasing.md`; production remains unchanged during this feature.

## Code ownership map

| Area | Owner and entry points |
|---|---|
| Routes and HTTP transport | `src/app/`, including `api/gigs/join/route.ts` |
| UI by domain | `src/components/{gigs,songs,setlists,live,auth,photos,layout,ui}/` |
| Live orchestration | `src/components/live/live-view.tsx`, `src/hooks/use-sync.ts`, `src/lib/live/` |
| Transport and authority | `src/lib/sync/`; authority policies and RPCs in `supabase/migrations/` |
| Browser state | `src/stores/` |
| Auth and database clients | `src/lib/supabase/`; server credentials never enter browser bundles |
| Music transforms | `src/lib/music/` |
| Offline cache and queued writes | `src/lib/offline/` |
| Database contracts | `src/types/database.ts`, `supabase/migrations/` |
| Local and hosted verification | `tests/`, `supabase/tests/`, `tooling/` |
| Agent configuration and safeguards | `.agents/`; generated discovery adapters at required client paths |
| Build and protocol identity | `src/lib/version.ts`, `tooling/build-metadata.mjs`, API v1 route aliases and sync message validators |
| Structured logs and local collector | `src/lib/observability/`, `src/instrumentation.ts`, `tooling/logged-next.mjs`, `observability/` |

## Expansion strategy

Keep one application repository and the current runtime boundaries. Organize new business logic by domain, keep route handlers thin, and reuse existing modules before adding abstractions. Do not move existing runtime code merely to populate a proposed directory tree.

For future substantial server features, place framework-independent business logic under `src/server/<domain>/`; transport validation and response mapping stay in route handlers. Shared schemas may be extracted into a package once there is a second real consumer. A directory is not an independently deployed service.

Before introducing separate API deployment, establish a measured need such as independent release ownership, a second client, or a capacity bottleneck. The provisional benchmark is 10 gigs with 20 musicians each; P0 verification has not certified it. Frontend/API separation requires explicit session, CORS/origin, authorization, versioning, migration and rollout design.

Extract slow background work, such as a future import/processing pipeline, into a worker when its runtime requirements justify it. Keep gigs, songs and setlists together initially. Multiple API instances can scale one service; microservices are not a prerequisite. Database connection limits, query latency, realtime fan-out and cache behavior must be measured independently.

Any service extraction, hosted operation, database mutation or deployment requires owner review under `docs/operations/agent-safety.md`. This feature does not create services, move runtime modules, migrate databases or deploy.

## Verification commands

`pnpm agents:check`, `pnpm test:agents`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build` cover routine isolated verification. Database/browser commands can reset state: inspect their safety guards and get owner review before running them. Hosted acceptance creates temporary records and is not read-only.
