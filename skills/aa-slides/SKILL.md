---
name: aa-slides
description: >-
  Generate, preview, and publish 16:9 slide decks inside Antigravity using the
  `aa-slides` MCP App plugin, built around 5 immutable presentation philosophies
  (`claude-editorial`, `systems-keynote`, `apple-keynote`, `swiss-pyramid`,
  `karpathy-whiteboard`) with inline SVG schematics and pluggable export/publish
  adapters (local HTML + optional Agent Artifacts). Use whenever the user asks to
  create slides, a keynote, a pitch deck, a technical presentation, or export/publish slides.
---

# Agent Artifacts Slides (`aa-slides` v0.2)

A slide **philosophy** is NOT a color skin — it governs headline grammar, information density, layout vocabulary, diagram style, and pacing.

> **Immutable Philosophy Rule**: Commit to ONE `philosophy` before calling `create_deck`. Once a deck is created, its `philosophy` is **permanently locked** (no runtime switcher, and `create_deck` rejects changing `philosophy` on an existing `deckId`). To use a different philosophy, create a new deck.

## 1. Choose the Right Philosophy Upfront

| `philosophy` | Archetype | When to Pick It |
| :--- | :--- | :--- |
| **`claude-editorial`** *(default)* | Anthropic Artifacts / `pptx` craft | General tech & product decks, research overviews, polished everyday briefings |
| **`systems-keynote`** | SGLang Summit (Banghua Zhu) | AI infra, systems launches, benchmarks, open-source ecosystem keynotes |
| **`apple-keynote`** | Steve Jobs Billboard + Bento Grid | Product launches, vision keynotes, major feature announcements |
| **`swiss-pyramid`** | McKinsey/BCG Action-Title × Swiss Grid | Architecture trade-offs, strategy memos, RFCs meant to be read asynchronously |
| **`karpathy-whiteboard`** | Karpathy First-Principles Teaching | Tutorials, ML/algorithm internals, step-by-step mental models & code intuition |

---

## 2. Philosophy Authoring Contracts

Follow the contract for the chosen philosophy **strictly** — do not drop generic bullet lists into every deck.

### A. `claude-editorial`
- **Cadence ("Sandwich")**: Always open with dark `cover` and close with dark `closing`; keep middle slides on warm ivory.
- **Layouts**: Mix `modular-grid` (2×2 or 2×3 clean tiles), `two-column`, `metrics`, `diagram`, `table`, `code` — **never repeat the same layout back-to-back**.
- **Density**: 30–60 words/slide; keep generous whitespace; put narration into `notes`.

### B. `systems-keynote` (SGLang Summit Style)
- **Golden Rule**: *Draw the system, never bullet points about the system.* Avoid `bullets` slides.
- **Signature Layouts**:
  - `cover` & `closing`: Horizon-glow obsidian bookends with crisp short title.
  - `timeline`: Horizontal milestone axis with alternating top/bottom items (`milestones`) + optional solid vermilion `bookend` (`left` or `right`).
  - `blueprint`: Top action title + `partner` label; left ~74% **inline `<svg>` architecture/memory/data-flow schematic**; right ~26% giant vermilion `heroMetric`; bottom single-line orange `takeaway`.
  - `bento-poster`: Stacked matte dark rounded `tiles` (with compact `items`) on left + bold gradient `poster` (`kicker`, `title`, `badge`) on right.
  - `metrics` (with left `svg` chart + right 2×2 numbered `metrics` using `index`).
  - `diagram`: Full-canvas `<svg>` Pareto curve, radial ecosystem map, or `A ∞ B` system loop.
  - `two-column`: Structured engineering postmortems using `columns[].sections` (`ISSUE` / `FIX` / `LONG TERM`).
- **Color Discipline in `<svg>`**: Use matte dark fills `#121419` / `#1A1D24`, muted strokes `#383D47`, crisp `#F5F6F8` / `#9EA4B0` text, and **vermilion `#FF5A1F` exclusively for active compute, KV blocks, hot paths, or speedup highlights**.

