---
name: aa-slides
description: >-
  Generate, preview, inline-edit, import, animate, and export 16:9 slide decks inside
  Antigravity using the `aa-slides` MCP App plugin, built around 5 immutable
  presentation philosophies (`claude-editorial`, `systems-keynote`, `apple-keynote`,
  `swiss-pyramid`, `karpathy-whiteboard`), 3-layer philosophy-native motion,
  declarative SVG charts, inline SVG schematics, targeted `patch_slide` + Ask AI
  editing, round-trip `import_deck`, Presenter View, and pluggable exporters (HTML,
  PDF, 2x PNG + Overview Grid, Hybrid Editable PPTX, and optional Agent Artifacts).
  Use whenever the user asks to create slides, revise or patch specific slides,
  import an existing deck, or export/publish slides.
---

# Slides Plugin (`aa-slides` v0.5)

A slide **philosophy** is NOT a color skin — it governs headline grammar, information density, layout vocabulary, chart/diagram style, and motion cadence.

> **Immutable Philosophy Rule**: Commit to ONE `philosophy` before calling `create_deck`. Once a deck is created, its `philosophy` is **permanently locked** (no runtime switcher, and `create_deck` rejects changing `philosophy` on an existing `deckId`). To use a different philosophy, create a new deck.

## 1. Choose the Right Philosophy Upfront

| `philosophy` | Archetype | Motion Cadence | When to Pick It |
| :--- | :--- | :--- | :--- |
| **`claude-editorial`** *(default)* | Anthropic Artifacts / `pptx` craft | 180ms calm fade-rise | General tech & product decks, research overviews |
| **`systems-keynote`** | SGLang Summit (Banghua Zhu) | 180ms rise + `sl-flow` SVG pulse | AI infra, systems launches, benchmarks, summit keynotes |
| **`apple-keynote`** | Steve Jobs Billboard + Bento Grid | 240ms cross-fade + micro-scale | Product launches, vision keynotes, major feature reveals |
| **`swiss-pyramid`** | McKinsey/BCG Action-Title × Swiss Grid | 70ms crisp cut (zero jitter) | Architecture trade-offs, strategy memos, async Slidedocs |
| **`karpathy-whiteboard`** | Karpathy First-Principles Teaching | 160ms step shift + `sl-flow` | Tutorials, ML/algorithm internals, code intuition |

---

## 2. Philosophy Authoring Contracts

Follow the contract for the chosen philosophy strictly — `create_deck` runs a zero-latency static linter and returns soft `warnings[]` if word density, code lines, or philosophy anti-patterns are triggered.

### A. `claude-editorial`
- **Cadence ("Sandwich")**: Open with dark `cover` and close with dark `closing`; middle slides on warm ivory.
- **Layouts**: Mix `modular-grid`, `two-column`, `metrics`, `diagram`, `table`, `code` — never repeat the same layout back-to-back.
- **Density**: 30–70 word units/slide; put narration into `notes`.

### B. `systems-keynote` (SGLang Summit Style)
- **Golden Rule**: *Draw the system, never bullet points about the system.* Avoid `bullets` slides.
- **Signature Layouts**:
  - `cover` & `closing`: Horizon-glow obsidian bookends.
  - `timeline`: Horizontal axis with alternating `milestones` + solid vermilion `bookend` (`left` or `right`).
  - `blueprint`: Action title + `partner` label; left ~74% **inline `<svg>` schematic or declarative `chart`**; right ~26% giant vermilion `heroMetric`; bottom single-line orange `takeaway`.
  - `bento-poster`: Left stacked matte dark rounded `tiles` (optionally staggered with `step: 1, 2` for Progressive Bento Reveal!) + right bold gradient `poster`.
  - `metrics`: Left declarative `chart` (e.g. `stacked-bar`) + right 2×2 numbered `metrics` (`index`).
  - `diagram`: Full-canvas `pareto` chart with jump callout (`6× improvement`) or `<svg>` loop/ecosystem diagram.
  - `two-column`: Structured incident postmortems using `columns[].sections` (`ISSUE` / `FIX` / `LONG TERM`).
