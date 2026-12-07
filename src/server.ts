import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  RESOURCE_MIME_TYPE,
  registerAppResource,
  registerAppTool,
} from "@modelcontextprotocol/ext-apps/server";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { importDeckFromSource } from "./importer.js";
import { lintDeck } from "./linter.js";
import { createAgentArtifactsPublisher } from "./publishers/agent-artifacts.js";
import { createImagesPublisher } from "./publishers/images.js";
import { createLocalHtmlPublisher } from "./publishers/local-html.js";
import { createPdfPublisher } from "./publishers/pdf.js";
import { createPptxPublisher } from "./publishers/pptx.js";
import { PublisherRegistry } from "./publishers/registry.js";
import { exportStandaloneHtml } from "./renderer.js";
import {
  type DeckRecord,
  type DeckSummary,
  type DeckWarning,
  PHILOSOPHIES,
  PHILOSOPHY_IDS,
  type PhilosophyId,
  type PublicationRecord,
  type Slide,
  SlideInputSchema,
  type ViewerPayload,
  normalizePhilosophy,
  slugify,
  toDeckSummary,
} from "./schema.js";

const APP_URI = "ui://aa-slides/viewer.html";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SlidePatchSchema = SlideInputSchema.partial();

function parseDataDir(): string {
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith("--data-dir=")) {
      const val = arg.slice("--data-dir=".length).trim();
      if (val) return val;
    }
    if (arg.startsWith("--data_dir=")) {
      const val = arg.slice("--data_dir=".length).trim();
      if (val) return val;
    }
  }
  if (process.env.AA_SLIDES_DATA_DIR?.trim()) {
    return process.env.AA_SLIDES_DATA_DIR.trim();
  }
  return path.join(os.homedir(), ".gemini", "config", "plugins", "aa-slides", ".data");
}

const DATA_DIR = parseDataDir();
const DECKS_DIR = path.join(DATA_DIR, "decks");

const publisherRegistry = new PublisherRegistry([
  createAgentArtifactsPublisher(),
  createLocalHtmlPublisher(),
  createPdfPublisher(),
  createImagesPublisher(),
  createPptxPublisher(),
]);

async function ensureDecksDir(): Promise<void> {
  await fs.mkdir(DECKS_DIR, { recursive: true });
}

function deckFilePath(deckId: string): string {
  const safeId = deckId.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeId) throw new Error(`Invalid deck ID: ${deckId}`);
  return path.join(DECKS_DIR, `${safeId}.json`);
}

function hydrateDeck(raw: unknown): DeckRecord | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.slides) || obj.slides.length === 0) return null;

  const title = typeof obj.title === "string" && obj.title.trim() ? obj.title.trim() : "Untitled Deck";
  const rawId = typeof obj.id === "string" ? obj.id.replace(/[^a-zA-Z0-9_-]/g, "") : "";
  const id = rawId || `${slugify(title, "deck")}-${crypto.randomBytes(2).toString("hex")}`;

  const philosophy = normalizePhilosophy(
    typeof obj.philosophy === "string"
      ? obj.philosophy
      : typeof obj.theme === "string"
        ? obj.theme
        : undefined,
  );

  const publications: Record<string, PublicationRecord> = {};
  if (obj.publications && typeof obj.publications === "object" && !Array.isArray(obj.publications)) {
    for (const [k, v] of Object.entries(obj.publications as Record<string, unknown>)) {
      if (v && typeof v === "object") {
        publications[k] = v as PublicationRecord;
      }
    }
  }
  if (
    !publications["agent-artifacts"] &&
    obj.published &&
    typeof obj.published === "object" &&
    !Array.isArray(obj.published)
  ) {
    const legacy = obj.published as Record<string, unknown>;
    if (typeof legacy.url === "string" && typeof legacy.slug === "string") {
      publications["agent-artifacts"] = {
        provider: "agent-artifacts",
        label: "Agent Artifacts",
        id: String(legacy.id || legacy.slug),
        slug: legacy.slug,
        url: legacy.url,
        visibility: legacy.visibility === "published" ? "published" : "unlisted",
        publishedAt:
          typeof legacy.publishedAt === "string"
            ? legacy.publishedAt
            : new Date().toISOString(),
        meta: legacy.sandboxUrl ? { sandboxUrl: legacy.sandboxUrl } : undefined,
      };
    }
  }

  const slides: Slide[] = (obj.slides as Record<string, unknown>[]).map((s, idx) => ({
    ...(s as unknown as Slide),
    id:
      typeof s?.id === "string" && s.id.trim()
        ? s.id.trim()
        : `s-${idx + 1}`,
    layout: (typeof s?.layout === "string" ? s.layout : "modular-grid") as Slide["layout"],
    title: typeof s?.title === "string" ? s.title : `Slide ${idx + 1}`,
  }));

  return {
    id,
    title,
    subtitle: typeof obj.subtitle === "string" ? obj.subtitle : undefined,
    author: typeof obj.author === "string" ? obj.author : undefined,
    philosophy,
    tags: Array.isArray(obj.tags) ? obj.tags.map(String) : [],
    slides,
    createdAt: typeof obj.createdAt === "string" ? obj.createdAt : new Date().toISOString(),
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : new Date().toISOString(),
    publications,
  };
}

