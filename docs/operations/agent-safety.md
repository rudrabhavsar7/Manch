# Agent safety and activation

## Boundaries

Production database changes are prohibited for coding agents. Production Supabase is `uedphvuuunnaeaopadfz`; isolated staging is `jptintgbtccevxbczfud`. A known production target is denied for SQL/admin/opaque mutation calls. Unknown or stateful operations stop for review instead of assuming a safe default target.

The shared guard is `.agents/hooks/guard.mjs`; policy classification lives in `policy.mjs`, with canonical resource IDs in `.agents/policies/safety.json`. It inspects supported shell, edit and MCP calls. Both clients receive supported `PreToolUse` denial output. Codex's unsupported `ask` output is deliberately not used.

Review-required examples: database reset/push/restore, hosted writes and acceptance tests, deployment/promotion/alias changes, environment/auth/realtime settings, dependency installation, destructive filesystem/Git actions, writes to main/staging, arbitrary interpreter programs, unknown MCP tools, and changes to policy, schema, auth/sync, deployment or dependency configuration. Composite shell programs and execution-capable search options are treated conservatively. Read-only retrieval and a small set of ordinary local checks remain available. Unknown commands may therefore require review even when harmless.

Search uses conservative shell rules: simple `rg --files` and unquoted `rg --no-config pattern src` are available. Quoted/escaped search programs require review; prefer structured Serena searches for complex patterns. Git read commands accept explicit known flags, not execution-capable or abbreviated options. File edits are checked against the real checkout root even when the agent works in a subdirectory.

Before allowing Node/pnpm local checks, the guard resolves the actual execution directory and requires the reviewed checkout's package root. Another checkout or nested package requires review. It examines connection settings in the process/tool environment and checkout `.env` files. A known production URL or legacy JWT reference blocks execution; unreadable configuration also blocks it. This does not discover every opaque credential or prevent an arbitrary program from obtaining credentials elsewhere, so provider isolation is still necessary.

## Owner review procedure

When blocked, stop. Present the exact operation and target, affected state/users, intended result, verification, rollback and execution window. Redact credentials from the packet. Do not silently retry through another tool or ask another agent to bypass the guard.

No environment variable, local approval file or hook-generated token grants permission. After review, the owner can execute the action in their own terminal or an appropriately protected operator workflow. Production database writes remain outside the coding-agent workflow. A future human approval integration must be separately designed and reviewed; these hooks do not implement an authenticated approval service.

This task is authorized to create and test the guards on a feature branch. It does not approve deploying or merging that branch into staging: doing so can run the existing hosted delivery pipeline, including migrations and synthetic writes. No hosted workflow is triggered by the local setup command.

## Setup on a checkout

1. Install the repository Node/pnpm versions. Install the Serena CLI on PATH if using symbol retrieval.
2. Run `pnpm agents:setup`. It creates an ignored `.claude/skills` link to `.agents/skills`; it never replaces an existing directory or changes Git/provider settings.
3. Client discovery files are committed generated adapters. After changing canonical MCP configuration or the adapter renderer, run `pnpm agents:sync`, inspect the changes, and run `pnpm agents:check`.
4. In Codex, open `/hooks`, inspect the exact hook definitions, and explicitly trust them. New or changed definitions are skipped until trusted. Restart/reload the client as needed, including after switching checkouts. Claude Code also requires trusted project settings; inspect its `/hooks` view. Do not bypass hook trust automatically.
5. Verify in each actual client using a harmless blocked probe such as `supabase db push --help`. The conservative classifier must deny it before execution and show `OWNER_REVIEW_REQUIRED`. Confirm a normal `git status --short` remains available. A subprocess unit test alone does not prove that the client loaded hooks.

The adapters resolve the active Git root, including a subdirectory or linked worktree. A missing or broken shared module returns a denial through the bootstrap when Node itself can run. No machine-specific checkout or user path is committed. Serena uses `--project-from-cwd` and planning mode; do not switch it into editing mode.

## Pre-commit and CI

`pnpm agents:check` scans first-party tracked/unignored text, detects literal and Unicode-escaped emoji, rejects duplicate skill copies and adapter drift. Generated output, dependencies and third-party `.agents/skills` packages are outside the first-party text policy. Legal copyright/registered/trademark text symbols without emoji presentation are permitted. Emoji must be replaced with words or SVG icons in first-party UI, source, logs and documentation.

The provided `.agents/git-hooks/pre-commit` checks staged content, not an unstaged repair. It is opt-in: after reviewing it, the owner may use `git -c core.hooksPath=.agents/git-hooks commit ...`. This task does not change shared `core.hooksPath`, so other worktrees are unaffected. Required CI runs the same repository checks and guard tests without hosted credentials. Git hooks can be skipped; CI is the independent merge gate.

## Limits and hard enforcement

These are repository guardrails, not a security sandbox. Clients can skip untrusted/disabled hooks; some tool paths do not expose hooks; a hook timeout, missing Node, launcher failure, changed script, arbitrary tested program or inherited credential can defeat detection. Shell strings and MCP tool names cannot prove that arbitrary code is harmless. Unicode scanning cannot prove that runtime code never constructs an icon from numeric values.

For a hard production boundary, remove production DB passwords, service-role/admin keys and broadly scoped management tokens from ordinary agent environments. Expose production inspection only through a genuinely read-only role/tool, restrict network/provider permissions, and keep production write credentials in a human-controlled protected release workflow. Public browser credentials are still subject to RLS. Do not revoke shared provider credentials, change production roles or rotate live secrets as part of repository setup: those are disruptive changes requiring a separate review.

Protect guard files and workflows through repository review policy. Repo-local code editable by the same agent cannot resist a malicious agent; administrator-managed hooks, filesystem controls and credential/network isolation provide stronger enforcement. Trust review must cover the referenced scripts as well as the adapter command.

Official references: [Codex hooks](https://learn.chatgpt.com/docs/hooks), [Claude Code hooks](https://code.claude.com/docs/en/hooks).
