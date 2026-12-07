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

export const CHART_TYPES = [
  "bar",
  "stacked-bar",
  "horizontal-bar",
  "line",
  "pareto",
] as const;

export type ChartType = (typeof CHART_TYPES)[number];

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

export const ChartPointSchema = z.object({
  x: z.number().describe("Numeric X coordinate (for line / pareto charts)"),
  y: z.number().describe("Numeric Y coordinate"),
});

export const ChartSeriesSchema = z.object({
  name: z.string().describe("Series label for legend"),
  values: z
    .array(z.number())
    .optional()
    .describe("Numeric values aligned with categories (bar / stacked-bar / horizontal-bar / categorical line)"),
  points: z
    .array(ChartPointSchema)
    .optional()
    .describe("Numeric (x, y) coordinates (pareto / continuous line)"),
  accent: z
    .boolean()
    .optional()
    .describe("Highlight this series with the philosophy's primary semantic accent"),
  dashed: z.boolean().optional().describe("Render line series as dashed"),
});

export const ChartAnnotationSchema = z.object({
  label: z.string().describe("Primary callout label, e.g. '6× improvement' or 'v1.0 launch'"),
  sublabel: z.string().optional().describe("Optional smaller annotation line"),
  categoryIndex: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe("0-based category index for bar / stacked-bar milestone marker"),
  x: z.number().optional().describe("Target X coordinate (for pareto / line)"),
  y: z.number().optional().describe("Target Y coordinate (for pareto / line)"),
  fromX: z.number().optional().describe("Optional start X for dashed jump arrow"),
  fromY: z.number().optional().describe("Optional start Y for dashed jump arrow"),
});

export const ChartSpecSchema = z.object({
  type: z
    .enum(CHART_TYPES)
    .describe("Chart type: bar | stacked-bar | horizontal-bar | line | pareto"),
  title: z.string().optional().describe("Optional small chart caption above plot area"),
  xLabel: z.string().optional().describe("X-axis label"),
  yLabel: z.string().optional().describe("Y-axis label"),
  yUnit: z.string().optional().describe("Short suffix for values, e.g. '%', 'ms', 'k', '×'"),
  categories: z
    .array(z.string())
    .optional()
    .describe("Category labels for bar, stacked-bar, horizontal-bar, or categorical line"),
  series: z.array(ChartSeriesSchema).min(1).describe("1 to 4 data series"),
  annotations: z
    .array(ChartAnnotationSchema)
    .optional()
    .describe("Optional callout badges or dashed speedup jump arrows"),
  showValues: z
    .boolean()
    .optional()
    .describe("Render inline data value labels on bars/points"),
});

export type ChartSpec = z.infer<typeof ChartSpecSchema>;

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
  step: z
    .number()
    .int()
    .min(1)
    .max(12)
    .optional()
    .describe("Optional 1-based progressive reveal step (shown when interactive step reaches N)"),
});

export const SlideMetricSchema = z.object({
  index: z.string().optional().describe("Optional numbered badge, e.g. '1 Automate the workflow'"),
  value: z.string().describe("Primary figure, e.g. '6×', '95.3%', '217'"),
  label: z.string().describe("Short metric label"),
  detail: z.string().optional().describe("Brief benchmark or supporting context"),
  step: z
    .number()
    .int()
    .min(1)
    .max(12)
    .optional()
    .describe("Optional 1-based progressive reveal step"),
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
  step: z
    .number()
    .int()
    .min(1)
    .max(12)
    .optional()
    .describe("Optional 1-based progressive reveal step (great for SGLang/Apple progressive Bento reveals)"),
});

export const SlideMilestoneSchema = z.object({
  date: z.string().describe("Milestone date or phase, e.g. 'APR 2026' or 'PHASE 1'"),
  title: z.string().describe("Short milestone title"),
  detail: z.string().optional().describe("1-line concise description"),
  step: z
    .number()
    .int()
    .min(1)
    .max(12)
    .optional()
    .describe("Optional 1-based progressive reveal step"),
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
  stepBullets: z
    .boolean()
    .optional()
    .describe("If true, reveal bullets progressively (item 1 at step 0, item 2 at step 1, ...)"),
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
    .describe("2-4 KPI metrics for 'metrics' layout (pairs with optional left-hand chart or svg)"),
  chart: ChartSpecSchema.optional().describe(
    "Declarative data chart (bar | stacked-bar | horizontal-bar | line | pareto) auto-rendered as philosophy-styled SVG. Works inside diagram, blueprint, metrics, and two-column layouts.",
  ),
  svg: z
    .string()
    .optional()
    .describe(
      "Clean, self-contained inline <svg viewBox='...'> architectural schematic or diagram. Add class='sl-flow' on paths for subtle data-flow motion (systems-keynote / karpathy-whiteboard) or data-step='1' on <g> groups for progressive reveals.",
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

export interface DeckWarning {
  slideIndex: number;
  slideTitle: string;
  severity: "warn" | "info";
  rule: string;
  message: string;
}

/** Provider-agnostic publication/export record. */
export interface PublicationRecord {
  provider: string;
  label: string;
  id: string;
  slug?: string;
  url?: string;
  filePath?: string;
  files?: string[];
  visibility?: "unlisted" | "published" | "local";
  publishedAt: string;
  meta?: Record<string, unknown>;
}

/** Runtime-probed metadata about an available publisher/exporter adapter. */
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
  warnings?: DeckWarning[];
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

const SLUG_STOP_WORDS = new Set([
  "the",
  "a",
  "an",
  "of",
  "for",
  "and",
  "to",
  "in",
  "on",
  "with",
  "via",
]);

/**
 * Normalizes a user-supplied custom URL slug into a clean kebab-case token (2–64 chars).
 */
export function sanitizeUserSlug(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, 64)
    .replace(/[-_]+$/g, "");
}

/**
 * Generates a clean, readable, word-bounded URL slug (never slices a word in half).
 */
export function suggestReadableSlug(input: string, maxLen = 42, fallback = "slides"): string {
  const rawWords = input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (rawWords.length === 0) return fallback;

  const full = rawWords.join("-");
  const words =
    full.length <= maxLen
      ? rawWords
      : rawWords.filter((w, idx) => idx === 0 || !SLUG_STOP_WORDS.has(w));

  const chosen: string[] = [];
  let len = 0;
  for (const w of words) {
    const addLen = chosen.length === 0 ? w.length : w.length + 1;
    if (chosen.length > 0 && len + addLen > maxLen) break;
    chosen.push(w);
    len += addLen;
    if (chosen.length >= 6) break;
  }

  const result = chosen.join("-").slice(0, maxLen).replace(/^-+|-+$/g, "");
  return result.length >= 2 ? result : fallback;
}

export function slugify(input: string, fallback = "slides"): string {
  return suggestReadableSlug(input, 42, fallback);
}
