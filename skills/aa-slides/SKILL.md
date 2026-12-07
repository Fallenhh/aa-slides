---
name: aa-slides
description: >-
  Generate, preview, inline-edit, import, animate, and export 16:9 slide decks inside
  Antigravity using the `aa-slides` MCP App plugin, built around interactive Audience
  Knowledge Frontier calibration (shallow-to-deep probing), 5 immutable presentation
  philosophies (`claude-editorial`, `systems-keynote`, `apple-keynote`,
  `swiss-pyramid`, `karpathy-whiteboard`), 3-layer philosophy-native motion,
  declarative SVG charts, inline SVG schematics, targeted `patch_slide` + Ask AI
  editing, round-trip `import_deck`, Presenter View, and pluggable exporters (HTML,
  PDF, 2x PNG + Overview Grid, Hybrid Editable PPTX, and optional Agent Artifacts).
  Use whenever the user asks to create slides, revise or patch specific slides,
  import an existing deck, or export/publish slides.
---

# Slides Plugin (`aa-slides` v0.5)

Great decks are shaped by two locked decisions **before** writing a single slide:
1. **Who is in the room** (their exact *knowledge frontier*, calibrated via shallow-to-deep probing after reading the source material).
2. **Which presentation philosophy** governs the deck's visual grammar, density, layout vocabulary, and motion cadence.

> **Immutable Philosophy Rule**: Commit to ONE `philosophy` before calling `create_deck`. Once a deck is created, its `philosophy` is **permanently locked** (no runtime switcher, and `create_deck` rejects changing `philosophy` on an existing `deckId`). To use a different philosophy, create a new deck.

---

## 1. Audience Knowledge Frontier Calibration (Pre-Authoring Probe)

The exact same source material should produce **completely different decks** depending on the audience's background (e.g., an AI-curious general audience vs. AI Infra engineers/researchers vs. RL Infra specialists). Never guess depth blindly or ask a vague *"Who is your audience?"*.

### When to Run vs. Skip
- **Run by default** whenever creating a **new deck** from source material (paper, RFC, URL, doc, repo, or technical topic) and the user has not already specified the audience's technical baseline.
- **Skip** when:
  - Patching or refining an existing deck (`patch_slide`).
  - The user already gave an explicit audience & depth brief (or explicitly said *"skip questions and generate directly"*).
  - Running inside a non-interactive background subagent (instead, state the assumed audience tier clearly in the final summary).

### Interactive Shallow-to-Deep Probing Protocol ("Grill-Me" Style)

1. **Read the source material completely first** (fetch URL / read files / inspect codebase) *before* asking the user anything.
2. **Extract a 4-tier Concept Ladder (Shallow → Deep)** directly from the real concepts in that material.
   *Example ladder for a cross-WAN RL weight-sync systems paper:*
   - **Tier 1 (General / AI-Curious)**: What an LLM is, and that models are trained & served on GPU clusters.
   - **Tier 2 (Broad Engineering / ML Practitioner)**: Pretraining vs. RL post-training, weight quantization (`BF16` / `FP8` / `INT4`), cloud network bandwidth costs.
   - **Tier 3 (AI Systems / Infra Engineer)**: Disaggregated trainer-vs-rollout clusters, All-Reduce vs. 1-to-N broadcast, serving engines (`vLLM` / `SGLang`), cross-region WAN egress bottlenecks.
   - **Tier 4 (Domain Specialist — e.g. RL Infra)**: Async off-policy RL (`logp_old`, importance sampling), sparse XOR delta coalescing over native quantized weights, scale hysteresis, lock-free CUDA Graph patching (`atomicXor`).
3. **Probe interactively from shallow to deep via the harness's choice UI (`ask_question`) — one frontier checkpoint at a time**:
   - **Always use the interactive multiple-choice tool (`ask_question`) when available** so the user can calibrate with a single click instead of typing paragraphs (fall back to plain text only in environments without a choice UI).
   - At each tier, ask **one crisp question** anchored in real concepts from the source material with **3 graduated familiarity choices** (never a bare yes/no):
     - *Familiar (assume known — probe deeper)*
     - *High-level / partial (frontier is right here — build a visual bridge)*
     - *Unfamiliar (below-floor — explain from scratch with analogies)*
   - **Shallow → Deep Progression**:
     - **Checkpoint 1 (Foundational / Tier 1)**: e.g. *"Do you expect the audience to already understand **how LLMs work and that training/inference runs on GPU clusters**?"*
     - **If Familiar → Checkpoint 2 (Broad ML / Infra / Tier 2)**: e.g. *"How familiar are they with **AI infra fundamentals** (RL post-training vs. pretraining, BF16/FP8/INT4 quantization, cloud WAN bandwidth costs)?"*
     - **If Familiar again → Checkpoint 3 (Domain Specialist / Tier 3→4)**: e.g. *"How familiar are they with **RL post-training infra** (disaggregated trainer/rollout clusters, async `logp_old`/TIS, weight-sync bottlenecks)?"*
   - **Stop immediately** as soon as the user selects *High-level / partial* or *Unfamiliar* (or completes Checkpoint 3) — you have located the exact **knowledge frontier**!
   - Keep it fast (**1–3 clickable rounds max**; optionally include a quick *Presentation Goal* choice on the final checkpoint if helpful to confirm the narrative arc).
