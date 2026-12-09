# `aa-slides`

Philosophy-first 16:9 slide deck engine and **MCP App plugin** for AI coding agents (**Antigravity, Claude Code, Cursor, Codex**). Generate, animate, inline-edit, import, and export decks under **5 immutable presentation philosophies**, complete with declarative SVG charts, inline schematics, mouse wheel / trackpad & mobile touch navigation, Presenter View, and pluggable exporters (**HTML, PDF, 2× PNG + Overview Grid, Editable PPTX**, and auto-detected **[Agent Artifacts](https://github.com/Fallenhh/agent-artifacts)** web hosting).

> **Best experience in Antigravity**: Renders an interactive 16:9 MCP App viewer inline in chat, in the side pane, or full-page — with live **`Edit`** mode, Grid drag-and-drop reordering, **`Ask AI`** single-slide patching, and one-click **`Share ▾`** publishing. Also works as a standard MCP server + skill in **Claude Code, Cursor, and Codex**.

---

## Install with Your AI Agent (Recommended)

Copy and paste this prompt into your AI coding agent / harness (**Antigravity, Claude Code, Cursor, Codex**, etc.):

```text
Clone https://github.com/Fallenhh/aa-slides and follow docs/AGENT_SETUP.md to install it for your agent harness, build it, check whether Chrome and the `aa` (Agent Artifacts) CLI are available, and run `npm run smoke` to verify end-to-end.
```

What your agent will do automatically:
1. Detect your active harness (**Antigravity** native plugin at `~/.gemini/config/plugins/aa-slides`, or MCP server + skill symlink for **Claude Code, Cursor, Codex**).
2. Clone (or safely fast-forward), install dependencies, and build `dist/server.mjs` + self-contained `dist/viewer.html`.
3. Auto-detect optional **Chrome/Chromium** (for 16:9 vector PDF & 2× PNG exports) and the optional **[`aa` CLI](https://github.com/Fallenhh/agent-artifacts)** (for 1-click hosted web sharing).
4. Run `npm run smoke` — a full stdio MCP `create_deck` → `patch_slide` → `local-html` export check in an isolated temp directory — and clean up automatically.

### Or One-Command Shell Install

Requirements: **Node.js 20+** (plus optional Google Chrome / Chromium for PDF & PNG export).

```bash
curl -fsSL https://raw.githubusercontent.com/Fallenhh/aa-slides/main/scripts/install.sh | bash
```

Target a specific harness if you use more than one:

```bash
./scripts/install.sh --harness antigravity   # or claude | cursor | codex | all
```

### Pair with Agent Artifacts (Recommended Companion)

`aa-slides` works 100% locally out of the box (HTML, PDF, 2× PNG, editable PPTX). Pair it with **[`Fallenhh/agent-artifacts`](https://github.com/Fallenhh/agent-artifacts)** (self-hosted Cloudflare Workers + R2 + D1) to unlock **one-click web sharing** inside the viewer's **`Share ▾`** menu — with custom readable `/slug` URLs and explicit **Upload (`unlisted`)** vs **Publish (`gallery`)** visibility. Once `aa` is configured, `aa-slides` detects it automatically with zero extra setup.

---

## Core Idea: Philosophy ≠ Color Skin

A slide theme is not a runtime CSS color swap — it is a complete **communication philosophy** governing headline grammar, information density, spatial layout primitives, chart/diagram style, and motion cadence.

- Choose **one philosophy upfront** when creating a deck.
- Once created, **the deck's philosophy is permanently locked** (no runtime theme switcher in the viewer or exported HTML, and updating an existing `deckId` rejects changing its philosophy).
- Every slide renders inside a fixed `960×540` logical canvas scaled via `ResizeObserver`, guaranteeing identical typography and geometry across inline cards, narrow side panes, mobile screens, fullscreen monitors, PDFs, and 2× PNG exports.

---

## 5 Built-in Presentation Philosophies

| Philosophy | Inspiration | Motion & Visual Grammar | Best For |
| :--- | :--- | :--- | :--- |
| **`claude-editorial`** *(default)* | Anthropic Artifacts & `pptx` skill | 180ms calm fade-rise; dark cover/closing "sandwich", warm ivory body, modular grids, zero bullet walls | Everyday tech/product decks, research walkthroughs |
| **`systems-keynote`** | SGLang Summit (Banghua Zhu) | 180ms rise + subtle `sl-flow` SVG pulse; obsidian canvas, vermilion `#FF5A1F` accent, 3-zone engineering blueprints, panoramic timelines, progressive Bento + gradient poster | AI systems, infra launches, benchmarks, summit keynotes |
| **`apple-keynote`** | Steve Jobs Billboard + Bento Grid | 240ms cross-fade + micro-scale; zero bullets, 3-second Billboard beats, Rule of Three, asymmetric Bento Grids | Product launches, vision keynotes, major feature reveals |
| **`swiss-pyramid`** | McKinsey/BCG Action-Title × Swiss Grid | 70ms crisp cut; complete-sentence MECE action headlines, borderless mathematical grids, booktabs tables, source citations | Strategy memos, architecture RFCs, async Slidedocs |
| **`karpathy-whiteboard`** | Andrej Karpathy (*Zero to Hero*) | 160ms step shift + `sl-flow`; warm dot-grid paper, progressive step diagrams, code intuition, highlighter takeaways | Technical tutorials, ML/systems teaching, workshops |

---

## Highlights (v0.5.9)

- **Audience Knowledge Frontier Calibration**: Before authoring a deck from source material, the `aa-slides` skill extracts a shallow-to-deep concept ladder and interactively probes via the host's choice UI (`ask_question`) where the audience's background stops — skipping below-frontier basics, adding a crisp bridge slide at the frontier, and tuning technical depth & philosophy accordingly.
- **Interactive Direct Editing & Unified Player UX**: Toggle **`Edit`** (`E`) in the Antigravity viewer for inline `contenteditable` text editing across all 17 layouts, fixed-height editable Speaker Notes, opaque-backdrop Grid drag-and-drop reordering / duplicate / delete, unified **`Share ▾`** menu (readable `/slug` + **Upload** unlisted vs **Publish** gallery), and 30-step Undo/Redo (`⌘Z` / `⌘⇧Z`). Both the Antigravity viewer and exported standalone HTML share a symmetrical `0px`-drift bottom bar with morphing segmented step pills (`━ ━━━ •  2/3`), subtle in-canvas reveal halos, clickable progress scrubber, and auto-focused keyboard navigation.
- **Mouse Wheel, Trackpad & Mobile Touch Native**:
  - **Mouse wheel & trackpad**: Momentum-aware scroll navigation absorbs macOS trackpad inertia tails so one flick strictly advances one step/slide (`Shift + Scroll` skips whole slides; pinch-zoom, Grid, Notes, and scrollable code blocks stay untouched).
  - **Mobile browsers**: Tap anywhere on the slide stage to advance, **swipe right** to go back, **swipe left** to advance (with live rubber-band drag feedback), `viewport-fit=cover`, `100dvh`, `env(safe-area-inset-bottom)`, coarse-pointer tap targets, and 2-column portrait Grid.
- **Ask AI + Surgical `patch_slide`**: Click **`Ask AI`** in the viewer to attach the current slide's JSON, `deckId`, and locked `philosophy` directly to your next chat message. The agent then calls `patch_slide` (`update` / `insert` / `delete` / `duplicate` / `move`) to revise that slide without regenerating the entire deck.
- **Round-Trip `import_deck`**: Reverse-import any exported standalone `.html` / `.json` deck or hosted `https://...` slide URL (automatically following `<iframe id="sandbox-frame">` wrappers), preserving its locked philosophy and auto-linking matching remote slugs for in-place `Sync`.
- **3-Layer Philosophy-Native Motion & Declarative SVG Charts**: Philosophy-locked transitions + progressive `step` builds + subtle ambient `sl-flow` SVG motion (`prefers-reduced-motion` aware), plus a zero-dep SVG chart engine (`bar`, `stacked-bar`, `horizontal-bar`, `line`, `pareto`) and native CSS `text-wrap: balance` / `pretty` anti-orphan typography.
- **Static Quality Linter + 6-Point Visual QA Loop**: Zero-latency density, overflow, SVG `viewBox`, and philosophy anti-pattern warnings on `create_deck` / `patch_slide`, paired with a multimodal Visual QA pass (`overview-grid.png` inspection for clipping, collisions, and dangling 1–2 word orphan line wraps).
- **Standalone Presenter View (`P`)**: Dual-window synced Presenter Console (Current Slide, Next Slide, Speaker Notes, Elapsed Timer) with automatic in-window HUD fallback under strict opaque iframe sandboxes.
- **Pluggable Exporters & Publishers (`src/publishers/`)**:
  - `local-html` — Self-contained HTML presentation (zero external runtime JS, `?embed=1`, unified viewer controls, Presenter View).
  - `export-pdf` — Exact `960×540` 16:9 vector PDF via locally installed Chrome/Chromium.
  - `export-images` — 2× Retina (`1920×1080`) PNG per slide + composite `overview-grid.png`.
  - `export-pptx` — Hybrid native editable PowerPoint `.pptx` (`pptxgenjs` native text/tables/KPIs/notes + 2× PNG embeds for SVG schematics & charts).
  - `agent-artifacts` — Optional auto-detected adapter for [`Fallenhh/agent-artifacts`](https://github.com/Fallenhh/agent-artifacts).

---

## Controls

- `←` / `→` / `Space`: Step through in-slide reveals and slides (`Shift + ←/→` jumps whole slides)
- **Mouse Wheel / Trackpad**: Scroll down or right to advance, up or left to go back (`Shift + Scroll` skips whole slides)
- **Mobile Tap & Swipe** (standalone / published HTML): Tap the slide to advance, **swipe right** to go back, **swipe left** to advance
- `E`: Toggle inline Edit mode (click any text slot or Speaker Notes; `Esc` exits)
- `⌘Z` / `Ctrl+Z` & `⌘⇧Z` / `Ctrl+Y`: Undo / Redo inline edits and Grid mutations
- `G`: Thumbnail grid overview (drag cards to reorder, or use `←` `→` `⧉` `×`)
- `N`: Toggle speaker notes
- `P`: Presenter View (standalone HTML)
- `F`: Fullscreen (standalone HTML)

---

## Local Development & Verification

```bash
npm install
npm run typecheck
npm run build
npm run smoke
```

## Documentation & Bundled Skill

- [docs/AGENT_SETUP.md](docs/AGENT_SETUP.md) — Zero-touch AI Agent bootstrap runbook (Antigravity, Claude Code, Cursor, Codex)
- [skills/aa-slides/SKILL.md](skills/aa-slides/SKILL.md) — Authoring contracts, Frontier Calibration, `patch_slide` / `import_deck`, and Visual QA loop
- [scripts/install.sh](scripts/install.sh) — Idempotent one-command installer across agent harnesses
- [scripts/smoke.mjs](scripts/smoke.mjs) — Isolated stdio MCP end-to-end smoke test

## Project Layout

```text
aa-slides/
├── plugin.json                 # Antigravity plugin manifest
├── mcp_config.json             # Launches MCP App server with ${PLUGIN_ROOT} & ${PLUGIN_DATA}
├── bin/aa-slides-server        # Portable Node launcher
├── assets/logo.svg             # Plugin icon
├── docs/AGENT_SETUP.md         # Zero-touch AI agent installation runbook
├── skills/aa-slides/SKILL.md   # Authoring contracts, Frontier Calibration & Visual QA loop
├── scripts/
│   ├── build.mjs               # Bundles dist/server.mjs and single-file dist/viewer.html
│   ├── install.sh              # One-command multi-harness installer
│   └── smoke.mjs               # End-to-end stdio MCP verification test
└── src/
    ├── schema.ts               # DeckRecord, 5 locked philosophies, steps, ChartSpec
    ├── fields.ts               # Dot-path field getter/setter for inline viewer editing
    ├── importer.ts             # Round-trip deck importer (local HTML/JSON + remote sandbox URLs)
    ├── charts.ts               # Declarative philosophy-styled SVG chart engine
    ├── linter.ts               # Static overflow & philosophy compliance soft linter
    ├── renderer.ts             # 960x540 renderer, data-field markers, 3-layer motion, wheel/touch, Presenter View
    ├── server.ts               # MCP server (create_deck, patch_slide, import_deck, open_slides, publish_deck, list_decks + app_* tools)
    ├── app.ts                  # MCP App viewer with inline Edit mode, Grid reorder, Undo/Redo, wheel & Ask AI
    └── publishers/
        ├── types.ts            # SlidePublisher interface
        ├── registry.ts         # Adapter discovery & fallback resolver
        ├── chrome.ts           # Zero-dep local Chromium headless PDF/PNG/SVG rasterizer
        ├── local-html.ts       # Standalone HTML exporter
        ├── pdf.ts              # 16:9 vector PDF exporter
        ├── images.ts           # 2x PNG slides + overview-grid.png exporter
        ├── pptx.ts             # Hybrid native editable PPTX exporter (pptxgenjs)
        └── agent-artifacts.ts  # Optional auto-detected Agent Artifacts (`aa` CLI) adapter
```

## License

MIT