async function saveDeck(deck: DeckRecord): Promise<void> {
  await ensureDecksDir();
  const target = deckFilePath(deck.id);
  const tmp = `${target}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(deck, null, 2) + "\n", "utf-8");
  await fs.rename(tmp, target);
}

async function readDeck(deckId: string): Promise<DeckRecord | null> {
  try {
    const raw = await fs.readFile(deckFilePath(deckId), "utf-8");
    return hydrateDeck(JSON.parse(raw));
  } catch {
    return null;
  }
}

async function listAllDecks(): Promise<DeckRecord[]> {
  await ensureDecksDir();
  const entries = await fs.readdir(DECKS_DIR);
  const decks: DeckRecord[] = [];
  for (const name of entries) {
    if (!name.endsWith(".json")) continue;
    try {
      const raw = await fs.readFile(path.join(DECKS_DIR, name), "utf-8");
      const hydrated = hydrateDeck(JSON.parse(raw));
      if (hydrated) decks.push(hydrated);
    } catch {
      // Ignore unreadable files
    }
  }
  decks.sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
  return decks;
}

async function listDeckSummaries(): Promise<DeckSummary[]> {
  const all = await listAllDecks();
  return all.map(toDeckSummary);
}

async function resolveDeck(deckId?: string): Promise<DeckRecord | null> {
  if (deckId) return readDeck(deckId);
  const all = await listAllDecks();
  return all[0] ?? null;
}

function resolveSlideIndex(deck: DeckRecord, slideIndex?: number, slideId?: string): number {
  if (typeof slideIndex === "number" && Number.isInteger(slideIndex)) {
    return slideIndex;
  }
  if (slideId) {
    return deck.slides.findIndex((s) => s.id === slideId);
  }
  return -1;
}

function generateSlideId(deck: DeckRecord): string {
  const used = new Set(deck.slides.map((s) => s.id));
  let n = deck.slides.length + 1;
  while (used.has(`s-${n}`)) n += 1;
  return `s-${n}`;
}

async function loadViewerHtml(): Promise<string> {
  const customPath = process.env.AA_SLIDES_VIEWER_HTML?.trim();
  const htmlPath = customPath || path.resolve(__dirname, "viewer.html");
  return fs.readFile(htmlPath, "utf-8");
}

function formatWarnings(warnings: DeckWarning[]): string {
  if (!warnings.length) return "";
  const lines = warnings.map(
    (w) =>
      `  - [${w.severity.toUpperCase()}] Slide ${w.slideIndex + 1} ("${w.slideTitle}") [${w.rule}]: ${w.message}`,
  );
  return `\n- Quality hints (${warnings.length}):\n${lines.join("\n")}`;
}

function buildTextSummary(deck: DeckRecord, prefix: string, warnings: DeckWarning[] = []): string {
  const meta = PHILOSOPHIES[deck.philosophy];
  const lines = [
    `${prefix}: "${deck.title}"`,
    `- Deck ID: ${deck.id}`,
    `- Philosophy (locked): ${deck.philosophy} (${meta.name}) | Slides: ${deck.slides.length}`,
  ];
  for (const pub of Object.values(deck.publications)) {
    const target = pub.url || pub.filePath || pub.id;
    lines.push(
      `- Output [${pub.provider}]: ${target}${pub.visibility ? ` (${pub.visibility})` : ""}`,
    );
  }
  lines.push(
    `- Outline: ${deck.slides.map((s, i) => `${i + 1}. [${s.layout}] ${s.title}`).join(" | ")}`,
  );
  return lines.join("\n") + formatWarnings(warnings);
}

function makeViewerResponse(
  text: string,
  payload: ViewerPayload,
): { content: [{ type: "text"; text: string }]; structuredContent: Record<string, unknown> } {
  return {
    content: [{ type: "text", text }],
    structuredContent: payload as unknown as Record<string, unknown>,
  };
}

const server = new McpServer({
  name: "aa-slides",
  version: "0.5.0",
});

// 1. Register the self-contained MCP App HTML resource
registerAppResource(
  server,
  "Interactive Slides Viewer",
  APP_URI,
  {
    description:
      "Interactive 16:9 slide deck viewer with locked philosophies, inline editing, Ask AI slide context attachment, step animations, declarative charts, and pluggable exporters.",
    _meta: {
      ui: {
        prefersBorder: false,
      },
    },
  },
  async () => ({
    contents: [
      {
        uri: APP_URI,
        mimeType: RESOURCE_MIME_TYPE,
        text: await loadViewerHtml(),
        _meta: {
          ui: {
            prefersBorder: false,
          },
        },
      },
    ],
  }),
);

// 2. create_deck — create or replace a full slide deck under a locked philosophy
registerAppTool(
  server,
  "create_deck",
  {
    title: "Create Slide Deck",
    description:
      "Generate and save a 16:9 slide deck under ONE immutable presentation philosophy (claude-editorial, systems-keynote, apple-keynote, swiss-pyramid, karpathy-whiteboard). For targeted edits to 1–2 slides of an existing deck, prefer `patch_slide` instead of rewriting the whole deck.",
    inputSchema: {
      title: z.string().min(1).describe("Presentation title"),
      subtitle: z.string().optional().describe("Optional deck subtitle"),
      author: z.string().optional().describe("Optional presenter / author name"),
      philosophy: z
        .enum(PHILOSOPHY_IDS)
        .optional()
        .describe(
          "Presentation philosophy (locked once created): claude-editorial (default) | systems-keynote | apple-keynote | swiss-pyramid | karpathy-whiteboard",
        ),
      tags: z.array(z.string()).optional().describe("Optional tags for publishing"),
      slides: z
        .array(SlideInputSchema)
        .min(1)
        .describe("Ordered list of slides authored specifically for the chosen philosophy"),
      deckId: z
        .string()
        .optional()
        .describe(
          "Existing deckId to update in place (its philosophy is permanently locked and cannot change)",
        ),
      publish: z
        .boolean()
        .optional()
        .describe("If true, immediately publish/export using the selected or default adapter"),
      publisher: z
        .string()
        .optional()
        .describe(
          "Publisher/exporter ID when publish=true: 'agent-artifacts' | 'local-html' | 'export-pdf' | 'export-images' | 'export-pptx'",
        ),
      visibility: z
        .enum(["unlisted", "published"])
        .optional()
        .describe("Visibility for remote publishers when publish=true (default: unlisted)"),
      slug: z
        .string()
        .optional()
        .describe("Optional custom URL slug for remote publishers when publish=true"),
      outputPath: z
        .string()
        .optional()
        .describe("Optional output file or directory path for local exporters"),
    },
    _meta: {
      ui: {
        resourceUri: APP_URI,
      },
    },
  },
  async (args) => {
    const now = new Date().toISOString();
    const existing = args.deckId ? await readDeck(args.deckId) : null;

    if (existing && args.philosophy && args.philosophy !== existing.philosophy) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: `Philosophy is locked to "${existing.philosophy}" for deck "${existing.id}". Once a deck has been started, its philosophy cannot be switched — create a new deck (omit deckId) to use "${args.philosophy}".`,
          },
        ],
      };
    }

    const philosophy: PhilosophyId =
      existing?.philosophy ?? normalizePhilosophy(args.philosophy);

    const id =
      existing?.id ||
      args.deckId?.replace(/[^a-zA-Z0-9_-]/g, "") ||
      `${slugify(args.title, "deck")}-${crypto.randomBytes(2).toString("hex")}`;

    const slides: Slide[] = args.slides.map((s, idx) => ({
      ...s,
      id: s.id?.trim() || `s-${idx + 1}`,
      layout: s.layout || "modular-grid",
    }));

    const deck: DeckRecord = {
      id,
      title: args.title.trim(),
      subtitle: args.subtitle?.trim() || existing?.subtitle,
      author: args.author?.trim() || existing?.author,
      philosophy,
      tags: args.tags ?? existing?.tags ?? [],
      slides,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      publications: existing?.publications ? { ...existing.publications } : {},
    };

    await saveDeck(deck);

    const warnings = lintDeck(deck);

    let publishNote = "";
    if (args.publish) {
      const { adapter } = await publisherRegistry.resolve(args.publisher);
      const html = exportStandaloneHtml(deck);
      const record = await adapter.publish(deck, html, deck.publications[adapter.id], {
        slug: args.slug,
        visibility: args.visibility,
        outputPath: args.outputPath,
      });
      deck.publications[adapter.id] = record;
      deck.updatedAt = new Date().toISOString();
      await saveDeck(deck);
      publishNote = `\nExported/Published via ${adapter.id}: ${record.url || record.filePath}`;
    }

    const [decks, publishers] = await Promise.all([
      listDeckSummaries(),
      publisherRegistry.probeAll(),
    ]);
    const text =
      buildTextSummary(deck, existing ? "Updated slide deck" : "Created slide deck", warnings) +
      publishNote;

    return makeViewerResponse(text, {
      deck,
      decks,
      publishers,
      warnings,
      initialSlide: 0,
    });
  },
);

// 3. patch_slide — surgical single-slide edit, insert, delete, duplicate, or move (preserves locked philosophy)
registerAppTool(
  server,
  "patch_slide",
  {
    title: "Patch Single Slide",
    description:
      "Surgically update, insert, delete, duplicate, or move a single slide inside an existing deck without regenerating the whole presentation. Preserves the deck's locked philosophy and jumps the viewer directly to the modified slide.",
    inputSchema: {
      deckId: z.string().optional().describe("Deck ID (defaults to most recent deck)"),
      action: z
        .enum(["update", "insert", "delete", "duplicate", "move"])
        .default("update")
        .describe("Mutation type: update (merge/replace slide fields) | insert | delete | duplicate | move"),
      slideIndex: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe("0-based target slide index (for insert, omit to append at end)"),
      slideId: z
        .string()
        .optional()
        .describe("Optional stable slide ID (alternative to slideIndex)"),
      toIndex: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe("0-based destination index (required for action='move')"),
      slide: SlidePatchSchema.optional().describe(
        "Partial or full slide payload. For 'update', provided fields are merged into the existing slide; for 'insert', must include at least 'title'.",
      ),
      clearFields: z
        .array(z.string())
        .optional()
        .describe("Optional top-level slide field names to remove during 'update' (e.g. ['svg', 'bullets'] when switching to 'chart')"),
      deckTitle: z.string().optional().describe("Optional new presentation title"),
    },
    _meta: {
      ui: {
        resourceUri: APP_URI,
      },
    },
  },
  async (args) => {
    const deck = await resolveDeck(args.deckId);
    if (!deck) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: args.deckId ? `Deck "${args.deckId}" not found.` : "No slide decks found.",
          },
        ],
      };
    }

    const action = args.action || "update";
    let focusIndex = 0;
    let verb = "Patched slide";

    if (args.deckTitle?.trim()) {
      deck.title = args.deckTitle.trim();
    }

    if (action === "insert") {
      if (!args.slide || !args.slide.title) {
        return {
          isError: true,
          content: [{ type: "text", text: "action='insert' requires `slide` with at least `title`." }],
        };
      }
      const insertAt =
        typeof args.slideIndex === "number"
          ? Math.max(0, Math.min(deck.slides.length, args.slideIndex))
          : deck.slides.length;
      const newSlide: Slide = {
        ...args.slide,
        title: args.slide.title,
        id: args.slide.id?.trim() || generateSlideId(deck),
        layout: args.slide.layout || "modular-grid",
      };
      deck.slides.splice(insertAt, 0, newSlide);
      focusIndex = insertAt;
      verb = `Inserted slide #${insertAt + 1} ("${newSlide.title}")`;
    } else {
      const idx = resolveSlideIndex(deck, args.slideIndex, args.slideId);
      if (idx < 0 || idx >= deck.slides.length) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Slide not found (slideIndex=${args.slideIndex}, slideId=${args.slideId}). Deck "${deck.id}" has ${deck.slides.length} slides (0..${deck.slides.length - 1}).`,
            },
          ],
        };
      }

      if (action === "update") {
        if (!args.slide && !args.clearFields?.length && !args.deckTitle) {
          return {
            isError: true,
            content: [{ type: "text", text: "action='update' requires `slide`, `clearFields`, or `deckTitle`." }],
          };
        }
        const merged: Record<string, unknown> = {
          ...deck.slides[idx],
          ...(args.slide || {}),
          id: args.slide?.id?.trim() || deck.slides[idx].id,
          layout: args.slide?.layout || deck.slides[idx].layout,
          title: args.slide?.title ?? deck.slides[idx].title,
        };
        for (const key of args.clearFields || []) {
          if (key !== "id" && key !== "layout" && key !== "title") {
            // Preserve explicit suppression of deck-level author/subtitle fallbacks on cover/closing
            if (
              (merged.layout === "cover" || merged.layout === "closing") &&
              (key === "author" || key === "date" || key === "subtitle")
            ) {
              merged[key] = "";
            } else {
              delete merged[key];
            }
          }
        }
        deck.slides[idx] = merged as unknown as Slide;
        focusIndex = idx;
        verb = `Updated slide #${idx + 1} ("${deck.slides[idx].title}")`;
      } else if (action === "duplicate") {
        const copy: Slide = {
          ...(JSON.parse(JSON.stringify(deck.slides[idx])) as Slide),
          id: generateSlideId(deck),
        };
        deck.slides.splice(idx + 1, 0, copy);
        focusIndex = idx + 1;
        verb = `Duplicated slide #${idx + 1} to #${idx + 2}`;
      } else if (action === "delete") {
        if (deck.slides.length <= 1) {
          return {
            isError: true,
            content: [{ type: "text", text: "Cannot delete the last remaining slide in a deck." }],
          };
        }
        const removed = deck.slides.splice(idx, 1)[0];
        focusIndex = Math.max(0, Math.min(deck.slides.length - 1, idx));
        verb = `Deleted slide #${idx + 1} ("${removed.title}")`;
      } else if (action === "move") {
        if (typeof args.toIndex !== "number") {
          return {
            isError: true,
            content: [{ type: "text", text: "action='move' requires `toIndex`." }],
          };
        }
        const targetIdx = Math.max(0, Math.min(deck.slides.length - 1, args.toIndex));
        const [moved] = deck.slides.splice(idx, 1);
        deck.slides.splice(targetIdx, 0, moved);
        focusIndex = targetIdx;
        verb = `Moved slide "${moved.title}" from #${idx + 1} to #${targetIdx + 1}`;
      }
    }

    deck.updatedAt = new Date().toISOString();
    await saveDeck(deck);

    const warnings = lintDeck(deck);
    const [decks, publishers] = await Promise.all([
      listDeckSummaries(),
      publisherRegistry.probeAll(),
    ]);

    return makeViewerResponse(buildTextSummary(deck, verb, warnings), {
      deck,
      decks,
      publishers,
      warnings,
      initialSlide: focusIndex,
    });
  },
);

