import { z } from "zod";

export const PHILOSOPHY_IDS = [
  "claude-editorial",
  "systems-keynote",
  "apple-keynote",
  "swiss-pyramid",
  "karpathy-whiteboard",
] as const;

export type PhilosophyId = (typeof PHILOSOPHY_IDS)[number];

export const SLIDE_LAYOUTS = [
  "cover",
  "closing",
  "section",
  "billboard",
  "rule-of-three",
  "bento",
  "bento-poster",
  "blueprint",
  "timeline",
  "diagram",
  "modular-grid",
  "two-column",
  "metrics",
  "code",
  "table",
  "bullets",
  "quote",
] as const;

export type SlideLayout = (typeof SLIDE_LAYOUTS)[number];

export interface PhilosophyMeta {
  id: PhilosophyId;
  name: string;
  shortName: string;
  tagline: string;
  isDarkShell: boolean;
}

export const PHILOSOPHIES: Record<PhilosophyId, PhilosophyMeta> = {
  "claude-editorial": {
    id: "claude-editorial",
    name: "Claude Editorial",
    shortName: "Claude Editorial",
    tagline: "Dark bookend sandwich, breathable ivory canvas, zero bullet-wall slop.",
    isDarkShell: false,
  },
  "systems-keynote": {
    id: "systems-keynote",
    name: "SGLang Systems Keynote",
    shortName: "Systems Keynote",
    tagline: "Obsidian black, vermilion semantic accent, 3-zone schematics & progressive bento.",
    isDarkShell: true,
  },
  "apple-keynote": {
    id: "apple-keynote",
    name: "Apple Keynote",
    shortName: "Apple Keynote",
    tagline: "3-second billboard beats, Rule of Three, and asymmetric Bento Grids.",
    isDarkShell: true,
  },
  "swiss-pyramid": {
    id: "swiss-pyramid",
    name: "Swiss-Consulting Pyramid",
    shortName: "Swiss Pyramid",
    tagline: "MECE action-title chain, borderless column grids, and source-anchored exhibits.",
    isDarkShell: false,
  },
  "karpathy-whiteboard": {
    id: "karpathy-whiteboard",
    name: "Karpathy Whiteboard",
    shortName: "Whiteboard",
    tagline: "First-principles step-by-step mental models, annotated diagrams, and code intuition.",
    isDarkShell: false,
  },
};

export function normalizePhilosophy(raw?: string | null): PhilosophyId {
  const norm = (raw || "").trim().toLowerCase();
  if (
    norm === "claude-editorial" ||
    norm === "systems-keynote" ||
    norm === "apple-keynote" ||
    norm === "swiss-pyramid" ||
    norm === "karpathy-whiteboard"
  ) {
    return norm;
  }
  if (norm === "obsidian") return "systems-keynote";
  if (norm === "swiss") return "swiss-pyramid";
  return "claude-editorial";
}

export const SlideColumnSchema = z.object({
  kicker: z.string().optional().describe("Small uppercase micro-label (e.g. ISSUE / FIX / STEP 1)"),
  heading: z.string().optional().describe("Column title or hero figure"),
  body: z.string().optional().describe("Short paragraph for this column"),
  bullets: z.array(z.string()).optional().describe("Concise points in this column"),
  sections: z
    .array(
      z.object({
        label: z.string().describe("Uppercase micro-label, e.g. ISSUE, FIX, LONG TERM"),
        text: z.string().describe("Concise explanation"),
      }),
    )
    .optional()
    .describe("Structured labeled blocks (ideal for incident postmortems / trade-offs)"),
});

export const SlideMetricSchema = z.object({
  index: z.string().optional().describe("Optional numbered badge, e.g. '1 Automate the workflow'"),
  value: z.string().describe("Primary figure, e.g. '6×', '95.3%', '217'"),
  label: z.string().describe("Short metric label"),
  detail: z.string().optional().describe("Brief benchmark or supporting context"),
});

export const SlideTileSchema = z.object({
  badge: z.string().optional().describe("Small uppercase tag or category"),
  value: z.string().optional().describe("Optional hero stat inside the tile"),
  title: z.string().describe("Tile heading"),
  body: z.string().optional().describe("Concise tile description"),
  items: z
    .array(z.string())
    .optional()
    .describe("Compact chip/capability labels inside the tile (great for Bento tiles)"),
  span: z
    .enum(["normal", "wide", "tall", "hero"])
    .optional()
    .describe("Grid span for Bento layouts: normal (1x1), wide (2x1), tall (1x2), hero (2x2)"),
  accent: z
    .boolean()
    .optional()
    .describe("Highlight this tile with the philosophy's semantic accent"),
});

export const SlideMilestoneSchema = z.object({
  date: z.string().describe("Milestone date or phase, e.g. 'APR 2026' or 'PHASE 1'"),
  title: z.string().describe("Short milestone title"),
  detail: z.string().optional().describe("1-line concise description"),
});

export const SlideBookendSchema = z.object({
  side: z.enum(["left", "right"]).default("left"),
  heading: z.string().describe("Bold bookend title"),
  body: z.string().optional().describe("Short closing or framing line at bottom of bookend"),
});

export const SlidePosterSchema = z.object({
  kicker: z.string().optional().describe("Top framing text inside the poster card"),
  title: z.string().describe("Large hero release/product title, e.g. 'SGLang V1.0'"),
  subtitle: z.string().optional().describe("Optional secondary tagline"),
  badge: z.string().optional().describe("Bottom-left signature mark or version tag"),
});

export const SlideTableSchema = z.object({
  headers: z.array(z.string()).min(1).describe("Column headers"),
  rows: z.array(z.array(z.string())).min(1).describe("Table rows"),
  highlightRow: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe("0-based row index to emphasize"),
});

