# Known Product and Engineering Gaps

Last reviewed: 2026-10-12

This document records known gaps discovered during a codebase review. It is a backlog, not proof that every item currently fails in production. Validate each item with a focused reproduction before implementing a fix.

## Priority 1

### True LAN-only gig operation

**Current state:** WebRTC carries live data locally, but peers use Supabase Realtime for signaling. The QR signaling helper is not connected to the join flow.

**Affected features:** Starting a gig without internet, joining over venue Wi-Fi, and reconnecting after internet loss.

**Likely work:** Implement a real offline signaling exchange, connect it to QR/PIN joining, and test host/member reconnection without Supabase.

### Offline gig restoration

**Current state:** Joining caches songs, setlists, and gig state in IndexedDB. No production route restores an active gig from that cache after a reload. Auth middleware and the server-rendered gig page still require Supabase.

**Affected features:** Reloading during an outage, reopening the installed PWA offline, and recovering an active performance.

**Likely work:** Add an offline entry path that reads cached membership and gig data, renders the cached setlist, and clearly reports connection state.

### Offline write replay

**Current state:** Offline annotation changes enter `WriteQueue`, but production code never calls `WriteQueue.flush()` after connectivity returns.

**Affected features:** Annotation changes created, edited, or deleted offline reaching Supabase later.

**Likely work:** Flush on reconnect and app startup, retain failed writes, expose pending state, and add integration coverage.

## Priority 2

### Annotation mutation recovery

**Current state:** Annotation operations update the UI optimistically. Failed online inserts, updates, or deletes do not restore the previous state or show actionable feedback.

**Affected features:** Trust that private notes are saved and consistent across devices.

**Likely work:** Roll back failed optimistic updates or mark them pending, then show retry guidance.

### Atomic gig creation

**Current state:** Gig creation, admin membership, and setlist queue insertion are separate client operations. Membership and queue failures are logged without rolling back the live gig.

**Affected features:** Creating a gig, entering it as host, and loading its complete setlist queue.

**Likely work:** Move creation into one database transaction or RPC and return one success or failure result.

### Pause-state consistency

**Current state:** Client sync types and Zustand state support `paused`; the `gigs.status` database constraint supports only `draft`, `live`, and `ended`.

**Affected features:** Future pause/resume controls, persisted state, and reload consistency.

**Likely work:** Either remove unused paused state or add it consistently across schema, queries, controls, and tests.

### Co-admin LAN authority

**Current state:** Co-admins receive admin controls, but only the original admin is a WebRTC host. Co-admin authority events therefore depend on Supabase rather than the LAN transport.

**Affected features:** Co-admin song/status controls during internet loss and low-latency LAN operation.

**Likely work:** Define multi-host authority behavior or explicitly document that co-admin control requires cloud connectivity.

### Connection failure recovery

**Current state:** Live connection failures are logged and reflected by the connection badge, but the live view provides no clear retry action or recovery explanation.

**Affected features:** Venue Wi-Fi troubleshooting, initial connection failure, and reconnecting mid-gig.

**Likely work:** Add visible retry/recovery states and test transitions between LAN, cloud, reconnecting, and offline modes.

### Partial photo operations

**Current state:** Song persistence, storage uploads, photo rows, deletions, and reordering are separate operations. Some failures are logged while other operations continue.

**Affected features:** Photo completeness, ordering, deletion, and prevention of orphaned storage objects.

**Likely work:** Report partial failures, retry safely, and add cleanup or reconciliation logic.

## Priority 3

### Large library pagination

**Current state:** Song and setlist pages fetch complete collections. The song picker paginates only after loading all songs into the browser.

**Affected features:** Search, list loading time, and complete results for large repertoires near backend row limits.

**Likely work:** Add server-side pagination and search while preserving current keyboard and filter behavior.

### Documentation maintenance

**Current state:** Project status and operational claims can drift from implemented behavior.

**Affected features:** Contributor onboarding, release planning, and future agent accuracy.

**Likely work:** Update `STATE.md` when milestones land and review this backlog after each relevant fix.