// 4. import_deck — reverse-import a slide deck from local HTML/JSON or a remote URL
registerAppTool(
  server,
  "import_deck",
  {
    title: "Import Slide Deck",
    description:
      "Import an existing slide deck from a local standalone HTML/JSON file or a remote URL (including hosted sandbox wrapper pages) by reading its embedded `slides-deck-data` JSON. Preserves its locked philosophy and opens it for further editing or in-place sync.",
    inputSchema: {
      source: z
        .string()
        .min(1)
        .describe("Local .html/.json file path or remote https://... URL of a published slide deck"),
      deckId: z
        .string()
        .optional()
        .describe("Optional local deckId override (defaults to embedded deck ID)"),
      linkRemote: z
        .boolean()
        .optional()
        .describe("When importing from a URL matching an available remote publisher host, link its slug for in-place Sync (default: true)"),
    },
    _meta: {
      ui: {
        resourceUri: APP_URI,
      },
    },
  },
  async (args) => {
    try {
      const imported = await importDeckFromSource(args.source);
      const raw = { ...imported.rawDeck };
      if (args.deckId?.trim()) {
        raw.id = args.deckId.trim();
      }
      const deck = hydrateDeck(raw);
      if (!deck) {
        return {
          isError: true,
          content: [{ type: "text", text: `Imported data from "${args.source}" did not contain a valid slides array.` }],
        };
      }

      const publishers = await publisherRegistry.probeAll();

      // If imported from a remote URL whose host matches an available remote publisher, link slug for in-place Sync
      if (args.linkRemote !== false && imported.sourceUrl && imported.linkedSlug && imported.linkedHost) {
        const matchingRemote = publishers.find(
          (p) =>
            p.kind === "remote" &&
            p.available &&
            p.shortLabel.toLowerCase() === imported.linkedHost?.toLowerCase(),
        );
        if (matchingRemote && !deck.publications[matchingRemote.id]) {
          deck.publications[matchingRemote.id] = {
            provider: matchingRemote.id,
            label: matchingRemote.shortLabel,
            id: imported.linkedSlug,
            slug: imported.linkedSlug,
            url: imported.sourceUrl,
            visibility: "unlisted",
            publishedAt: deck.updatedAt,
          };
        }
      }

      deck.updatedAt = new Date().toISOString();
      await saveDeck(deck);

      const decks = await listDeckSummaries();
      const warnings = lintDeck(deck);

      return makeViewerResponse(
        buildTextSummary(deck, `Imported slide deck from ${args.source}`, warnings),
        {
          deck,
          decks,
          publishers,
          warnings,
          initialSlide: 0,
        },
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        isError: true,
        content: [{ type: "text", text: `Import failed: ${msg}` }],
      };
    }
  },
);

