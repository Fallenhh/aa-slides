# `aa-slides` — Philosophy-First Slides Plugin for Antigravity

An **Antigravity MCP App plugin** that generates and presents 16:9 slide decks directly inside Antigravity (inline in chat, in the side pane, or full-page from the sidebar), built around **5 immutable presentation philosophies**, CSP-safe inline SVG schematics, and **pluggable export/publish adapters**.

---

## Core Idea: Philosophy ≠ Color Skin

A slide theme is not a runtime CSS color swap — it is a complete **communication philosophy** governing headline grammar, information density, spatial layout primitives, diagram style, and pacing.

- You choose **one philosophy upfront** when creating a deck.
- Once created, **the deck's philosophy is permanently locked** (no runtime theme switcher in the viewer or exported HTML, and updating an existing `deckId` rejects changing its philosophy).
- Every slide renders inside a fixed `960×540` logical coordinate canvas scaled via `ResizeObserver`, so decks look identical across inline cards, narrow side panes, and fullscreen monitors.

---

## 5 Built-in Presentation Philosophies

| Philosophy | Inspiration | Core Visual Grammar | Best For |
| :--- | :--- | :--- | :--- |
| **`claude-editorial`** *(default)* | Anthropic Artifacts & `pptx` skill | Dark cover/closing "sandwich" framing warm ivory content slides, modular grids, zero decorative title underlines or bullet walls | Everyday tech/product decks, research walkthroughs |
| **`systems-keynote`** | SGLang Summit (Banghua Zhu) | Obsidian black canvas, single vermilion `#FF5A1F` semantic accent, 3-zone engineering blueprints (inline SVG schematic + right hero KPI + bottom takeaway), panoramic timelines, progressive Bento + gradient poster | AI systems, infra launches, benchmarks, summit keynotes |
| **`apple-keynote`** | Steve Jobs Billboard + Bento Grid | Zero bullets; 3-second Billboard beats, Rule of Three, and asymmetric rounded Bento Grids | Product launches, vision keynotes, major feature reveals |
| **`swiss-pyramid`** | McKinsey/BCG Action-Title × Swiss Grid | Complete-sentence MECE action headlines, borderless mathematical grids (no box-itis), booktabs tables, source citations | Strategy memos, architecture RFCs, async Slidedocs |
| **`karpathy-whiteboard`** | Andrej Karpathy (*Zero to Hero*) | Warm dot-grid notebook paper, first-principles step-by-step mental models, annotated SVG diagrams, highlighter intuition takeaways | Technical tutorials, ML/systems teaching, workshops |

---

## Quick Start (Install into Antigravity)

Requirements: **Node.js 20+**

```bash
git clone https://github.com/Fallenhh/aa-slides.git ~/.gemini/config/plugins/aa-slides
cd ~/.gemini/config/plugins/aa-slides
npm install
npm run build
```

Antigravity discovers `~/.gemini/config/plugins/aa-slides/` automatically — no manual registration or restart required. Once loaded:

- Ask Antigravity in chat to generate a deck with any of the 5 philosophies (renders inline immediately).
- Open the full-height viewer anytime from the side pane **`+ → Slides`** menu or left sidebar **Slides** entry.
- Keyboard shortcuts: `←` / `→` / `Space` navigate, `G` thumbnail grid, `N` speaker notes, `F` fullscreen (in exported HTML).

---

## Decoupled, Pluggable Publisher Architecture

The slide engine (`src/schema.ts`, `src/renderer.ts`, `src/app.ts`) is **100% host-agnostic** and has zero hardcoded hosting endpoints. Export and remote publishing live behind the [`SlidePublisher`](src/publishers/types.ts) interface in `src/publishers/`:

- **`local-html`** *(built-in, always available)* — Exports a zero-dependency, self-contained single-file `.html` presentation (strict opaque-sandbox CSP safe, supports `?embed=1`, and embeds canonical deck JSON in `<script type="application/json" id="slides-deck-data">`).
- **`agent-artifacts`** *(optional, auto-detected)* — Automatically activates when the [`aa`](https://github.com/Fallenhh/agent-artifacts) CLI binary and credentials (`~/.config/aa/config.json` or `ARTIFACTS_URL` + `ARTIFACTS_API_KEY`) are present on the machine. Dynamically derives the display host from your config URL and supports in-place updates via `aa edit --file`. Cleanly hides itself on machines without `aa`.

To add a new destination (e.g. Cloudflare Pages, GitHub Pages, PDF, or PPTX), implement `SlidePublisher` (`probe()` + `publish()`) in `src/publishers/` and register it in `src/server.ts`.

---

## Project Layout

```text
aa-slides/
├── plugin.json                # Antigravity plugin manifest
├── mcp_config.json            # Launches MCP App server with ${PLUGIN_ROOT} & ${PLUGIN_DATA}
├── bin/aa-slides-server       # Portable Node launcher (resolves Homebrew / system PATH)
├── assets/logo.svg            # Plugin icon
├── skills/aa-slides/SKILL.md  # Authoring contracts for all 5 philosophies + SVG rules
├── scripts/build.mjs          # Bundles dist/server.mjs and single-file dist/viewer.html
└── src/
    ├── schema.ts              # DeckRecord, 5 locked philosophies, 17 semantic layouts
    ├── renderer.ts            # 960x540 renderer, SVG sanitizer, standalone HTML exporter
    ├── server.ts              # MCP server (create_deck, open_slides, publish_deck, list_decks)
    ├── app.ts                 # MCP App viewer client (@modelcontextprotocol/ext-apps)
    └── publishers/
        ├── types.ts           # SlidePublisher interface
        ├── registry.ts        # Adapter discovery & fallback resolver
        ├── local-html.ts      # Always-available standalone HTML exporter
        └── agent-artifacts.ts # Optional auto-detected Agent Artifacts (`aa` CLI) adapter
```

---

## Development

```bash
npm run typecheck
npm run build
```

Set `AA_SLIDES_VIEWER_HTML=/path/to/viewer.html` to iterate on UI edits without restarting the MCP server.

## License

MIT
