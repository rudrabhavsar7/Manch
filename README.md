# Manch — Live Gig Companion

Real-time setlist sync for musicians. Manch is an installable PWA that keeps a band on the same song during live performances.

## Coding agents

Start with [AGENTS.md](AGENTS.md), the [architecture map](docs/architecture.md), and [safety activation](docs/operations/agent-safety.md). Shared skills and safeguards live in `.agents/`; client-specific files are generated adapters. Run `pnpm agents:setup`, then review/trust hooks in your client. `pnpm agents:check` and `pnpm test:agents` verify policy and configuration. Production database mutations are prohibited; disruptive operations stop for owner review.

## Features

- **Song Library** — manage lyrics and chords with column-aligned chords above lyrics
- **Setlist Management** — drag-and-drop reordering, private/public visibility, and sharing
- **Live Gig Sync** — authenticated Supabase control broadcasts with WebRTC peer channels; cloud connectivity is required for authoritative controls
- **Scroll Sync** — host-driven, throttled scroll-position broadcasting
- **Personal Annotations** — private inline markers and general notes with local caching
- **Transpose** — per-musician, non-destructive chord transposition
- **Auto-Scroll** — configurable teleprompter mode for hands-free performance
- **Co-Admin Promotion** — dynamic role management during a gig
- **Offline Foundations** — IndexedDB caching and a write queue; restoration and automatic replay remain tracked gaps
- **Stage-First Design** — dark stage mode, high-contrast chord accents, and large touch targets

See [Known Product and Engineering Gaps](docs/known-gaps.md) for current limitations, including true offline signaling and gig restoration.

## Versions and local observability

Application releases use semantic versions with build commit/source-state metadata. API v1 is available alongside the existing join endpoint; live-sync protocol v1 continues to accept legacy unversioned messages. See [versioning and compatibility](docs/operations/versioning.md) for release preparation and rollout rules.

For local logs, run `pnpm observability:setup`, `pnpm observability:up`, then `pnpm dev:observability`. Grafana is at [localhost:3300](http://localhost:3300); its generated admin password stays in the ignored local secret file. Only validated application records are collected. This stack does not export deployed Vercel logs or browser console output. See [local Grafana operations](docs/operations/observability.md).

## Tech Stack

- **Framework:** Next.js 15 App Router and React 19
- **Backend:** Supabase PostgreSQL, Row Level Security, Auth, Realtime, and Storage
- **Live Sync:** Supabase control broadcasts with current-role authorization, plus WebRTC peer channels
- **Styling:** Tailwind CSS and Radix UI/shadcn/ui
- **State:** Zustand
- **Local Database:** Dexie.js over IndexedDB
- **PWA:** Serwist service worker
- **Testing:** Vitest, React Testing Library, and Playwright

## Getting Started

1. Clone and install:

   ```bash
   git clone <repo-url>
   cd Manch
   pnpm install
   ```

2. Create a Supabase project and add its public credentials to `.env.local`:

   ```env
   NEXT_PUBLIC_SUPABASE_URL=your-supabase-url
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
   ```

3. Apply migrations with your configured Supabase CLI:

   ```bash
   pnpm dlx supabase db push
   ```

4. Start development:

   ```bash
   pnpm dev
   ```

   Open [http://localhost:3000](http://localhost:3000).

## Verification

```bash
pnpm test
pnpm test:e2e
pnpm build
```

## Documentation

- [Production Readiness Audit](docs/superpowers/specs/2026-12-09-production-readiness-audit.md)
- [Production Readiness Plan](docs/superpowers/plans/2026-12-09-production-readiness.md)
- [Release Operations](docs/operations/releasing.md)
- [Product Requirements](docs/PRD.md)
- [Design Specification](docs/superpowers/specs/2026-09-18-manch-design.md)
- [Implementation Plan](docs/superpowers/plans/2026-09-18-manch-implementation.md)
- [Design Language](docs/design-language.md)
- [Known Gaps](docs/known-gaps.md)
- [Current Project State](STATE.md)
- [Repository Instructions](AGENTS.md)