// 5. open_slides — side pane (aux_pane) + left sidebar (global) entrypoint; all args optional
registerAppTool(
  server,
  "open_slides",
  {
    title: "Slides",
    description:
      "Open a slide deck in the Antigravity side pane or full-page Slides view. When called with no arguments, opens the most recently created deck.",
    inputSchema: {
      deckId: z.string().optional().describe("Deck ID to open (defaults to most recent deck)"),
      slideIndex: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe("0-based slide index to jump to (default: 0)"),
    },
    _meta: {
      ui: {
        resourceUri: APP_URI,
      },
      "com.google.antigravity/ui": {
        entrypoints: [
          { type: "aux_pane", title: "Slides" },
          { type: "global", title: "Slides" },
        ],
      },
    },
  },
  async (args) => {
    const [all, publishers] = await Promise.all([
      listAllDecks(),
      publisherRegistry.probeAll(),
    ]);
    const decks = all.map(toDeckSummary);
    let deck: DeckRecord | null = null;

    if (args.deckId) {
      deck = await readDeck(args.deckId);
      if (!deck) {
        return makeViewerResponse(
          `Deck "${args.deckId}" was not found. Available decks: ${decks.map((d) => d.id).join(", ") || "none"}.`,
          {
            deck: all[0] ?? null,
            decks,
            publishers,
            initialSlide: 0,
            message: `Deck "${args.deckId}" not found.`,
          },
        );
      }
    } else {
      deck = all[0] ?? null;
    }

    const clampedSlide = deck
      ? Math.max(0, Math.min(deck.slides.length - 1, args.slideIndex ?? 0))
      : 0;

    const text = deck
      ? buildTextSummary(deck, "Opened slide deck in viewer")
      : "No slide decks saved yet. Ask the agent to generate a slide deck with create_deck.";

    return makeViewerResponse(text, {
      deck,
      decks,
      publishers,
      initialSlide: clampedSlide,
    });
  },
);

