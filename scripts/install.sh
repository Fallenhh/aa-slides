#!/usr/bin/env bash
set -euo pipefail

# One-command, idempotent installer for aa-slides across AI agent harnesses:
# Antigravity (native MCP App plugin), Claude Code, Cursor, and Codex.
#
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/Fallenhh/aa-slides/main/scripts/install.sh | bash
#   ./scripts/install.sh [--harness auto|antigravity|claude|cursor|codex|all] [--dir <path>] [--no-smoke]

REPO_URL="${AA_SLIDES_REPO_URL:-https://github.com/Fallenhh/aa-slides.git}"
HARNESS="auto"
CUSTOM_DIR=""
RUN_SMOKE=1

while [[ $# -gt 0 ]]; do
  case "$1" in
    --harness)
      HARNESS="${2:-auto}"
      shift 2
      ;;
    --harness=*)
      HARNESS="${1#*=}"
      shift
      ;;
    --dir)
      CUSTOM_DIR="${2:-}"
      shift 2
      ;;
    --dir=*)
      CUSTOM_DIR="${1#*=}"
      shift
      ;;
    --no-smoke)
      RUN_SMOKE=0
      shift
      ;;
    -h|--help)
      sed -n '3,10p' "$0"
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:${PATH:-/usr/bin:/bin}"

log()  { printf '[aa-slides] %s\n' "$*"; }
warn() { printf '[aa-slides] WARN: %s\n' "$*" >&2; }
die()  { printf '[aa-slides] ERROR: %s\n' "$*" >&2; exit 1; }

# 1. Verify Node.js 20+
command -v node >/dev/null 2>&1 || die "Node.js 20+ is required. Install Node.js first and re-run."
command -v npm  >/dev/null 2>&1 || die "npm is required. Install Node.js 20+ first and re-run."
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [[ "$NODE_MAJOR" -lt 20 ]]; then
  die "Node.js 20+ is required (found v$(node -p 'process.versions.node'))."
fi

# 2. Detect target harnesses when --harness=auto
TARGETS=()
if [[ "$HARNESS" == "all" ]]; then
  TARGETS=(antigravity claude cursor codex)
