# `aa-slides` — Philosophy-First Slides Plugin for Antigravity

An **Antigravity MCP App plugin** that generates, animates, previews, and exports 16:9 slide decks directly inside Antigravity (inline in chat, side pane, or full-page from the sidebar), built around **5 immutable presentation philosophies**, **3-layer philosophy-native motion**, **declarative SVG charts**, **inline SVG schematics**, **Presenter View**, and **pluggable export/publish adapters**.

---

## Core Idea: Philosophy ≠ Color Skin

A slide theme is not a runtime CSS color swap — it is a complete **communication philosophy** governing headline grammar, information density, spatial layout primitives, chart/diagram style, and motion cadence.

- Choose **one philosophy upfront** when creating a deck.
- Once created, **the deck's philosophy is permanently locked** (no runtime theme switcher in the viewer or exported HTML, and updating an existing `deckId` rejects changing its philosophy).
- Every slide renders inside a fixed `960×540` logical canvas scaled via `ResizeObserver`, guaranteeing identical typography and geometry across inline cards, narrow side panes, fullscreen monitors, PDFs, and 2× PNG exports.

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

## Highlights (v0.5.3)

- **Audience Knowledge Frontier Calibration**: Before authoring a new deck from source material, the `aa-slides` skill extracts a shallow-to-deep concept ladder from the material and interactively probes via the host's choice UI (`ask_question`) where the audience's background stops (e.g., General / AI-Curious → Broad Tech → AI Infra → Domain Specialist), skipping below-frontier basics, adding a crisp bridge slide at the frontier, and tuning technical depth & philosophy accordingly.
- **Interactive Direct Editing & Unified Player UX**: Toggle **`Edit`** (`E`) in the Antigravity viewer for inline `contenteditable` text editing across all 17 layouts (raw Markdown on focus, formatted HTML on blur, eager persistence) plus a fixed-height editable Speaker Notes drawer, Grid drag-and-drop slide reordering / duplicate / delete, unified **`Share ▾`** menu, and in-session Undo/Redo (`⌘Z` / `⌘⇧Z`). Both the Antigravity viewer and exported standalone HTML share the exact same `0px`-drift `[‹] N / M [›]` navigation capsule, independent step progress dots (`● ○ ○`), clickable progress scrubber, and segmented SVG toolbar.
- **Ask AI + Surgical `patch_slide`**: Click **`Ask AI`** in the viewer to attach the exact JSON, `deckId`, and locked `philosophy` of the current slide to your next chat message (via MCP App `updateModelContext`). Antigravity then calls `patch_slide` (`update` / `insert` / `delete` / `duplicate` / `move`) to revise that slide without regenerating the entire deck.
- **Round-Trip `import_deck`**: Reverse-import any exported standalone `.html` / `.json` deck or hosted `https://...` slide URL (automatically following `<iframe id="sandbox-frame">` wrappers), preserving its locked philosophy and auto-linking matching remote slugs for in-place `Sync`.
- **3-Layer Philosophy-Native Motion**: Philosophy-locked slide transitions + in-slide progressive `step` builds (`tiles`, `columns`, `metrics`, `milestones`, `stepBullets`, SVG `data-step`) + restrained ambient `sl-flow` SVG path pulse (`systems-keynote` / `karpathy-whiteboard`). Honors `prefers-reduced-motion`; all static exports render the final complete state.
- **Declarative Data Charts & Anti-Orphan Typography**: Built-in zero-dependency SVG chart engine (`bar`, `stacked-bar`, `horizontal-bar`, `line`, `pareto`) with callout annotations & dashed speedup arrows, paired with native CSS `text-wrap: balance` (headings) and `text-wrap: pretty` (body/tables/KPIs) across viewer, standalone HTML, PDF, and 2× PNG exports.
- **Static Quality Linter + 6-Point Visual QA Loop**: Zero-latency density, overflow, SVG `viewBox`, and philosophy anti-pattern soft warnings on `create_deck` / `patch_slide`, paired with a mandatory multimodal Visual QA workflow in `SKILL.md` (render `overview-grid.png` via `export-images` with `recordPublication: false` → inspect visually for clipping, SVG collisions, and 1–2 word orphan line wraps → patch in-place with `patch_slide` before publishing).
- **Standalone Presenter View (`P`)**: Exported HTML supports dual-window synced Presenter Console (Current Slide, Next Slide, Speaker Notes, Elapsed Timer) with automatic in-window Presenter HUD fallback under strict opaque iframe sandboxes.
- **Pluggable Exporters & Publishers (`src/publishers/`)**:
  - `local-html` — Self-contained HTML presentation (zero external runtime JS, `?embed=1`, unified viewer controls, Presenter View).
  - `export-pdf` — Exact `960×540` 16:9 vector PDF via locally installed Chrome/Chromium.
  - `export-images` — 2× Retina (`1920×1080`) PNG per slide + composite `overview-grid.png`.
  - `export-pptx` — Hybrid native editable PowerPoint `.pptx` (`pptxgenjs` native text/tables/KPIs/notes + 2× PNG embeds for SVG schematics & charts).
  - `agent-artifacts` — Optional auto-detected adapter for the [`aa`](https://github.com/Fallenhh/agent-artifacts) CLI (activates only when `aa` + credentials exist; dynamically reads your host domain). Inside the **`Share ▾`** menu, customize a clean readable `/slug` and choose **`Upload`** (`unlisted`, hidden from gallery) or **`Publish`** (`published`, listed in gallery).
  - UI-triggered local exports save cleanly to `~/Downloads/aa-slides/<deck-id>/` via the toolbar **`Share ▾`** menu.

---

## Quick Start (Install into Antigravity)

Requirements: **Node.js 20+** (and Google Chrome / Chromium for PDF & PNG export)

```bash
git clone https://github.com/Fallenhh/aa-slides.git ~/.gemini/config/plugins/aa-slides
cd ~/.gemini/config/plugins/aa-slides
npm install
npm run build
```

Antigravity discovers `~/.gemini/config/plugins/aa-slides/` automatically — no manual registration or restart required.

### Keyboard, Wheel & Mobile Touch Controls
- `←` / `→` / `Space`: Step through in-slide reveals and slides (`Shift + ←/→` jumps whole slides)
- **Mouse Wheel & Trackpad Scroll**: Scroll down / right to advance, up / left to go back (`Shift + Scroll` skips whole slides); momentum-aware debouncing prevents trackpad inertia double-skips while preserving pinch-zoom and Grid/Notes scrolling
- **Mobile Tap & Swipe** (in standalone / published HTML): Tap the slide to advance forward, **swipe right** to go back, **swipe left** to go forward; responsive `100dvh` layout with safe-area padding and 2-column portrait Grid
- `E`: Toggle inline Edit mode (click any text slot or Speaker Notes; `Esc` exits)
- `⌘Z` / `Ctrl+Z` & `⌘⇧Z` / `Ctrl+Y`: Undo / Redo inline edits and Grid mutations
- `G`: Thumbnail grid overview (drag cards to reorder, or use `←` `→` `⧉` `×`)
- `N`: Toggle speaker notes
- `P`: Presenter View (in standalone HTML)
- `F`: Fullscreen (in standalone HTML)

---

## Project Layout

```text
aa-slides/
├── plugin.json                 # Antigravity plugin manifest
├── mcp_config.json             # Launches MCP App server with ${PLUGIN_ROOT} & ${PLUGIN_DATA}
├── bin/aa-slides-server        # Portable Node launcher
├── assets/logo.svg             # Plugin icon
├── skills/aa-slides/SKILL.md   # Authoring contracts, patch_slide/import_deck & Visual QA loop
├── scripts/build.mjs           # Bundles dist/server.mjs and single-file dist/viewer.html
└── src/
    ├── schema.ts               # DeckRecord, 5 locked philosophies, steps, ChartSpec
    ├── fields.ts               # Dot-path field getter/setter for inline viewer editing
    ├── importer.ts             # Round-trip deck importer (local HTML/JSON + remote sandbox URLs)
    ├── charts.ts               # Declarative philosophy-styled SVG chart engine
    ├── linter.ts               # Static overflow & philosophy compliance soft linter
    ├── renderer.ts             # 960x540 renderer, data-field markers, 3-layer motion, Presenter View
    ├── server.ts               # MCP server (create_deck, patch_slide, import_deck, open_slides, publish_deck, list_decks + app_* tools)
    ├── app.ts                  # MCP App viewer with inline Edit mode, Grid reorder, Undo/Redo & Ask AI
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