- **Color Discipline in `<svg>`**: Matte dark fills `#121419` / `#1A1D24`, muted strokes `#383D47`, crisp `#FFFFFF` / `#9EA4B0` text, and **vermilion `#FF5A1F` exclusively for active compute / hot paths / KPI highlights**. Add `class="sl-flow"` on key data-flow paths for subtle ambient pulse.

### C. `apple-keynote`
- **Golden Rule**: **Zero bullet lists.** Pass the 3-second Billboard Test.
- **Signature Layouts**: `cover`, `billboard` (<= 20 words or giant `heroMetric`), `rule-of-three` (3 pillars, optionally `step: 1, 2`), `bento` (asymmetric `hero`/`wide`/`normal` rounded tiles), `closing`.

### D. `swiss-pyramid`
- **Golden Rule**: Every content slide `title` MUST be a **complete-sentence Action Title ("So What?")** so reading only the titles tells the complete argument.
- **Signature Layouts**: Borderless `two-column` & `modular-grid` (hairlines, zero box-itis), booktabs `table`, declarative `chart` exhibits, `source` citations, bottom `takeaway`.

### E. `karpathy-whiteboard`
- **Golden Rule**: Build intuition **one conceptual primitive per slide** (or reveal sequentially via `step: 1, 2` / `data-step="1"` in `<svg>`).
- **Signature Layouts**: Progressive `diagram` (`<svg>` or `chart` with cobalt `#1D4ED8`, ink `#1F242D`, amber `#B45309`, green `#15803D`), `code` walkthroughs, `two-column` comparisons, warm highlighter `takeaway`.

---

## 3. Progressive Steps, Declarative Charts & Inline SVG

- **In-Slide Steps (`step: 1, 2, ...`)**: Set `step` on `tiles`, `columns`, `metrics`, `milestones`, `heroMetric`, set `stepBullets: true`, or put `data-step="1"` on SVG `<g>` groups. Interactive viewers play steps on `→`/`Space` (`Shift+→` skips slide); thumbnails and all static exports (PDF/PNG/PPTX) always render the final complete state.
- **Declarative Charts (`chart`)**: Prefer `chart` over hand-written SVG for quantitative data (`bar`, `stacked-bar`, `horizontal-bar`, `line`, `pareto`) with `annotations` for callouts & dashed speedup arrows. Automatically styled in the locked philosophy's exact palette.
- **Inline `<svg>`**: Use for custom architectures, KV-cache pipelines, trees, and feedback loops. Always set explicit `viewBox` (e.g. `0 0 640 310`), use readable fonts (`IBM Plex Sans` / `IBM Plex Mono`), and never include `<script>` or external URLs.

---

## 4. Tools & Pluggable Export / Publish Adapters

