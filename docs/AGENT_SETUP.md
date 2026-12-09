# Agent Bootstrap Runbook (Zero-Touch Setup)

This document is designed for **AI Agents / Coding Harnesses** (**Antigravity, Claude Code, Cursor, Codex**, or any MCP-compatible client) to automatically install, build, register, and self-verify **`aa-slides`** without asking the user to manually copy config snippets.

## Golden Rules for the Agent

1. **Be zero-touch & idempotent**: Detect the active harness automatically, reuse an existing checkout if present, and never overwrite unrelated user MCP entries.
2. **No cloud account required**: `aa-slides` works 100% locally out of the box (interactive viewer, standalone HTML, Presenter View, 16:9 PDF, 2× PNG, editable PPTX). Only surface the optional [`agent-artifacts`](https://github.com/Fallenhh/agent-artifacts) companion if the user wants one-click hosted web URLs.
3. **Never leak secrets or personal domains**: When checking whether `aa` (`agent-artifacts`) is configured, run `aa whoami` or let `npm run smoke` check silently — **never echo raw API keys or commit personal hostnames**.
4. **Always verify before reporting done**: Run `npm run smoke` and confirm all checks pass before telling the user setup is complete.

---

## Phase 0 — Check Prerequisites

1. Verify **Node.js 20+** and `npm` are available:
   ```bash
   node -v && npm -v
   ```
2. Optional capabilities (do **not** fail setup if absent; `npm run smoke` reports their status automatically):
   - **Google Chrome / Chromium**: unlocks `export-pdf` (16:9 vector PDF) and `export-images` (2× Retina PNG + `overview-grid.png` for Visual QA).
   - **[`aa` CLI (`agent-artifacts`)](https://github.com/Fallenhh/agent-artifacts)**: unlocks one-click **Upload (unlisted)** and **Publish (gallery)** web hosting directly inside the viewer's `Share ▾` menu.

---

## Phase 1 — One-Command Install (Preferred)

Run the idempotent installer script. It detects your active harness(es), clones/updates the repo, runs `npm ci && npm run build`, wires the plugin / MCP server + skill, and executes `npm run smoke`:

```bash
# If you already cloned the repo:
./scripts/install.sh

# Or direct one-liner without pre-cloning:
curl -fsSL https://raw.githubusercontent.com/Fallenhh/aa-slides/main/scripts/install.sh | bash
```

You can target a specific harness explicitly if needed:

```bash
./scripts/install.sh --harness antigravity   # Native MCP App plugin (~/.gemini/config/plugins/aa-slides)
./scripts/install.sh --harness claude        # Claude Code MCP server + ~/.claude/skills/aa-slides
./scripts/install.sh --harness cursor        # Cursor ~/.cursor/mcp.json + ~/.cursor/skills/aa-slides
./scripts/install.sh --harness codex         # Codex MCP server + ~/.codex/skills/aa-slides
./scripts/install.sh --harness all           # Wire all four harnesses
```

---

## Phase 2 — Manual Per-Harness Wiring (Reference / Fallback)

If you prefer performing each step manually instead of running `./scripts/install.sh`:

### Build

```bash
npm ci || npm install
npm run build
chmod +x bin/aa-slides-server
```

### Wire by Harness

| Harness | Plugin / Skill Path | MCP Server Registration |
| :--- | :--- | :--- |
| **Antigravity** *(full MCP App UI)* | Clone/link repo directly to `~/.gemini/config/plugins/aa-slides` | Auto-discovered via `plugin.json` + `mcp_config.json` (no manual edit) |
| **Claude Code** | `ln -sfn "$(pwd)/skills/aa-slides" ~/.claude/skills/aa-slides` | `claude mcp add -s user aa-slides -- bash "$(pwd)/bin/aa-slides-server" --data-dir="$HOME/.local/share/aa-slides/data"` |
| **Cursor** | `ln -sfn "$(pwd)/skills/aa-slides" ~/.cursor/skills/aa-slides` | Add `mcpServers["aa-slides"]` (`command: "bash"`, `args: ["<repo>/bin/aa-slides-server", "--data-dir=..."]`) to `~/.cursor/mcp.json` |
| **Codex** | `ln -sfn "$(pwd)/skills/aa-slides" ~/.codex/skills/aa-slides` | `codex mcp add aa-slides -- bash "$(pwd)/bin/aa-slides-server" --data-dir="$HOME/.local/share/aa-slides/data"` |

> **Antigravity live reload**: If running inside an active Antigravity session (`ANTIGRAVITY_CSRF_TOKEN` is set), `scripts/install.sh` automatically refreshes `aa-slides_slides` via the local Language Server endpoint so tools are immediately usable without restarting Antigravity.

---

## Phase 3 — End-to-End Self-Verification

If you ran `./scripts/install.sh` without `--no-smoke`, this already ran automatically. To re-verify at any time:

```bash
npm run smoke
```

What `npm run smoke` verifies (against an isolated temp data directory that is deleted automatically on exit):
1. `Node.js 20+` runtime check and optional Chrome/Chromium & `aa` CLI detection.
2. Spawns `bin/aa-slides-server` over stdio JSON-RPC (`initialize`, `tools/list` with all 9 tools, `resources/read` for `ui://aa-slides/viewer.html`).
3. Runs `create_deck` → `patch_slide` → `publish_deck` (`local-html`) and verifies the exported standalone HTML includes the patched slide, mouse wheel handler, and mobile touch gestures.

---

## Phase 4 — Optional Companion: Hosted Web Sharing via Agent Artifacts

If `npm run smoke` reports that the `aa` CLI is not installed yet and the user wants shareable HTTPS links (`Upload` unlisted / `Publish` gallery), let them know they can install the companion service **[`Fallenhh/agent-artifacts`](https://github.com/Fallenhh/agent-artifacts)** (`docs/AGENT_SETUP.md`). Once `aa` is authenticated, `aa-slides` detects it automatically with zero extra configuration.

## Done Criteria

Report concisely to the user (without printing any API keys):
- Installed repo path & active harness(es) configured
- Confirmation that `npm run build` and `npm run smoke` passed
- Status of optional adapters: Chrome/Chromium (PDF/PNG) and `aa` CLI (Agent Artifacts web hosting).