// 6. publish_deck — publish or export a deck via any registered publisher/exporter adapter
registerAppTool(
  server,
  "publish_deck",
  {
    title: "Publish or Export Slide Deck",
    description:
      "Publish or export a saved slide deck via a pluggable adapter: 'agent-artifacts' (auto-detected remote host), 'local-html' (standalone HTML with Presenter View), 'export-pdf' (16:9 vector PDF), 'export-images' (2x 1920x1080 PNGs + overview-grid.png), or 'export-pptx' (hybrid editable PowerPoint). Local exports default to ~/Downloads/aa-slides/<deck-id>/.",
    inputSchema: {
      deckId: z
        .string()
        .optional()
        .describe("Deck ID to publish/export (defaults to most recent deck)"),
      publisher: z
        .string()
        .optional()
        .describe(
          "Adapter ID: 'agent-artifacts' | 'local-html' | 'export-pdf' | 'export-images' | 'export-pptx' (optional; defaults to first available remote publisher, else 'local-html')",
        ),
      slug: z.string().optional().describe("Optional custom URL slug (for remote publishers)"),
      visibility: z
        .enum(["unlisted", "published"])
        .optional()
        .describe("Visibility for remote publishers (default: unlisted, or preserves existing visibility on re-sync)"),
      forceNew: z
        .boolean()
        .optional()
        .describe("Set true to publish a brand-new remote entry instead of updating the linked slug in-place"),
      outputPath: z
        .string()
        .optional()
        .describe("Optional file or directory path for local exporters (defaults to ~/Downloads/aa-slides/<deck-id>/)"),
      recordPublication: z
        .boolean()
        .optional()
        .describe("Record this export path in deck metadata (default: true; pass false for temporary Visual QA renders)"),
    },
    _meta: {
      ui: {
        visibility: ["model", "app"],
      },
    },
  },
  async (args) => {
    const deck = await resolveDeck(args.deckId);
    if (!deck) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: args.deckId
              ? `Deck "${args.deckId}" not found.`
              : "No slide decks found to publish.",
          },
        ],
      };
    }

    try {
      const { adapter } = await publisherRegistry.resolve(args.publisher);
      const html = exportStandaloneHtml(deck);
      const record = await adapter.publish(deck, html, deck.publications[adapter.id], {
        slug: args.slug,
        visibility: args.visibility,
        forceNew: args.forceNew,
        outputPath: args.outputPath,
      });

      if (args.recordPublication !== false) {
        deck.publications[adapter.id] = record;
        deck.updatedAt = new Date().toISOString();
        await saveDeck(deck);
      }

      const [decks, publishers] = await Promise.all([
        listDeckSummaries(),
        publisherRegistry.probeAll(),
      ]);

      const destination = record.url || record.filePath || record.id;
      const filesNote =
        record.files && record.files.length > 1
          ? ` (${record.files.length} files, overview: ${record.filePath})`
          : "";
      return {
        content: [
          {
            type: "text",
            text: `Exported/Published "${deck.title}" via ${adapter.id}: ${destination}${filesNote} (philosophy=${deck.philosophy}${
              record.visibility ? `, visibility=${record.visibility}` : ""
            })`,
          },
        ],
        structuredContent: {
          deck,
          decks,
          publishers,
          publication: record,
        } as unknown as Record<string, unknown>,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        isError: true,
        content: [{ type: "text", text: msg }],
      };
    }
  },
);