elif [[ "$HARNESS" == "auto" ]]; then
  if [[ -d "$HOME/.gemini" || -n "${ANTIGRAVITY_CSRF_TOKEN:-}" ]]; then TARGETS+=(antigravity); fi
  if [[ -d "$HOME/.claude" ]]; then TARGETS+=(claude); fi
  if [[ -d "$HOME/.cursor" ]]; then TARGETS+=(cursor); fi
  if [[ -d "$HOME/.codex"  ]]; then TARGETS+=(codex); fi
  if [[ ${#TARGETS[@]} -eq 0 ]]; then
    # Default to Antigravity plugin path when no harness directory exists yet
    TARGETS=(antigravity)
  fi
else
  case "$HARNESS" in
    antigravity|claude|cursor|codex) TARGETS=("$HARNESS") ;;
    *) die "Unsupported harness '$HARNESS'. Use auto, antigravity, claude, cursor, codex, or all." ;;
  esac
fi

has_target() {
  local needle="$1"
  for item in "${TARGETS[@]}"; do
    [[ "$item" == "$needle" ]] && return 0
  done
  return 1
}

# 3. Determine installation directory
SCRIPT_ROOT=""
if [[ -n "${BASH_SOURCE[0]:-}" && -f "${BASH_SOURCE[0]}" ]]; then
  CANDIDATE_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
  if [[ -f "$CANDIDATE_ROOT/plugin.json" && -f "$CANDIDATE_ROOT/scripts/build.mjs" ]]; then
    SCRIPT_ROOT="$CANDIDATE_ROOT"
  fi
fi

if [[ -n "$CUSTOM_DIR" ]]; then
  INSTALL_DIR="$CUSTOM_DIR"
elif has_target antigravity; then
  INSTALL_DIR="$HOME/.gemini/config/plugins/aa-slides"
elif [[ -n "$SCRIPT_ROOT" ]]; then
  INSTALL_DIR="$SCRIPT_ROOT"
else
  INSTALL_DIR="$HOME/.local/share/aa-slides"
fi

# 4. Clone or update repository (idempotent; preserves local changes if already checked out)
mkdir -p "$(dirname "$INSTALL_DIR")"
if [[ -n "$SCRIPT_ROOT" && "$SCRIPT_ROOT" == "$INSTALL_DIR" ]]; then
  log "Using existing checkout at $INSTALL_DIR"
elif [[ -d "$INSTALL_DIR/.git" ]]; then
  log "Existing repo found at $INSTALL_DIR"
  if git -C "$INSTALL_DIR" diff --quiet && git -C "$INSTALL_DIR" diff --cached --quiet; then
    log "Pulling latest changes..."
    git -C "$INSTALL_DIR" pull --ff-only origin main || warn "Could not fast-forward $INSTALL_DIR; continuing with local copy."
  else
    warn "Local modifications detected in $INSTALL_DIR; skipping git pull."
  fi
elif [[ -d "$INSTALL_DIR" && -f "$INSTALL_DIR/plugin.json" ]]; then
  log "Using existing directory at $INSTALL_DIR"
elif [[ -n "$SCRIPT_ROOT" ]]; then
  log "Linking $INSTALL_DIR -> $SCRIPT_ROOT"
  ln -sfn "$SCRIPT_ROOT" "$INSTALL_DIR"
else
  command -v git >/dev/null 2>&1 || die "git is required to clone $REPO_URL."
  log "Cloning $REPO_URL -> $INSTALL_DIR"
  git clone --depth 1 "$REPO_URL" "$INSTALL_DIR"
fi

# 5. Install dependencies & build dist/server.mjs + dist/viewer.html
log "Installing dependencies and building aa-slides..."
cd "$INSTALL_DIR"
if [[ -f package-lock.json ]]; then
  npm ci --no-audit --no-fund >/dev/null 2>&1 || npm install --no-audit --no-fund
else
  npm install --no-audit --no-fund
fi
npm run build
chmod +x "$INSTALL_DIR/bin/aa-slides-server"

SERVER_BIN="$INSTALL_DIR/bin/aa-slides-server"
SKILL_SRC="$INSTALL_DIR/skills/aa-slides"
SHARED_DATA_DIR="$HOME/.local/share/aa-slides/data"

install_skill() {
  local target_dir="$1"
  mkdir -p "$(dirname "$target_dir")"
  ln -sfn "$SKILL_SRC" "$target_dir"
  log "Linked skill -> $target_dir"
}

merge_json_mcp() {
  local json_file="$1"
  local server_bin="$2"
  local data_dir="$3"
  node -e '
    const fs = require("node:fs");
    const path = require("node:path");
    const [filePath, serverBin, dataDir] = process.argv.slice(1);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    let obj = {};
    if (fs.existsSync(filePath)) {
      try {
        obj = JSON.parse(fs.readFileSync(filePath, "utf8"));
      } catch {
        fs.copyFileSync(filePath, `${filePath}.bak`);
        obj = {};
      }
    }
    if (!obj || typeof obj !== "object") obj = {};
    if (!obj.mcpServers || typeof obj.mcpServers !== "object") obj.mcpServers = {};
    obj.mcpServers["aa-slides"] = {
      command: "bash",
      args: [serverBin, `--data-dir=${dataDir}`],
    };
    fs.writeFileSync(filePath, `${JSON.stringify(obj, null, 2)}\n`, "utf8");
  ' "$json_file" "$server_bin" "$data_dir"
  log "Registered MCP server in $json_file"
}

# 6. Wire each detected/selected harness
for target in "${TARGETS[@]}"; do
  case "$target" in
    antigravity)
      AGY_PLUGIN_DIR="$HOME/.gemini/config/plugins/aa-slides"
      if [[ "$INSTALL_DIR" != "$AGY_PLUGIN_DIR" ]]; then
        mkdir -p "$(dirname "$AGY_PLUGIN_DIR")"
        ln -sfn "$INSTALL_DIR" "$AGY_PLUGIN_DIR"
      fi
      log "Antigravity plugin ready at $AGY_PLUGIN_DIR (auto-discovered via plugin.json)"
      if [[ -n "${ANTIGRAVITY_CSRF_TOKEN:-}" ]]; then
        curl -sS -X POST "http://${ANTIGRAVITY_LS_ADDRESS:-localhost:5387}/exa.language_server_pb.LanguageServerService/RefreshMcpServers" \
          -H "Content-Type: application/json" \
          -H "x-codeium-csrf-token: ${ANTIGRAVITY_CSRF_TOKEN}" \
          -d '{"serverName": "aa-slides_slides"}' >/dev/null 2>&1 && \
          log "Refreshed live Antigravity MCP server (aa-slides_slides)" || true
      fi
      ;;
    claude)
      install_skill "$HOME/.claude/skills/aa-slides"
      if command -v claude >/dev/null 2>&1; then
        claude mcp remove -s user aa-slides >/dev/null 2>&1 || true
        claude mcp add -s user aa-slides -- bash "$SERVER_BIN" "--data-dir=$SHARED_DATA_DIR" >/dev/null 2>&1 && \
          log "Registered MCP server in Claude Code via \`claude mcp add\`" || \
          warn "Run manually: claude mcp add -s user aa-slides -- bash $SERVER_BIN --data-dir=$SHARED_DATA_DIR"
      else
        log "Claude Code CLI not on PATH; add this MCP server to ~/.claude.json:"
        printf '  "aa-slides": { "command": "bash", "args": ["%s", "--data-dir=%s"] }\n' "$SERVER_BIN" "$SHARED_DATA_DIR"
      fi
      ;;
    cursor)
      install_skill "$HOME/.cursor/skills/aa-slides"
      merge_json_mcp "$HOME/.cursor/mcp.json" "$SERVER_BIN" "$SHARED_DATA_DIR"
      ;;
    codex)
      install_skill "$HOME/.codex/skills/aa-slides"
      if command -v codex >/dev/null 2>&1; then
        codex mcp remove aa-slides >/dev/null 2>&1 || true
        codex mcp add aa-slides -- bash "$SERVER_BIN" "--data-dir=$SHARED_DATA_DIR" >/dev/null 2>&1 && \
          log "Registered MCP server in Codex via \`codex mcp add\`" || \
          warn "Run manually: codex mcp add aa-slides -- bash $SERVER_BIN --data-dir=$SHARED_DATA_DIR"
      else
        log "Codex CLI not on PATH; add [mcp_servers.aa-slides] in ~/.codex/config.toml:"
        printf '  command = "bash"\n  args = ["%s", "--data-dir=%s"]\n' "$SERVER_BIN" "$SHARED_DATA_DIR"
      fi
      ;;
  esac
done

# 7. Run end-to-end smoke test
if [[ "$RUN_SMOKE" -eq 1 ]]; then
  log "Running end-to-end smoke verification..."
  npm run smoke
fi

log "Done! Installed aa-slides for: ${TARGETS[*]}"
