# Application and protocol versioning

The package version is the application release identity. It starts at `0.1.0` and follows SemVer: patch for compatible fixes, minor for compatible functionality, major for incompatible changes. Before `1.0.0`, document any compatibility changes explicitly. API and live-sync versions are independent integers; they remain `1` for this additive release.

## Build identity

`getBuildInfo()` supplies the logger and public `GET /api/version` endpoint with exactly `appVersion`, `apiVersion`, `syncProtocolVersion`, `commit`, `sourceDirty` and `environment`. Next configuration embeds only this explicitly public identity. It never exposes arbitrary environment variables, database settings, URLs or secrets. The endpoint requires no session or database call and uses `Cache-Control: no-store`.

The package is the version source. Build configuration prefers the actual checkout's Git commit and checks tracked and untracked source state; if Git is unavailable it accepts a valid Vercel commit SHA. Unknown source state is conservatively reported as dirty, never clean. Environment is limited to development, test, staging or production; Vercel preview builds map to staging. Metadata is captured when Next configuration runs; restart local development after source changes to refresh it. A SHA alone does not prove the deployed source was clean.

## API compatibility

`POST /api/v1/gigs/join` reexports the existing `POST /api/gigs/join` handler. Both preserve same-origin validation, verified session identity, PIN checks, privileged admission and database authorization. Admission routes now perform their existing verified-user check in the handler, rather than the page middleware: anonymous API calls receive JSON HTTP 401 instead of a login redirect; invalid origins receive JSON HTTP 403. Page-route session redirects are unchanged. No database migration is required. Existing clients can keep the legacy path.

API responses identify `X-Manch-API-Version: 1`, including middleware responses and framework responses covered by Next headers. Clients may omit the request header or send `X-Manch-API-Version: 1`. Any explicitly different value receives HTTP 400 with `unsupported_api_version` before session or database access. Non-API session behavior is unchanged. The public version endpoint also rejects unsupported requested versions.

## Live compatibility

New SyncEngine messages and WebRTC signaling envelopes include numeric `protocolVersion: 1`. Both Supabase and WebRTC readers validate envelopes before handling them. Missing versions mean legacy v1; unsupported values are dropped before handling or deduplication. Existing v1 readers strip unknown envelope fields and continue to work. RTC SDP and ICE payload formats are unchanged. Authority checks, sequence numbers, message identities, retries and the 100 ms scroll interval remain unchanged.

A future incompatible protocol needs a separate rollout design, support window and explicit negotiation; changing this integer alone does not implement a migration. Rollback restores the previous source: unversioned senders remain supported throughout this additive transition.

## Local release preparation

Run `pnpm version:check` to validate package SemVer and the matching changelog section. CI runs the same check. Preview a change with `pnpm release:prepare 0.2.0`; apply the reversible document edits with `pnpm release:prepare 0.2.0 --write`. Review package.json and CHANGELOG.md, replace the placeholder notes, then run the repository validation gates and staging acceptance described in [releasing](releasing.md).

These commands never create a commit, branch, Git tag, hosted release or deployment and never publish a package. Tags, releases and production promotion remain separate owner-triggered operations after staging validation. Revert the two document edits to undo preparation.
