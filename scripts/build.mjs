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

// 4. Assemble single-file dist/viewer.html
const viewerHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Slides</title>
  <style>
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    html, body {
      margin: 0;
      padding: 0;
      background: var(--color-background-primary, #f7f7f5);
      color: var(--color-text-primary, #1f1f1f);
      font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif);
      font-size: 12.5px;
      line-height: 1.4;
      -webkit-font-smoothing: antialiased;
    }

    .app-shell {
      display: flex;
      flex-direction: column;
      width: 100%;
      background: var(--color-background-primary, #f7f7f5);
      color: var(--color-text-primary, #1f1f1f);
      outline: none;
    }
    .app-shell.is-full-viewport {
      height: 100vh;
      overflow: hidden;
    }

    /* ---- Top Bar ---- */
    .topbar {
      height: 40px;
      padding: 0 10px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      background: var(--color-background-secondary, #efeee9);
      border-bottom: 1px solid var(--color-border-primary, rgba(128, 128, 128, 0.22));
      flex-shrink: 0;
    }

    .topbar-left {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      flex: 1 1 auto;
      overflow: hidden;
    }

    .deck-title {
      font-weight: 600;
      font-size: 12.5px;
      color: var(--color-text-primary, #1f1f1f);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
    }

    .deck-select {
      min-width: 72px;
      max-width: 240px;
      width: auto;
      flex: 0 1 220px;
      height: 26px;
      padding: 0 22px 0 8px;
      border-radius: 6px;
      border: 1px solid transparent;
      background-color: transparent;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12' fill='none' stroke='%23888' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 4.5L6 7.5L9 4.5'/%3E%3C/svg%3E");
      background-repeat: no-repeat;
      background-position: right 6px center;
      appearance: none;
      color: var(--color-text-primary, #1f1f1f);
      font: inherit;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .deck-select:hover {
      background-color: var(--color-background-tertiary, rgba(128, 128, 128, 0.12));
      border-color: var(--color-border-primary, rgba(128, 128, 128, 0.22));
    }
    .deck-select:focus-visible {
      outline: 2px solid var(--color-ring-info, #0155bf);
      outline-offset: -1px;
    }

    .philosophy-badge {
      font-size: 10.5px;
      font-weight: 500;
      padding: 2px 7px;
      border-radius: 99px;
      background: var(--color-background-tertiary, rgba(128, 128, 128, 0.14));
      color: var(--color-text-secondary, #666);
      white-space: nowrap;
      flex-shrink: 0;
      user-select: none;
    }

    .topbar-right {
      display: flex;
      align-items: center;
      gap: 5px;
      flex-shrink: 0;
    }

    /* ---- Buttons & Segmented Groups ---- */
    .ctrl-btn {
      appearance: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      height: 26px;
      padding: 0 8px;
      background: var(--color-background-primary, #ffffff);
      color: var(--color-text-primary, #1f1f1f);
      border: 1px solid var(--color-border-primary, rgba(128, 128, 128, 0.25));
      border-radius: 6px;
      font: inherit;
      font-size: 11.5px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      user-select: none;
      position: relative;
      transition: background-color 110ms ease, border-color 110ms ease, color 110ms ease;
    }
    .ctrl-btn svg {
      width: 13px;
      height: 13px;
      flex-shrink: 0;
      display: block;
    }
    .ctrl-btn:hover:not(:disabled) {
      background: var(--color-background-tertiary, rgba(128, 128, 128, 0.14));
    }
    .ctrl-btn:focus-visible {
      outline: 2px solid var(--color-ring-info, #0155bf);
      outline-offset: 1px;
    }
    .ctrl-btn[aria-pressed="true"] {
      background: var(--color-background-tertiary, rgba(128, 128, 128, 0.2));
      color: var(--color-text-primary, #1f1f1f);
      font-weight: 600;
    }
    .ctrl-btn:disabled {
      opacity: 0.38;
      cursor: default;
    }

    .ctrl-btn--icon {
      width: 28px;
      padding: 0;
    }
    .ctrl-btn--primary {
      border-color: var(--color-border-info, rgba(1, 85, 191, 0.4));
      color: var(--color-text-info, #0155bf);
    }
    .ctrl-btn--edit[aria-pressed="true"] {
      background: var(--color-background-info, rgba(1, 85, 191, 0.14));
      border-color: var(--color-border-info, rgba(1, 85, 191, 0.45));
      color: var(--color-text-info, #0155bf);
    }
    .ctrl-btn--attached {
      background: var(--color-background-success, rgba(45, 106, 79, 0.14));
      border-color: var(--color-border-success, rgba(45, 106, 79, 0.45));
      color: var(--color-text-success, #2d6a4f);
    }

    .btn-group {
      display: inline-flex;
      align-items: center;
      border-radius: 6px;
      border: 1px solid var(--color-border-primary, rgba(128, 128, 128, 0.25));
      background: var(--color-background-primary, #ffffff);
      overflow: hidden;
    }
    .btn-group .ctrl-btn {
      border: 0;
      border-radius: 0;
      height: 24px;
      background: transparent;
    }
    .btn-group .ctrl-btn + .ctrl-btn {
      border-left: 1px solid var(--color-border-primary, rgba(128, 128, 128, 0.22));
    }
    .btn-group .ctrl-btn:hover:not(:disabled) {
      background: var(--color-background-tertiary, rgba(128, 128, 128, 0.14));
    }
    .btn-group .ctrl-btn[aria-pressed="true"] {
      background: var(--color-background-tertiary, rgba(128, 128, 128, 0.22));
    }

    .dot-indicator {
      position: absolute;
      top: 4px;
      right: 4px;
      width: 5px;
      height: 5px;
      border-radius: 99px;
      background: var(--color-ring-info, #0155bf);
      pointer-events: none;
    }
    .live-dot {
      width: 6px;
      height: 6px;
      border-radius: 99px;
      background: var(--color-text-success, #2d6a4f);
      flex-shrink: 0;
    }
    .live-dot--unlisted {
      background: var(--color-text-warning, #b45309);
    }

    /* ---- Unified Share / Export Popover ---- */
    .share-dropdown {
      position: relative;
      display: inline-flex;
    }
    .share-menu {
      position: absolute;
      top: calc(100% + 5px);
      right: 0;
      width: 264px;
      max-height: calc(100vh - 54px);
      overflow-y: auto;
      padding: 6px;
      border-radius: 10px;
      border: 1px solid var(--color-border-primary, rgba(128, 128, 128, 0.26));
      background: var(--color-background-primary, #ffffff);
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.26);
      display: flex;
      flex-direction: column;
      gap: 3px;
      z-index: 50;
    }
    .menu-section {
      padding: 3px 6px 2px;
      font-size: 9.5px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--color-text-secondary, #777);
      user-select: none;
    }
    .menu-slug-row {
      display: flex;
      align-items: center;
      gap: 3px;
      margin: 2px 2px 4px;
      padding: 0 7px;
      height: 28px;
      border-radius: 6px;
      border: 1px solid var(--color-border-primary, rgba(128, 128, 128, 0.25));
      background: var(--color-background-secondary, #f4f4f2);
    }
    .menu-slug-row:focus-within {
      border-color: var(--color-ring-info, #0155bf);
      box-shadow: 0 0 0 1px var(--color-ring-info, #0155bf);
    }
    .menu-slug-prefix {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11.5px;
      color: var(--color-text-secondary, #777);
      user-select: none;
      flex-shrink: 0;
    }
    .menu-slug-input {
      width: 100%;
      min-width: 0;
      border: 0;
      background: transparent;
      color: var(--color-text-primary, #1f1f1f);
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      outline: none;
      padding: 0;
    }
    .menu-action-pair {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 5px;
      margin: 0 2px 3px;
    }
    .menu-card-btn {
      appearance: none;
      border: 1px solid var(--color-border-primary, rgba(128, 128, 128, 0.24));
      border-radius: 7px;
      padding: 6px 8px;
      background: var(--color-background-secondary, #f4f4f2);
      color: var(--color-text-primary, #1f1f1f);
      text-align: left;
      font: inherit;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 1px;
      transition: background-color 110ms ease, border-color 110ms ease;
    }
    .menu-card-btn:hover {
      background: var(--color-background-tertiary, rgba(128, 128, 128, 0.16));
      border-color: var(--color-border-secondary, rgba(128, 128, 128, 0.4));
    }
    .menu-card-btn--active-unlisted {
      background: var(--color-background-warning, rgba(180, 83, 9, 0.14));
      border-color: var(--color-border-warning, rgba(180, 83, 9, 0.45));
    }
    .menu-card-btn--active-unlisted:hover {
      background: var(--color-background-warning, rgba(180, 83, 9, 0.2));
    }
    .menu-card-btn--active-unlisted .menu-card-title {
      color: var(--color-text-warning, #b45309);
    }
    .menu-card-btn--active-published {
      background: var(--color-background-success, rgba(45, 106, 79, 0.14));
      border-color: var(--color-border-success, rgba(45, 106, 79, 0.45));
    }
    .menu-card-btn--active-published:hover {
      background: var(--color-background-success, rgba(45, 106, 79, 0.2));
    }
    .menu-card-btn--active-published .menu-card-title {
      color: var(--color-text-success, #2d6a4f);
    }
    .menu-card-title {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--color-text-primary, #1f1f1f);
    }
    .menu-card-sub {
      font-size: 10px;
      color: var(--color-text-secondary, #666);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .menu-link-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      width: 100%;
    }
    .vis-pill {
      font-size: 9.5px;
      font-weight: 600;
      padding: 1px 6px;
      border-radius: 99px;
      letter-spacing: 0.02em;
      flex-shrink: 0;
    }
    .vis-pill--pub {
      background: var(--color-background-success, rgba(45, 106, 79, 0.14));
      color: var(--color-text-success, #2d6a4f);
    }
    .vis-pill--unlisted {
      background: var(--color-background-tertiary, rgba(128, 128, 128, 0.16));
      color: var(--color-text-secondary, #666);
    }
    .menu-divider {
      height: 1px;
      margin: 3px 4px;
      background: var(--color-border-primary, rgba(128, 128, 128, 0.2));
    }
    .menu-item {
      appearance: none;
      width: 100%;
      text-align: left;
      background: transparent;
      color: var(--color-text-primary, #1f1f1f);
      border: 0;
      border-radius: 6px;
      padding: 5px 8px;
      font: inherit;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 1px;
    }
    .menu-item--row {
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .menu-item:hover:not(:disabled) {
      background: var(--color-background-tertiary, rgba(128, 128, 128, 0.14));
    }
    .menu-item:disabled {
      opacity: 0.42;
      cursor: default;
    }
    .menu-item-title {
      font-size: 12px;
      font-weight: 500;
      color: var(--color-text-primary, #1f1f1f);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .menu-item--primary .menu-item-title {
      color: var(--color-text-info, #0155bf);
      font-weight: 600;
    }
    .menu-item--link .menu-item-title {
      color: var(--color-text-success, #2d6a4f);
    }
    .menu-item-sub {
      font-size: 10.5px;
      color: var(--color-text-secondary, #666);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .menu-item--row .menu-item-sub {
      flex-shrink: 0;
    }
    .menu-item-mono {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }

    /* ---- Stage ---- */
    .stage-wrap {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 10px 12px;
      min-height: 210px;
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
      box-shadow: 0 8px 26px rgba(0, 0, 0, 0.18), 0 0 0 1px var(--color-border-primary, rgba(128, 128, 128, 0.22));
      flex-shrink: 0;
      transition: box-shadow 140ms ease;
    }
    .stage-box.is-editing {
      box-shadow: 0 8px 26px rgba(0, 0, 0, 0.18), 0 0 0 2px var(--color-ring-info, #0155bf);
    }
    .stage-scaler { transform-origin: top left; }

    .empty-state {
      max-width: 440px;
      padding: 28px 20px;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
    }
    .empty-title {
      margin: 0;
      font-size: 15px;
      font-weight: 600;
      color: var(--color-text-primary, #1f1f1f);
    }
    .empty-desc {
      margin: 0;
      font-size: 12.5px;
      line-height: 1.5;
      color: var(--color-text-secondary, #666);
    }

    /* ---- Grid View ---- */
    .grid-view {
      width: 100%;
      max-height: 480px;
      overflow: auto;
      padding: 2px;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(185px, 1fr));
      gap: 10px;
      align-content: start;
    }
    .app-shell.is-full-viewport .grid-view {
      position: absolute;
      inset: 0;
      z-index: 10;
      max-height: none;
      padding: 12px;
      background: var(--color-background-primary, #f7f7f5);
    }

    .thumb-card {
      border: 1.5px solid var(--color-border-primary, rgba(128, 128, 128, 0.22));
      border-radius: 8px;
      padding: 5px;
      background: var(--color-background-secondary, #efeee9);
      color: var(--color-text-primary, #1f1f1f);
      cursor: pointer;
      text-align: left;
      display: flex;
      flex-direction: column;
      gap: 6px;
      transition: opacity 120ms ease, border-color 120ms ease, transform 120ms ease;
    }
    .thumb-card:hover {
      border-color: var(--color-border-secondary, rgba(128, 128, 128, 0.45));
    }
    .thumb-card.active {
      border-color: var(--color-ring-info, #0155bf);
    }
    .thumb-card.is-dragging {
      opacity: 0.42;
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
      border-radius: 5px;
    }
    .thumb-scaler {
      position: absolute;
      top: 0;
      left: 0;
      transform-origin: top left;
      pointer-events: none;
    }
    .thumb-actions {
      position: absolute;
      top: 5px;
      right: 5px;
      display: flex;
      align-items: center;
      gap: 2px;
      padding: 2px;
      border-radius: 6px;
      background: rgba(18, 18, 22, 0.8);
      backdrop-filter: blur(6px);
      border: 1px solid rgba(255, 255, 255, 0.14);
      opacity: 0;
      pointer-events: none;
      transition: opacity 110ms ease;
    }
    .thumb-card:hover .thumb-actions,
    .thumb-card:focus-within .thumb-actions,
    .thumb-card.active .thumb-actions {
      opacity: 1;
      pointer-events: auto;
    }
    .thumb-act {
      appearance: none;
      border: 0;
      background: transparent;
      color: #f4f4f5;
      border-radius: 4px;
      width: 20px;
      height: 20px;
      padding: 0;
      font-size: 11px;
      line-height: 1;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .thumb-act:hover:not(:disabled) {
      background: rgba(255, 255, 255, 0.18);
    }
    .thumb-act--danger:hover:not(:disabled) {
      background: rgba(220, 38, 38, 0.72);
      color: #ffffff;
    }
    .thumb-act:disabled {
      opacity: 0.3;
      cursor: default;
    }
    .thumb-meta {
      display: flex;
      align-items: baseline;
      gap: 5px;
      font-size: 11px;
      color: var(--color-text-secondary, #555);
      white-space: nowrap;
      overflow: hidden;
      padding: 0 2px;
    }
    .thumb-num {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10.5px;
      opacity: 0.7;
      flex-shrink: 0;
    }
    .thumb-title {
      overflow: hidden;
      text-overflow: ellipsis;
      color: var(--color-text-primary, #1f1f1f);
      font-weight: 500;
    }

    /* ---- Fixed-Height Notes Drawer (Zero Vertical Jitter) ---- */
    .notes-bar {
      height: 76px;
      padding: 8px 12px;
      background: var(--color-background-secondary, #efeee9);
      border-top: 1px solid var(--color-border-primary, rgba(128, 128, 128, 0.22));
      font-size: 12px;
      line-height: 1.48;
      color: var(--color-text-secondary, #555);
      overflow: auto;
      flex-shrink: 0;
    }
    .notes-view.is-empty {
      opacity: 0.6;
      font-style: italic;
    }
    .notes-editor {
      width: 100%;
      height: 100%;
      resize: none;
      border: 1px solid var(--color-border-primary, rgba(128, 128, 128, 0.26));
      border-radius: 6px;
      padding: 5px 8px;
      background: var(--color-background-primary, #ffffff);
      color: var(--color-text-primary, #1f1f1f);
      font: inherit;
      font-size: 12px;
      line-height: 1.45;
    }
    .notes-editor:focus {
      outline: 2px solid var(--color-ring-info, #0155bf);
      outline-offset: -1px;
    }

    /* ---- Bottom Bar (Symmetrical 3-Col Grid: 0px Nav & Progress Drift) ---- */
    .bottombar {
      height: 40px;
      padding: 0 10px;
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(88px, 168px) minmax(0, 1fr);
      align-items: center;
      gap: 10px;
      background: var(--color-background-secondary, #efeee9);
      border-top: 1px solid var(--color-border-primary, rgba(128, 128, 128, 0.22));
      flex-shrink: 0;
    }

    .nav-cluster {
      display: flex;
      align-items: center;
      gap: 8px;
      justify-self: start;
      min-width: 0;
    }

    .nav-pill {
      display: inline-flex;
      align-items: center;
      height: 26px;
      border-radius: 6px;
      border: 1px solid var(--color-border-primary, rgba(128, 128, 128, 0.25));
      background: var(--color-background-primary, #ffffff);
      overflow: hidden;
      flex-shrink: 0;
    }
    .nav-pill .nav-btn {
      appearance: none;
      width: 28px;
      height: 24px;
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--color-text-primary, #1f1f1f);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
    }
    .nav-pill .nav-btn:hover:not(:disabled) {
      background: var(--color-background-tertiary, rgba(128, 128, 128, 0.14));
    }
    .nav-pill .nav-btn:disabled {
      opacity: 0.35;
      cursor: default;
    }
    .nav-pill .nav-btn.is-step-next:not(:disabled) {
      color: var(--color-ring-info, #0155bf);
    }
    .nav-pill .nav-btn svg {
      width: 14px;
      height: 14px;
      display: block;
    }
    .counter {
      width: 52px;
      flex-shrink: 0;
      text-align: center;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11.5px;
      font-weight: 500;
      font-variant-numeric: tabular-nums;
      color: var(--color-text-secondary, #555);
      border-left: 1px solid var(--color-border-primary, rgba(128, 128, 128, 0.18));
      border-right: 1px solid var(--color-border-primary, rgba(128, 128, 128, 0.18));
      line-height: 24px;
      user-select: none;
    }

    @keyframes step-pill-pop {
      0% { transform: scale(1); border-color: var(--color-ring-info, #0155bf); box-shadow: 0 0 0 2px var(--color-background-info, rgba(1, 85, 191, 0.22)); }
      40% { transform: scale(1.045); }
      100% { transform: scale(1); border-color: var(--color-border-primary, rgba(128, 128, 128, 0.25)); box-shadow: 0 0 0 0 transparent; }
    }
    .step-dots {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 0 7px;
      height: 24px;
      border-radius: 99px;
      background: var(--color-background-primary, #ffffff);
      border: 1px solid var(--color-border-primary, rgba(128, 128, 128, 0.25));
      flex-shrink: 0;
    }
    .step-dots.is-pulsing {
      animation: step-pill-pop 340ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .step-seg {
      appearance: none;
      border: 0;
      padding: 0;
      width: 5px;
      height: 5px;
      border-radius: 99px;
      background: var(--color-border-secondary, rgba(128, 128, 128, 0.42));
      cursor: pointer;
      transition: width 220ms cubic-bezier(0.22, 1, 0.36, 1), background-color 180ms ease, opacity 180ms ease;
    }
    .step-seg:hover { opacity: 0.9; }
    .step-seg.is-done {
      width: 8px;
      background: var(--color-ring-info, #0155bf);
      opacity: 0.52;
    }
    .step-seg.is-current {
      width: 18px;
      background: var(--color-ring-info, #0155bf);
      opacity: 1;
    }
    .step-label {
      margin-left: 3px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      color: var(--color-ring-info, #0155bf);
      user-select: none;
    }
    @media (max-width: 640px) {
      .step-label { display: none; }
    }

    .progress-track {
      width: 100%;
      justify-self: center;
      height: 18px;
      display: flex;
      align-items: center;
      cursor: pointer;
    }
    .progress-rail {
      width: 100%;
      height: 4px;
      background: var(--color-border-primary, rgba(128, 128, 128, 0.24));
      border-radius: 99px;
      overflow: hidden;
    }
    .progress-fill {
      height: 100%;
      width: 0%;
      background: var(--color-ring-info, #0155bf);
      transition: width 160ms ease-out;
    }

    .status-text {
      font-size: 11px;
      color: var(--color-text-secondary, #666);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      justify-self: end;
      max-width: 100%;
      min-width: 0;
      text-align: right;
    }
    .status-text[data-kind="ok"] { color: var(--color-text-success, #2d6a4f); }
    .status-text[data-kind="err"] { color: var(--color-text-danger, #c1121f); }

    @media (max-width: 600px) {
      .philosophy-badge { display: none; }
    }
    @media (max-width: 560px) {
      .bottombar { grid-template-columns: auto minmax(0, 1fr); }
      .progress-track { display: none; }
    }
    @media (max-width: 440px) {
      #btn-edit-label { display: none; }
      #btn-edit { width: 28px; padding: 0; }
    }

    ${SLIDE_CANVAS_CSS}
  </style>
</head>
<body>
  <div class="app-shell" id="app-shell" tabindex="-1">
    <header class="topbar">
      <div class="topbar-left">
        <select class="deck-select" id="deck-select" aria-label="Select slide deck" hidden></select>
        <span class="deck-title" id="deck-title">Slides</span>
        <span class="philosophy-badge" id="philosophy-badge" hidden></span>
      </div>
      <div class="topbar-right">
        <div class="btn-group" id="history-group" hidden>
          <button class="ctrl-btn ctrl-btn--icon" id="btn-undo" type="button" title="Undo (Cmd/Ctrl+Z)" aria-label="Undo">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 6.5H10a3.5 3.5 0 1 1 0 7H7.5"/><path d="M7 4L4.2 6.5 7 9"/></svg>
          </button>
          <button class="ctrl-btn ctrl-btn--icon" id="btn-redo" type="button" title="Redo (Cmd/Ctrl+Shift+Z)" aria-label="Redo">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M11.5 6.5H6a3.5 3.5 0 1 0 0 7h2.5"/><path d="M9 4l2.8 2.5L9 9"/></svg>
          </button>
        </div>

        <button class="ctrl-btn ctrl-btn--edit" id="btn-edit" type="button" aria-pressed="false" hidden>
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M11.3 2.7a1.5 1.5 0 0 1 2.1 2.1L5.6 12.6 2.5 13.5l.9-3.1 7.9-7.7Z"/></svg>
          <span id="btn-edit-label">Edit</span>
        </button>

        <button class="ctrl-btn" id="btn-ask-ai" type="button" aria-pressed="false" hidden>
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2l1.3 3.7L13 7l-3.7 1.3L8 12l-1.3-3.7L3 7l3.7-1.3L8 2Z"/></svg>
          <span id="btn-ask-ai-label">Ask AI</span>
        </button>

        <div class="btn-group" id="view-group" hidden>
          <button class="ctrl-btn ctrl-btn--icon" id="btn-grid" type="button" aria-pressed="false" title="Grid overview (G)" aria-label="Grid overview">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><rect x="2.2" y="2.2" width="4.6" height="4.6" rx="1"/><rect x="9.2" y="2.2" width="4.6" height="4.6" rx="1"/><rect x="2.2" y="9.2" width="4.6" height="4.6" rx="1"/><rect x="9.2" y="9.2" width="4.6" height="4.6" rx="1"/></svg>
          </button>
          <button class="ctrl-btn ctrl-btn--icon" id="btn-notes" type="button" aria-pressed="false" title="Speaker notes (N)" aria-label="Speaker notes">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4h10M3 8h10M3 12h6"/></svg>
            <span class="dot-indicator" id="notes-dot" hidden></span>
          </button>
        </div>

        <div class="share-dropdown" id="share-dropdown" hidden>
          <button class="ctrl-btn ctrl-btn--primary" id="btn-share-toggle" type="button" aria-haspopup="menu" aria-expanded="false">
            <span class="live-dot" id="share-live-dot" hidden></span>
            <span id="btn-share-label">Share</span>
            <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="width:10px;height:10px;opacity:0.75"><path d="M3 4.5L6 7.5L9 4.5"/></svg>
          </button>
          <div class="share-menu" id="share-menu" role="menu" hidden></div>
        </div>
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
      <textarea class="notes-editor" id="notes-editor" placeholder="Add speaker notes for this slide…" hidden></textarea>
    </aside>

    <footer class="bottombar">
      <div class="nav-cluster">
        <div class="nav-pill">
          <button class="nav-btn" id="btn-prev" type="button" title="Previous (←)" aria-label="Previous slide">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3.5L5.5 8 10 12.5"/></svg>
          </button>
          <span class="counter" id="counter">0 / 0</span>
          <button class="nav-btn" id="btn-next" type="button" title="Next (→ / Space)" aria-label="Next slide">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5L10.5 8 6 12.5"/></svg>
          </button>
        </div>
        <div class="step-dots" id="step-dots" hidden></div>
      </div>

      <div class="progress-track" id="progress-track" title="Click to jump to a slide">
        <div class="progress-rail">
          <div class="progress-fill" id="progress-fill"></div>
        </div>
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
  `Built aa-slides v0.5.9: server.mjs (${(serverStat.size / 1024).toFixed(1)} KB), viewer.html (${(viewerStat.size / 1024).toFixed(1)} KB)`,
);
