import type { DeckRecord, DeckWarning, PhilosophyId, Slide } from "./schema.js";

/**
 * Counts effective "word units" across both Latin words and CJK characters
 * (treating ~2 CJK characters as ~1 English word for slide density budgets).
 */
export function countWordUnits(text: string): number {
  if (!text) return 0;
  const cjkMatches = text.match(/[\u3400-\u9FFF\uF900-\uFAFF\u3040-\u30FF\uAC00-\uD7AF]/g);
  const cjkCount = cjkMatches ? cjkMatches.length : 0;
  const stripped = text.replace(/[\u3400-\u9FFF\uF900-\uFAFF\u3040-\u30FF\uAC00-\uD7AF]/g, " ");
  const latinWords = stripped
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0).length;
  return latinWords + Math.ceil(cjkCount / 2);
}

function collectSlideText(slide: Slide): string {
  const parts: string[] = [
    slide.eyebrow || "",
    slide.title || "",
    slide.subtitle || "",
    slide.lead || "",
    slide.quote || "",
    slide.attribution || "",
    slide.takeaway || "",
    slide.callout || "",
    slide.codeCaption || "",
    ...(slide.bullets || []),
  ];
  if (slide.heroMetric) {
    parts.push(slide.heroMetric.value, slide.heroMetric.label, slide.heroMetric.detail || "");
  }
  for (const col of slide.columns || []) {
    parts.push(col.kicker || "", col.heading || "", col.body || "", ...(col.bullets || []));
    for (const sec of col.sections || []) {
      parts.push(sec.label, sec.text);
    }
  }
  for (const tile of slide.tiles || []) {
    parts.push(tile.badge || "", tile.value || "", tile.title, tile.body || "", ...(tile.items || []));
  }
  for (const m of slide.metrics || []) {
    parts.push(m.index || "", m.value, m.label, m.detail || "");
  }
  for (const ms of slide.milestones || []) {
    parts.push(ms.date, ms.title, ms.detail || "");
  }
  if (slide.bookend) {
    parts.push(slide.bookend.heading, slide.bookend.body || "");
  }
  if (slide.poster) {
    parts.push(slide.poster.kicker || "", slide.poster.title, slide.poster.subtitle || "");
  }
  if (slide.table) {
    parts.push(...slide.table.headers, ...slide.table.rows.flat());
  }
  return parts.filter(Boolean).join(" ");
}

const WORD_BUDGETS: Record<PhilosophyId, number> = {
  "apple-keynote": 48,
  "systems-keynote": 80,
  "claude-editorial": 85,
  "karpathy-whiteboard": 90,
  "swiss-pyramid": 130,
};

/**
 * Zero-latency static heuristic linter checking slide density, overflow risk,
 * SVG hygiene, and locked philosophy compliance. Emits soft warnings only.
 */
