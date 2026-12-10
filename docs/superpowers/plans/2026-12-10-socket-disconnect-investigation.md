# Staging socket disconnect investigation

The owner authorized checking PR #9, investigating the seven failed staging sockets and fixing demonstrated causes. Production and paid plans must remain unchanged. Continue in the existing isolated `codex/staging-capacity` worktree.

- [x] Verify PR #9 CI and distinguish expected skipped production-promotion checks from failures.
- [x] Inspect historical provider logs and the installed SDK's error propagation. Preserve the distinction between the first transport failure and subsequent reconnect rejections.
- [x] Add tested, allowlisted transport error/close, heartbeat and channel-system diagnostics to the existing harness. Never log transport URLs, tokens, payloads or arbitrary error strings. Preserve normal transport and test deadlines.
- [ ] Repeat only the quiet checkpoints and failing sustained 1 Hz stage on the same isolated staging deployment. Stop on the existing failure gates; no 100 ms test or soak in diagnostic mode. Fixture scope remains at most 10 gigs and 200 test accounts; cleanup verifies every owned record and account. No provider setting or schema changes. On interruption, use the durable manifest for scoped cleanup.
- [ ] Fix only a demonstrated repository cause with a failing regression test first. If the cause is an external limit, document that boundary rather than masking it with retries or changing the owner's scrolling preference.
- [ ] Run focused checks, obtain review, update evidence and PR #9. Deploy application changes only through the protected staging workflow if an application fix is warranted. Otherwise leave the accepted staging application intact.

Rollback: local diagnostic changes are reviewable in Git; the existing staging application is untouched by load instrumentation. Hosted synthetic writes are confined to the staging backend `jptintgbtccevxbczfud`, protected immutable deployment `dpl_DjR5TGFLHMr3pCEMgPZ4gd38cEFp`. The harness removes its own fixtures after success or failure. Never access or mutate the production database.

## Checkpoint on 11 December

Both PR #9 CI runs passed at `0a3632a`. Diagnostic attempt `874644d9` reached 122 accounts and passed the quiet 20/100-client checkpoints before an HTTPS bootstrap GET failed with `ECONNRESET`. All 122 accounts and owned fixtures were removed. No socket failure was observed; the original seven-socket trigger is still unresolved. The bootstrap now has one narrowly scoped connection-reset retry and replaces credential-bearing Playwright errors. Rich socket diagnostics and the recent-event buffer passed regression tests. Owner approval is pending for staging-only bypass rotation before another protected diagnostic run. No application deployment, provider configuration, paid upgrade or production change occurred. See [checkpoint evidence](../../operations/socket-investigation-2026-12-11.md).
