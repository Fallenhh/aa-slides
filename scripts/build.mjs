import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const distDir = path.join(root, "dist");

await fs.mkdir(distDir, { recursive: true });

// 1. Build MCP Server bundle (Node ESM, externalizing node_modules)
await esbuild.build({
  entryPoints: [path.join(root, "src/server.ts")],
  outfile: path.join(distDir, "server.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  packages: "external",
  sourcemap: false,
});

// 2. Extract shared SLIDE_CANVAS_CSS from renderer.ts
const cssExtract = await esbuild.build({
  entryPoints: [path.join(root, "src/renderer.ts")],
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
  target: "node20",
});
const rendererModUrl = `data:text/javascript;base64,${Buffer.from(
  cssExtract.outputFiles[0].text,
).toString("base64")}`;
const { SLIDE_CANVAS_CSS } = await import(rendererModUrl);

// 3. Bundle MCP App client JS into one self-contained IIFE (strict CSP safe)
const appBuild = await esbuild.build({
  entryPoints: [path.join(root, "src/app.ts")],
  bundle: true,
  write: false,
  platform: "browser",
  format: "iife",
  target: "es2022",
  minify: true,
  define: {
    "process.env.NODE_ENV": '"production"',
  },
});
const appJs = appBuild.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");

// 4. Assemble single-file dist/viewer.html (no runtime theme switcher; read-only locked philosophy badge)
const viewerHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Slides</title>
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: var(--color-background-primary, #f7f7f5);
      color: var(--color-text-primary, #1f1f1f);
      font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif);
      font-size: 13px;
      line-height: 1.4;
      -webkit-font-smoothing: antialiased;
    }

    .app-shell {
      display: flex;
      flex-direction: column;
      width: 100%;
      background: var(--color-background-primary, #f7f7f5);
      color: var(--color-text-primary, #1f1f1f);
    }
    .app-shell.is-full-viewport {
      height: 100vh;
      overflow: hidden;
    }

    .topbar {
      height: 44px;
      padding: 0 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      background: var(--color-background-secondary, #efeee9);
      border-bottom: 1px solid var(--color-border-primary, rgba(0, 0, 0, 0.1));
      flex-shrink: 0;
    }

    .topbar-left {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      flex: 1;
    }

    .deck-title {
      font-weight: 600;
      font-size: 13px;
      color: var(--color-text-primary, #1f1f1f);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .deck-select {
      max-width: 240px;
      padding: 4px 8px;
      border-radius: 6px;
      border: 1px solid var(--color-border-primary, rgba(0, 0, 0, 0.15));
      background: var(--color-background-primary, #ffffff);
      color: var(--color-text-primary, #1f1f1f);
      font: inherit;
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
    }

    .philosophy-badge {
      font-size: 11px;
      font-weight: 500;
      padding: 2px 8px;
      border-radius: 99px;
      background: var(--color-background-tertiary, rgba(0, 0, 0, 0.08));
      color: var(--color-text-secondary, #555);
      white-space: nowrap;
      flex-shrink: 0;
      user-select: none;
    }
    .philosophy-badge[hidden] { display: none; }

    .topbar-right {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }

    .ctrl-btn {
      appearance: none;
      background: var(--color-background-primary, #ffffff);
      color: var(--color-text-primary, #1f1f1f);
      border: 1px solid var(--color-border-primary, rgba(0, 0, 0, 0.15));
      border-radius: 6px;
      padding: 4px 8px;
      font: inherit;
      font-size: 11.5px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
    }
    .ctrl-btn[hidden] { display: none; }
    .ctrl-btn--icon {
      padding: 4px 7px;
      font-size: 12.5px;
      line-height: 1.1;
    }
    .ctrl-btn:hover:not(:disabled) {
      background: var(--color-background-tertiary, rgba(0, 0, 0, 0.07));
    }
    .ctrl-btn[aria-pressed="true"] {
      background: var(--color-background-tertiary, rgba(0, 0, 0, 0.12));
      font-weight: 600;
    }
    .ctrl-btn:disabled {
      opacity: 0.42;
      cursor: default;
    }
    .ctrl-btn--primary {
      border-color: var(--color-border-info, rgba(1, 85, 191, 0.35));
      color: var(--color-text-info, #0155bf);
    }
    .ctrl-btn--edit[aria-pressed="true"] {
      border-color: var(--color-border-info, rgba(1, 85, 191, 0.45));
      background: rgba(1, 85, 191, 0.12);
      color: var(--color-text-info, #0155bf);
    }
    .ctrl-btn--attached {
      border-color: var(--color-border-success, rgba(61, 107, 91, 0.45));
      background: rgba(45, 106, 79, 0.12);
      color: var(--color-text-success, #2d6a4f);
    }
    .ctrl-btn--link {
      border-color: var(--color-border-success, rgba(61, 107, 91, 0.35));
      color: var(--color-text-success, #2d6a4f);
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11.5px;
    }

    .export-dropdown {
      position: relative;
      display: inline-flex;
    }
    .export-dropdown[hidden] { display: none; }
    .export-menu {
      position: absolute;
      top: calc(100% + 5px);
      right: 0;
      min-width: 156px;
      padding: 4px;
      border-radius: 8px;
      border: 1px solid var(--color-border-primary, rgba(0, 0, 0, 0.16));
      background: var(--color-background-primary, #ffffff);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
      display: flex;
      flex-direction: column;
      gap: 2px;
      z-index: 40;
    }
    .export-menu[hidden] { display: none; }
    .menu-item {
      appearance: none;
      width: 100%;
      text-align: left;
      background: transparent;
      color: var(--color-text-primary, #1f1f1f);
      border: 0;
      border-radius: 5px;
      padding: 6px 10px;
      font: inherit;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
    }
    .menu-item:hover:not(:disabled) {
      background: var(--color-background-tertiary, rgba(0, 0, 0, 0.08));
    }
    .menu-item:disabled {
      opacity: 0.42;
      cursor: default;
    }

    .stage-wrap {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 12px 14px;
      min-height: 240px;
      overflow: hidden;
    }
    .app-shell.is-full-viewport .stage-wrap {
      flex: 1;
      min-height: 0;
    }

    .stage-box {
      position: relative;
      border-radius: 8px;
      overflow: hidden;
      box-shadow: 0 8px 28px rgba(0, 0, 0, 0.18), 0 0 0 1px var(--color-border-primary, rgba(0, 0, 0, 0.14));
      flex-shrink: 0;
    }
    .stage-box[hidden] { display: none; }
    .stage-scaler { transform-origin: top left; }

    .empty-state {
      max-width: 460px;
      padding: 32px 24px;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
    }
    .empty-state[hidden] { display: none; }
    .empty-title {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
      color: var(--color-text-primary, #1f1f1f);
    }
    .empty-desc {
      margin: 0;
      font-size: 13px;
      line-height: 1.5;
      color: var(--color-text-secondary, #666);
    }

    .grid-view {
      width: 100%;
      max-height: 520px;
      overflow: auto;
      padding: 4px;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
      gap: 12px;
      align-content: start;
    }
    .app-shell.is-full-viewport .grid-view {
      position: absolute;
      inset: 0;
      max-height: none;
      padding: 14px;
    }
    .grid-view[hidden] { display: none; }

    .thumb-card {
      border: 2px solid var(--color-border-primary, rgba(0, 0, 0, 0.12));
      border-radius: 7px;
      padding: 5px;
      background: var(--color-background-secondary, #efeee9);
      color: var(--color-text-primary, #1f1f1f);
      cursor: pointer;
      text-align: left;
      display: flex;
      flex-direction: column;
      gap: 5px;
      transition: opacity 120ms ease, border-color 120ms ease, transform 120ms ease;
    }
    .thumb-card.active {
      border-color: var(--color-ring-info, #0155bf);
    }
    .thumb-card.is-dragging {
      opacity: 0.45;
    }
    .thumb-card.is-drag-over {
      border-color: var(--color-ring-info, #0155bf);
      border-style: dashed;
      transform: translateY(-2px);
    }
    .thumb-frame {
      position: relative;
      width: 100%;
      aspect-ratio: 16 / 9;
      overflow: hidden;
      border-radius: 4px;
      pointer-events: none;
    }
    .thumb-scaler {
      position: absolute;
      top: 0;
      left: 0;
      transform-origin: top left;
    }
    .thumb-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      min-width: 0;
    }
    .thumb-meta {
      display: flex;
      gap: 4px;
      font-size: 11px;
      color: var(--color-text-secondary, #555);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
      flex: 1;
    }
    .thumb-num {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      opacity: 0.75;
      flex-shrink: 0;
    }
    .thumb-title {
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .thumb-actions {
      display: flex;
      align-items: center;
      gap: 2px;
      flex-shrink: 0;
    }
    .thumb-act {
      appearance: none;
      border: 1px solid var(--color-border-primary, rgba(0, 0, 0, 0.14));
      background: var(--color-background-primary, #ffffff);
      color: var(--color-text-secondary, #444);
      border-radius: 4px;
      padding: 1px 4px;
      font-size: 10.5px;
      line-height: 1.25;
      cursor: pointer;
    }
    .thumb-act:hover:not(:disabled) {
      background: var(--color-background-tertiary, rgba(0, 0, 0, 0.1));
      color: var(--color-text-primary, #111);
    }
    .thumb-act--danger:hover:not(:disabled) {
      border-color: rgba(193, 18, 31, 0.35);
      color: var(--color-text-danger, #c1121f);
    }
    .thumb-act:disabled {
      opacity: 0.32;
      cursor: default;
    }

    .notes-bar {
      padding: 8px 14px;
      background: var(--color-background-secondary, #efeee9);
      border-top: 1px solid var(--color-border-primary, rgba(0, 0, 0, 0.1));
      font-size: 12.5px;
      line-height: 1.5;
      color: var(--color-text-secondary, #555);
      max-height: 104px;
      overflow: auto;
      flex-shrink: 0;
    }
    .notes-bar[hidden] { display: none; }
    .notes-view[hidden] { display: none; }
    .notes-editor {
      width: 100%;
      min-height: 52px;
      max-height: 82px;
      resize: vertical;
      border: 1px solid var(--color-border-primary, rgba(0, 0, 0, 0.16));
      border-radius: 6px;
      padding: 6px 9px;
      background: var(--color-background-primary, #ffffff);
      color: var(--color-text-primary, #1f1f1f);
      font: inherit;
      font-size: 12.5px;
      line-height: 1.45;
    }
    .notes-editor:focus {
      outline: 2px solid var(--color-ring-info, #0155bf);
      outline-offset: -1px;
    }
    .notes-editor[hidden] { display: none; }

    .bottombar {
      height: 44px;
      padding: 0 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      background: var(--color-background-secondary, #efeee9);
      border-top: 1px solid var(--color-border-primary, rgba(0, 0, 0, 0.1));
      flex-shrink: 0;
    }

    .nav-group {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }

    .counter {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      min-width: 48px;
      text-align: center;
      color: var(--color-text-secondary, #555);
    }

    .progress-track {
      flex: 1;
      max-width: 240px;
      height: 4px;
      background: var(--color-border-primary, rgba(0, 0, 0, 0.14));
      border-radius: 99px;
      overflow: hidden;
    }
    .progress-fill {
      height: 100%;
      width: 0%;
      background: var(--color-ring-info, #0155bf);
    }

    .status-text {
      font-size: 11.5px;
      color: var(--color-text-secondary, #666);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 260px;
      text-align: right;
    }
    .status-text[data-kind="ok"] { color: var(--color-text-success, #2d6a4f); }
    .status-text[data-kind="err"] { color: var(--color-text-danger, #c1121f); }

    @media (max-width: 680px) {
      .philosophy-badge { display: none; }
    }
    @media (max-width: 560px) {
      .progress-track { display: none; }
      .status-text { max-width: 140px; }
    }

    ${SLIDE_CANVAS_CSS}
  </style>
</head>
<body>
  <div class="app-shell" id="app-shell">
    <header class="topbar">
      <div class="topbar-left">
        <select class="deck-select" id="deck-select" aria-label="Select slide deck" hidden></select>
        <span class="deck-title" id="deck-title">Slides</span>
        <span class="philosophy-badge" id="philosophy-badge" hidden></span>
      </div>
      <div class="topbar-right">
        <button class="ctrl-btn ctrl-btn--icon" id="btn-undo" type="button" title="Undo (Cmd/Ctrl+Z)" hidden>↶</button>
        <button class="ctrl-btn ctrl-btn--icon" id="btn-redo" type="button" title="Redo (Cmd/Ctrl+Shift+Z)" hidden>↷</button>
        <button class="ctrl-btn ctrl-btn--edit" id="btn-edit" type="button" aria-pressed="false" hidden>Edit</button>
        <button class="ctrl-btn" id="btn-ask-ai" type="button" aria-pressed="false" hidden>Ask AI</button>
        <button class="ctrl-btn" id="btn-grid" type="button" aria-pressed="false">Grid</button>
        <button class="ctrl-btn" id="btn-notes" type="button" aria-pressed="false" hidden>Notes</button>
        <div class="export-dropdown" id="export-dropdown" hidden>
          <button class="ctrl-btn" id="btn-export-toggle" type="button" aria-haspopup="menu" aria-expanded="false">Export ▾</button>
          <div class="export-menu" id="export-menu" role="menu" hidden></div>
        </div>
        <button class="ctrl-btn ctrl-btn--primary" id="btn-publish-remote" type="button" hidden>Publish</button>
        <button class="ctrl-btn ctrl-btn--link" id="btn-open-link" type="button" hidden></button>
      </div>
    </header>

    <main class="stage-wrap" id="stage-wrap">
      <div class="stage-box" id="stage-box" hidden>
        <div class="stage-scaler" id="stage-scaler">
          <div class="sl-canvas" id="slide-canvas" data-philosophy="claude-editorial"></div>
        </div>
      </div>

      <div class="empty-state" id="empty-state">
        <h2 class="empty-title" id="empty-title">Loading slide deck…</h2>
        <p class="empty-desc" id="empty-desc"></p>
        <button class="ctrl-btn ctrl-btn--primary" id="btn-sample" type="button" hidden>Create sample deck</button>
      </div>

      <div class="grid-view" id="grid-view" hidden></div>
    </main>

    <aside class="notes-bar" id="notes-bar" hidden>
      <div class="notes-view" id="notes-view"></div>
      <textarea class="notes-editor" id="notes-editor" rows="2" placeholder="Add speaker notes for this slide…" hidden></textarea>
    </aside>

    <footer class="bottombar">
      <div class="nav-group">
        <button class="ctrl-btn" id="btn-prev" type="button">← Prev</button>
        <span class="counter" id="counter">0 / 0</span>
        <button class="ctrl-btn" id="btn-next" type="button">Next →</button>
      </div>
      <div class="progress-track" aria-hidden="true">
        <div class="progress-fill" id="progress-fill"></div>
      </div>
      <div class="status-text" id="status-text" data-kind="muted"></div>
    </footer>
  </div>

  <script>${appJs}</script>
</body>
</html>
`;

await fs.writeFile(path.join(distDir, "viewer.html"), viewerHtml, "utf-8");

const serverStat = await fs.stat(path.join(distDir, "server.mjs"));
const viewerStat = await fs.stat(path.join(distDir, "viewer.html"));
console.log(
  `Built aa-slides v0.5.0: server.mjs (${(serverStat.size / 1024).toFixed(1)} KB), viewer.html (${(viewerStat.size / 1024).toFixed(1)} KB)`,
);
