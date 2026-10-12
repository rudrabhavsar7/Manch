# Manch — Project State

> Living document. Update this file when milestones land, blockers appear, or priorities shift.

**Last updated:** 2026-10-12
**Last commit:** `e5f031b` — merge: live gig reliability features

---

## What This Is

**Manch** — a PWA for live gig musicians. Band leader controls the setlist; every musician sees the same active song in real-time with personal transpose, annotations, and auto-scroll. LAN-first (WebRTC), cloud fallback (Supabase), offline-capable.

- PRD: `docs/PRD.md`
- Design spec: `docs/superpowers/specs/2026-09-18-manch-design.md`
- Design language: `docs/design-language.md`
- Implementation plan: `docs/superpowers/plans/2026-09-18-manch-implementation.md`
- Known gaps: `docs/known-gaps.md`

---

## Feature Status

### MVP (from PRD section 12) — Core done

| # | Feature | Status | Notes |
|---|---------|--------|-------|
| 1 | Auth (email/password) | ✅ Done | Supabase Auth, login/signup pages |
| 2 | Song Library (chords-above-lyrics) | ✅ Done | `[Am]word` format, parser, editor |
| 3 | Setlist management (CRUD, reorder, privacy) | ✅ Done | dnd-kit, public/private |
| 4 | Setlist templates / reuse | ✅ Done | Multi-setlist queue (commit `16ec37e`) |
| 5 | Gig hosting (PIN + QR) | ✅ Done | QR display + scanner |
| 6 | Gig joining (PIN/QR) | ✅ Done | 4-digit PIN rate-limited |
| 7 | Live sync (WebRTC + Supabase fallback) | ✅ Done | Star topology, sync engine abstracts transport |
| 8 | Dual signaling (Supabase + QR) | 🟡 Partial | Supabase signaling works; offline QR signaling is not wired into the join flow |
| 9 | Scroll sync (admin → musicians) | ✅ Done | Throttled 10/s, opt-in lock |
| 10 | Personal annotations (inline + general) | ✅ Done | Private per user, offline-queued |
| 11 | Transpose (per-musician per-song) | ✅ Done | Non-destructive |
| 12 | Auto-scroll (teleprompter) | ✅ Done | Configurable speed |
| 13 | Offline mode | 🟡 Partial | Cache and write queue exist; reload restoration and automatic queue replay remain open |
| 14 | BPM/Key indicators | ✅ Done | |
| 15 | Musician profiles | ✅ Done | Instrument, role, display name |
| 16 | Font size control | ✅ Done | Persisted per user |
| 17 | Dark/Light theme | ✅ Done | Dark = Stage Mode (default), Light = Rehearsal |
| 18 | Gig history | ✅ Done | |
| 19 | Co-admin promotion | ✅ Done | Dynamic role management |
| 20 | Connection status indicator | ✅ Done | LAN / Cloud / Offline badge |

### Beyond MVP (shipped)

| Feature | Status | Commit / Notes |
|---------|--------|----------------|
| Mid-gig setlist swap (queue) | ✅ Done | `16ec37e` |
| Immersive photo viewer (phone) | ✅ Done | `c484bf2`, swipe nav `1fd8d5f` |
| Photo upload per song | ✅ Done | `photo-uploader.tsx`, `use-song-photos` |
| Admin setlist search in live gig | ✅ Done | `97140dd` |
| Mobile/tablet polish | ✅ Done | `841cf99`, 390px fixes `3ea73bb` |
| Load test (20 browsers) | ✅ Done | `docs/superpowers/specs/2026-09-24-load-testing-results.md` |
| Seed scripts (Desi/Dakla/Timli/Sanedo/3-Tali song books) | ✅ Done | `scripts/seed-*.mjs` |
| Brand identity (logo, PWA icons, favicons, OG) | ✅ Done | `68b838a` and related assets |

---

## Current Workspace Work

- Photo viewer: fitted image sizing and keyboard panning while zoomed.
- Documentation: known-gap backlog, project-state refresh, and README encoding repair.
- Pre-existing untracked reference image: `existing-setlist-song-pagination.png`.

---

## Known Issues

| Issue | Severity | Notes |
|-------|----------|-------|
| ESLint: Next.js plugin not detected | Low | Pre-existing; migrate `next lint` → ESLint CLI |
| ESLint warnings: `<img>` in photos + logo | Low | Pre-existing in photo components; logo uses `<img>` intentionally (SVG public files) |
| Unused vars: `initialPhotoIds`, `GigStatus` | Low | Pre-existing, cosmetic |
| Product/engineering backlog | Mixed | See `docs/known-gaps.md` |

---

## Test Status

- **Unit/component:** 514/514 passing (`pnpm test`)
- **E2E:** Playwright suite present (`pnpm test:e2e`); not rerun for current changes
- **Build:** `pnpm build` passes
- **Typecheck:** production build passes; standalone `tsc --noEmit` reports two pre-existing test-fixture/schema mismatches in `mobile-landscape.test.tsx`
- **Lint:** build reports known plugin detection, `<img>`, and unused-variable warnings

---

## Recent Commits (last 10)

```
e5f031b merge: live gig reliability features
94b8deb feat: improve live gig reliability and controls
07f1cdc chore: ignore local worktrees
68b838a feat(ui): add live gig back button and manch-5 animated logo loader across app
be1e1d6 feat(responsive): declutter mobile landscape mode with compact chrome and full-width stage view
f2e2559 fix(photos): zoom photo only on trackpad pinch without zooming browser window
45eecca feat(theme): style global custom scrollbars matching app theme
71b3fcc docs: add gig footer controls implementation plan
76f3fb8 feat(live): move page/zoom controls to footer and clean up top header
d97bfb1 feat(live): integrate center controls into admin and musician footers
```

---

## Next Steps (proposed priority)

1. **Offline reliability** — restore cached gigs and replay queued writes
2. **True LAN operation** — replace the Supabase-only WebRTC signaling dependency
3. **Gig creation reliability** — make gig, membership, and queue creation atomic
4. **PWA install QA** — verify install prompt and maskable icons on Android/iOS
5. **Release polish** — resolve lint configuration and cosmetic warnings

---

## Key Commands

```bash
pnpm dev              # dev server
pnpm build            # production build
pnpm test             # unit + component (Vitest)
pnpm test:e2e         # Playwright E2E
pnpm lint             # ESLint
npx tsx scripts/generate-pwa-icons.ts   # regenerate PWA icons from SVGs
```

---

## Conventions

- Commits: conventional (`feat:`, `fix:`, `test:`, `chore:`)
- Package manager: pnpm
- State: Zustand; Offline: Dexie; Backend: Supabase
- Design language: `docs/design-language.md` (amber chords = signature color)