4. **Translate the Calibrated Frontier into Deck Design**:

| Calibrated Frontier | Below Frontier (Skip — Assumed Known) | At Frontier (1 Crisp Bridge Slide) | Above Frontier (Depth & Visuals) | Best-Fit Philosophies |
| :--- | :--- | :--- | :--- | :--- |
| **Tier 1 · General / Curious** | None | Everyday mental model & why the problem matters | High-level conceptual flow, 1–2 headline numbers, zero low-level jargon or kernel names | `apple-keynote`, `claude-editorial` |
| **Tier 2 · Broad Tech / ML** | Basic LLM & training concepts | Core tension + high-level architecture | Clean 3–5 box system diagram + simple cost/speedup bar chart; skip bit-level mechanics | `claude-editorial`, `karpathy-whiteboard`, `swiss-pyramid` |
| **Tier 3 · AI Infra Engineer / Researcher** | Distributed training/serving, quantization, cloud egress | 1-slide domain bridge (e.g. why RL flips WAN topology) | Multi-node SVG blueprints, comparative tables, stacked-bar/Pareto charts; explain niche RL terms inline | `systems-keynote`, `swiss-pyramid`, `karpathy-whiteboard` |
| **Tier 4 · Domain Specialist** | Entire domain primer & textbook definitions | Open directly on the unsolved bottleneck / gap | Full protocol invariants, bit-level/kernel mechanics, precision-vs-accuracy curves, kill-gate ablations | `systems-keynote`, `swiss-pyramid` |

- **Three Hard Calibration Rules**:
  1. **Never lecture below the frontier**: Wasting Slide 2 explaining "What is an LLM?" to AI Infra engineers signals mismatch.
  2. **Always build a visual bridge right at the frontier**: Dedicate 1 clear visual slide connecting what the audience already knows to the deck's core tension.
  3. **Unpack above-frontier innovations progressively**: For deeper technical ideas, either abstract away sub-layer mechanics (Tiers 1–2) or reveal them step-by-step via `step: 1, 2` / `karpathy-whiteboard` intuition (Tiers 3–4).
- Confirm the calibrated **Audience Frontier + Locked Philosophy + Slide Arc** briefly (2–3 lines) and proceed to `create_deck`.

---

## 2. Choose the Right Philosophy Upfront

| `philosophy` | Archetype | Motion Cadence | When to Pick It |
| :--- | :--- | :--- | :--- |
| **`claude-editorial`** *(default)* | Anthropic Artifacts / `pptx` craft | 180ms calm fade-rise | General tech & product decks, research overviews |
| **`systems-keynote`** | SGLang Summit (Banghua Zhu) | 180ms rise + `sl-flow` SVG pulse | AI infra, systems launches, benchmarks, summit keynotes |
| **`apple-keynote`** | Steve Jobs Billboard + Bento Grid | 240ms cross-fade + micro-scale | Product launches, vision keynotes, major feature reveals |
| **`swiss-pyramid`** | McKinsey/BCG Action-Title × Swiss Grid | 70ms crisp cut (zero jitter) | Architecture trade-offs, strategy memos, async Slidedocs |
| **`karpathy-whiteboard`** | Karpathy First-Principles Teaching | 160ms step shift + `sl-flow` | Tutorials, ML/algorithm internals, code intuition |

---

## 3. Philosophy Authoring Contracts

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

## 4. Progressive Steps, Declarative Charts & Inline SVG

- **In-Slide Steps (`step: 1, 2, ...`)**: Set `step` on `tiles`, `columns`, `metrics`, `milestones`, `heroMetric`, set `stepBullets: true`, or put `data-step="1"` on SVG `<g>` groups. Interactive viewers play steps on `→`/`Space` (`Shift+→` skips slide); thumbnails and all static exports (PDF/PNG/PPTX) always render the final complete state.
- **Declarative Charts (`chart`)**: Prefer `chart` over hand-written SVG for quantitative data (`bar`, `stacked-bar`, `horizontal-bar`, `line`, `pareto`) with `annotations` for callouts & dashed speedup arrows. Automatically styled in the locked philosophy's exact palette.
- **Inline `<svg>`**: Use for custom architectures, KV-cache pipelines, trees, and feedback loops. Always set explicit `viewBox` (e.g. `0 0 640 310`), use readable fonts (`IBM Plex Sans` / `IBM Plex Mono`), and never include `<script>` or external URLs.