export const SlideInputSchema = z.object({
  id: z.string().optional().describe("Optional stable slide ID"),
  layout: z
    .enum(SLIDE_LAYOUTS)
    .default("modular-grid")
    .describe(
      "Layout matched to the chosen philosophy: cover | closing | section | billboard | rule-of-three | bento | bento-poster | blueprint | timeline | diagram | modular-grid | two-column | metrics | code | table | bullets | quote",
    ),
  eyebrow: z.string().optional().describe("Small uppercase category/kicker label"),
  title: z.string().describe("Main slide headline (follow the philosophy's headline grammar)"),
  subtitle: z.string().optional().describe("Concise subtitle or framing line"),
  lead: z.string().optional().describe("Short lead sentence beneath the headline"),
  partner: z.string().optional().describe("Top-right partner/subsystem label (for systems-keynote blueprint)"),
  sectionNumber: z.string().optional().describe("Chapter index for 'section' layout, e.g. '01'"),
  author: z.string().optional().describe("Presenter/author line for cover/closing"),
  date: z.string().optional().describe("Date or event label for cover/closing"),
  heroMetric: SlideMetricSchema.optional().describe("Right-column hero KPI for 'blueprint' or 'billboard'"),
  bullets: z
    .array(z.string())
    .optional()
    .describe("Concise bullet points (avoid in apple-keynote and systems-keynote unless essential)"),
  columns: z
    .array(SlideColumnSchema)
    .optional()
    .describe("2 columns for 'two-column', or 3 pillars for 'rule-of-three'"),
  tiles: z
    .array(SlideTileSchema)
    .optional()
    .describe("Cards/tiles for 'bento', 'bento-poster', or 'modular-grid'"),
  poster: SlidePosterSchema.optional().describe("Right-hand hero poster card for 'bento-poster'"),
  milestones: z
    .array(SlideMilestoneSchema)
    .optional()
    .describe("Ordered timeline milestones for 'timeline' layout (3-7 items)"),
  bookend: SlideBookendSchema.optional().describe("Solid accent narrative bookend block for 'timeline'"),
  metrics: z
    .array(SlideMetricSchema)
    .optional()
    .describe("2-4 KPI metrics for 'metrics' layout (pairs with optional left-hand svg chart)"),
  svg: z
    .string()
    .optional()
    .describe(
      "Clean, self-contained inline <svg viewBox='...'> architectural schematic, flow diagram, or data chart. Must use zero scripts/external assets and adhere to the locked philosophy's color palette.",
    ),
  code: z.string().optional().describe("Focused code/CLI snippet for 'code' layout"),
  codeLanguage: z.string().optional().describe("Language label for 'code' layout"),
  codeCaption: z.string().optional().describe("Concise annotation caption for 'code' layout"),
  quote: z.string().optional().describe("Pull quote or manifesto statement for 'quote' / 'billboard'"),
  attribution: z.string().optional().describe("Attribution for 'quote'"),
  table: SlideTableSchema.optional().describe("Structured table for 'table' layout"),
  takeaway: z
    .string()
    .optional()
    .describe("Single-line bottom synthesis takeaway (orange strip in systems-keynote, kicker in swiss-pyramid)"),
  callout: z.string().optional().describe("Alias/secondary bottom callout note"),
  source: z.string().optional().describe("Optional bottom-left source / benchmark citation line"),
  notes: z.string().optional().describe("Optional speaker notes (kept off the slide canvas)"),
});

export type SlideInput = z.infer<typeof SlideInputSchema>;

export interface Slide extends Omit<SlideInput, "id" | "layout"> {
  id: string;
  layout: SlideLayout;
}

/** Provider-agnostic publication record (supports remote hosts and local file exports). */
export interface PublicationRecord {
  provider: string;
  label: string;
  id: string;
  slug?: string;
  url?: string;
  filePath?: string;
  visibility?: "unlisted" | "published" | "local";
  publishedAt: string;
  meta?: Record<string, unknown>;
}

/** Runtime-probed metadata about an available publisher adapter. */
export interface PublisherInfo {
  id: string;
  name: string;
  shortLabel: string;
  kind: "remote" | "local";
  available: boolean;
  reason?: string;
}

export interface DeckRecord {
  id: string;
  title: string;
  subtitle?: string;
  author?: string;
  /** Immutable slide design philosophy locked at deck creation. */
  philosophy: PhilosophyId;
  tags: string[];
  slides: Slide[];
  createdAt: string;
  updatedAt: string;
  /** Map of publisher adapter ID -> latest publication record. */
  publications: Record<string, PublicationRecord>;
}

export interface DeckSummary {
  id: string;
  title: string;
  philosophy: PhilosophyId;
  slideCount: number;
  updatedAt: string;
  primaryUrl?: string;
}

export interface ViewerPayload {
  deck: DeckRecord | null;
  decks: DeckSummary[];
  publishers: PublisherInfo[];
  initialSlide: number;
  message?: string;
}

export function getPrimaryRemotePublication(deck: DeckRecord): PublicationRecord | undefined {
  return Object.values(deck.publications || {}).find((p) => Boolean(p.url));
}

export function toDeckSummary(deck: DeckRecord): DeckSummary {
  const remote = getPrimaryRemotePublication(deck);
  return {
    id: deck.id,
    title: deck.title,
    philosophy: deck.philosophy,
    slideCount: deck.slides.length,
    updatedAt: deck.updatedAt,
    primaryUrl: remote?.url,
  };
}

export function slugify(input: string, fallback = "slides"): string {
  const cleaned = input
    .toLowerCase()
    .replace(/[^a-z0-9\s_-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
  return cleaned.length >= 2 ? cleaned : fallback;
}