### C. `apple-keynote`
- **Golden Rule**: **Zero bullet lists.** Pass the 3-second Billboard Test.
- **Signature Layouts**:
  - `cover` & `closing`: Centered monumental statement on pitch black.
  - `billboard`: 1 huge idea (`title` 2–7 words) or massive `heroMetric` (`value` + `label`) suspended in negative space.
  - `rule-of-three`: Exactly 3 parallel `columns` (`kicker`, big `heading`, 1-line `body`).
  - `bento`: 4–6 asymmetric rounded `tiles` (`span`: `"hero"` 2×2 for the flagship feature, `"wide"` 2×1, `"normal"` 1×1; set `accent: true` on at most 1 flagship tile).

### D. `swiss-pyramid`
- **Golden Rule**: Every content slide `title` MUST be a **complete-sentence Action Title ("So What?")** so reading only the titles tells the whole logical argument.
- **Signature Layouts**: Borderless `two-column` & `modular-grid` (MECE buckets separated by hairlines, no box-itis), booktabs `table` with `highlightRow`, `diagram` exhibits, `source` citation line, and bottom `takeaway` kicker.
- **Density**: 50–90 crisp words/slide (readable asynchronously as a Slidedoc).

### E. `karpathy-whiteboard`
- **Golden Rule**: Build intuition **one conceptual primitive per slide** — never dump the whole system on slide 1.
- **Signature Layouts**: Progressive `diagram` (`<svg>` block/tensor schematics on light ground using cobalt `#1D4ED8`, ink `#1F242D`, amber `#B45309`, green `#15803D`), `code` walkthroughs with `codeCaption`, `two-column` (before vs. after mental model), and warm highlighter `takeaway` ("Key intuition: …").

---

## 3. Inline `<svg>` Schematic Guidelines (Zero External Deps, Strict CSP Safe)

When crafting an inline `<svg>` for `blueprint`, `diagram`, `metrics`, or `cover`:
- Always declare an explicit integer `viewBox` (e.g. `viewBox="0 0 640 340"` for `blueprint`, `viewBox="0 0 840 340"` for full `diagram`, `viewBox="0 0 460 320"` for `metrics` chart).
- Use `font-family="IBM Plex Sans, -apple-system, sans-serif"` or `"IBM Plex Mono, monospace"` with readable font sizes (`11–16` in viewBox units) and ample padding so labels never clip or overlap boxes.
- **Never** include `<script>`, `<foreignObject>`, `<style>`, `on*` handlers, or external URLs (all sanitized automatically).
- Keep diagrams crisp and geometric: rounded rectangles (`rx="6"`), clean directional arrows (`<defs><marker ...>`), consistent spacing, and strict adherence to the locked philosophy's single accent color.

---

## 4. Tool Workflow & Pluggable Publishers

1. **`create_deck`**: Generate the deck under ONE chosen `philosophy` (renders inline in chat). Pass `deckId` to update slides in-place under the **same** locked philosophy.
2. **`open_slides`**: Open or jump to a slide (`{ deckId, slideIndex }`) in the Antigravity side pane (`aux_pane`) or global **Slides** view.
3. **`publish_deck`**: Export or publish a saved deck through the pluggable publisher registry:
   - `publisher: "agent-artifacts"` — Auto-detected when the local `aa` CLI and credentials exist; publishes or updates in-place (default `unlisted`; pass `visibility: "published"` only when requested).
   - `publisher: "local-html"` — Built-in zero-dependency standalone HTML exporter (writes to `outputPath` or plugin exports directory; always available on any machine).
   - If `publisher` is omitted, defaults to the first available remote publisher and gracefully falls back to `local-html`.
4. **`list_decks`**: List saved local decks, locked philosophy, publications, and probed publisher availability.