// 7. list_decks — inspect saved local slide decks & available adapters
registerAppTool(
  server,
  "list_decks",
  {
    title: "List Slide Decks",
    description:
      "List all locally saved slide decks, their locked philosophy, publications/exports, and probed adapter availability.",
    inputSchema: {},
    _meta: {
      ui: {
        visibility: ["model", "app"],
      },
    },
  },
  async () => {
    const [decks, publishers] = await Promise.all([
      listDeckSummaries(),
      publisherRegistry.probeAll(),
    ]);
    const deckLines =
      decks.length === 0
        ? "No slide decks saved yet."
        : decks
            .map(
              (d) =>
                `- ${d.id}: "${d.title}" (${d.slideCount} slides, philosophy=${d.philosophy}${
                  d.primaryUrl ? `, url=${d.primaryUrl}` : ""
                })`,
            )
            .join("\n");
    const pubLines = publishers
      .map(
        (p) =>
          `- ${p.id} (${p.kind}): ${p.available ? `available (${p.shortLabel})` : `unavailable — ${p.reason || "not configured"}`}`,
      )
      .join("\n");

    return {
      content: [{ type: "text", text: `${deckLines}\n\nPublishers & Exporters:\n${pubLines}` }],
      structuredContent: { decks, publishers } as unknown as Record<string, unknown>,
    };
  },
);

