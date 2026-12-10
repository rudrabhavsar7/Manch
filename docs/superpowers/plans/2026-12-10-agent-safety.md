# Agent configuration and safety implementation plan

The owner approved consolidation and the safeguard design on 2026-12-10. Production must remain unchanged. Work is isolated on `codex/agent-safety`, based on accepted staging `ba5e528`.

## Scope and decisions

- `.agents/` owns shared skills, MCP configuration, safety policy, hook implementation and tests. Client discovery files remain thin adapters where required.
- Production database operations are denied. Disruptive operations stop for owner review, with no agent-writable approval flag or token. Read-only inspection and ordinary isolated source edits remain available.
- Hooks inspect shell, file edits and MCP arguments. They are defense in depth, not a sandbox: arbitrary programs, inherited credentials, unsupported tools and disabled/untrusted hooks remain limitations. Provider permissions and credential isolation are required for a hard boundary.
- First-party text must contain no emoji. Generated output, dependencies and third-party skill packages are excluded; the policy itself and its tests use escaped code points.
- Retain one Next.js application plus Supabase. Document backend module ownership and conditions for extracting an API or background worker. No runtime or database migration.
- Do not deploy or merge into staging during this task: the new owner rule requires review of disruptive operations. Deliver a tested feature branch and draft PR, if safe to publish without a hosted deployment.

## Tasks

1. Verify duplicate skill files; preserve canonical `.agents` copies, remove exact tracked duplicates only, and provide a local Claude skill-link setup command. Preserve unrelated changes in `D:\Manch`.
2. Write failing tests for production denial, disruptive review, ambiguous target rejection, malformed input, shell/MCP variants, protected policy changes, and no-emoji checks.
3. Implement shared classifier and Codex/Claude adapters. Use supported denial output; never use Codex's unsupported `ask` field. Return a sanitized reason, not raw commands or secrets.
4. Add CI/pre-commit text checks, consolidate MCP source with a reproducible adapter sync/check, and verify adapters cannot drift.
5. Document safety activation, credential limitations, review procedure and architecture. Update AGENTS/CLAUDE instructions with a single source of truth.
6. Run focused tests, typecheck/lint, repository checks and appropriate app verification. Obtain independent review; fix material findings. Keep production and hosted staging unchanged. Record remaining user activation steps honestly.

## Review packet for blocked operations

The agent must present the exact target, operation, expected state change, affected users, verification, rollback and proposed execution window. A blocked operation is not authorization to retry through another shell, MCP tool, script, workflow or account. Production database writes remain denied; approved production maintenance belongs in a separate protected operator workflow.

## Verification record

- Canonical skill files remain byte-for-byte unchanged. Only exact tracked copies under `.agent/skills` and `.claude/skills` were removed; the canonical MCP source gained portable checkout-relative Serena retrieval.
- Guard/repository tests: 38 passing, including native PowerShell adapter execution from a subdirectory, missing-module denial, staged-content checks, production configuration detection, execution-directory isolation and review-driven command/path regressions.
- Existing application tests: 533 passing across 71 files. Typecheck, strict lint and a production build with local placeholder backend configuration pass. No runtime source or migrations changed.
- Workflow syntax validation and the first-party emoji/adapter checks pass. Focused independent review findings were fixed with failing regressions before the fixes.
- Required user activation remains explicit: review/trust the hook definitions and referenced scripts in the actual client, then verify a harmless blocked probe. Pre-commit installation and provider credential/permission isolation are separate owner-controlled actions. No automatic trust bypass or global Git setting was applied.
- No hosted operations, database resets, deployments or staging/main merges were performed. The work remains reviewable on the feature branch.
