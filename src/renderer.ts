import type { z } from "zod";
import { renderChartSvg } from "./charts.js";
import {
  type DeckRecord,
  PHILOSOPHIES,
  type PhilosophyId,
  type Slide,
  type SlideColumnSchema,
} from "./schema.js";

export const SLIDE_WIDTH = 960;
export const SLIDE_HEIGHT = 540;

type SlideColumn = z.infer<typeof SlideColumnSchema>;

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Safely renders lightweight inline markdown (**bold**, *italic*, `code`)
 * after HTML escaping to avoid XSS.
 */
export function renderInline(raw: string): string {
  const escaped = escapeHtml(raw);
  const codes: string[] = [];
  let text = escaped.replace(/`([^`]+)`/g, (_m, inner: string) => {
    const idx = codes.length;
    codes.push(`<code class="sl-inline-code">${inner}</code>`);
    return `@@CODE_${idx}@@`;
  });
  text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>");
  text = text.replace(/@@CODE_(\d+)@@/g, (_m, i: string) => codes[Number(i)] ?? "");
  return text;
}

/**
 * Sanitizes an inline <svg> diagram so it is safe under strict CSP
 * (strips scripts, foreignObject, event handlers, external references)
 * while preserving data-step and sl-flow attributes.
 */
export function sanitizeSvg(raw?: string): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  const start = trimmed.search(/<svg[\s>]/i);
  const end = trimmed.toLowerCase().lastIndexOf("</svg>");
  if (start === -1 || end === -1 || end <= start) return "";

  let svg = trimmed.slice(start, end + 6);
  svg = svg.replace(
    /<\s*(script|foreignObject|iframe|object|embed|link|meta|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
    "",
  );
  svg = svg.replace(/<\s*(script|foreignObject|iframe|object|embed|link|meta)[^>]*\/?\s*>/gi, "");
  svg = svg.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  svg = svg.replace(
    /\s+(?:xlink:)?href\s*=\s*(?:"(?:javascript:|https?:|\/\/)[^"]*"|'(?:javascript:|https?:|\/\/)[^']*')/gi,
    "",
  );
  svg = svg.replace(/<svg\b([^>]*)>/i, (_match, attrs: string) => {
    let cleaned = attrs
      .replace(/\s+width\s*=\s*(?:"[^"]*"|'[^']*')/gi, "")
      .replace(/\s+height\s*=\s*(?:"[^"]*"|'[^']*')/gi, "");
    if (!/preserveAspectRatio\s*=/i.test(cleaned)) {
      cleaned += ' preserveAspectRatio="xMidYMid meet"';
    }
    return `<svg${cleaned} class="sl-svg-graphic">`;
  });
  return svg;
}

/**
 * Resolves a slide's primary visual SVG (declarative chart takes precedence if both exist).
 */
export function resolveSlideVisualSvg(
  slide: Slide,
  philosophy: PhilosophyId,
  chartWidth = 640,
  chartHeight = 310,
): string {
  if (slide.chart) {
    return renderChartSvg(slide.chart, philosophy, chartWidth, chartHeight);
  }
  return sanitizeSvg(slide.svg);
}

/**
 * Returns the highest 1-based interactive reveal step present on this slide (0 if none).
 */
export function getSlideMaxStep(slide: Slide): number {
  let max = 0;
  const check = (n?: number) => {
    if (typeof n === "number" && Number.isFinite(n) && n > max) {
      max = Math.floor(n);
    }
  };
  for (const c of slide.columns || []) check(c.step);
  for (const t of slide.tiles || []) check(t.step);
  for (const m of slide.metrics || []) check(m.step);
  for (const ms of slide.milestones || []) check(ms.step);
  if (slide.heroMetric) check(slide.heroMetric.step);
  if (slide.stepBullets && slide.bullets && slide.bullets.length > 1) {
    check(slide.bullets.length - 1);
  }
  if (slide.svg) {
    for (const m of slide.svg.matchAll(/data-step\s*=\s*["'](\d+)["']/gi)) {
      check(Number(m[1]));
    }
  }
  return max;
}

function stepAttr(step?: number): string {
  return typeof step === "number" && step >= 1 ? ` data-step="${Math.floor(step)}"` : "";
}

function padNum(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function renderBulletsList(
  items: string[],
  compact = false,
  stepReveal = false,
  basePath = "bullets",
): string {
  if (!items.length) return "";
  const cls = compact ? "sl-bullets sl-bullets--compact" : "sl-bullets";
  return `<ul class="${cls}">${items
    .map((item, idx) => {
      const attr = stepReveal && idx > 0 ? ` data-step="${idx}"` : "";
      return `<li${attr}><span class="sl-bullet-dot" aria-hidden="true"></span><span data-field="${basePath}.${idx}">${renderInline(item)}</span></li>`;
    })
    .join("")}</ul>`;
}

function renderColumnInner(col: SlideColumn, compact = true, colIdx = 0): string {
  const sectionsHtml = col.sections?.length
    ? `<div class="sl-col-sections">${col.sections
        .map(
          (sec, sIdx) => `
          <div class="sl-col-sec">
            <div class="sl-col-sec-label" data-field="columns.${colIdx}.sections.${sIdx}.label">${escapeHtml(sec.label)}</div>
            <div class="sl-col-sec-text" data-field="columns.${colIdx}.sections.${sIdx}.text">${renderInline(sec.text)}</div>
          </div>
        `,
        )
        .join("")}</div>`
    : "";

  return `
    ${col.kicker ? `<div class="sl-col-kicker" data-field="columns.${colIdx}.kicker">${escapeHtml(col.kicker)}</div>` : ""}
    ${col.heading ? `<h3 class="sl-col-heading" data-field="columns.${colIdx}.heading">${renderInline(col.heading)}</h3>` : ""}
    ${col.body ? `<p class="sl-col-body" data-field="columns.${colIdx}.body">${renderInline(col.body)}</p>` : ""}
    ${sectionsHtml}
    ${col.bullets?.length ? renderBulletsList(col.bullets, compact, false, `columns.${colIdx}.bullets`) : ""}
  `;
}

function renderSlideHeader(slide: Slide, includePartner = false): string {
  const eyebrow = slide.eyebrow
    ? `<div class="sl-eyebrow" data-field="eyebrow">${escapeHtml(slide.eyebrow)}</div>`
    : "";
  const leadField = slide.lead ? "lead" : "subtitle";
  const leadText = slide.lead || slide.subtitle || "";
  const lead = leadText
    ? `<p class="sl-lead" data-field="${leadField}">${renderInline(leadText)}</p>`
    : "";
  const partner =
    includePartner && slide.partner
      ? `<div class="sl-partner" data-field="partner">${escapeHtml(slide.partner)}</div>`
      : "";

  return `
    <header class="sl-header ${partner ? "sl-header--with-partner" : ""}">
      <div class="sl-header-text">
        ${eyebrow}
        <h2 class="sl-title" data-field="title">${renderInline(slide.title)}</h2>
        ${lead}
      </div>
      ${partner}
    </header>
  `;
}

function renderTakeaway(slide: Slide): string {
  const field = slide.takeaway ? "takeaway" : "callout";
  const text = slide.takeaway || slide.callout;
  if (!text) return "";
  return `<div class="sl-takeaway" data-field="${field}">${renderInline(text)}</div>`;
}

function renderSlideBody(slide: Slide, index: number, deck: DeckRecord): string {
  const phil = deck.philosophy;
  switch (slide.layout) {
    case "cover": {
      const eyebrow = slide.eyebrow
        ? `<div class="sl-eyebrow sl-eyebrow--cover" data-field="eyebrow">${escapeHtml(slide.eyebrow)}</div>`
        : "";
      const subField = slide.subtitle ? "subtitle" : slide.lead ? "lead" : "subtitle";
      const subtitle =
        slide.subtitle !== undefined
          ? slide.subtitle.trim()
          : slide.lead !== undefined
            ? slide.lead.trim()
            : deck.subtitle;
      const author = slide.author !== undefined ? slide.author.trim() : deck.author;
      const date = slide.date !== undefined ? slide.date.trim() : undefined;
      const metaItems: Array<{ field: string; text: string }> = [];
      if (author) metaItems.push({ field: "author", text: author });
      if (date) metaItems.push({ field: "date", text: date });
      const svg = resolveSlideVisualSvg(slide, phil, 420, 310);
      return `
        <div class="sl-cover ${svg ? "sl-cover--with-visual" : ""}">
          <div class="sl-cover-copy">
            ${eyebrow}
            <h1 class="sl-cover-title" data-field="title">${renderInline(slide.title)}</h1>
            ${subtitle ? `<p class="sl-cover-subtitle" data-field="${subField}">${renderInline(subtitle)}</p>` : ""}
          </div>
          ${svg ? `<div class="sl-cover-visual">${svg}</div>` : ""}
          ${
            metaItems.length
              ? `<div class="sl-cover-meta">${metaItems
                  .map((p) => `<span data-field="${p.field}">${escapeHtml(p.text)}</span>`)
                  .join('<span class="sl-meta-sep">·</span>')}</div>`
              : ""
          }
        </div>
      `;
    }

    case "closing": {
      const eyebrow = slide.eyebrow
        ? `<div class="sl-eyebrow sl-eyebrow--cover" data-field="eyebrow">${escapeHtml(slide.eyebrow)}</div>`
        : "";
      const subField = slide.subtitle ? "subtitle" : slide.lead ? "lead" : "takeaway";
      const sub = slide.subtitle || slide.lead || slide.takeaway;
      const author = slide.author !== undefined ? slide.author.trim() : deck.author;
      const date = slide.date !== undefined ? slide.date.trim() : undefined;
      const metaItems: Array<{ field: string; text: string }> = [];
      if (author) metaItems.push({ field: "author", text: author });
      if (date) metaItems.push({ field: "date", text: date });
      return `
        <div class="sl-closing">
          ${eyebrow}
          <h1 class="sl-closing-title" data-field="title">${renderInline(slide.title)}</h1>
          ${sub ? `<p class="sl-closing-sub" data-field="${subField}">${renderInline(sub)}</p>` : ""}
          ${
            metaItems.length
              ? `<div class="sl-cover-meta">${metaItems
                  .map((p) => `<span data-field="${p.field}">${escapeHtml(p.text)}</span>`)
                  .join('<span class="sl-meta-sep">·</span>')}</div>`
              : ""
          }
        </div>
      `;
    }

    case "section": {
      const num = slide.sectionNumber || padNum(index + 1);
      const subField = slide.subtitle ? "subtitle" : "lead";
      const sub = slide.subtitle || slide.lead;
      return `
        <div class="sl-section">
          <div class="sl-section-num" data-field="sectionNumber">${escapeHtml(num)}</div>
          <div class="sl-section-content">
            ${slide.eyebrow ? `<div class="sl-eyebrow" data-field="eyebrow">${escapeHtml(slide.eyebrow)}</div>` : ""}
            <h2 class="sl-section-title" data-field="title">${renderInline(slide.title)}</h2>
            ${sub ? `<p class="sl-section-sub" data-field="${subField}">${renderInline(sub)}</p>` : ""}
          </div>
        </div>
      `;
    }

    case "billboard": {
      const heroVal = slide.heroMetric?.value;
      const heroLabel = slide.heroMetric?.label;
      const subField = slide.subtitle ? "subtitle" : slide.lead ? "lead" : "quote";
      const sub = slide.subtitle || slide.lead || slide.quote;
      const svg = resolveSlideVisualSvg(slide, phil, 640, 200);
      return `
        <div class="sl-billboard">
          ${slide.eyebrow ? `<div class="sl-eyebrow" data-field="eyebrow">${escapeHtml(slide.eyebrow)}</div>` : ""}
          ${heroVal ? `<div class="sl-billboard-stat" data-field="heroMetric.value"${stepAttr(slide.heroMetric?.step)}>${escapeHtml(heroVal)}</div>` : ""}
          ${heroLabel ? `<div class="sl-billboard-label" data-field="heroMetric.label"${stepAttr(slide.heroMetric?.step)}>${renderInline(heroLabel)}</div>` : ""}
          <h1 class="sl-billboard-title" data-field="title">${renderInline(slide.title)}</h1>
          ${sub ? `<p class="sl-billboard-sub" data-field="${subField}">${renderInline(sub)}</p>` : ""}
          ${svg ? `<div class="sl-billboard-svg">${svg}</div>` : ""}
        </div>
      `;
    }

    case "rule-of-three": {
      const cols = (slide.columns || []).slice(0, 3);
      return `
        ${renderSlideHeader(slide)}
        <div class="sl-three-col">
          ${cols
            .map(
              (col, i) => `
              <div class="sl-pillar"${stepAttr(col.step)}>
                <div class="sl-pillar-kicker" data-field="columns.${i}.kicker">${escapeHtml(col.kicker || padNum(i + 1))}</div>
                ${col.heading ? `<h3 class="sl-pillar-heading" data-field="columns.${i}.heading">${renderInline(col.heading)}</h3>` : ""}
                ${col.body ? `<p class="sl-pillar-body" data-field="columns.${i}.body">${renderInline(col.body)}</p>` : ""}
                ${col.bullets?.length ? renderBulletsList(col.bullets, true, false, `columns.${i}.bullets`) : ""}
              </div>
            `,
            )
            .join("")}
        </div>
        ${renderTakeaway(slide)}
      `;
    }

    case "bento": {
      const tiles = (slide.tiles || []).slice(0, 8);
      return `
        ${renderSlideHeader(slide)}
        <div class="sl-bento-grid">
          ${tiles
            .map((t, ti) => {
              const spanCls = t.span ? `sl-bento-tile--${t.span}` : "";
              const accentCls = t.accent ? "sl-bento-tile--accent" : "";
              const chips = t.items?.length
                ? `<div class="sl-chip-grid">${t.items
                    .map((it, ii) => `<span class="sl-chip" data-field="tiles.${ti}.items.${ii}">${renderInline(it)}</span>`)
                    .join("")}</div>`
                : "";
              return `
                <div class="sl-bento-tile ${spanCls} ${accentCls}"${stepAttr(t.step)}>
                  ${t.badge ? `<div class="sl-tile-badge" data-field="tiles.${ti}.badge">${escapeHtml(t.badge)}</div>` : ""}
                  ${t.value ? `<div class="sl-tile-value" data-field="tiles.${ti}.value">${escapeHtml(t.value)}</div>` : ""}
                  <h3 class="sl-tile-title" data-field="tiles.${ti}.title">${renderInline(t.title)}</h3>
                  ${t.body ? `<p class="sl-tile-body" data-field="tiles.${ti}.body">${renderInline(t.body)}</p>` : ""}
                  ${chips}
                </div>
              `;
            })
            .join("")}
        </div>
        ${renderTakeaway(slide)}
      `;
    }

    case "bento-poster": {
      const tiles = (slide.tiles || []).slice(0, 4);
      const hasPosterObj = Boolean(slide.poster);
      const poster = slide.poster || {
        kicker: slide.eyebrow || slide.subtitle,
        title: slide.title,
        subtitle: slide.lead,
        badge: slide.partner,
      };
      const posterSvg = resolveSlideVisualSvg(slide, phil, 320, 120);
      return `
        <div class="sl-bento-poster">
          <div class="sl-bp-left">
            ${tiles
              .map((t, ti) => {
                const chips = t.items?.length
                  ? `<div class="sl-bp-items">${t.items
                      .map((it, ii) => `<div class="sl-bp-item" data-field="tiles.${ti}.items.${ii}">${renderInline(it)}</div>`)
                      .join("")}</div>`
                  : "";
                return `
                  <div class="sl-bp-tile"${stepAttr(t.step)}>
                    <div class="sl-bp-tile-head">
                      <span class="sl-bp-tile-title" data-field="tiles.${ti}.title">${renderInline(t.title)}</span>
                      ${t.badge ? `<span class="sl-tile-badge" data-field="tiles.${ti}.badge">${escapeHtml(t.badge)}</span>` : ""}
                    </div>
                    ${t.body ? `<p class="sl-bp-tile-body" data-field="tiles.${ti}.body">${renderInline(t.body)}</p>` : ""}
                    ${chips}
                  </div>
                `;
              })
              .join("")}
          </div>
          <div class="sl-bp-poster">
            ${poster.kicker ? `<div class="sl-bp-poster-kicker" data-field="${hasPosterObj ? "poster.kicker" : "eyebrow"}">${renderInline(poster.kicker)}</div>` : ""}
            <div class="sl-bp-poster-title" data-field="${hasPosterObj ? "poster.title" : "title"}">${renderInline(poster.title)}</div>
            ${poster.subtitle ? `<p class="sl-bp-poster-sub" data-field="${hasPosterObj ? "poster.subtitle" : "lead"}">${renderInline(poster.subtitle)}</p>` : ""}
            ${posterSvg ? `<div class="sl-bp-poster-svg">${posterSvg}</div>` : ""}
            ${poster.badge ? `<div class="sl-bp-poster-badge" data-field="${hasPosterObj ? "poster.badge" : "partner"}">${escapeHtml(poster.badge)}</div>` : ""}
          </div>
        </div>
      `;
    }

    case "blueprint": {
      const svg = resolveSlideVisualSvg(slide, phil, 640, 310);
      const hmBase = slide.heroMetric ? "heroMetric" : "metrics.0";
      const hm = slide.heroMetric || slide.metrics?.[0];
      const hasCols = Boolean(!svg && slide.columns?.length);
      return `
        ${renderSlideHeader(slide, true)}
        <div class="sl-blueprint-grid ${hm ? "" : "sl-blueprint-grid--full"}">
          <div class="sl-blueprint-stage">
            ${
              svg
                ? `<div class="sl-svg-wrap">${svg}</div>`
                : hasCols
                  ? `<div class="sl-bp-fallback-cols">${slide.columns!
                      .slice(0, 2)
                      .map(
                        (c, ci) =>
                          `<div class="sl-bp-fallback-col"${stepAttr(c.step)}>${renderColumnInner(c, true, ci)}</div>`,
                      )
                      .join("")}</div>`
                  : slide.bullets?.length
                    ? renderBulletsList(slide.bullets, true, Boolean(slide.stepBullets))
                    : ""
            }
          </div>
          ${
            hm
              ? `<aside class="sl-blueprint-metric"${stepAttr(hm.step)}>
                  <div class="sl-hero-value" data-field="${hmBase}.value">${escapeHtml(hm.value)}</div>
                  <div class="sl-hero-label" data-field="${hmBase}.label">${renderInline(hm.label)}</div>
                  ${hm.detail ? `<div class="sl-hero-detail" data-field="${hmBase}.detail">${renderInline(hm.detail)}</div>` : ""}
                </aside>`
              : ""
          }
        </div>
        ${renderTakeaway(slide)}
      `;
    }

    case "timeline": {
      const milestones = (slide.milestones || []).slice(0, 7);
      const bookend = slide.bookend;
      const bookendHtml = bookend
        ? `
          <aside class="sl-tl-bookend">
            <div class="sl-tl-bookend-title" data-field="bookend.heading">${renderInline(bookend.heading)}</div>
            ${bookend.body ? `<p class="sl-tl-bookend-body" data-field="bookend.body">${renderInline(bookend.body)}</p>` : ""}
          </aside>
        `
        : "";
      const axisHtml = `
        <div class="sl-tl-stage">
          ${
            !bookend && slide.title
              ? `<div class="sl-tl-header">
                  ${slide.eyebrow ? `<div class="sl-eyebrow" data-field="eyebrow">${escapeHtml(slide.eyebrow)}</div>` : ""}
                  <h2 class="sl-title" data-field="title">${renderInline(slide.title)}</h2>
                </div>`
              : ""
          }
          <div class="sl-tl-canvas">
            <div class="sl-tl-line" aria-hidden="true"></div>
            <div class="sl-tl-nodes" style="--tl-count:${Math.max(1, milestones.length)}">
              ${milestones
                .map((m, idx) => {
                  const pos = idx % 2 === 0 ? "top" : "bottom";
                  return `
                    <div class="sl-tl-node sl-tl-node--${pos}"${stepAttr(m.step)}>
                      <div class="sl-tl-card">
                        <div class="sl-tl-date" data-field="milestones.${idx}.date">${escapeHtml(m.date)}</div>
                        <div class="sl-tl-title" data-field="milestones.${idx}.title">${renderInline(m.title)}</div>
                        ${m.detail ? `<div class="sl-tl-detail" data-field="milestones.${idx}.detail">${renderInline(m.detail)}</div>` : ""}
                      </div>
                      <div class="sl-tl-stem" aria-hidden="true"></div>
                      <div class="sl-tl-dot" aria-hidden="true"></div>
                    </div>
                  `;
                })
                .join("")}
            </div>
          </div>
        </div>
      `;

      return `
        <div class="sl-timeline-wrap ${bookend ? `sl-timeline-wrap--${bookend.side}` : ""}">
          ${bookend?.side === "left" ? bookendHtml : ""}
          ${axisHtml}
          ${bookend?.side === "right" ? bookendHtml : ""}
        </div>
      `;
    }

    case "diagram": {
      const hasSide = Boolean(slide.bullets?.length || slide.metrics?.length);
      const svg = resolveSlideVisualSvg(slide, phil, hasSide ? 560 : 840, 320);
      return `
        ${renderSlideHeader(slide, true)}
        <div class="sl-diagram-body ${hasSide ? "sl-diagram-body--split" : ""}">
          <div class="sl-diagram-stage">
            ${svg ? `<div class="sl-svg-wrap">${svg}</div>` : ""}
          </div>
          ${
            hasSide
              ? `<aside class="sl-diagram-aside">
                  ${
                    slide.metrics?.length
                      ? `<div class="sl-side-metrics">${slide.metrics
                          .slice(0, 4)
                          .map(
                            (m, mi) => `
                            <div class="sl-side-metric"${stepAttr(m.step)}>
                              ${m.index ? `<div class="sl-metric-idx" data-field="metrics.${mi}.index">${escapeHtml(m.index)}</div>` : ""}
                              <div class="sl-metric-value sl-metric-value--sm" data-field="metrics.${mi}.value">${escapeHtml(m.value)}</div>
                              <div class="sl-metric-label" data-field="metrics.${mi}.label">${renderInline(m.label)}</div>
                              ${m.detail ? `<div class="sl-metric-detail" data-field="metrics.${mi}.detail">${renderInline(m.detail)}</div>` : ""}
                            </div>
                          `,
                          )
                          .join("")}</div>`
                      : ""
                  }
                  ${slide.bullets?.length ? renderBulletsList(slide.bullets, true, Boolean(slide.stepBullets)) : ""}
                </aside>`
              : ""
          }
        </div>
        ${renderTakeaway(slide)}
      `;
    }

    case "modular-grid": {
      const tiles = (slide.tiles || []).slice(0, 6);
      const gridCls =
        tiles.length <= 2
          ? "sl-mod-grid--2"
          : tiles.length === 3
            ? "sl-mod-grid--3"
            : tiles.length === 4
              ? "sl-mod-grid--2x2"
              : "sl-mod-grid--3x2";
      return `
        ${renderSlideHeader(slide)}
        <div class="sl-mod-grid ${gridCls}">
          ${tiles
            .map(
              (t, ti) => `
              <div class="sl-mod-card ${t.accent ? "sl-mod-card--accent" : ""}"${stepAttr(t.step)}>
                ${t.badge ? `<div class="sl-tile-badge" data-field="tiles.${ti}.badge">${escapeHtml(t.badge)}</div>` : ""}
                ${t.value ? `<div class="sl-tile-value" data-field="tiles.${ti}.value">${escapeHtml(t.value)}</div>` : ""}
                <h3 class="sl-tile-title" data-field="tiles.${ti}.title">${renderInline(t.title)}</h3>
                ${t.body ? `<p class="sl-tile-body" data-field="tiles.${ti}.body">${renderInline(t.body)}</p>` : ""}
                ${
                  t.items?.length
                    ? `<div class="sl-chip-grid">${t.items
                        .map((it, ii) => `<span class="sl-chip" data-field="tiles.${ti}.items.${ii}">${renderInline(it)}</span>`)
                        .join("")}</div>`
                    : ""
                }
              </div>
            `,
            )
            .join("")}
        </div>
        ${renderTakeaway(slide)}
      `;
    }

    case "two-column": {
      const cols = (slide.columns || []).slice(0, 2);
      const svg = resolveSlideVisualSvg(slide, phil, 420, 300);
      return `
        ${renderSlideHeader(slide, true)}
        <div class="sl-two-col">
          ${cols
            .map(
              (col, ci) =>
                `<div class="sl-col-card"${stepAttr(col.step)}>${renderColumnInner(col, true, ci)}</div>`,
            )
            .join("")}
          ${cols.length === 1 && svg ? `<div class="sl-col-card sl-col-card--svg"><div class="sl-svg-wrap">${svg}</div></div>` : ""}
        </div>
        ${renderTakeaway(slide)}
      `;
    }

    case "metrics": {
      const metrics = (slide.metrics || []).slice(0, 4);
      const svg = resolveSlideVisualSvg(slide, phil, 460, 310);
      if (svg) {
        return `
          ${renderSlideHeader(slide, true)}
          <div class="sl-metrics-split">
            <div class="sl-metrics-chart"><div class="sl-svg-wrap">${svg}</div></div>
            <div class="sl-metrics-quad">
              ${metrics
                .map(
                  (m, mi) => `
                  <div class="sl-quad-item"${stepAttr(m.step)}>
                    ${m.index ? `<div class="sl-metric-idx" data-field="metrics.${mi}.index">${escapeHtml(m.index)}</div>` : ""}
                    <div class="sl-metric-value" data-field="metrics.${mi}.value">${escapeHtml(m.value)}</div>
                    <div class="sl-metric-label" data-field="metrics.${mi}.label">${renderInline(m.label)}</div>
                    ${m.detail ? `<div class="sl-metric-detail" data-field="metrics.${mi}.detail">${renderInline(m.detail)}</div>` : ""}
                  </div>
                `,
                )
                .join("")}
            </div>
          </div>
          ${renderTakeaway(slide)}
        `;
      }
      const colsClass =
        metrics.length <= 2
          ? "sl-metrics--2"
          : metrics.length === 4
            ? "sl-metrics--4"
            : "sl-metrics--3";
      return `
        ${renderSlideHeader(slide)}
        <div class="sl-metrics ${colsClass}">
          ${metrics
            .map(
              (m, mi) => `
              <div class="sl-metric-card"${stepAttr(m.step)}>
                ${m.index ? `<div class="sl-metric-idx" data-field="metrics.${mi}.index">${escapeHtml(m.index)}</div>` : ""}
                <div class="sl-metric-value" data-field="metrics.${mi}.value">${escapeHtml(m.value)}</div>
                <div class="sl-metric-label" data-field="metrics.${mi}.label">${renderInline(m.label)}</div>
                ${m.detail ? `<div class="sl-metric-detail" data-field="metrics.${mi}.detail">${renderInline(m.detail)}</div>` : ""}
              </div>
            `,
            )
            .join("")}
        </div>
        ${slide.bullets?.length ? renderBulletsList(slide.bullets, true, Boolean(slide.stepBullets)) : ""}
        ${renderTakeaway(slide)}
      `;
    }

    case "code": {
      const hasSideNotes = Boolean(slide.bullets?.length || slide.codeCaption);
      return `
        ${renderSlideHeader(slide)}
        <div class="sl-code-grid ${hasSideNotes ? "sl-code-grid--split" : ""}">
          <div class="sl-code-box">
            ${
              slide.codeLanguage
                ? `<div class="sl-code-lang" data-field="codeLanguage">${escapeHtml(slide.codeLanguage)}</div>`
                : ""
            }
            <pre class="sl-code-pre"><code data-field="code" data-multiline="1">${escapeHtml(slide.code || "")}</code></pre>
          </div>
          ${
            hasSideNotes
              ? `<div class="sl-code-aside">
                  ${slide.codeCaption ? `<p class="sl-col-body" data-field="codeCaption">${renderInline(slide.codeCaption)}</p>` : ""}
                  ${slide.bullets?.length ? renderBulletsList(slide.bullets, true, Boolean(slide.stepBullets)) : ""}
                </div>`
              : ""
          }
        </div>
        ${renderTakeaway(slide)}
      `;
    }

    case "quote": {
      const quoteField = slide.quote ? "quote" : slide.subtitle ? "subtitle" : "title";
      const quoteText = slide.quote || slide.subtitle || slide.title;
      const showTitle = Boolean(slide.quote && slide.title && slide.title !== slide.quote);
      return `
        <div class="sl-quote-wrap">
          ${slide.eyebrow ? `<div class="sl-eyebrow" data-field="eyebrow">${escapeHtml(slide.eyebrow)}</div>` : ""}
          ${showTitle ? `<div class="sl-quote-kicker" data-field="title">${renderInline(slide.title)}</div>` : ""}
          <blockquote class="sl-quote-text">“<span data-field="${quoteField}">${renderInline(quoteText)}</span>”</blockquote>
          ${
            slide.attribution
              ? `<div class="sl-quote-attr">— <span data-field="attribution">${escapeHtml(slide.attribution)}</span></div>`
              : ""
          }
        </div>
      `;
    }

    case "table": {
      const tbl = slide.table;
      const tableHtml = tbl
        ? `
          <div class="sl-table-wrap">
            <table class="sl-table">
              <thead>
                <tr>${tbl.headers.map((h, hi) => `<th data-field="table.headers.${hi}">${renderInline(h)}</th>`).join("")}</tr>
              </thead>
              <tbody>
                ${tbl.rows
                  .map(
                    (row, rIdx) => `
                    <tr class="${tbl.highlightRow === rIdx ? "sl-row-highlight" : ""}">
                      ${row.map((cell, cIdx) => `<td data-field="table.rows.${rIdx}.${cIdx}">${renderInline(cell)}</td>`).join("")}
                    </tr>
                  `,
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        `
        : "";
      return `
        ${renderSlideHeader(slide, true)}
        ${tableHtml}
        ${renderTakeaway(slide)}
      `;
    }

    case "bullets":
    default: {
      return `
        ${renderSlideHeader(slide)}
        <div class="sl-content-body">
          ${slide.bullets?.length ? renderBulletsList(slide.bullets, false, Boolean(slide.stepBullets)) : ""}
        </div>
        ${renderTakeaway(slide)}
      `;
    }
  }
}

export function renderSlideInnerHtml(
  slide: Slide,
  index: number,
  total: number,
  deck: DeckRecord,
): string {
  const hideFooter =
    slide.layout === "cover" ||
    slide.layout === "closing" ||
    slide.layout === "timeline" ||
    slide.layout === "bento-poster" ||
    (deck.philosophy === "apple-keynote" && slide.layout === "billboard");

  const leftFooter = slide.source
    ? `<span class="sl-footer-source" data-field="source">${escapeHtml(slide.source)}</span>`
    : `<span class="sl-footer-deck">${escapeHtml(deck.title)}</span>`;

  const footer = hideFooter
    ? ""
    : `
      <footer class="sl-footer">
        ${leftFooter}
        <span class="sl-footer-num">${padNum(index + 1)} / ${padNum(total)}</span>
      </footer>
    `;

  return `
    <div class="sl-slide sl-layout-${slide.layout}">
      <div class="sl-main">${renderSlideBody(slide, index, deck)}</div>
      ${footer}
    </div>
  `;
}

/**
 * Shared CSS for the 960x540 logical slide canvas across all 5 distinct slide philosophies,
 * including 3-layer Philosophy-Native motion (slide transitions, in-slide steps, ambient SVG flow).
 */
export const SLIDE_CANVAS_CSS = `
.sl-canvas {
  --sl-font-serif: "Iowan Old Style", "Iowan Old Style BT", "Newsreader", "Noto Serif SC", "Songti SC", Georgia, serif;
  --sl-font-sans: "IBM Plex Sans", -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", "PingFang SC", "Hiragino Sans GB", sans-serif;
  --sl-font-mono: "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  width: ${SLIDE_WIDTH}px;
  height: ${SLIDE_HEIGHT}px;
  position: relative;
  overflow: hidden;
  background: var(--sl-bg);
  color: var(--sl-ink);
  font-family: var(--sl-font-body);
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
  user-select: text;
}

/* Typographic orphan-word & uneven-wrap prevention */
.sl-title,
.sl-cover-title,
.sl-closing-title,
.sl-section-title,
.sl-billboard-title,
.sl-pillar-heading,
.sl-col-heading,
.sl-tile-title,
.sl-bp-tile-title,
.sl-quote-text {
  text-wrap: balance;
}
.sl-lead,
.sl-cover-subtitle,
.sl-closing-sub,
.sl-section-sub,
.sl-billboard-sub,
.sl-pillar-body,
.sl-col-body,
.sl-col-sec-text,
.sl-tile-body,
.sl-bp-tile-body,
.sl-metric-label,
.sl-metric-detail,
.sl-bullets li,
.sl-table td,
.sl-takeaway {
  text-wrap: pretty;
}

/* =========================================================================
   3-LAYER PHILOSOPHY-NATIVE MOTION (Disabled when data-static="1" or reduced-motion)
   ========================================================================= */
@keyframes sl-enter-fade {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes sl-enter-rise {
  from { opacity: 0; transform: translateY(7px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes sl-enter-apple {
  from { opacity: 0; transform: scale(0.985); }
  to { opacity: 1; transform: scale(1); }
}
@keyframes sl-enter-shift {
  from { opacity: 0; transform: translateX(10px); }
  to { opacity: 1; transform: translateX(0); }
}
@keyframes sl-dash-flow {
  from { stroke-dashoffset: 28; }
  to { stroke-dashoffset: 0; }
}

.sl-canvas[data-philosophy="apple-keynote"]:not([data-static="1"]) .sl-slide {
  animation: sl-enter-apple 240ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
.sl-canvas[data-philosophy="systems-keynote"]:not([data-static="1"]) .sl-slide,
.sl-canvas[data-philosophy="claude-editorial"]:not([data-static="1"]) .sl-slide {
  animation: sl-enter-rise 180ms ease-out both;
}
.sl-canvas[data-philosophy="karpathy-whiteboard"]:not([data-static="1"]) .sl-slide {
  animation: sl-enter-shift 160ms ease-out both;
}
.sl-canvas[data-philosophy="swiss-pyramid"]:not([data-static="1"]) .sl-slide {
  animation: sl-enter-fade 70ms linear both;
}

/* Layer 2: In-slide progressive step reveals (spring entrance + fleeting accent shimmer) */
.sl-canvas:not([data-static="1"]) [data-step] {
  transition: opacity 260ms cubic-bezier(0.22, 1, 0.36, 1), transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
}
.sl-canvas:not([data-static="1"]) .sl-step-hidden {
  opacity: 0 !important;
  transform: translateY(10px) scale(0.985);
  pointer-events: none;
}
.sl-canvas:not([data-static="1"]) svg .sl-step-hidden {
  transform: none;
}
@keyframes sl-step-glow {
  0% { box-shadow: 0 0 0 2px var(--sl-accent), 0 0 18px var(--sl-accent-soft); }
  100% { box-shadow: 0 0 0 0 transparent, 0 0 0 transparent; }
}
.sl-canvas:not([data-static="1"]) .sl-step-fresh {
  animation: sl-step-glow 680ms ease-out;
}

/* Layer 3: Restrained ambient SVG data-flow pulse (systems-keynote & whiteboard only) */
.sl-canvas[data-philosophy="systems-keynote"]:not([data-static="1"]) .sl-flow,
.sl-canvas[data-philosophy="karpathy-whiteboard"]:not([data-static="1"]) .sl-flow {
  stroke-dasharray: 8 6;
  animation: sl-dash-flow 1.8s linear infinite;
}

.sl-canvas[data-editing="1"] .sl-step-hidden {
  opacity: 1 !important;
  transform: none !important;
  pointer-events: auto !important;
}
.sl-canvas[data-editing="1"] [data-field] {
  cursor: text;
  border-radius: 4px;
  transition: outline-color 120ms ease, background-color 120ms ease;
}
.sl-canvas[data-editing="1"] [data-field]:hover {
  outline: 1.5px dashed var(--sl-accent);
  outline-offset: 3px;
}
.sl-canvas[data-editing="1"] [data-field]:focus {
  outline: 2px solid var(--sl-accent);
  outline-offset: 3px;
  background: var(--sl-accent-soft);
}
.sl-canvas[data-editing="1"] .sl-svg-wrap {
  cursor: pointer;
}

@media (prefers-reduced-motion: reduce) {
  .sl-canvas .sl-slide,
  .sl-canvas .sl-flow {
    animation: none !important;
  }
  .sl-canvas [data-step] {
    transition: none !important;
  }
}

/* =========================================================================
   1. CLAUDE EDITORIAL
   ========================================================================= */
.sl-canvas[data-philosophy="claude-editorial"] {
  --sl-bg: #FAF9F6;
  --sl-surface: #F2EFE9;
  --sl-surface-2: #E8E4DC;
  --sl-ink: #27272A;
  --sl-ink-strong: #121215;
  --sl-ink-secondary: #52525B;
  --sl-muted: #71717A;
  --sl-rule: rgba(24, 24, 27, 0.10);
  --sl-rule-strong: #18181B;
  --sl-accent: #C25B3A;
  --sl-accent-soft: rgba(194, 91, 58, 0.08);
  --sl-accent-border: rgba(194, 91, 58, 0.22);
  --sl-highlight-row: rgba(194, 91, 58, 0.08);
  --sl-code-bg: #F3F1EC;
  --sl-font-heading: var(--sl-font-serif);
  --sl-font-body: var(--sl-font-sans);
  --sl-heading-weight: 500;
  --sl-heading-tracking: -0.02em;
}
.sl-canvas[data-philosophy="claude-editorial"] .sl-layout-cover,
.sl-canvas[data-philosophy="claude-editorial"] .sl-layout-closing {
  background: #18181B;
  color: #F4F4F5;
  --sl-ink: #E4E4E7;
  --sl-ink-strong: #FAF9F6;
  --sl-ink-secondary: #A1A1AA;
  --sl-muted: #8B8B94;
  --sl-rule: rgba(255, 255, 255, 0.12);
  --sl-accent: #E28162;
}
.sl-canvas[data-philosophy="claude-editorial"] .sl-col-card,
.sl-canvas[data-philosophy="claude-editorial"] .sl-mod-card,
.sl-canvas[data-philosophy="claude-editorial"] .sl-metric-card {
  border: 0;
  border-radius: 12px;
}

/* =========================================================================
   2. SGLANG SYSTEMS KEYNOTE
   ========================================================================= */
.sl-canvas[data-philosophy="systems-keynote"] {
  --sl-bg: #08090B;
  --sl-surface: #121419;
  --sl-surface-2: #191C23;
  --sl-ink: #D4D7DF;
  --sl-ink-strong: #FFFFFF;
  --sl-ink-secondary: #9EA4B0;
  --sl-muted: #767C89;
  --sl-rule: rgba(255, 255, 255, 0.10);
  --sl-rule-strong: rgba(255, 255, 255, 0.35);
  --sl-accent: #FF5A1F;
  --sl-accent-soft: rgba(255, 90, 31, 0.12);
  --sl-accent-border: rgba(255, 90, 31, 0.35);
  --sl-highlight-row: rgba(255, 90, 31, 0.14);
  --sl-code-bg: #0E1014;
  --sl-font-heading: var(--sl-font-sans);
  --sl-font-body: var(--sl-font-sans);
  --sl-heading-weight: 700;
  --sl-heading-tracking: -0.025em;
}
.sl-canvas[data-philosophy="systems-keynote"] .sl-layout-cover,
.sl-canvas[data-philosophy="systems-keynote"] .sl-layout-closing {
  background:
    radial-gradient(125% 58% at 50% 106%, rgba(255, 198, 125, 0.92) 0%, rgba(255, 96, 26, 0.85) 26%, rgba(160, 26, 8, 0.45) 50%, rgba(8, 9, 11, 0) 74%),
    #060709;
}
.sl-canvas[data-philosophy="systems-keynote"] .sl-takeaway {
  background: transparent;
  border: 0;
  padding: 6px 0 0;
  color: #FF6B35;
  font-weight: 600;
  font-size: 14.5px;
}
.sl-canvas[data-philosophy="systems-keynote"] .sl-col-card {
  background: transparent;
  border: 0;
  padding: 6px 8px 6px 0;
}
.sl-canvas[data-philosophy="systems-keynote"] .sl-col-heading {
  border-bottom: 0;
  padding-bottom: 4px;
  font-size: 16px;
}

/* =========================================================================
   3. APPLE KEYNOTE
   ========================================================================= */
.sl-canvas[data-philosophy="apple-keynote"] {
  --sl-bg: #000000;
  --sl-surface: #161618;
  --sl-surface-2: #1E1E21;
  --sl-ink: #E5E5EA;
  --sl-ink-strong: #F5F5F7;
  --sl-ink-secondary: #A1A1A6;
  --sl-muted: #6E6E73;
  --sl-rule: rgba(255, 255, 255, 0.09);
  --sl-rule-strong: rgba(255, 255, 255, 0.28);
  --sl-accent: #2997FF;
  --sl-accent-soft: rgba(41, 151, 255, 0.14);
  --sl-accent-border: rgba(41, 151, 255, 0.32);
  --sl-highlight-row: rgba(41, 151, 255, 0.14);
  --sl-code-bg: #111113;
  --sl-font-heading: var(--sl-font-sans);
  --sl-font-body: var(--sl-font-sans);
  --sl-heading-weight: 600;
  --sl-heading-tracking: -0.03em;
}
.sl-canvas[data-philosophy="apple-keynote"] .sl-layout-cover,
.sl-canvas[data-philosophy="apple-keynote"] .sl-layout-closing,
.sl-canvas[data-philosophy="apple-keynote"] .sl-layout-billboard {
  background: radial-gradient(85% 65% at 50% 35%, #16181F 0%, #000000 72%);
}
.sl-canvas[data-philosophy="apple-keynote"] .sl-cover,
.sl-canvas[data-philosophy="apple-keynote"] .sl-closing {
  align-items: center;
  text-align: center;
}
.sl-canvas[data-philosophy="apple-keynote"] .sl-cover-meta {
  border-top: 0;
  justify-content: center;
}
.sl-canvas[data-philosophy="apple-keynote"] .sl-bento-tile {
  border-radius: 18px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: linear-gradient(180deg, #1B1B1E 0%, #141416 100%);
}
.sl-canvas[data-philosophy="apple-keynote"] .sl-bento-tile--accent {
  background: linear-gradient(155deg, #102B4E 0%, #0B192E 100%);
  border-color: rgba(41, 151, 255, 0.35);
}

/* =========================================================================
   4. SWISS-CONSULTING PYRAMID
   ========================================================================= */
.sl-canvas[data-philosophy="swiss-pyramid"] {
  --sl-bg: #F8F8F6;
  --sl-surface: #EFEFE9;
  --sl-surface-2: #E6E5DE;
  --sl-ink: #1F2320;
  --sl-ink-strong: #0B0D0B;
  --sl-ink-secondary: #484E49;
  --sl-muted: #676D68;
  --sl-rule: rgba(20, 23, 21, 0.14);
  --sl-rule-strong: #141715;
  --sl-accent: #2D6A4F;
  --sl-accent-soft: rgba(45, 106, 79, 0.08);
  --sl-accent-border: rgba(45, 106, 79, 0.25);
  --sl-highlight-row: #E7F0EC;
  --sl-code-bg: #EEEDE7;
  --sl-font-heading: var(--sl-font-sans);
  --sl-font-body: var(--sl-font-sans);
  --sl-heading-weight: 600;
  --sl-heading-tracking: -0.028em;
}
.sl-canvas[data-philosophy="swiss-pyramid"] .sl-header {
  padding-bottom: 12px;
  border-bottom: 1.5px solid var(--sl-rule-strong);
}
.sl-canvas[data-philosophy="swiss-pyramid"] .sl-title {
  font-size: 25.5px;
  line-height: 1.24;
}
.sl-canvas[data-philosophy="swiss-pyramid"] .sl-col-card,
.sl-canvas[data-philosophy="swiss-pyramid"] .sl-mod-card,
.sl-canvas[data-philosophy="swiss-pyramid"] .sl-metric-card {
  background: transparent;
  border: 0;
  border-radius: 0;
  border-top: 1.5px solid var(--sl-rule);
  padding: 14px 4px 8px;
}
.sl-canvas[data-philosophy="swiss-pyramid"] .sl-two-col { gap: 32px; }
.sl-canvas[data-philosophy="swiss-pyramid"] .sl-two-col > .sl-col-card + .sl-col-card {
  border-left: 1px solid var(--sl-rule);
  padding-left: 28px;
}
.sl-canvas[data-philosophy="swiss-pyramid"] .sl-takeaway {
  border-radius: 0;
  border: 0;
  border-left: 3px solid var(--sl-accent);
  background: var(--sl-accent-soft);
}

/* =========================================================================
   5. KARPATHY WHITEBOARD
   ========================================================================= */
.sl-canvas[data-philosophy="karpathy-whiteboard"] {
  --sl-bg: #FCFBF7;
  --sl-surface: #F4F2EA;
  --sl-surface-2: #EAE6D9;
  --sl-ink: #1F242D;
  --sl-ink-strong: #0F131A;
  --sl-ink-secondary: #475060;
  --sl-muted: #6B7280;
  --sl-rule: rgba(31, 36, 45, 0.16);
  --sl-rule-strong: #1F242D;
  --sl-accent: #1D4ED8;
  --sl-accent-soft: #FEF3C7;
  --sl-accent-border: rgba(180, 83, 9, 0.35);
  --sl-highlight-row: #EFF6FF;
  --sl-code-bg: #F3F4F6;
  --sl-font-heading: var(--sl-font-sans);
  --sl-font-body: var(--sl-font-sans);
  --sl-heading-weight: 600;
  --sl-heading-tracking: -0.02em;
  background-image: radial-gradient(rgba(30, 41, 59, 0.10) 1px, transparent 1px);
  background-size: 20px 20px;
}
.sl-canvas[data-philosophy="karpathy-whiteboard"] .sl-col-card,
.sl-canvas[data-philosophy="karpathy-whiteboard"] .sl-mod-card,
.sl-canvas[data-philosophy="karpathy-whiteboard"] .sl-metric-card,
.sl-canvas[data-philosophy="karpathy-whiteboard"] .sl-code-box {
  background: rgba(255, 255, 255, 0.86);
  border: 1.5px solid rgba(31, 36, 45, 0.22);
  border-radius: 10px;
}
.sl-canvas[data-philosophy="karpathy-whiteboard"] .sl-takeaway {
  background: #FEF3C7;
  border: 1.5px solid rgba(180, 83, 9, 0.36);
  color: #78350F;
}

/* =========================================================================
   SHARED STRUCTURAL GEOMETRY (960x540)
   ========================================================================= */
.sl-slide {
  width: 100%;
  height: 100%;
  padding: 40px 52px 26px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  box-sizing: border-box;
}
.sl-slide.sl-layout-timeline,
.sl-slide.sl-layout-bento-poster { padding: 0; }

.sl-main {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.sl-header { margin-bottom: 18px; }
.sl-header--with-partner {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 20px;
}
.sl-header-text { min-width: 0; flex: 1; }
.sl-partner {
  font-family: var(--sl-font-sans);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--sl-ink-secondary);
  white-space: nowrap;
  padding-top: 4px;
}

.sl-eyebrow {
  font-family: var(--sl-font-sans);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.11em;
  text-transform: uppercase;
  color: var(--sl-accent);
  margin-bottom: 6px;
}

.sl-title {
  margin: 0;
  font-family: var(--sl-font-heading);
  font-size: 30px;
  font-weight: var(--sl-heading-weight);
  line-height: 1.18;
  letter-spacing: var(--sl-heading-tracking);
  color: var(--sl-ink-strong);
}

.sl-lead {
  margin: 7px 0 0;
  font-size: 15px;
  line-height: 1.45;
  color: var(--sl-ink-secondary);
}

.sl-inline-code {
  font-family: var(--sl-font-mono);
  font-size: 0.85em;
  background: var(--sl-surface-2);
  color: var(--sl-ink-strong);
  padding: 1px 5px;
  border-radius: 4px;
}

.sl-svg-wrap {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}
.sl-svg-graphic {
  width: 100%;
  height: 100%;
  max-width: 100%;
  max-height: 100%;
  display: block;
}

/* Cover & Closing */
.sl-cover, .sl-closing {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 8px 4px;
}
.sl-cover--with-visual {
  display: grid;
  grid-template-columns: 1.15fr 0.85fr;
  grid-template-rows: 1fr auto;
  align-items: center;
  gap: 16px 28px;
}
.sl-cover--with-visual .sl-cover-meta { grid-column: 1 / -1; }
.sl-cover-visual { height: 310px; }
.sl-eyebrow--cover { margin-bottom: 12px; }
.sl-cover-title, .sl-closing-title {
  margin: 0;
  font-family: var(--sl-font-heading);
  font-size: 50px;
  font-weight: var(--sl-heading-weight);
  line-height: 1.10;
  letter-spacing: var(--sl-heading-tracking);
  color: var(--sl-ink-strong);
  max-width: 820px;
}
.sl-cover-subtitle, .sl-closing-sub {
  margin: 18px 0 0;
  font-size: 19px;
  line-height: 1.48;
  color: var(--sl-ink-secondary);
  max-width: 720px;
}
.sl-cover-meta {
  margin-top: 34px;
  padding-top: 14px;
  border-top: 1px solid var(--sl-rule);
  display: flex;
  align-items: center;
  gap: 10px;
  font-family: var(--sl-font-sans);
  font-size: 13px;
  color: var(--sl-muted);
}
.sl-meta-sep { opacity: 0.45; }

/* Section Divider */
.sl-section {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 34px;
}
.sl-section-num {
  font-family: var(--sl-font-mono);
  font-size: 66px;
  font-weight: 500;
  line-height: 1;
  color: var(--sl-accent);
  padding-right: 30px;
  border-right: 1.5px solid var(--sl-rule);
  font-variant-numeric: tabular-nums;
}
.sl-section-content { flex: 1; }
.sl-section-title {
  margin: 0;
  font-family: var(--sl-font-heading);
  font-size: 40px;
  font-weight: var(--sl-heading-weight);
  line-height: 1.15;
  letter-spacing: var(--sl-heading-tracking);
  color: var(--sl-ink-strong);
}
.sl-section-sub {
  margin: 12px 0 0;
  font-size: 18px;
  line-height: 1.5;
  color: var(--sl-ink-secondary);
}

/* Billboard */
.sl-billboard {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 0 36px;
}
.sl-billboard-stat {
  font-family: var(--sl-font-heading);
  font-size: 88px;
  font-weight: 700;
  line-height: 1.0;
  letter-spacing: -0.04em;
  color: var(--sl-accent);
  font-variant-numeric: tabular-nums;
  margin-bottom: 10px;
}
.sl-billboard-label {
  font-size: 20px;
  font-weight: 500;
  color: var(--sl-ink-secondary);
  margin-bottom: 10px;
}
.sl-billboard-title {
  margin: 0;
  font-family: var(--sl-font-heading);
  font-size: 52px;
  font-weight: var(--sl-heading-weight);
  line-height: 1.12;
  letter-spacing: -0.032em;
  color: var(--sl-ink-strong);
  max-width: 780px;
}
.sl-billboard-sub {
  margin: 18px 0 0;
  font-size: 20px;
  line-height: 1.48;
  color: var(--sl-ink-secondary);
  max-width: 660px;
}
.sl-billboard-svg {
  margin-top: 20px;
  width: 640px;
  height: 190px;
}

/* Rule of Three */
.sl-three-col {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 28px;
  align-items: center;
}
.sl-pillar {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 18px 4px;
  border-top: 1.5px solid var(--sl-rule);
}
.sl-pillar-kicker {
  font-family: var(--sl-font-mono);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: var(--sl-accent);
  text-transform: uppercase;
}
.sl-pillar-heading {
  margin: 0;
  font-family: var(--sl-font-heading);
  font-size: 26px;
  font-weight: var(--sl-heading-weight);
  line-height: 1.2;
  letter-spacing: -0.02em;
  color: var(--sl-ink-strong);
}
.sl-pillar-body {
  margin: 0;
  font-size: 15px;
  line-height: 1.5;
  color: var(--sl-ink-secondary);
}

/* Bento Grid */
.sl-bento-grid {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  grid-auto-rows: minmax(0, 1fr);
  gap: 13px;
}
.sl-bento-tile {
  background: var(--sl-surface);
  border: 1px solid var(--sl-rule);
  border-radius: 14px;
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 6px;
  overflow: hidden;
}
.sl-bento-tile--wide { grid-column: span 2; }
.sl-bento-tile--tall { grid-row: span 2; }
.sl-bento-tile--hero { grid-column: span 2; grid-row: span 2; padding: 22px 24px; }
.sl-bento-tile--accent {
  background: var(--sl-accent-soft);
  border-color: var(--sl-accent-border);
}
.sl-bento-tile--hero .sl-tile-value { font-size: 52px; }
.sl-bento-tile--hero .sl-tile-title { font-size: 24px; }

/* Bento + Hero Poster */
.sl-bento-poster {
  width: 100%;
  height: 100%;
  padding: 20px;
  display: grid;
  grid-template-columns: 1.28fr 0.92fr;
  gap: 16px;
  box-sizing: border-box;
}
.sl-bp-left {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-height: 0;
}
.sl-bp-tile {
  flex: 1;
  background: var(--sl-surface);
  border: 1px solid var(--sl-rule);
  border-radius: 14px;
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 10px;
  min-height: 0;
}
.sl-bp-tile-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
}
.sl-bp-tile-title {
  font-size: 16px;
  font-weight: 600;
  color: var(--sl-ink-strong);
}
.sl-bp-tile-body {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.45;
  color: var(--sl-ink-secondary);
}
.sl-bp-items {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}
.sl-bp-item {
  background: var(--sl-surface-2);
  border: 1px solid var(--sl-rule);
  border-radius: 8px;
  padding: 10px 10px;
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1.3;
  color: var(--sl-ink-strong);
  text-align: center;
}
.sl-bp-poster {
  border-radius: 16px;
  padding: 28px 28px 24px;
  background: linear-gradient(175deg, #8F1D09 0%, #E84A12 48%, #F48C32 82%, #FBD68B 100%);
  color: #FFFFFF;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  position: relative;
  overflow: hidden;
}
.sl-canvas[data-philosophy="apple-keynote"] .sl-bp-poster {
  background: linear-gradient(160deg, #0D2E5E 0%, #1C64B8 55%, #4DA6FF 100%);
}
.sl-canvas[data-philosophy="claude-editorial"] .sl-bp-poster {
  background: linear-gradient(165deg, #27272A 0%, #18181B 100%);
}
.sl-canvas[data-philosophy="swiss-pyramid"] .sl-bp-poster { background: #141715; }
.sl-bp-poster-kicker {
  font-size: 17px;
  font-weight: 600;
  line-height: 1.3;
  color: rgba(255, 255, 255, 0.94);
  max-width: 280px;
}
.sl-bp-poster-title {
  font-family: var(--sl-font-heading);
  font-size: 50px;
  font-weight: 700;
  line-height: 1.04;
  letter-spacing: -0.03em;
  color: #FFFFFF;
}
.sl-bp-poster-sub {
  margin: 0;
  font-size: 14.5px;
  line-height: 1.45;
  color: rgba(255, 255, 255, 0.85);
}
.sl-bp-poster-svg { height: 120px; }
.sl-bp-poster-badge {
  font-family: var(--sl-font-mono);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.06em;
  color: rgba(255, 255, 255, 0.88);
}

/* 3-Zone Blueprint */
.sl-blueprint-grid {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 1fr 224px;
  gap: 24px;
  align-items: center;
}
.sl-blueprint-grid--full { grid-template-columns: 1fr; }
.sl-blueprint-stage {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
}
.sl-bp-fallback-cols {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
}
.sl-bp-fallback-col {
  background: var(--sl-surface);
  border: 1px solid var(--sl-rule);
  border-radius: 10px;
  padding: 16px 18px;
}
.sl-blueprint-metric {
  border-left: 1px solid var(--sl-rule);
  padding-left: 22px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 6px;
}
.sl-hero-value {
  font-family: var(--sl-font-heading);
  font-size: 46px;
  font-weight: 700;
  line-height: 1.05;
  letter-spacing: -0.03em;
  color: var(--sl-accent);
  font-variant-numeric: tabular-nums;
}
.sl-hero-label {
  font-size: 15px;
  font-weight: 600;
  color: var(--sl-ink-strong);
  line-height: 1.3;
}
.sl-hero-detail {
  margin-top: 4px;
  font-size: 12.5px;
  line-height: 1.48;
  color: var(--sl-muted);
}

/* Panoramic Timeline */
.sl-timeline-wrap {
  width: 100%;
  height: 100%;
  display: grid;
  grid-template-columns: 1fr;
}
.sl-timeline-wrap--left { grid-template-columns: 248px 1fr; }
.sl-timeline-wrap--right { grid-template-columns: 1fr 248px; }
.sl-tl-bookend {
  background: var(--sl-accent);
  color: #FFFFFF;
  padding: 40px 28px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}
.sl-tl-bookend-title {
  font-family: var(--sl-font-heading);
  font-size: 28px;
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.02em;
}
.sl-tl-bookend-body {
  margin: 0;
  font-size: 14.5px;
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.88);
}
.sl-tl-stage {
  padding: 34px 36px;
  display: flex;
  flex-direction: column;
  height: 100%;
  box-sizing: border-box;
}
.sl-tl-header { margin-bottom: 12px; }
.sl-tl-canvas {
  flex: 1;
  position: relative;
  display: flex;
  align-items: center;
}
.sl-tl-line {
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  height: 2px;
  background: var(--sl-accent);
  opacity: 0.85;
}
.sl-tl-nodes {
  position: relative;
  width: 100%;
  height: 100%;
  display: grid;
  grid-template-columns: repeat(var(--tl-count, 4), 1fr);
  gap: 8px;
}
.sl-tl-node { position: relative; height: 100%; }
.sl-tl-dot {
  position: absolute;
  left: 12px;
  top: 50%;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--sl-accent);
  transform: translate(-50%, -50%);
}
.sl-tl-stem {
  position: absolute;
  left: 11.5px;
  width: 1px;
  background: var(--sl-rule-strong);
  opacity: 0.65;
}
.sl-tl-card { position: absolute; left: 20px; right: 4px; }
.sl-tl-node--top .sl-tl-stem { bottom: 50%; height: 76px; }
.sl-tl-node--top .sl-tl-card { bottom: calc(50% + 26px); }
.sl-tl-node--bottom .sl-tl-stem { top: 50%; height: 76px; }
.sl-tl-node--bottom .sl-tl-card { top: calc(50% + 26px); }
.sl-tl-date {
  font-family: var(--sl-font-mono);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--sl-accent);
  margin-bottom: 4px;
}
.sl-tl-title {
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.25;
  color: var(--sl-ink-strong);
  margin-bottom: 4px;
}
.sl-tl-detail { font-size: 11.5px; line-height: 1.4; color: var(--sl-muted); }

/* Diagram */
.sl-diagram-body { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.sl-diagram-body--split {
  display: grid;
  grid-template-columns: 1.45fr 0.75fr;
  gap: 24px;
  align-items: center;
}
.sl-diagram-stage {
  flex: 1;
  height: 100%;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.sl-diagram-aside { display: flex; flex-direction: column; gap: 14px; }
.sl-side-metrics { display: grid; grid-template-columns: 1fr; gap: 14px; }
.sl-side-metric { border-left: 2px solid var(--sl-accent); padding-left: 14px; }

/* Modular Grid */
.sl-mod-grid { flex: 1; min-height: 0; display: grid; gap: 16px; align-content: stretch; }
.sl-mod-grid--2 { grid-template-columns: repeat(2, 1fr); }
.sl-mod-grid--3 { grid-template-columns: repeat(3, 1fr); }
.sl-mod-grid--2x2 { grid-template-columns: repeat(2, 1fr); grid-template-rows: repeat(2, 1fr); }
.sl-mod-grid--3x2 { grid-template-columns: repeat(3, 1fr); grid-template-rows: repeat(2, 1fr); }
.sl-mod-card {
  background: var(--sl-surface);
  border: 1px solid var(--sl-rule);
  border-radius: 10px;
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.sl-mod-card--accent { background: var(--sl-accent-soft); border-color: var(--sl-accent-border); }

.sl-tile-badge {
  font-family: var(--sl-font-mono);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--sl-accent);
}
.sl-tile-value {
  font-family: var(--sl-font-heading);
  font-size: 32px;
  font-weight: 700;
  line-height: 1.05;
  letter-spacing: -0.025em;
  color: var(--sl-accent);
  font-variant-numeric: tabular-nums;
}
.sl-tile-title {
  margin: 0;
  font-family: var(--sl-font-heading);
  font-size: 17px;
  font-weight: 600;
  line-height: 1.28;
  color: var(--sl-ink-strong);
}
.sl-tile-body { margin: 0; font-size: 13.5px; line-height: 1.48; color: var(--sl-ink-secondary); }
.sl-chip-grid { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
.sl-chip {
  font-family: var(--sl-font-sans);
  font-size: 11.5px;
  font-weight: 500;
  padding: 3px 8px;
  border-radius: 5px;
  background: var(--sl-surface-2);
  color: var(--sl-ink-strong);
}

/* Two-column */
.sl-two-col {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 22px;
  align-items: stretch;
}
.sl-col-card {
  background: var(--sl-surface);
  border: 1px solid var(--sl-rule);
  border-radius: 10px;
  padding: 20px 22px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.sl-col-card--svg { justify-content: center; }
.sl-col-kicker {
  font-family: var(--sl-font-mono);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--sl-accent);
}
.sl-col-heading {
  margin: 0;
  font-family: var(--sl-font-sans);
  font-size: 15.5px;
  font-weight: 600;
  color: var(--sl-ink-strong);
  padding-bottom: 8px;
  border-bottom: 1px solid var(--sl-rule);
}
.sl-col-body { margin: 0; font-size: 14.5px; line-height: 1.52; color: var(--sl-ink-secondary); }
.sl-col-sections { display: flex; flex-direction: column; gap: 12px; margin-top: 4px; }
.sl-col-sec-label {
  font-family: var(--sl-font-mono);
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--sl-accent);
  margin-bottom: 3px;
}
.sl-col-sec-text { font-size: 13.5px; line-height: 1.48; color: var(--sl-ink); }

/* Metrics */
.sl-metrics { display: grid; gap: 18px; margin-bottom: 16px; }
.sl-metrics--2 { grid-template-columns: repeat(2, 1fr); }
.sl-metrics--3 { grid-template-columns: repeat(3, 1fr); }
.sl-metrics--4 { grid-template-columns: repeat(4, 1fr); }
.sl-metric-card {
  background: var(--sl-surface);
  border: 1px solid var(--sl-rule);
  border-radius: 10px;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.sl-metrics-split {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 1.12fr 0.98fr;
  gap: 28px;
  align-items: center;
}
.sl-metrics-chart { height: 100%; min-height: 0; }
.sl-metrics-quad { display: grid; grid-template-columns: 1fr 1fr; gap: 24px 22px; }
.sl-quad-item { display: flex; flex-direction: column; gap: 4px; }
.sl-metric-idx { font-family: var(--sl-font-sans); font-size: 11.5px; font-weight: 600; color: var(--sl-ink-secondary); }
.sl-metric-value {
  font-family: var(--sl-font-heading);
  font-size: 46px;
  font-weight: 700;
  line-height: 1.05;
  letter-spacing: -0.03em;
  color: var(--sl-accent);
  font-variant-numeric: tabular-nums;
}
.sl-metric-value--sm { font-size: 32px; }
.sl-metric-label { font-family: var(--sl-font-sans); font-size: 13.5px; font-weight: 600; color: var(--sl-ink-strong); }
.sl-metric-detail { font-size: 12.5px; line-height: 1.42; color: var(--sl-muted); }

/* Bullets */
.sl-content-body { flex: 1; min-height: 0; display: flex; flex-direction: column; justify-content: center; }
.sl-bullets { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 14px; }
.sl-bullets li { display: flex; align-items: flex-start; gap: 13px; font-size: 17.5px; line-height: 1.5; color: var(--sl-ink); }
.sl-bullets li strong { color: var(--sl-ink-strong); font-weight: 600; }
.sl-bullet-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--sl-accent); margin-top: 10px; flex-shrink: 0; }
.sl-bullets--compact { gap: 9px; }
.sl-bullets--compact li { font-size: 14.5px; line-height: 1.46; gap: 9px; }
.sl-bullets--compact .sl-bullet-dot { width: 5px; height: 5px; margin-top: 8px; }

/* Code */
.sl-code-grid { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 16px; }
.sl-code-grid--split { display: grid; grid-template-columns: 1.35fr 0.85fr; gap: 22px; align-items: start; }
.sl-code-box {
  background: var(--sl-code-bg);
  border: 1px solid var(--sl-rule);
  border-radius: 10px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  max-height: 335px;
}
.sl-code-lang {
  font-family: var(--sl-font-mono);
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--sl-muted);
  padding: 7px 14px;
  border-bottom: 1px solid var(--sl-rule);
}
.sl-code-pre {
  margin: 0;
  padding: 14px 16px;
  overflow: auto;
  font-family: var(--sl-font-mono);
  font-size: 13px;
  line-height: 1.55;
  color: var(--sl-ink-strong);
  white-space: pre;
}
.sl-code-aside { display: flex; flex-direction: column; gap: 14px; padding-top: 4px; }

/* Quote */
.sl-quote-wrap { flex: 1; display: flex; flex-direction: column; justify-content: center; padding: 0 28px; }
.sl-quote-kicker { font-size: 14px; color: var(--sl-muted); margin-bottom: 12px; }
.sl-quote-text {
  margin: 0;
  padding-left: 24px;
  border-left: 3px solid var(--sl-accent);
  font-family: var(--sl-font-serif);
  font-size: 30px;
  line-height: 1.4;
  color: var(--sl-ink-strong);
}
.sl-quote-attr { margin-top: 20px; padding-left: 27px; font-size: 15px; font-weight: 500; color: var(--sl-muted); }

/* Table */
.sl-table-wrap { flex: 1; min-height: 0; overflow: auto; }
.sl-table {
  width: 100%;
  border-collapse: collapse;
  font-family: var(--sl-font-sans);
  font-size: 14px;
  line-height: 1.45;
  border-top: 2px solid var(--sl-rule-strong);
  border-bottom: 2px solid var(--sl-rule-strong);
}
.sl-table th { text-align: left; padding: 10px 14px; font-weight: 600; color: var(--sl-ink-strong); border-bottom: 1px solid var(--sl-rule-strong); }
.sl-table td { padding: 10px 14px; color: var(--sl-ink); border-bottom: 1px solid var(--sl-rule); }
.sl-table tbody tr:last-child td { border-bottom: 0; }
.sl-table tbody tr.sl-row-highlight { background: var(--sl-highlight-row); }
.sl-table tbody tr.sl-row-highlight td { color: var(--sl-ink-strong); font-weight: 500; }

/* Takeaway */
.sl-takeaway {
  margin-top: 14px;
  padding: 10px 15px;
  background: var(--sl-accent-soft);
  border: 1px solid var(--sl-accent-border);
  border-radius: 7px;
  font-family: var(--sl-font-sans);
  font-size: 13.5px;
  line-height: 1.45;
  color: var(--sl-ink-strong);
}

/* Footer */
.sl-footer {
  margin-top: 14px;
  padding-top: 9px;
  border-top: 1px solid var(--sl-rule);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  font-family: var(--sl-font-sans);
  font-size: 11.5px;
  color: var(--sl-muted);
}
.sl-footer-source { font-style: italic; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sl-footer-num { font-family: var(--sl-font-mono); font-variant-numeric: tabular-nums; flex-shrink: 0; }
`;

function safeJsonForScript(obj: unknown): string {
  return JSON.stringify(obj).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");
}

/**
 * Renders a static print-ready HTML document with exact 960x540 pages (all steps complete,
 * zero animations) for headless Chromium PDF printing.
 */
export function exportPrintHtml(deck: DeckRecord): string {
  const philosophy = deck.philosophy;
  const pagesHtml = deck.slides
    .map((slide, idx) => {
      const inner = renderSlideInnerHtml(slide, idx, deck.slides.length, deck);
      return `<section class="print-page"><div class="sl-canvas" data-philosophy="${philosophy}" data-static="1">${inner}</div></section>`;
    })
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(deck.title)}</title>
  <style>
    @page { size: ${SLIDE_WIDTH}px ${SLIDE_HEIGHT}px; margin: 0; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    html, body { margin: 0; padding: 0; background: #000; }
    .print-page {
      width: ${SLIDE_WIDTH}px;
      height: ${SLIDE_HEIGHT}px;
      overflow: hidden;
      page-break-after: always;
      break-after: page;
    }
    .print-page:last-child { page-break-after: auto; break-after: auto; }
    ${SLIDE_CANVAS_CSS}
  </style>
</head>
<body>
${pagesHtml}
</body>
</html>`;
}

/**
 * Renders a single static slide HTML page (exact 960x540, final step state) for PNG capture.
 */
export function exportSingleSlideHtml(deck: DeckRecord, slideIndex: number): string {
  const slide = deck.slides[slideIndex];
  const inner = renderSlideInnerHtml(slide, slideIndex, deck.slides.length, deck);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <style>
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; width: ${SLIDE_WIDTH}px; height: ${SLIDE_HEIGHT}px; overflow: hidden; }
    ${SLIDE_CANVAS_CSS}
  </style>
</head>
<body>
  <div class="sl-canvas" data-philosophy="${deck.philosophy}" data-static="1">${inner}</div>
</body>
</html>`;
}

/**
 * Renders a crisp contact-sheet overview grid HTML for PNG overview capture.
 */
export function exportOverviewGridHtml(deck: DeckRecord): { html: string; width: number; height: number } {
  const meta = PHILOSOPHIES[deck.philosophy];
  const cols = deck.slides.length <= 2 ? deck.slides.length : deck.slides.length <= 4 ? 2 : 3;
  const rows = Math.max(1, Math.ceil(deck.slides.length / cols));
  const thumbW = 480;
  const thumbH = 270;
  const scale = thumbW / SLIDE_WIDTH;
  const gap = 22;
  const headerH = 74;
  const pad = 28;
  const labelH = 26;
  const width = pad * 2 + cols * thumbW + (cols - 1) * gap;
  const height = pad * 2 + headerH + rows * (thumbH + labelH) + (rows - 1) * gap;

  const bg = meta.isDarkShell ? "#0B0C10" : "#EAE9E4";
  const ink = meta.isDarkShell ? "#F3F4F6" : "#18181B";
  const muted = meta.isDarkShell ? "#9CA3AF" : "#52525B";
  const border = meta.isDarkShell ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.12)";

  const cards = deck.slides
    .map((slide, idx) => {
      const inner = renderSlideInnerHtml(slide, idx, deck.slides.length, deck);
      return `
        <div class="ov-card">
          <div class="ov-frame">
            <div class="ov-scaler">
              <div class="sl-canvas" data-philosophy="${deck.philosophy}" data-static="1">${inner}</div>
            </div>
          </div>
          <div class="ov-label"><span>${padNum(idx + 1)}</span> ${escapeHtml(slide.title)}</div>
        </div>
      `;
    })
    .join("");

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: ${width}px;
      height: ${height}px;
      background: ${bg};
      color: ${ink};
      font-family: "IBM Plex Sans", -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
      overflow: hidden;
    }
    .ov-wrap { padding: ${pad}px; }
    .ov-head {
      height: ${headerH - 12}px;
      margin-bottom: 12px;
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      border-bottom: 1px solid ${border};
    }
    .ov-title { font-size: 24px; font-weight: 700; letter-spacing: -0.02em; }
    .ov-meta { font-size: 13px; color: ${muted}; }
    .ov-grid {
      display: grid;
      grid-template-columns: repeat(${cols}, ${thumbW}px);
      gap: ${gap}px;
    }
    .ov-frame {
      width: ${thumbW}px;
      height: ${thumbH}px;
      overflow: hidden;
      border-radius: 6px;
      box-shadow: 0 4px 16px rgba(0,0,0,0.22), 0 0 0 1px ${border};
    }
    .ov-scaler { transform: scale(${scale}); transform-origin: top left; }
    .ov-label {
      height: ${labelH}px;
      line-height: ${labelH}px;
      font-size: 12.5px;
      color: ${muted};
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .ov-label span { font-family: "IBM Plex Mono", monospace; font-weight: 600; color: ${ink}; margin-right: 4px; }
    ${SLIDE_CANVAS_CSS}
  </style>
</head>
<body>
  <div class="ov-wrap">
    <div class="ov-head">
      <div class="ov-title">${escapeHtml(deck.title)}</div>
      <div class="ov-meta">${escapeHtml(meta.name)} · ${deck.slides.length} slides</div>
    </div>
    <div class="ov-grid">${cards}</div>
  </div>
</body>
</html>`;

  return { html, width, height };
}

/**
 * Exports a self-contained, zero-dependency HTML presentation with:
 * - Locked philosophy (no runtime theme switcher, ignores ?theme=)
 * - 3-layer Philosophy-Native motion + step-by-step builds
 * - Lightweight Presenter View (P key: dual-window sync with in-window HUD sandbox fallback)
 * - Compatible with strict opaque-origin sandbox CSP and ?embed=1 mode.
 */
export function exportStandaloneHtml(deck: DeckRecord): string {
  const philosophy: PhilosophyId = deck.philosophy;
  const meta = PHILOSOPHIES[philosophy];
  const renderedSlides = deck.slides.map((slide, idx) => ({
    id: slide.id,
    title: slide.title,
    notes: slide.notes || "",
    maxStep: getSlideMaxStep(slide),
    html: renderSlideInnerHtml(slide, idx, deck.slides.length, deck),
  }));

  const safeTitle = escapeHtml(deck.title);
  const shellTone = meta.isDarkShell ? "dark" : "light";
  const accentHex =
    philosophy === "systems-keynote"
      ? "#FF5A1F"
      : philosophy === "apple-keynote"
        ? "#2997FF"
        : philosophy === "swiss-pyramid"
          ? "#2D6A4F"
          : philosophy === "karpathy-whiteboard"
            ? "#1D4ED8"
            : "#C25B3A";

  const compactPhilMap: Record<PhilosophyId, string> = {
    "claude-editorial": "Editorial",
    "systems-keynote": "Systems",
    "apple-keynote": "Apple",
    "swiss-pyramid": "Swiss",
    "karpathy-whiteboard": "Whiteboard",
  };
  const compactPhilLabel = compactPhilMap[philosophy] || meta.shortName;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${safeTitle}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@400;500;600;700&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;0,6..72,600;1,6..72,400&family=Noto+Serif+SC:wght@400;500;600&display=swap">
  <style>
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    [hidden] { display: none !important; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      height: 100dvh;
      overflow: hidden;
      overscroll-behavior: none;
      font-family: "IBM Plex Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
      font-size: 12.5px;
      line-height: 1.4;
      -webkit-font-smoothing: antialiased;
    }
    body[data-shell-tone="dark"] {
      background: #0c0d10;
      color: #f4f4f5;
      --stage-bg: #0c0d10;
      --surface-btn: #18181b;
      --bar-bg: #15161a;
      --bar-border: rgba(255, 255, 255, 0.12);
      --bar-border-strong: rgba(255, 255, 255, 0.22);
      --badge-bg: rgba(255, 255, 255, 0.10);
      --hover-bg: rgba(255, 255, 255, 0.12);
      --active-bg: rgba(255, 255, 255, 0.18);
      --muted-ink: #a1a1aa;
      --progress: ${accentHex};
    }
    body[data-shell-tone="light"] {
      background: #eae9e4;
      color: #18181b;
      --stage-bg: #eae9e4;
      --surface-btn: #ffffff;
      --bar-bg: #f4f3ee;
      --bar-border: rgba(24, 24, 27, 0.13);
      --bar-border-strong: rgba(24, 24, 27, 0.24);
      --badge-bg: rgba(24, 24, 27, 0.08);
      --hover-bg: rgba(24, 24, 27, 0.07);
      --active-bg: rgba(24, 24, 27, 0.13);
      --muted-ink: #52525b;
      --progress: ${accentHex};
    }

    .deck-shell { width: 100%; height: 100%; display: flex; flex-direction: column; outline: none; }

    /* ---- Top Bar (matches Antigravity Viewer v0.5) ---- */
    .topbar {
      height: 40px;
      padding: 0 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      background: var(--bar-bg);
      border-bottom: 1px solid var(--bar-border);
      flex-shrink: 0;
    }
    body[data-embed="1"] .topbar { display: none; }

    .topbar-left { display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1; overflow: hidden; }
    .deck-name { font-weight: 600; font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
    .philosophy-badge {
      font-size: 10.5px;
      font-weight: 500;
      padding: 2px 7px;
      border-radius: 99px;
      background: var(--badge-bg);
      color: var(--muted-ink);
      white-space: nowrap;
      flex-shrink: 0;
      user-select: none;
    }
    .topbar-right { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }

    .ctrl-btn {
      appearance: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      height: 26px;
      padding: 0 8px;
      background: var(--surface-btn);
      color: inherit;
      border: 1px solid var(--bar-border);
      border-radius: 6px;
      font: inherit;
      font-size: 11.5px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      user-select: none;
      position: relative;
      transition: background-color 110ms ease, border-color 110ms ease;
    }
    .ctrl-btn svg { width: 13px; height: 13px; flex-shrink: 0; display: block; }
    .ctrl-btn--icon { width: 28px; padding: 0; }
    .ctrl-btn:hover:not(:disabled) { background: var(--hover-bg); }
    .ctrl-btn:disabled { opacity: 0.36; cursor: default; }
    .ctrl-btn[aria-pressed="true"] { background: var(--active-bg); font-weight: 600; }

    .btn-group {
      display: inline-flex;
      align-items: center;
      border-radius: 6px;
      border: 1px solid var(--bar-border);
      background: var(--surface-btn);
      overflow: hidden;
    }
    .btn-group .ctrl-btn {
      border: 0;
      border-radius: 0;
      height: 24px;
      background: transparent;
    }
    .btn-group .ctrl-btn + .ctrl-btn { border-left: 1px solid var(--bar-border); }
    .btn-group .ctrl-btn:hover:not(:disabled) { background: var(--hover-bg); }
    .btn-group .ctrl-btn[aria-pressed="true"] { background: var(--active-bg); }

    .dot-indicator {
      position: absolute;
      top: 4px;
      right: 4px;
      width: 5px;
      height: 5px;
      border-radius: 99px;
      background: var(--progress);
      pointer-events: none;
    }

    .main-area {
      flex: 1;
      min-height: 0;
      display: flex;
      position: relative;
      overflow: hidden;
    }

    .stage-wrap {
      flex: 1;
      min-width: 0;
      min-height: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px 20px;
      position: relative;
      overflow: hidden;
      touch-action: pan-y pinch-zoom;
    }
    body[data-embed="1"] .stage-wrap { padding: 10px; }

    .stage-box {
      position: relative;
      border-radius: 8px;
      overflow: hidden;
      box-shadow: 0 12px 36px rgba(0, 0, 0, 0.24), 0 0 0 1px var(--bar-border);
      transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
      will-change: transform;
    }
    .stage-box.is-swiping {
      transition: none;
    }
    .stage-scaler { transform-origin: top left; }

    /* In-window Presenter HUD fallback (for sandboxed iframes without allow-popups) */
    .presenter-hud {
      width: 310px;
      border-left: 1px solid var(--bar-border);
      background: var(--bar-bg);
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      flex-shrink: 0;
      overflow: auto;
    }
    .hud-timer-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-bottom: 10px;
      border-bottom: 1px solid var(--bar-border);
    }
    .hud-timer { font-family: "IBM Plex Mono", monospace; font-size: 20px; font-weight: 600; font-variant-numeric: tabular-nums; }
    .hud-label { font-size: 10.5px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted-ink); margin-bottom: 6px; }
    .hud-next-frame {
      width: 100%;
      aspect-ratio: 16 / 9;
      position: relative;
      overflow: hidden;
      border-radius: 6px;
      border: 1px solid var(--bar-border);
      pointer-events: none;
    }
    .hud-next-scaler { position: absolute; top: 0; left: 0; transform-origin: top left; }
    .hud-notes { font-size: 13px; line-height: 1.55; white-space: pre-wrap; opacity: 0.92; }

    .grid-view {
      position: absolute;
      inset: 0;
      z-index: 10;
      overflow: auto;
      padding: 16px;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
      gap: 14px;
      align-content: start;
      background: var(--stage-bg);
    }

    .thumb-card {
      appearance: none;
      border: 1.5px solid var(--bar-border);
      border-radius: 8px;
      padding: 5px;
      background: var(--bar-bg);
      color: inherit;
      cursor: pointer;
      text-align: left;
      display: flex;
      flex-direction: column;
      gap: 6px;
      transition: border-color 110ms ease;
    }
    .thumb-card:hover { border-color: var(--bar-border-strong); }
    .thumb-card.active { border-color: var(--progress); }
    .thumb-frame { position: relative; width: 100%; aspect-ratio: 16 / 9; overflow: hidden; border-radius: 5px; pointer-events: none; }
    .thumb-scaler { position: absolute; top: 0; left: 0; transform-origin: top left; }
    .thumb-meta { font-size: 11px; display: flex; align-items: baseline; gap: 5px; white-space: nowrap; overflow: hidden; padding: 0 2px; }
    .thumb-num { font-family: "IBM Plex Mono", monospace; font-size: 10.5px; color: var(--muted-ink); flex-shrink: 0; }
    .thumb-title { overflow: hidden; text-overflow: ellipsis; font-weight: 500; }

    /* ---- Fixed-Height Notes Drawer (Zero Vertical Jitter) ---- */
    .notes-bar {
      height: 76px;
      padding: 8px 14px;
      background: var(--bar-bg);
      border-top: 1px solid var(--bar-border);
      font-size: 12px;
      line-height: 1.48;
      color: var(--muted-ink);
      overflow: auto;
      flex-shrink: 0;
    }
    .notes-bar.is-empty { opacity: 0.65; font-style: italic; }

    /* ---- Bottom Bar (Symmetrical 3-Col Grid: 0px Nav & Progress Drift) ---- */
    .bottombar {
      height: 40px;
      padding: 0 12px;
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(100px, 220px) minmax(0, 1fr);
      align-items: center;
      gap: 10px;
      background: var(--bar-bg);
      border-top: 1px solid var(--bar-border);
      flex-shrink: 0;
    }
    .nav-cluster { display: flex; align-items: center; gap: 8px; justify-self: start; min-width: 0; }
    .nav-pill {
      display: inline-flex;
      align-items: center;
      height: 26px;
      border-radius: 6px;
      border: 1px solid var(--bar-border);
      background: var(--surface-btn);
      overflow: hidden;
      flex-shrink: 0;
    }
    .nav-pill .nav-btn {
      appearance: none;
      width: 28px;
      height: 24px;
      padding: 0;
      border: 0;
      background: transparent;
      color: inherit;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
    }
    .nav-pill .nav-btn:hover:not(:disabled) { background: var(--hover-bg); }
    .nav-pill .nav-btn:disabled { opacity: 0.34; cursor: default; }
    .nav-pill .nav-btn.is-step-next:not(:disabled) { color: var(--progress); }
    .nav-pill .nav-btn svg { width: 14px; height: 14px; display: block; }
    .counter {
      width: 52px;
      flex-shrink: 0;
      text-align: center;
      font-family: "IBM Plex Mono", ui-monospace, monospace;
      font-size: 11.5px;
      font-weight: 500;
      font-variant-numeric: tabular-nums;
      color: var(--muted-ink);
      border-left: 1px solid var(--bar-border);
      border-right: 1px solid var(--bar-border);
      line-height: 24px;
      user-select: none;
    }
    @keyframes step-pill-pop {
      0% { transform: scale(1); border-color: var(--progress); box-shadow: 0 0 0 2px color-mix(in srgb, var(--progress) 26%, transparent); }
      40% { transform: scale(1.045); }
      100% { transform: scale(1); border-color: var(--bar-border); box-shadow: 0 0 0 0 transparent; }
    }
    .step-dots {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 0 7px;
      height: 24px;
      border-radius: 99px;
      background: var(--surface-btn);
      border: 1px solid var(--bar-border);
      flex-shrink: 0;
    }
    .step-dots.is-pulsing {
      animation: step-pill-pop 340ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .step-seg {
      appearance: none;
      border: 0;
      padding: 0;
      width: 5px;
      height: 5px;
      border-radius: 99px;
      background: var(--bar-border-strong);
      cursor: pointer;
      transition: width 220ms cubic-bezier(0.22, 1, 0.36, 1), background-color 180ms ease, opacity 180ms ease;
    }
    .step-seg:hover { opacity: 0.9; }
    .step-seg.is-done {
      width: 8px;
      background: var(--progress);
      opacity: 0.5;
    }
    .step-seg.is-current {
      width: 18px;
      background: var(--progress);
      opacity: 1;
    }
    .step-label {
      margin-left: 3px;
      font-family: "IBM Plex Mono", ui-monospace, monospace;
      font-size: 10px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      color: var(--progress);
      user-select: none;
    }
    @media (max-width: 640px) {
      .step-label { display: none; }
    }

    .progress-track {
      width: 100%;
      justify-self: center;
      height: 18px;
      display: flex;
      align-items: center;
      cursor: pointer;
    }
    .progress-rail {
      width: 100%;
      height: 4px;
      background: var(--badge-bg);
      border-radius: 99px;
      overflow: hidden;
    }
    .progress-fill {
      height: 100%;
      background: var(--progress);
      width: 0%;
      transition: width 160ms ease-out;
    }
    .status-hint {
      font-size: 11px;
      color: var(--muted-ink);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      text-align: right;
      justify-self: end;
      max-width: 100%;
      min-width: 0;
    }

    .hint-touch { display: none; }

    @media (pointer: coarse) {
      .hint-desktop { display: none; }
      .hint-touch { display: inline; }
      .ctrl-btn, .nav-pill .nav-btn { touch-action: manipulation; }
      .topbar { height: 44px; padding: 0 10px; }
      .bottombar {
        height: calc(46px + env(safe-area-inset-bottom, 0px));
        padding: 0 10px env(safe-area-inset-bottom, 0px);
      }
      .ctrl-btn { height: 30px; }
      .ctrl-btn--icon { width: 32px; }
      .btn-group .ctrl-btn { height: 28px; }
      .nav-pill { height: 30px; }
      .nav-pill .nav-btn { width: 34px; height: 28px; }
      .counter { line-height: 28px; }
      .step-dots { height: 28px; padding: 0 8px; }
      .stage-wrap { cursor: pointer; }
    }

    @media (max-width: 720px) {
      .main-area { flex-direction: column; }
      .presenter-hud {
        width: 100%;
        height: 42%;
        border-left: 0;
        border-top: 1px solid var(--bar-border);
      }
    }
    @media (max-width: 600px) {
      .philosophy-badge { display: none; }
    }
    @media (max-width: 560px) {
      .stage-wrap { padding: 6px; }
      .grid-view {
        padding: 10px;
        grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
        gap: 10px;
      }
      .bottombar { grid-template-columns: auto minmax(0, 1fr); }
      .progress-track { display: none; }
      #btn-present-label { display: none; }
      #btn-present { width: 30px; padding: 0; }
    }

    ${SLIDE_CANVAS_CSS}
  </style>
</head>
<body data-shell-tone="${shellTone}">
  <div class="deck-shell" id="deck-shell" tabindex="-1">
    <header class="topbar">
      <div class="topbar-left">
        <span class="deck-name" title="${safeTitle}">${safeTitle}</span>
        <span class="philosophy-badge" title="${escapeHtml(meta.name)} — ${escapeHtml(meta.tagline)}">${escapeHtml(compactPhilLabel)}</span>
      </div>
      <div class="topbar-right">
        <div class="btn-group">
          <button class="ctrl-btn ctrl-btn--icon" id="btn-grid" type="button" aria-pressed="false" title="Grid overview (G)" aria-label="Grid overview">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><rect x="2.2" y="2.2" width="4.6" height="4.6" rx="1"/><rect x="9.2" y="2.2" width="4.6" height="4.6" rx="1"/><rect x="2.2" y="9.2" width="4.6" height="4.6" rx="1"/><rect x="9.2" y="9.2" width="4.6" height="4.6" rx="1"/></svg>
          </button>
          <button class="ctrl-btn ctrl-btn--icon" id="btn-notes" type="button" aria-pressed="false" title="Speaker notes (N)" aria-label="Speaker notes">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4h10M3 8h10M3 12h6"/></svg>
            <span class="dot-indicator" id="notes-dot" hidden></span>
          </button>
        </div>
        <div class="btn-group">
          <button class="ctrl-btn" id="btn-present" type="button" aria-pressed="false" title="Presenter View (P)">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="12" height="8.5" rx="1.4"/><path d="M5.5 14h5M8 11.5V14"/></svg>
            <span id="btn-present-label">Present</span>
          </button>
          <button class="ctrl-btn ctrl-btn--icon" id="btn-fs" type="button" title="Fullscreen (F)" aria-label="Fullscreen">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 6V3.5a1 1 0 0 1 1-1H6M10 2.5h2.5a1 1 0 0 1 1 1V6M13.5 10v2.5a1 1 0 0 1-1 1H10M6 13.5H3.5a1 1 0 0 1-1-1V10"/></svg>
          </button>
        </div>
      </div>
    </header>

    <div class="main-area">
      <main class="stage-wrap" id="stage-wrap">
        <div class="stage-box" id="stage-box">
          <div class="stage-scaler" id="stage-scaler">
            <div class="sl-canvas" id="slide-canvas" data-philosophy="${philosophy}"></div>
          </div>
        </div>
        <div class="grid-view" id="grid-view" hidden></div>
      </main>

      <aside class="presenter-hud" id="presenter-hud" hidden>
        <div class="hud-timer-row">
          <span class="hud-timer" id="hud-timer">00:00</span>
          <div style="display:flex;gap:5px;">
            <button class="ctrl-btn" id="hud-pause" type="button">Pause</button>
            <button class="ctrl-btn" id="hud-reset" type="button">Reset</button>
          </div>
        </div>
        <div>
          <div class="hud-label">Next Slide</div>
          <div class="hud-next-frame" id="hud-next-frame">
            <div class="hud-next-scaler" id="hud-next-scaler">
              <div class="sl-canvas" id="hud-next-canvas" data-philosophy="${philosophy}" data-static="1"></div>
            </div>
          </div>
        </div>
        <div>
          <div class="hud-label">Speaker Notes</div>
          <div class="hud-notes" id="hud-notes"></div>
        </div>
      </aside>
    </div>

    <aside class="notes-bar" id="notes-bar" hidden></aside>

    <footer class="bottombar">
      <div class="nav-cluster">
        <div class="nav-pill">
          <button class="nav-btn" id="btn-prev" type="button" title="Previous (←)" aria-label="Previous slide">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3.5L5.5 8 10 12.5"/></svg>
          </button>
          <span class="counter" id="counter">1 / ${renderedSlides.length}</span>
          <button class="nav-btn" id="btn-next" type="button" title="Next (→ / Space)" aria-label="Next slide">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5L10.5 8 6 12.5"/></svg>
          </button>
        </div>
        <div class="step-dots" id="step-dots" hidden></div>
      </div>
      <div class="progress-track" id="progress-track" title="Click to jump to a slide">
        <div class="progress-rail">
          <div class="progress-fill" id="progress-fill"></div>
        </div>
      </div>
      <div class="status-hint">
        <span class="hint-desktop">←/→ · Scroll · G grid · P present</span>
        <span class="hint-touch">Tap next · Swipe → prev</span>
      </div>
    </footer>
  </div>

  <script type="application/json" id="slides-deck-data">${safeJsonForScript(deck)}</script>
  <script type="application/json" id="slides-rendered-data">${safeJsonForScript(renderedSlides)}</script>
  <script>
    (function () {
      const SLIDE_W = ${SLIDE_WIDTH};
      const SLIDE_H = ${SLIDE_HEIGHT};
      const PHILOSOPHY = ${JSON.stringify(philosophy)};
      const DECK_ID = ${JSON.stringify(deck.id)};
      const DECK_TITLE = ${JSON.stringify(deck.title)};
      const slides = JSON.parse(document.getElementById("slides-rendered-data").textContent || "[]");
      let current = 0;
      let step = 0;
      let lastRenderedSlide = -1;
      let gridOpen = false;
      let notesOpen = false;
      let hudOpen = false;
      let presenterWin = null;
      let channel = null;

      // Timer state for in-window Presenter HUD
      let timerSecs = 0;
      let timerRunning = false;
      let timerHandle = null;

      try {
        const params = new URLSearchParams(window.location.search);
        if (params.get("embed") === "1") document.body.dataset.embed = "1";
        const hashNum = parseInt((window.location.hash || "").replace(/^#/, ""), 10);
        if (!Number.isNaN(hashNum) && hashNum >= 1 && hashNum <= slides.length) {
          current = hashNum - 1;
        }
      } catch (_) {}

      try {
        if (typeof BroadcastChannel !== "undefined") {
          channel = new BroadcastChannel("slides-sync-" + DECK_ID);
          channel.onmessage = (ev) => {
            const msg = ev.data || {};
            if (msg.type === "nav") {
              setPosition(msg.slide, msg.step, false);
            }
          };
        }
      } catch (_) {}

      window.addEventListener("message", (ev) => {
        const msg = ev.data || {};
        if (msg && msg.__slidesSync && msg.type === "nav") {
          setPosition(msg.slide, msg.step, false);
        } else if (msg && msg.__aaKey && typeof msg.key === "string") {
          handleKey(msg.key, Boolean(msg.shiftKey));
        }
      });

      const deckShell = document.getElementById("deck-shell");
      const stageWrap = document.getElementById("stage-wrap");
      const stageBox = document.getElementById("stage-box");
      const stageScaler = document.getElementById("stage-scaler");
      const canvas = document.getElementById("slide-canvas");
      const gridView = document.getElementById("grid-view");
      const notesBar = document.getElementById("notes-bar");
      const counter = document.getElementById("counter");
      const stepDots = document.getElementById("step-dots");
      const progressTrack = document.getElementById("progress-track");
      const progressFill = document.getElementById("progress-fill");
      const btnPrev = document.getElementById("btn-prev");
      const btnNext = document.getElementById("btn-next");
      const btnGrid = document.getElementById("btn-grid");
      const btnNotes = document.getElementById("btn-notes");
      const notesDot = document.getElementById("notes-dot");
      const btnPresent = document.getElementById("btn-present");
      const btnFs = document.getElementById("btn-fs");
      const presenterHud = document.getElementById("presenter-hud");
      const hudTimer = document.getElementById("hud-timer");
      const hudPause = document.getElementById("hud-pause");
      const hudReset = document.getElementById("hud-reset");
      const hudNextFrame = document.getElementById("hud-next-frame");
      const hudNextScaler = document.getElementById("hud-next-scaler");
      const hudNextCanvas = document.getElementById("hud-next-canvas");
      const hudNotes = document.getElementById("hud-notes");

      function esc(str) {
        return String(str || "")
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;");
      }

      function fmtTime(sec) {
        const m = Math.floor(sec / 60);
        const s = sec % 60;
        return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
      }

      let prevRenderedStep = 0;
      let prevRenderedSlideForStep = -1;

      function applySteps(justRevealedStep) {
        canvas.querySelectorAll("[data-step]").forEach((el) => {
          const req = parseInt(el.getAttribute("data-step") || "0", 10);
          el.classList.toggle("sl-step-hidden", req > step);
          if (justRevealedStep > 0 && req === justRevealedStep) {
            el.classList.remove("sl-step-fresh");
            void el.offsetWidth;
            el.classList.add("sl-step-fresh");
          } else {
            el.classList.remove("sl-step-fresh");
          }
        });
      }

      function fitStage() {
        const isCompact = stageWrap.clientWidth < 560 || stageWrap.clientHeight < 420;
        const padX = document.body.dataset.embed === "1" ? 16 : isCompact ? 12 : 40;
        const padY = document.body.dataset.embed === "1" ? 16 : isCompact ? 12 : 36;
        const availW = Math.max(240, stageWrap.clientWidth - padX);
        const availH = Math.max(135, stageWrap.clientHeight - padY);
        const scale = Math.min(availW / SLIDE_W, availH / SLIDE_H);
        stageBox.style.width = Math.floor(SLIDE_W * scale) + "px";
        stageBox.style.height = Math.floor(SLIDE_H * scale) + "px";
        stageScaler.style.transform = "scale(" + scale + ")";
        if (hudOpen) {
          const nw = hudNextFrame.clientWidth || 280;
          hudNextScaler.style.transform = "scale(" + (nw / SLIDE_W) + ")";
        }
      }

      function broadcastState() {
        const payload = { __slidesSync: true, type: "state", slide: current, step: step };
        try { channel?.postMessage(payload); } catch (_) {}
        try {
          if (presenterWin && !presenterWin.closed) {
            presenterWin.postMessage(payload, "*");
          }
        } catch (_) {}
      }

      function updateHud() {
        if (!hudOpen) return;
        const item = slides[current] || { notes: "" };
        const nextItem = slides[current + 1];
        hudNotes.textContent = item.notes && item.notes.trim() ? item.notes : "(No speaker notes for this slide)";
        if (nextItem) {
          hudNextCanvas.innerHTML = nextItem.html;
        } else {
          hudNextCanvas.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100%;font-size:28px;opacity:0.5;">End of deck</div>';
        }
        const nw = hudNextFrame.clientWidth || 280;
        hudNextScaler.style.transform = "scale(" + (nw / SLIDE_W) + ")";
      }

      function renderStepDots(maxStep, didStepChange) {
        if (gridOpen || maxStep <= 0) {
          stepDots.hidden = true;
          stepDots.dataset.slide = "";
          stepDots.innerHTML = "";
          return;
        }
        stepDots.hidden = false;
        const totalDots = maxStep + 1;
        stepDots.title = "Step " + (step + 1) + " of " + totalDots + " (click segment or press →; Shift+→ skips slide)";

        // Reuse DOM nodes on the same slide so the active segment smoothly morphs width (5px -> 18px)!
        if (stepDots.dataset.slide !== String(current) || stepDots.dataset.total !== String(totalDots)) {
          stepDots.dataset.slide = String(current);
          stepDots.dataset.total = String(totalDots);
          let html = "";
          for (let i = 0; i < totalDots; i++) {
            html += '<button type="button" class="step-seg" data-seg="' + i + '" aria-label="Step ' + (i + 1) + ' of ' + totalDots + '"></button>';
          }
          html += '<span class="step-label" id="step-label"></span>';
          stepDots.innerHTML = html;
          stepDots.querySelectorAll(".step-seg").forEach((btn) => {
            btn.addEventListener("click", () => {
              const targetStep = parseInt(btn.dataset.seg || "0", 10);
              if (!Number.isNaN(targetStep) && targetStep !== step) {
                setPosition(current, targetStep, true);
              }
            });
          });
        }

        stepDots.querySelectorAll(".step-seg").forEach((btn, i) => {
          btn.classList.toggle("is-done", i < step);
          btn.classList.toggle("is-current", i === step);
        });
        const lbl = stepDots.querySelector(".step-label");
        if (lbl) lbl.textContent = (step + 1) + "/" + totalDots;

        if (didStepChange) {
          stepDots.classList.remove("is-pulsing");
          void stepDots.offsetWidth;
          stepDots.classList.add("is-pulsing");
        }
      }

      function renderSlide(shouldBroadcast) {
        const item = slides[current] || { html: "", notes: "", maxStep: 0 };
        const sameSlide = prevRenderedSlideForStep === current;
        const didStepChange = sameSlide && prevRenderedStep !== step;
        const justRevealed = sameSlide && step > prevRenderedStep ? step : 0;

        if (lastRenderedSlide !== current) {
          canvas.innerHTML = item.html;
          lastRenderedSlide = current;
        }
        applySteps(justRevealed);
        prevRenderedSlideForStep = current;
        prevRenderedStep = step;

        const maxStep = item.maxStep || 0;
        // Strict fixed-width "N / M" counter so Prev/Next buttons never shift horizontally
        counter.textContent = (current + 1) + " / " + Math.max(1, slides.length);
        renderStepDots(maxStep, didStepChange);

        progressFill.style.width = (slides.length ? ((current + 1) / slides.length) * 100 : 0) + "%";
        btnPrev.disabled = current <= 0 && step <= 0;
        btnNext.disabled = current >= slides.length - 1 && step >= maxStep;
        const hasNextStep = !gridOpen && maxStep > 0 && step < maxStep;
        btnNext.classList.toggle("is-step-next", hasNextStep);
        btnNext.title = hasNextStep
          ? "Reveal next step (" + (step + 2) + "/" + (maxStep + 1) + ") · Shift+→ skips slide"
          : "Next slide (→ / Space)";

        const hasNotes = Boolean(item.notes && item.notes.trim());
        notesDot.hidden = !hasNotes;
        stageBox.hidden = gridOpen;
        gridView.hidden = !gridOpen;
        btnGrid.setAttribute("aria-pressed", String(gridOpen));
        btnNotes.disabled = gridOpen || hudOpen;
        btnNotes.setAttribute("aria-pressed", String(notesOpen && !gridOpen && !hudOpen));

        if (notesOpen && !gridOpen && !hudOpen) {
          notesBar.classList.toggle("is-empty", !hasNotes);
          notesBar.textContent = hasNotes ? item.notes : "No speaker notes on this slide.";
          notesBar.hidden = false;
        } else {
          notesBar.hidden = true;
        }
        updateHud();
        fitStage();
        if (shouldBroadcast !== false) broadcastState();
      }

      function setPosition(nextSlide, nextStep, shouldBroadcast) {
        const clampedSlide = Math.max(0, Math.min(slides.length - 1, nextSlide));
        const maxS = (slides[clampedSlide] && slides[clampedSlide].maxStep) || 0;
        const clampedStep = Math.max(0, Math.min(maxS, nextStep));
        current = clampedSlide;
        step = clampedStep;
        renderSlide(shouldBroadcast);
      }

      function advance(delta, skipSteps) {
        const curMax = (slides[current] && slides[current].maxStep) || 0;
        if (delta > 0) {
          if (!skipSteps && step < curMax) {
            step += 1;
            renderSlide(true);
            return;
          }
          if (current < slides.length - 1) {
            current += 1;
            step = 0;
            renderSlide(true);
          }
        } else if (delta < 0) {
          if (!skipSteps && step > 0) {
            step -= 1;
            renderSlide(true);
            return;
          }
          if (current > 0) {
            current -= 1;
            step = skipSteps ? 0 : ((slides[current] && slides[current].maxStep) || 0);
            renderSlide(true);
          }
        }
      }

      function renderGrid() {
        gridView.innerHTML = slides
          .map((s, idx) =>
            '<button type="button" class="thumb-card' + (idx === current ? " active" : "") + '" data-idx="' + idx + '">' +
              '<div class="thumb-frame"><div class="thumb-scaler"><div class="sl-canvas" data-philosophy="' + PHILOSOPHY + '" data-static="1">' + s.html + '</div></div></div>' +
              '<div class="thumb-meta"><span class="thumb-num">' + (idx + 1) + '</span><span class="thumb-title">' + esc(s.title || "Slide") + '</span></div>' +
            '</button>'
          )
          .join("");
        gridView.querySelectorAll(".thumb-card").forEach((card) => {
          const frame = card.querySelector(".thumb-frame");
          const scaler = card.querySelector(".thumb-scaler");
          const scale = (frame.clientWidth || 220) / SLIDE_W;
          scaler.style.transform = "scale(" + scale + ")";
          card.addEventListener("click", () => {
            current = Number(card.dataset.idx);
            step = 0;
            gridOpen = false;
            gridView.hidden = true;
            renderSlide(true);
          });
        });
      }

      function startHudTimer() {
        if (timerHandle) clearInterval(timerHandle);
        timerRunning = true;
        hudPause.textContent = "Pause";
        timerHandle = setInterval(() => {
          if (timerRunning) {
            timerSecs += 1;
            hudTimer.textContent = fmtTime(timerSecs);
          }
        }, 1000);
      }

      function togglePresenterHud() {
        hudOpen = !hudOpen;
        presenterHud.hidden = !hudOpen;
        btnPresent.setAttribute("aria-pressed", String(hudOpen));
        if (hudOpen && !timerHandle) startHudTimer();
        renderSlide(false);
      }

      function openPresenterView() {
        // Attempt synced dual-window Presenter Console; fall back to in-window HUD under strict sandbox CSP
        try {
          if (presenterWin && !presenterWin.closed) {
            presenterWin.focus();
            broadcastState();
            return;
          }
          const win = window.open("", "slides-presenter-" + DECK_ID, "width=1120,height=720");
          if (win && !win.closed && win.document) {
            presenterWin = win;
            const styleEl = document.querySelector("style");
            const cssText = styleEl ? styleEl.textContent : "";
            win.document.open();
            win.document.write(
              '<!doctype html><html><head><meta charset="utf-8"><title>Presenter · ' + esc(DECK_TITLE) + '</title>' +
              '<style>' + cssText +
              'body{background:#0b0c10;color:#e5e7eb;overflow:hidden;}' +
              '.p-shell{display:grid;grid-template-columns:1.35fr 0.9fr;grid-template-rows:48px 1fr;height:100vh;gap:14px;padding:14px;box-sizing:border-box;}' +
              '.p-top{grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid rgba(255,255,255,0.12);padding-bottom:8px;}' +
              '.p-col{display:flex;flex-direction:column;gap:12px;min-height:0;}' +
              '.p-frame{width:100%;aspect-ratio:16/9;position:relative;overflow:hidden;border-radius:8px;border:1px solid rgba(255,255,255,0.16);background:#000;}' +
              '.p-scaler{position:absolute;top:0;left:0;transform-origin:top left;}' +
              '.p-notes{flex:1;overflow:auto;padding:14px;border-radius:8px;background:rgba(255,255,255,0.06);font-size:17px;line-height:1.6;white-space:pre-wrap;}' +
              '.p-timer{font-family:"IBM Plex Mono",monospace;font-size:22px;font-weight:600;}' +
              '</style></head><body><div class="p-shell">' +
              '<div class="p-top"><div style="font-weight:600">' + esc(DECK_TITLE) + ' · <span id="p-cnt"></span></div>' +
              '<div style="display:flex;align-items:center;gap:10px;"><span class="p-timer" id="p-tm">00:00</span>' +
              '<button class="ctrl-btn" id="p-pause">Pause</button><button class="ctrl-btn" id="p-reset">Reset</button>' +
              '<button class="ctrl-btn" id="p-prev">← Prev</button><button class="ctrl-btn" id="p-next">Next →</button></div></div>' +
              '<div class="p-col"><div style="font-size:11px;opacity:.65;text-transform:uppercase;letter-spacing:.08em">Current Slide</div>' +
              '<div class="p-frame" id="p-cur-f"><div class="p-scaler" id="p-cur-s"><div class="sl-canvas" id="p-cur-c" data-philosophy="' + PHILOSOPHY + '"></div></div></div>' +
              '<div style="font-size:11px;opacity:.65;text-transform:uppercase;letter-spacing:.08em">Speaker Notes</div>' +
              '<div class="p-notes" id="p-notes"></div></div>' +
              '<div class="p-col"><div style="font-size:11px;opacity:.65;text-transform:uppercase;letter-spacing:.08em">Next Slide</div>' +
              '<div class="p-frame" id="p-nxt-f"><div class="p-scaler" id="p-nxt-s"><div class="sl-canvas" id="p-nxt-c" data-philosophy="' + PHILOSOPHY + '" data-static="1"></div></div></div></div>' +
              '</div></body></html>'
            );
            win.document.close();

            let pSec = 0, pRun = true;
            const pCurF = win.document.getElementById("p-cur-f");
            const pCurS = win.document.getElementById("p-cur-s");
            const pCurC = win.document.getElementById("p-cur-c");
            const pNxtF = win.document.getElementById("p-nxt-f");
            const pNxtS = win.document.getElementById("p-nxt-s");
            const pNxtC = win.document.getElementById("p-nxt-c");
            const pNotes = win.document.getElementById("p-notes");
            const pCnt = win.document.getElementById("p-cnt");
            const pTm = win.document.getElementById("p-tm");

            const syncPopup = () => {
              if (!win || win.closed) return;
              const it = slides[current] || { html: "", notes: "", maxStep: 0 };
              const nx = slides[current + 1];
              pCurC.innerHTML = it.html;
              pCurC.querySelectorAll("[data-step]").forEach((el) => {
                const r = parseInt(el.getAttribute("data-step") || "0", 10);
                el.classList.toggle("sl-step-hidden", r > step);
              });
              pNxtC.innerHTML = nx ? nx.html : '<div style="display:flex;align-items:center;justify-content:center;height:100%;font-size:28px;opacity:0.5;">End of deck</div>';
              pNotes.textContent = it.notes && it.notes.trim() ? it.notes : "(No speaker notes for this slide)";
              pCnt.textContent = (current + 1) + " / " + slides.length + (it.maxStep ? " (step " + step + "/" + it.maxStep + ")" : "");
              pCurS.style.transform = "scale(" + ((pCurF.clientWidth || 500) / SLIDE_W) + ")";
              pNxtS.style.transform = "scale(" + ((pNxtF.clientWidth || 320) / SLIDE_W) + ")";
            };

            win.document.getElementById("p-prev").onclick = () => { advance(-1, false); syncPopup(); };
            win.document.getElementById("p-next").onclick = () => { advance(1, false); syncPopup(); };
            win.document.getElementById("p-pause").onclick = (e) => { pRun = !pRun; e.target.textContent = pRun ? "Pause" : "Resume"; };
            win.document.getElementById("p-reset").onclick = () => { pSec = 0; pTm.textContent = "00:00"; };
            win.addEventListener("keydown", (e) => {
              if (e.key === "ArrowRight" || e.key === " ") { e.preventDefault(); advance(1, e.shiftKey); syncPopup(); }
              else if (e.key === "ArrowLeft") { e.preventDefault(); advance(-1, e.shiftKey); syncPopup(); }
            });
            win.addEventListener("resize", syncPopup);
            win.addEventListener("message", syncPopup);
            const iv = win.setInterval(() => {
              if (win.closed) { clearInterval(iv); return; }
              if (pRun) { pSec += 1; pTm.textContent = fmtTime(pSec); }
            }, 1000);
            syncPopup();
            return;
          }
        } catch (_) {}
        togglePresenterHud();
      }

      btnPrev.addEventListener("click", (e) => advance(-1, e.shiftKey));
      btnNext.addEventListener("click", (e) => advance(1, e.shiftKey));
      progressTrack.addEventListener("click", (e) => {
        if (slides.length <= 1) return;
        const rect = progressTrack.getBoundingClientRect();
        if (rect.width <= 0) return;
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const targetIdx = Math.min(slides.length - 1, Math.floor(ratio * slides.length));
        gridOpen = false;
        gridView.hidden = true;
        setPosition(targetIdx, 0, true);
      });
      btnGrid.addEventListener("click", () => {
        gridOpen = !gridOpen;
        gridView.hidden = !gridOpen;
        if (gridOpen) renderGrid();
        renderSlide(false);
      });
      btnNotes.addEventListener("click", () => {
        notesOpen = !notesOpen;
        renderSlide(false);
      });
      btnPresent.addEventListener("click", openPresenterView);
      hudPause.addEventListener("click", () => {
        timerRunning = !timerRunning;
        hudPause.textContent = timerRunning ? "Pause" : "Resume";
      });
      hudReset.addEventListener("click", () => {
        timerSecs = 0;
        hudTimer.textContent = "00:00";
      });
      btnFs.addEventListener("click", () => {
        try {
          if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen?.();
          } else {
            document.exitFullscreen?.();
          }
        } catch (_) {}
      });

      function handleKey(key, shiftKey) {
        if (key === "ArrowRight" || key === " " || key === "PageDown") {
          if (gridOpen) { gridOpen = false; gridView.hidden = true; }
          advance(1, shiftKey);
          return true;
        } else if (key === "ArrowLeft" || key === "PageUp") {
          if (gridOpen) { gridOpen = false; gridView.hidden = true; }
          advance(-1, shiftKey);
          return true;
        } else if (key === "Home") {
          setPosition(0, 0, true);
          return true;
        } else if (key === "End") {
          setPosition(Math.max(0, slides.length - 1), 0, true);
          return true;
        } else if (key === "g" || key === "G") {
          gridOpen = !gridOpen;
          gridView.hidden = !gridOpen;
          if (gridOpen) renderGrid();
          renderSlide(false);
          return true;
        } else if (key === "Escape" && gridOpen) {
          gridOpen = false;
          gridView.hidden = true;
          renderSlide(false);
          return true;
        } else if (key === "n" || key === "N") {
          notesOpen = !notesOpen;
          renderSlide(false);
          return true;
        } else if (key === "p" || key === "P") {
          openPresenterView();
          return true;
        } else if (key === "f" || key === "F") {
          btnFs.click();
          return true;
        }
        return false;
      }

      window.addEventListener("keydown", (e) => {
        if (handleKey(e.key, e.shiftKey)) {
          e.preventDefault();
        }
      });

      function focusDeck() {
        try { window.focus(); } catch (_) {}
        try { deckShell?.focus({ preventScroll: true }); } catch (_) {}
      }

      stageWrap.addEventListener("pointerdown", (e) => {
        if (!e.target.closest("button, a, input, textarea, select")) {
          focusDeck();
        }
      });

      // Mobile touch gestures: tap page -> next step/slide; swipe right -> previous; swipe left -> next
      let touchActive = false;
      let touchStartX = 0;
      let touchStartY = 0;
      let touchStartTime = 0;
      let touchHorizontal = false;
      let touchMoved = false;

      stageWrap.addEventListener("touchstart", (e) => {
        if (gridOpen || e.touches.length !== 1) {
          touchActive = false;
          return;
        }
        if (e.target && e.target.closest("button, a, input, textarea, select")) {
          touchActive = false;
          return;
        }
        const t = e.touches[0];
        touchActive = true;
        touchStartX = t.clientX;
        touchStartY = t.clientY;
        touchStartTime = Date.now();
        touchHorizontal = false;
        touchMoved = false;
      }, { passive: true });

      stageWrap.addEventListener("touchmove", (e) => {
        if (!touchActive || e.touches.length !== 1) {
          if (touchActive) {
            touchActive = false;
            stageBox.classList.remove("is-swiping");
            stageBox.style.transform = "";
          }
          return;
        }
        const t = e.touches[0];
        const dx = t.clientX - touchStartX;
        const dy = t.clientY - touchStartY;
        if (Math.hypot(dx, dy) > 10) touchMoved = true;

        if (!touchHorizontal && Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.25) {
          touchHorizontal = true;
          stageBox.classList.add("is-swiping");
        }
        if (touchHorizontal) {
          const clamped = Math.max(-140, Math.min(140, dx));
          stageBox.style.transform = "translateX(" + Math.round(clamped * 0.24) + "px)";
        }
      }, { passive: true });

      stageWrap.addEventListener("touchend", (e) => {
        if (!touchActive) return;
        touchActive = false;
        stageBox.classList.remove("is-swiping");
        stageBox.style.transform = "";

        const t = e.changedTouches && e.changedTouches[0];
        if (!t) return;
        const dx = t.clientX - touchStartX;
        const dy = t.clientY - touchStartY;
        const dt = Date.now() - touchStartTime;

        // Horizontal swipe: swipe right (dx > 0) = go back; swipe left (dx < 0) = go forward
        if (Math.abs(dx) >= 44 && Math.abs(dx) > Math.abs(dy) * 1.35) {
          if (dx > 0) {
            advance(-1, false);
          } else {
            advance(1, false);
          }
          return;
        }

        // Clean short tap directly on the slide canvas -> advance forward
        const hasSelection = Boolean(window.getSelection && window.getSelection().toString().trim());
        if (!touchMoved && Math.hypot(dx, dy) < 12 && dt < 360 && !hasSelection) {
          e.preventDefault();
          advance(1, false);
        }
      }, { passive: false });

      stageWrap.addEventListener("touchcancel", () => {
        touchActive = false;
        stageBox.classList.remove("is-swiping");
        stageBox.style.transform = "";
      }, { passive: true });

      // Mouse wheel & trackpad scroll navigation (momentum-aware so trackpad inertia never double-skips)
      const WHEEL_THRESHOLD = 40;
      const WHEEL_COOLDOWN_MS = 240;
      const WHEEL_GESTURE_GAP_MS = 130;
      let wheelAccum = 0;
      let wheelLastTs = 0;
      let wheelLockedUntil = 0;
      let wheelTriggered = false;
      let wheelLastDir = 0;
      let wheelPostCooldownMin = Infinity;

      function hasScrollableAncestor(target, root, dy) {
        let el = target instanceof Element ? target : null;
        while (el && el !== root) {
          const oy = window.getComputedStyle(el).overflowY;
          if ((oy === "auto" || oy === "scroll") && el.scrollHeight > el.clientHeight + 2) {
            if (dy > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1) return true;
            if (dy < 0 && el.scrollTop > 1) return true;
          }
          el = el.parentElement;
        }
        return false;
      }

      stageWrap.addEventListener("wheel", (e) => {
        if (gridOpen || e.ctrlKey || e.metaKey) return;
        const target = e.target;
        if (target && target.closest && target.closest("textarea, select, input")) return;

        const mult = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 320 : 1;
        const dx = e.deltaX * mult;
        const dy = e.deltaY * mult;
        const primary = Math.abs(dy) >= Math.abs(dx) ? dy : dx;
        if (Math.abs(primary) < 0.5) return;
        if (Math.abs(dy) >= Math.abs(dx) && hasScrollableAncestor(target, stageWrap, dy)) return;

        e.preventDefault();

        const now = performance.now();
        const gap = now - wheelLastTs;
        const dir = primary > 0 ? 1 : -1;
        const abs = Math.abs(primary);

        if (gap > WHEEL_GESTURE_GAP_MS) {
          wheelAccum = 0;
          wheelTriggered = false;
          wheelPostCooldownMin = Infinity;
        }

        if (wheelTriggered) {
          wheelLastTs = now;
          if (now < wheelLockedUntil) return;
          const isDirectionFlip = dir !== wheelLastDir && abs >= 12;
          const isFreshFlick =
            wheelPostCooldownMin !== Infinity &&
            abs >= 24 &&
            abs > wheelPostCooldownMin * 2.5 + 12;
          if (isDirectionFlip || isFreshFlick) {
            wheelTriggered = false;
            wheelAccum = 0;
            wheelPostCooldownMin = Infinity;
          } else {
            wheelPostCooldownMin = Math.min(wheelPostCooldownMin, abs);
            return;
          }
        }

        wheelLastTs = now;
        if (now < wheelLockedUntil) return;

        if (wheelAccum !== 0 && Math.sign(wheelAccum) !== dir) {
          wheelAccum = 0;
        }
        wheelAccum += primary;

        if (Math.abs(wheelAccum) >= WHEEL_THRESHOLD) {
          wheelAccum = 0;
          wheelTriggered = true;
          wheelLastDir = dir;
          wheelLockedUntil = now + WHEEL_COOLDOWN_MS;
          wheelPostCooldownMin = Infinity;
          advance(dir, e.shiftKey);
        }
      }, { passive: false });

      if (typeof ResizeObserver !== "undefined") {
        new ResizeObserver(() => {
          fitStage();
          if (gridOpen) renderGrid();
        }).observe(stageWrap);
      } else {
        window.addEventListener("resize", fitStage);
      }

      renderSlide(false);
      requestAnimationFrame(focusDeck);
    })();
  </script>
</body>
</html>
`;
}