// 8. App-only tool: load a specific deck when switching via the UI dropdown
registerAppTool(
  server,
  "app_get_deck",
  {
    title: "Get Deck (App)",
    description: "App-only: fetch a saved deck by ID.",
    inputSchema: {
      deckId: z.string().min(1),
    },
    _meta: {
      ui: {
        visibility: ["app"],
      },
    },
  },
  async ({ deckId }) => {
    const deck = await readDeck(deckId);
    const [decks, publishers] = await Promise.all([
      listDeckSummaries(),
      publisherRegistry.probeAll(),
    ]);
    if (!deck) {
      return {
        isError: true,
        content: [{ type: "text", text: `Deck "${deckId}" not found.` }],
      };
    }
    return makeViewerResponse(`Loaded "${deck.title}"`, {
      deck,
      decks,
      publishers,
      initialSlide: 0,
    });
  },
);

// 9. App-only tool: eagerly persist inline edits to a single slide
registerAppTool(
  server,
  "app_patch_slide",
  {
    title: "Patch Slide (App)",
    description: "App-only: eagerly persist inline edits to a single slide.",
    inputSchema: {
      deckId: z.string().min(1),
      slideIndex: z.number().int().min(0),
      slide: SlideInputSchema,
      deckTitle: z.string().optional(),
    },
    _meta: {
      ui: {
        visibility: ["app"],
      },
    },
  },
  async ({ deckId, slideIndex, slide, deckTitle }) => {
    const deck = await readDeck(deckId);
    if (!deck) {
      return { isError: true, content: [{ type: "text", text: `Deck "${deckId}" not found.` }] };
    }
    if (slideIndex < 0 || slideIndex >= deck.slides.length) {
      return { isError: true, content: [{ type: "text", text: `Slide index ${slideIndex} out of bounds.` }] };
    }
    deck.slides[slideIndex] = {
      ...slide,
      id: slide.id?.trim() || deck.slides[slideIndex].id,
      layout: slide.layout || deck.slides[slideIndex].layout,
    };
    if (deckTitle?.trim()) {
      deck.title = deckTitle.trim();
    }
    deck.updatedAt = new Date().toISOString();
    await saveDeck(deck);

    const [decks, publishers] = await Promise.all([
      listDeckSummaries(),
      publisherRegistry.probeAll(),
    ]);
    return makeViewerResponse(`Saved slide #${slideIndex + 1}`, {
      deck,
      decks,
      publishers,
      initialSlide: slideIndex,
    });
  },
);

