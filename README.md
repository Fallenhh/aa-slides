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

## Highlights (v0.4)

- **3-Layer Philosophy-Native Motion**: Philosophy-locked slide transitions + in-slide progressive `step` builds (`tiles`, `columns`, `metrics`, `milestones`, `stepBullets`, SVG `data-step`) + restrained ambient `sl-flow` SVG path pulse (`systems-keynote` / `karpathy-whiteboard`). Honors `prefers-reduced-motion`; all static exports render the final complete state.
- **Declarative Data Charts**: Built-in zero-dependency SVG chart engine (`bar`, `stacked-bar`, `horizontal-bar`, `line`, `pareto`) with callout annotations & dashed speedup arrows, automatically styled in the locked philosophy's palette.
- **Static Quality Linter + Visual QA Loop**: Zero-latency density, overflow, SVG `viewBox`, and philosophy anti-pattern soft warnings on `create_deck`, paired with a multimodal Visual QA workflow in `SKILL.md` (render `overview-grid.png` via `export-images` → inspect visually → patch in-place before publishing).
- **Standalone Presenter View (`P`)**: Exported HTML supports dual-window synced Presenter Console (Current Slide, Next Slide, Speaker Notes, Elapsed Timer) with automatic in-window Presenter HUD fallback under strict opaque iframe sandboxes.
- **Pluggable Exporters & Publishers (`src/publishers/`)**:
  - `local-html` — Self-contained HTML presentation (zero external runtime JS, `?embed=1`, Presenter View).
  - `export-pdf` — Exact `960×540` 16:9 vector PDF via locally installed Chrome/Chromium.
  - `export-images` — 2× Retina (`1920×1080`) PNG per slide + composite `overview-grid.png`.
  - `export-pptx` — Hybrid native editable PowerPoint `.pptx` (`pptxgenjs` native text/tables/KPIs/notes + 2× PNG embeds for SVG schematics & charts).
  - `agent-artifacts` — Optional auto-detected adapter for the [`aa`](https://github.com/Fallenhh/agent-artifacts) CLI (activates only when `aa` + credentials exist; dynamically reads your host domain).
  - UI-triggered local exports save cleanly to `~/Downloads/aa-slides/<deck-id>/` via the toolbar **`Export ▾`** menu.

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

### Keyboard Shortcuts
- `←` / `→` / `Space`: Step through in-slide reveals and slides (`Shift + ←/→` jumps whole slides)
- `G`: Thumbnail grid overview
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
├── skills/aa-slides/SKILL.md   # Authoring contracts for all 5 philosophies + charts/motion
├── scripts/build.mjs           # Bundles dist/server.mjs and single-file dist/viewer.html
└── src/
    ├── schema.ts               # DeckRecord, 5 locked philosophies, steps, ChartSpec
    ├── charts.ts               # Declarative philosophy-styled SVG chart engine
    ├── linter.ts               # Static overflow & philosophy compliance soft linter
    ├── renderer.ts             # 960x540 renderer, 3-layer motion, print/overview HTML, Presenter View
    ├── server.ts               # MCP server (create_deck, open_slides, publish_deck, list_decks)
    ├── app.ts                  # MCP App viewer client with step playback & Export dropdown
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