1. **`create_deck`**: Create a brand-new deck (or full replacement) under ONE locked `philosophy` (renders inline; returns any soft lint `warnings`).
2. **`patch_slide`**: **Prefer this over `create_deck` whenever editing, inserting, deleting, duplicating, or reordering 1–2 slides** — especially when the user attaches a slide via the viewer's **`Ask AI`** button! Supports `action: "update" | "insert" | "delete" | "duplicate" | "move"`, `slideIndex` or `slideId`, partial `slide` merge, `clearFields` (e.g., `["svg"]` when switching to `chart`), preserves the locked `philosophy`, lints the updated deck, and jumps the viewer straight to the edited slide.
3. **`import_deck`**: Reverse-import an existing deck from a local `.html` / `.json` file or a remote `https://...` slide URL (automatically resolves `<iframe id="sandbox-frame">` wrapper pages and extracts `<script id="slides-deck-data">`). Preserves the deck's locked `philosophy` and automatically links matching remote publisher slugs for in-place `Sync`.
4. **`open_slides`**: Open or jump to a slide in the side pane (`aux_pane`) or global **Slides** view. The viewer also supports toggleable **`Edit`** mode (`E`) for inline text & speaker notes editing, Grid drag-and-drop slide reordering / duplicate / delete, Undo/Redo (`⌘Z`/`⌘⇧Z`), and **`Ask AI`** slide context attachment.
5. **`publish_deck`**: Export or publish via any registered adapter:
   - `local-html`: Self-contained HTML with step playback, `?embed=1`, and **Presenter View (`P` key)**.
   - `export-pdf`: Exact `960×540` 16:9 vector PDF (via local Chrome headless).
   - `export-images`: 2× (`1920×1080`) PNG per slide + composite `overview-grid.png`.
   - `export-pptx`: Hybrid native editable PowerPoint `.pptx` (native text/tables/KPIs/notes + 2× PNG embeds for SVGs & charts).
   - `agent-artifacts`: Auto-detected remote host when `aa` CLI & credentials are configured.
   - Local UI exports default to `~/Downloads/aa-slides/<deck-id>/`; pass `outputPath` to override. Pass `recordPublication: false` for temporary Visual QA renders so `/tmp/...` paths aren't persisted in deck metadata.
6. **`list_decks`**: List saved local decks, locked philosophy, exports/publications, and probed adapter status.

---

## 5. Mandatory Visual QA Review Loop (Multimodal Self-Check)

Static lint warnings cannot catch visual crowding, SVG label collisions, or awkward line wraps. Whenever `export-images` is available (check `list_decks` / `create_deck` publisher status), **run a visual inspection pass before delivering the final deck or publishing it remotely**:

1. **Render to a temporary QA folder** (never pollute `~/Downloads/aa-slides/` or deck metadata):
   - Call `publish_deck({ deckId, publisher: "export-images", outputPath: "/tmp/aa-slides-qa-<deckId>", recordPublication: false })` (or your conversation scratch directory).
   - Note: `export-images` always renders every slide in its **final complete state** (`overview-grid.png` + 2× `slide-01.png`..`slide-NN.png`).
2. **Inspect `overview-grid.png` with your vision (`read_file`)** to scan every slide at once against this 5-point checklist:
   - **No clipping or overflow**: No text cut off at slide edges, no cards/tables colliding with the bottom `takeaway` strip or footer.
   - **Clean SVG & chart geometry**: No labels overlapping boxes, arrows, or data points; readable font sizes; strict adherence to the locked philosophy's single accent color.
   - **Whitespace & hierarchy**: Generous breathing room matching the locked philosophy (e.g., radical emptiness on `apple-keynote` billboards, balanced grids on `claude-editorial` / `swiss-pyramid`).
   - **Visual rhythm**: Layouts vary naturally across slides; no monotonous walls of text.
   - **Typography & contrast**: High legibility across dark/light surfaces and CJK/Latin mixed copy.
3. **Zoom & fix in-place (max 2 passes)**:
   - For any slide with intricate SVG/charts or suspected issues, inspect its full-res `slide-NN.png` with `read_file`.
   - Fix individual slide defects surgically with **`patch_slide({ deckId, action: "update", slideIndex, slide: ... })`** (or `create_deck({ deckId, ... })` if restructuring most slides) under the **same locked philosophy**, then re-export `overview-grid.png` once (`recordPublication: false`) to verify the fix. Cap at **2 review passes** to avoid diminishing returns.
4. **Clean up & finalize**:
   - Remove the temporary `/tmp/aa-slides-qa-<deckId>` folder after QA passes.
   - Perform any requested final export (`export-pdf`, `export-pptx`, `local-html`) or remote publish (`agent-artifacts`) **after** visual QA succeeds.
   - **Fallback**: If `export-images` is unavailable (no local Chrome/Chromium), review all `warnings[]` returned by `create_deck` / `patch_slide` and manually tighten dense slides or unverified SVG coordinates.