// 10. App-only tool: persist slide reorder, duplicate, delete, or undo/redo snapshot restore
registerAppTool(
  server,
  "app_mutate_slides",
  {
    title: "Mutate Slides (App)",
    description: "App-only: reorder, duplicate, delete, or restore slides snapshot for undo/redo.",
    inputSchema: {
      deckId: z.string().min(1),
      action: z.enum(["reorder", "duplicate", "delete", "replace_all"]),
      fromIndex: z.number().int().min(0).optional(),
      toIndex: z.number().int().min(0).optional(),
      slideIndex: z.number().int().min(0).optional(),
      slides: z.array(SlideInputSchema).min(1).optional(),
      focusIndex: z.number().int().min(0).optional(),
    },
    _meta: {
      ui: {
        visibility: ["app"],
      },
    },
  },
  async (args) => {
    const deck = await readDeck(args.deckId);
    if (!deck) {
      return { isError: true, content: [{ type: "text", text: `Deck "${args.deckId}" not found.` }] };
    }

    let focus = args.focusIndex ?? 0;

    if (args.action === "reorder") {
      const from = args.fromIndex ?? -1;
      const to = args.toIndex ?? -1;
      if (from < 0 || from >= deck.slides.length || to < 0 || to >= deck.slides.length) {
        return { isError: true, content: [{ type: "text", text: "Invalid reorder indices." }] };
      }
      const [moved] = deck.slides.splice(from, 1);
      deck.slides.splice(to, 0, moved);
      focus = to;
    } else if (args.action === "duplicate") {
      const idx = args.slideIndex ?? -1;
      if (idx < 0 || idx >= deck.slides.length) {
        return { isError: true, content: [{ type: "text", text: "Invalid duplicate slideIndex." }] };
      }
      const copy: Slide = {
        ...(JSON.parse(JSON.stringify(deck.slides[idx])) as Slide),
        id: generateSlideId(deck),
      };
      deck.slides.splice(idx + 1, 0, copy);
      focus = idx + 1;
    } else if (args.action === "delete") {
      const idx = args.slideIndex ?? -1;
      if (idx < 0 || idx >= deck.slides.length) {
        return { isError: true, content: [{ type: "text", text: "Invalid delete slideIndex." }] };
      }
      if (deck.slides.length <= 1) {
        return { isError: true, content: [{ type: "text", text: "Cannot delete the last remaining slide." }] };
      }
      deck.slides.splice(idx, 1);
      focus = Math.max(0, Math.min(deck.slides.length - 1, idx));
    } else if (args.action === "replace_all") {
      if (!args.slides?.length) {
        return { isError: true, content: [{ type: "text", text: "replace_all requires slides array." }] };
      }
      deck.slides = args.slides.map((s, idx) => ({
        ...s,
        id: s.id?.trim() || `s-${idx + 1}`,
        layout: s.layout || "modular-grid",
      }));
      focus = Math.max(0, Math.min(deck.slides.length - 1, args.focusIndex ?? 0));
    }

    deck.updatedAt = new Date().toISOString();
    await saveDeck(deck);

    const [decks, publishers] = await Promise.all([
      listDeckSummaries(),
      publisherRegistry.probeAll(),
    ]);
    return makeViewerResponse(`Updated slide list (${args.action})`, {
      deck,
      decks,
      publishers,
      initialSlide: focus,
    });
  },
);

async function main(): Promise<void> {
  await ensureDecksDir();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("[aa-slides] Fatal error:", err);
  process.exit(1);
});
