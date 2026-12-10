# Repository Instructions & Agent Skills

## Mandatory safety boundaries

- Never mutate the production database (`uedphvuuunnaeaopadfz`). Do not run production SQL, migrations, resets, restores, data writes or administrative changes. Production maintenance belongs to a separate protected human-operated workflow.
- Stop before any potentially disruptive operation: hosted writes, deployments, environment/auth/realtime changes, destructive Git/filesystem operations, disposable DB resets, or changes to safety policy. Present the exact target, operation, impact, verification and rollback to the owner first. Earlier approval of a different operation is not approval of this one.
- Never evade a block through another tool, script, alias, account, workflow, encoded command or agent. There is no environment-variable approval bypass. A reviewed action is executed by the owner or a separately protected operator workflow.
- Do not put emoji in first-party UI, code, logs, comments or documentation. Use words or SVG icons. Do not modify vendored third-party skills to enforce product copy rules.
- Normal isolated edits and unit tests are allowed. Sensitive policy/schema/auth/sync/deployment edits require owner review; use a feature branch, never edit main directly.
- Shared skills, hook implementation, MCP source and safety policy live in `.agents/`. Client-specific discovery files are generated adapters. Run `pnpm agents:check` and `pnpm test:agents` before completion.
- Read [architecture](docs/architecture.md) for the current code map and [agent safety](docs/operations/agent-safety.md) for activation, limitations and the review procedure. Repository instructions and hooks do not replace credential isolation or provider permissions.

This repository is configured with project-scoped skills, rules, and MCP servers. Any coding agent working here must adhere to the following directives:

## 1. Communication Mode: Caveman Ultra
- **Default Mode:** Ultra-compressed communication (`/caveman ultra`).
- **Style:** Bare fragments. Strip conjunctions when cause-then-effect is clear. One word when one word is enough. State each fact once.
- **Drop:** Articles (a/an/the), filler (just/really/basically/actually/simply), pleasantries (sure/certainly/of course/happy to), hedging.
- **Acronyms:** Standard acronyms only (DB, API, HTTP). Do not invent novel abbreviations.
- **Code & Tech Terms:** Keep code blocks, command-line instructions, function names, and error strings verbatim and unaltered.
- **Auto-Clarity Override:** Drop caveman style and revert to normal prose for:
  - Security warnings
  - Irreversible/destructive action confirmations
  - Multi-step sequences where fragment order risks ambiguity
  - When the user asks for clarification

## 2. Superpowers Engineering Skills
All coding workflows should leverage the installed Superpowers skills located in `.agents/skills/`:
- **`brainstorming`**: Explore user intent, requirements, and architectural design before implementing creative/new features.
- **`writing-plans`**: Formulate clear, step-by-step implementation plans before touching code.
- **`executing-plans`**: Execute implementation plans methodically with checkpoint reviews.
- **`systematic-debugging`**: Diagnose bugs and verify root causes before attempting patches.
- **`test-driven-development`**: Follow strict RED-GREEN-REFACTOR cycles.
- **`verification-before-completion`**: Execute verification commands and provide output proof before claiming tasks are done.
- **`requesting-code-review` / `receiving-code-review`**: Conduct rigorous code reviews.
- **`subagent-driven-development` & `dispatching-parallel-agents`**: Orchestrate independent subagent workflows.

## 3. Frontend Design Skill
When building or modifying web user interfaces:
- Refer to `.agents/skills/frontend-design/SKILL.md`.
- Ensure intentional, distinctive visual design (avoid generic, cookie-cutter templates).
- Establish design direction (typography, palette, spacing) before implementation.

## 4. Playwright MCP Server
Headless browser automation and verification is available via Playwright MCP.
- **Config locations:**
  - `.agents/mcp_config.json` is canonical; `pnpm agents:sync` generates client discovery files.
  - `mcp_config.json` (compatible clients)
  - `.mcp.json` (Claude Code / universal MCP clients)
  - `.cursor/mcp.json` (Cursor)
  - `.vscode/mcp.json` (VS Code / Cline / Roo Code)
- **Command:** `npx -y @playwright/mcp@latest --headless`
- Use Playwright MCP tools for inspecting pages, taking accessibility snapshots, and verifying UI functionality.

## 5. Local code index and checkout orientation

- Prefer Serena symbol overviews, `find_symbol` and references before whole-file reads. Use targeted searches for SQL, configuration and dynamic queries.
- Serena must activate the current checkout, not a hardcoded `D:\Manch`. Generated MCP adapters use `--project-from-cwd` and planning mode for retrieval. Install the Serena CLI on PATH before enabling it.
- Check the branch and worktree before relying on memories. A memory from main can describe older code than staging or a feature branch; `docs/architecture.md` in the active checkout is the maintained map.
- Agent-generated index caches belong in ignored `.serena/`. Refresh after large source changes. Use normal editing tools for source changes.