export function lintDeck(deck: DeckRecord): DeckWarning[] {
  const warnings: DeckWarning[] = [];
  const phil = deck.philosophy;
  const maxWords = WORD_BUDGETS[phil];

  deck.slides.forEach((slide, idx) => {
    const words = countWordUnits(collectSlideText(slide));

    // 1. Word density budget
    if (slide.layout === "billboard" && words > 24) {
      warnings.push({
        slideIndex: idx,
        slideTitle: slide.title,
        severity: "warn",
        rule: "billboard-density",
        message: `Billboard slide has ~${words} word units (recommended <= 24 for 3-second readability).`,
      });
    } else if (slide.layout !== "table" && words > maxWords) {
      warnings.push({
        slideIndex: idx,
        slideTitle: slide.title,
        severity: "warn",
        rule: "word-budget",
        message: `Slide has ~${words} word units (exceeds ${phil} budget of ${maxWords}); move detail to speaker notes or split slide.`,
      });
    }

    // 2. Philosophy-specific anti-patterns
    if (phil === "apple-keynote" && slide.layout === "bullets") {
      warnings.push({
        slideIndex: idx,
        slideTitle: slide.title,
        severity: "warn",
        rule: "apple-no-bullets",
        message: "Apple Keynote philosophy avoids bullet slides; prefer 'billboard', 'rule-of-three', or 'bento'.",
      });
    }
    if (phil === "systems-keynote" && slide.layout === "bullets") {
      warnings.push({
        slideIndex: idx,
        slideTitle: slide.title,
        severity: "info",
        rule: "systems-prefer-visuals",
        message: "Systems Keynote favors schematics ('blueprint', 'diagram', 'bento-poster', 'timeline') over plain bullet lists.",
      });
    }
    if (
      phil === "swiss-pyramid" &&
      slide.layout !== "cover" &&
      slide.layout !== "closing" &&
      slide.layout !== "section" &&
      countWordUnits(slide.title) < 4
    ) {
      warnings.push({
        slideIndex: idx,
        slideTitle: slide.title,
        severity: "info",
        rule: "swiss-action-title",
        message: `Title "${slide.title}" looks like a short topic label; Swiss Pyramid works best with a complete Action Title stating the takeaway.`,
      });
    }

    // 3. Layout repetition check (claude-editorial & systems-keynote)
    if (
      idx > 0 &&
      (phil === "claude-editorial" || phil === "systems-keynote") &&
      slide.layout === deck.slides[idx - 1].layout &&
      slide.layout !== "cover" &&
      slide.layout !== "closing" &&
      slide.layout !== "bento-poster" &&
      slide.layout !== "timeline" &&
      slide.layout !== "blueprint"
    ) {
      warnings.push({
        slideIndex: idx,
        slideTitle: slide.title,
        severity: "info",
        rule: "layout-variety",
        message: `Repeats '${slide.layout}' layout back-to-back with slide ${idx}; consider varying visual structure.`,
      });
    }

    // 4. Overflow heuristics
    if (slide.code) {
      const lines = slide.code.split("\n").length;
      if (lines > 15) {
        warnings.push({
          slideIndex: idx,
          slideTitle: slide.title,
          severity: "warn",
          rule: "code-lines",
          message: `Code block has ${lines} lines (recommended <= 15 to avoid vertical scrolling on 960×540 canvas).`,
        });
      }
    }
    if (slide.bullets && slide.bullets.length > 6) {
      warnings.push({
        slideIndex: idx,
        slideTitle: slide.title,
        severity: "warn",
        rule: "bullets-count",
        message: `Slide has ${slide.bullets.length} bullets (recommended <= 5 to keep breathing room).`,
      });
    }
    if (slide.table) {
      if (slide.table.rows.length > 7 || slide.table.headers.length > 6) {
        warnings.push({
          slideIndex: idx,
          slideTitle: slide.title,
          severity: "warn",
          rule: "table-size",
          message: `Table has ${slide.table.rows.length} rows × ${slide.table.headers.length} cols (recommended <= 7×6 for crisp readability).`,
        });
      }
    }
    if (slide.svg && !/viewBox\s*=/i.test(slide.svg)) {
      warnings.push({
        slideIndex: idx,
        slideTitle: slide.title,
        severity: "warn",
        rule: "svg-viewbox",
        message: "Inline <svg> is missing a viewBox attribute, which may cause clipping or scaling issues.",
      });
    }
    if (slide.tiles && slide.tiles.length > 6 && slide.layout !== "bento") {
      warnings.push({
        slideIndex: idx,
        slideTitle: slide.title,
        severity: "warn",
        rule: "tiles-count",
        message: `${slide.tiles.length} tiles may crowd a 960×540 canvas (recommended <= 6).`,
      });
    }
  });

  // 5. Sandwich cadence hint for claude-editorial
  if (phil === "claude-editorial" && deck.slides.length >= 3) {
    if (deck.slides[0].layout !== "cover" || deck.slides[deck.slides.length - 1].layout !== "closing") {
      warnings.push({
        slideIndex: deck.slides.length - 1,
        slideTitle: deck.slides[deck.slides.length - 1].title,
        severity: "info",
        rule: "claude-sandwich",
        message: "Claude Editorial works best with a dark 'cover' opening slide and dark 'closing' final slide.",
      });
    }
  }

  return warnings;
}