---

## 5. Tools & Pluggable Export / Publish Adapters

1. **`create_deck`**: Create a brand-new deck (or full replacement) under ONE locked `philosophy` (renders inline; returns any soft lint `warnings`).
2. **`patch_slide`**: **Prefer this over `create_deck` whenever editing, inserting, deleting, duplicating, or reordering 1–2 slides** — especially when the user attaches a slide via the viewer's **`Ask AI`** button! Supports `action: "update" | "insert" | "delete" | "duplicate" | "move"`, `slideIndex` or `slideId`, partial `slide` merge, `clearFields` (e.g., `["svg"]` when switching to `chart`), preserves the locked `philosophy`, lints the updated deck, and jumps the viewer straight to the edited slide.
3. **`import_deck`**: Reverse-import an existing deck from a local `.html` / `.json` file or a remote `https://...` slide URL (automatically resolves `<iframe id="sandbox-frame">` wrapper pages and extracts `<script id="slides-deck-data">`). Preserves the deck's locked `philosophy` and automatically links matching remote publisher slugs for in-place `Sync`.
4. **`open_slides`**: Open or jump to a slide in the side pane (`aux_pane`) or global **Slides** view. The viewer also supports toggleable **`Edit`** mode (`E`) for inline text & speaker notes editing, Grid drag-and-drop slide reordering / duplicate / delete, Undo/Redo (`⌘Z`/`⌘⇧Z`), and **`Ask AI`** slide context attachment.
5. **`publish_deck`**: Export or publish via any registered adapter:
   - `local-html`: Self-contained HTML with step playback, `?embed=1`, and **Presenter View (`P` key)**.
   - `export-pdf`: Exact `960×540` 16:9 vector PDF (via local Chrome headless).
   - `export-images`: 2× (`1920×1080`) PNG per slide + composite `overview-grid.png`.
   - `export-pptx`: Hybrid native editable PowerPoint `.pptx` (native text/tables/KPIs/notes + 2× PNG embeds for SVGs & charts).
   - `agent-artifacts`: Auto-detected remote host when `aa` CLI & credentials are configured. Supports `visibility: "unlisted"` (Upload — unlisted link, hidden from gallery) vs. `visibility: "published"` (Publish — visible in the public gallery), plus an editable/auto-suggested readable kebab-case `slug` (never mid-word truncated).
   - Local UI exports default to `~/Downloads/aa-slides/<deck-id>/`; pass `outputPath` to override. Pass `recordPublication: false` for temporary Visual QA renders so `/tmp/...` paths aren't persisted in deck metadata.
6. **`list_decks`**: List saved local decks, locked philosophy, exports/publications, and probed adapter status.

---

## 6. Mandatory Visual QA Review Loop (Multimodal Self-Check)

Static lint warnings cannot catch visual crowding, SVG label collisions, or awkward line wraps. Whenever `export-images` is available (check `list_decks` / `create_deck` publisher status), **run a visual inspection pass before delivering the final deck or publishing it remotely**:

1. **Render to a temporary QA folder** (never pollute `~/Downloads/aa-slides/` or deck metadata):
   - Call `publish_deck({ deckId, publisher: "export-images", outputPath: "/tmp/aa-slides-qa-<deckId>", recordPublication: false })` (or your conversation scratch directory).
   - Note: `export-images` always renders every slide in its **final complete state** (`overview-grid.png` + 2× `slide-01.png`..`slide-NN.png`).
2. **Inspect `overview-grid.png` with your vision (`read_file`)** to scan every slide at once against this 6-point checklist:
   - **No clipping or overflow**: No text cut off at slide edges, no cards/tables colliding with the bottom `takeaway` strip or footer.
   - **No orphan words or avoidable extra line wraps (anti-widow check)**: Carefully inspect every headline, subtitle, `lead`, card body, `sections[].text`, KPI `detail`, table cell, and `takeaway` strip for **dangling 1–2 word orphan lines** (where a sentence barely exceeds its container width and spills just a single word like `"sync."`, `"Gbps"`, `"norm"`, or `"coalescing"` onto an extra line). Whenever spotted, **tighten or rephrase by 1–3 words via `patch_slide`** so the copy fits cleanly on 1 line (or wraps evenly across 2 balanced lines) rather than leaving an awkward stub line.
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
