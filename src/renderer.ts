import {
  type DeckRecord,
  PHILOSOPHIES,
  type PhilosophyId,
  type Slide,
  type SlideColumnSchema,
} from "./schema.js";
import type { z } from "zod";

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
 * (strips scripts, foreignObject, event handlers, external references).
 */
export function sanitizeSvg(raw?: string): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  const start = trimmed.search(/<svg[\s>]/i);
  const end = trimmed.toLowerCase().lastIndexOf("</svg>");
  if (start === -1 || end === -1 || end <= start) return "";

  let svg = trimmed.slice(start, end + 6);
  // Strip dangerous elements completely
  svg = svg.replace(
    /<\s*(script|foreignObject|iframe|object|embed|link|meta|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
    "",
  );
  svg = svg.replace(/<\s*(script|foreignObject|iframe|object|embed|link|meta)[^>]*\/?\s*>/gi, "");
  // Strip event handler attributes (on*)
  svg = svg.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  // Strip javascript: or external http(s) href / xlink:href attributes
  svg = svg.replace(
    /\s+(?:xlink:)?href\s*=\s*(?:"(?:javascript:|https?:|\/\/)[^"]*"|'(?:javascript:|https?:|\/\/)[^']*')/gi,
    "",
  );
  // Ensure SVG fills its container cleanly via viewBox scaling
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

function padNum(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function renderBulletsList(items: string[], compact = false): string {
  if (!items.length) return "";
  const cls = compact ? "sl-bullets sl-bullets--compact" : "sl-bullets";
  return `<ul class="${cls}">${items
    .map(
      (item) =>
        `<li><span class="sl-bullet-dot" aria-hidden="true"></span><span>${renderInline(item)}</span></li>`,
    )
    .join("")}</ul>`;
}

function renderColumnInner(col: SlideColumn, compact = true): string {
  const sectionsHtml = col.sections?.length
    ? `<div class="sl-col-sections">${col.sections
        .map(
          (sec) => `
          <div class="sl-col-sec">
            <div class="sl-col-sec-label">${escapeHtml(sec.label)}</div>
            <div class="sl-col-sec-text">${renderInline(sec.text)}</div>
          </div>
        `,
        )
        .join("")}</div>`
    : "";

  return `
    ${col.kicker ? `<div class="sl-col-kicker">${escapeHtml(col.kicker)}</div>` : ""}
    ${col.heading ? `<h3 class="sl-col-heading">${renderInline(col.heading)}</h3>` : ""}
    ${col.body ? `<p class="sl-col-body">${renderInline(col.body)}</p>` : ""}
    ${sectionsHtml}
    ${col.bullets?.length ? renderBulletsList(col.bullets, compact) : ""}
  `;
}

function renderSlideHeader(slide: Slide, includePartner = false): string {
  const eyebrow = slide.eyebrow
    ? `<div class="sl-eyebrow">${escapeHtml(slide.eyebrow)}</div>`
    : "";
  const leadText = slide.lead || slide.subtitle || "";
  const lead = leadText ? `<p class="sl-lead">${renderInline(leadText)}</p>` : "";
  const partner =
    includePartner && slide.partner
      ? `<div class="sl-partner">${escapeHtml(slide.partner)}</div>`
      : "";

  return `
    <header class="sl-header ${partner ? "sl-header--with-partner" : ""}">
      <div class="sl-header-text">
        ${eyebrow}
        <h2 class="sl-title">${renderInline(slide.title)}</h2>
        ${lead}
      </div>
      ${partner}
    </header>
  `;
}

function renderTakeaway(slide: Slide): string {
  const text = slide.takeaway || slide.callout;
  if (!text) return "";
  return `<div class="sl-takeaway">${renderInline(text)}</div>`;
}

function renderSlideBody(slide: Slide, index: number, deck: DeckRecord): string {
  switch (slide.layout) {
    case "cover": {
      const eyebrow = slide.eyebrow
        ? `<div class="sl-eyebrow sl-eyebrow--cover">${escapeHtml(slide.eyebrow)}</div>`
        : "";
      const subtitle = slide.subtitle || slide.lead || deck.subtitle;
      const author = slide.author || deck.author;
      const date = slide.date || deck.createdAt.slice(0, 10);
      const metaParts = [author, date].filter(Boolean);
      const svg = sanitizeSvg(slide.svg);
      return `
        <div class="sl-cover ${svg ? "sl-cover--with-visual" : ""}">
          <div class="sl-cover-copy">
            ${eyebrow}
            <h1 class="sl-cover-title">${renderInline(slide.title)}</h1>
            ${subtitle ? `<p class="sl-cover-subtitle">${renderInline(subtitle)}</p>` : ""}
          </div>
          ${svg ? `<div class="sl-cover-visual">${svg}</div>` : ""}
          ${
            metaParts.length
              ? `<div class="sl-cover-meta">${metaParts
                  .map((p) => `<span>${escapeHtml(p!)}</span>`)
                  .join('<span class="sl-meta-sep">·</span>')}</div>`
              : ""
          }
        </div>
      `;
    }

    case "closing": {
      const eyebrow = slide.eyebrow
        ? `<div class="sl-eyebrow sl-eyebrow--cover">${escapeHtml(slide.eyebrow)}</div>`
        : "";
      const sub = slide.subtitle || slide.lead || slide.takeaway;
      const metaParts = [slide.author || deck.author, slide.date].filter(Boolean);
      return `
        <div class="sl-closing">
          ${eyebrow}
          <h1 class="sl-closing-title">${renderInline(slide.title)}</h1>
          ${sub ? `<p class="sl-closing-sub">${renderInline(sub)}</p>` : ""}
          ${
            metaParts.length
              ? `<div class="sl-cover-meta">${metaParts
                  .map((p) => `<span>${escapeHtml(p!)}</span>`)
                  .join('<span class="sl-meta-sep">·</span>')}</div>`
              : ""
          }
        </div>
      `;
    }

    case "section": {
      const num = slide.sectionNumber || padNum(index + 1);
      const sub = slide.subtitle || slide.lead;
      return `
        <div class="sl-section">
          <div class="sl-section-num">${escapeHtml(num)}</div>
          <div class="sl-section-content">
            ${slide.eyebrow ? `<div class="sl-eyebrow">${escapeHtml(slide.eyebrow)}</div>` : ""}
            <h2 class="sl-section-title">${renderInline(slide.title)}</h2>
            ${sub ? `<p class="sl-section-sub">${renderInline(sub)}</p>` : ""}
          </div>
        </div>
      `;
    }

    case "billboard": {
      const heroVal = slide.heroMetric?.value;
      const heroLabel = slide.heroMetric?.label;
      const sub = slide.subtitle || slide.lead || slide.quote;
      const svg = sanitizeSvg(slide.svg);
      return `
        <div class="sl-billboard">
          ${slide.eyebrow ? `<div class="sl-eyebrow">${escapeHtml(slide.eyebrow)}</div>` : ""}
          ${heroVal ? `<div class="sl-billboard-stat">${escapeHtml(heroVal)}</div>` : ""}
          ${heroLabel ? `<div class="sl-billboard-label">${renderInline(heroLabel)}</div>` : ""}
          <h1 class="sl-billboard-title">${renderInline(slide.title)}</h1>
          ${sub ? `<p class="sl-billboard-sub">${renderInline(sub)}</p>` : ""}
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
              <div class="sl-pillar">
                <div class="sl-pillar-kicker">${escapeHtml(col.kicker || padNum(i + 1))}</div>
                ${col.heading ? `<h3 class="sl-pillar-heading">${renderInline(col.heading)}</h3>` : ""}
                ${col.body ? `<p class="sl-pillar-body">${renderInline(col.body)}</p>` : ""}
                ${col.bullets?.length ? renderBulletsList(col.bullets, true) : ""}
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
            .map((t) => {
              const spanCls = t.span ? `sl-bento-tile--${t.span}` : "";
              const accentCls = t.accent ? "sl-bento-tile--accent" : "";
              const chips = t.items?.length
                ? `<div class="sl-chip-grid">${t.items
                    .map((it) => `<span class="sl-chip">${renderInline(it)}</span>`)
                    .join("")}</div>`
                : "";
              return `
                <div class="sl-bento-tile ${spanCls} ${accentCls}">
                  ${t.badge ? `<div class="sl-tile-badge">${escapeHtml(t.badge)}</div>` : ""}
                  ${t.value ? `<div class="sl-tile-value">${escapeHtml(t.value)}</div>` : ""}
                  <h3 class="sl-tile-title">${renderInline(t.title)}</h3>
                  ${t.body ? `<p class="sl-tile-body">${renderInline(t.body)}</p>` : ""}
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
      const poster = slide.poster || {
        kicker: slide.eyebrow || slide.subtitle,
        title: slide.title,
        subtitle: slide.lead,
        badge: slide.partner,
      };
      const posterSvg = sanitizeSvg(slide.svg);
      return `
        <div class="sl-bento-poster">
          <div class="sl-bp-left">
            ${tiles
              .map((t) => {
                const chips = t.items?.length
                  ? `<div class="sl-bp-items">${t.items
                      .map((it) => `<div class="sl-bp-item">${renderInline(it)}</div>`)
                      .join("")}</div>`
                  : "";
                return `
                  <div class="sl-bp-tile">
                    <div class="sl-bp-tile-head">
                      <span class="sl-bp-tile-title">${renderInline(t.title)}</span>
                      ${t.badge ? `<span class="sl-tile-badge">${escapeHtml(t.badge)}</span>` : ""}
                    </div>
                    ${t.body ? `<p class="sl-bp-tile-body">${renderInline(t.body)}</p>` : ""}
                    ${chips}
                  </div>
                `;
              })
              .join("")}
          </div>
          <div class="sl-bp-poster">
            ${poster.kicker ? `<div class="sl-bp-poster-kicker">${renderInline(poster.kicker)}</div>` : ""}
            <div class="sl-bp-poster-title">${renderInline(poster.title)}</div>
            ${poster.subtitle ? `<p class="sl-bp-poster-sub">${renderInline(poster.subtitle)}</p>` : ""}
            ${posterSvg ? `<div class="sl-bp-poster-svg">${posterSvg}</div>` : ""}
            ${poster.badge ? `<div class="sl-bp-poster-badge">${escapeHtml(poster.badge)}</div>` : ""}
          </div>
        </div>
      `;
    }

    case "blueprint": {
      const svg = sanitizeSvg(slide.svg);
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
                      .map((c) => `<div class="sl-bp-fallback-col">${renderColumnInner(c, true)}</div>`)
                      .join("")}</div>`
                  : slide.bullets?.length
                    ? renderBulletsList(slide.bullets, true)
                    : ""
            }
          </div>
          ${
            hm
              ? `<aside class="sl-blueprint-metric">
                  <div class="sl-hero-value">${escapeHtml(hm.value)}</div>
                  <div class="sl-hero-label">${renderInline(hm.label)}</div>
                  ${hm.detail ? `<div class="sl-hero-detail">${renderInline(hm.detail)}</div>` : ""}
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
            <div class="sl-tl-bookend-title">${renderInline(bookend.heading)}</div>
            ${bookend.body ? `<p class="sl-tl-bookend-body">${renderInline(bookend.body)}</p>` : ""}
          </aside>
        `
        : "";
      const axisHtml = `
        <div class="sl-tl-stage">
          ${
            !bookend && slide.title
              ? `<div class="sl-tl-header">
                  ${slide.eyebrow ? `<div class="sl-eyebrow">${escapeHtml(slide.eyebrow)}</div>` : ""}
                  <h2 class="sl-title">${renderInline(slide.title)}</h2>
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
                    <div class="sl-tl-node sl-tl-node--${pos}">
                      <div class="sl-tl-card">
                        <div class="sl-tl-date">${escapeHtml(m.date)}</div>
                        <div class="sl-tl-title">${renderInline(m.title)}</div>
                        ${m.detail ? `<div class="sl-tl-detail">${renderInline(m.detail)}</div>` : ""}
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
      const svg = sanitizeSvg(slide.svg);
      const hasSide = Boolean(slide.bullets?.length || slide.metrics?.length);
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
                            (m) => `
                            <div class="sl-side-metric">
                              ${m.index ? `<div class="sl-metric-idx">${escapeHtml(m.index)}</div>` : ""}
                              <div class="sl-metric-value sl-metric-value--sm">${escapeHtml(m.value)}</div>
                              <div class="sl-metric-label">${renderInline(m.label)}</div>
                              ${m.detail ? `<div class="sl-metric-detail">${renderInline(m.detail)}</div>` : ""}
                            </div>
                          `,
                          )
                          .join("")}</div>`
                      : ""
                  }
                  ${slide.bullets?.length ? renderBulletsList(slide.bullets, true) : ""}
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
              (t) => `
              <div class="sl-mod-card ${t.accent ? "sl-mod-card--accent" : ""}">
                ${t.badge ? `<div class="sl-tile-badge">${escapeHtml(t.badge)}</div>` : ""}
                ${t.value ? `<div class="sl-tile-value">${escapeHtml(t.value)}</div>` : ""}
                <h3 class="sl-tile-title">${renderInline(t.title)}</h3>
                ${t.body ? `<p class="sl-tile-body">${renderInline(t.body)}</p>` : ""}
                ${
                  t.items?.length
                    ? `<div class="sl-chip-grid">${t.items
                        .map((it) => `<span class="sl-chip">${renderInline(it)}</span>`)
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
      const svg = sanitizeSvg(slide.svg);
      return `
        ${renderSlideHeader(slide, true)}
        <div class="sl-two-col">
          ${cols.map((col) => `<div class="sl-col-card">${renderColumnInner(col, true)}</div>`).join("")}
          ${cols.length === 1 && svg ? `<div class="sl-col-card sl-col-card--svg"><div class="sl-svg-wrap">${svg}</div></div>` : ""}
        </div>
        ${renderTakeaway(slide)}
      `;
    }

    case "metrics": {
      const metrics = (slide.metrics || []).slice(0, 4);
      const svg = sanitizeSvg(slide.svg);
      if (svg) {
        // SGLang Slide 15 style: chart on left + 2x2 numbered KPI grid on right
        return `
          ${renderSlideHeader(slide, true)}
          <div class="sl-metrics-split">
            <div class="sl-metrics-chart"><div class="sl-svg-wrap">${svg}</div></div>
            <div class="sl-metrics-quad">
              ${metrics
                .map(
                  (m) => `
                  <div class="sl-quad-item">
                    ${m.index ? `<div class="sl-metric-idx">${escapeHtml(m.index)}</div>` : ""}
                    <div class="sl-metric-value">${escapeHtml(m.value)}</div>
                    <div class="sl-metric-label">${renderInline(m.label)}</div>
                    ${m.detail ? `<div class="sl-metric-detail">${renderInline(m.detail)}</div>` : ""}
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
              (m) => `
              <div class="sl-metric-card">
                ${m.index ? `<div class="sl-metric-idx">${escapeHtml(m.index)}</div>` : ""}
                <div class="sl-metric-value">${escapeHtml(m.value)}</div>
                <div class="sl-metric-label">${renderInline(m.label)}</div>
                ${m.detail ? `<div class="sl-metric-detail">${renderInline(m.detail)}</div>` : ""}
              </div>
            `,
            )
            .join("")}
        </div>
        ${slide.bullets?.length ? renderBulletsList(slide.bullets, true) : ""}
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
                ? `<div class="sl-code-lang">${escapeHtml(slide.codeLanguage)}</div>`
                : ""
            }
            <pre class="sl-code-pre"><code>${escapeHtml(slide.code || "")}</code></pre>
          </div>
          ${
            hasSideNotes
              ? `<div class="sl-code-aside">
                  ${slide.codeCaption ? `<p class="sl-col-body">${renderInline(slide.codeCaption)}</p>` : ""}
                  ${slide.bullets?.length ? renderBulletsList(slide.bullets, true) : ""}
                </div>`
              : ""
          }
        </div>
        ${renderTakeaway(slide)}
      `;
    }

    case "quote": {
      const quoteText = slide.quote || slide.subtitle || slide.title;
      const showTitle = Boolean(slide.quote && slide.title && slide.title !== slide.quote);
      return `
        <div class="sl-quote-wrap">
          ${slide.eyebrow ? `<div class="sl-eyebrow">${escapeHtml(slide.eyebrow)}</div>` : ""}
          ${showTitle ? `<div class="sl-quote-kicker">${renderInline(slide.title)}</div>` : ""}
          <blockquote class="sl-quote-text">“${renderInline(quoteText)}”</blockquote>
          ${
            slide.attribution
              ? `<div class="sl-quote-attr">— ${escapeHtml(slide.attribution)}</div>`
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
                <tr>${tbl.headers.map((h) => `<th>${renderInline(h)}</th>`).join("")}</tr>
              </thead>
              <tbody>
                ${tbl.rows
                  .map(
                    (row, rIdx) => `
                    <tr class="${tbl.highlightRow === rIdx ? "sl-row-highlight" : ""}">
                      ${row.map((cell) => `<td>${renderInline(cell)}</td>`).join("")}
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
          ${slide.bullets?.length ? renderBulletsList(slide.bullets) : ""}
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
    ? `<span class="sl-footer-source">${escapeHtml(slide.source)}</span>`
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
 * Shared CSS for the 960x540 logical slide canvas across all 5 distinct slide philosophies.
 * Each philosophy shapes spatial geometry, visual surfaces, header rules, and typography —
 * not just colors.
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

/* =========================================================================
   1. CLAUDE EDITORIAL — Dark sandwich bookends, warm ivory body, zero AI slop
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
   2. SGLANG SYSTEMS KEYNOTE — Obsidian black + vermilion semantic orange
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
   3. APPLE KEYNOTE — Pitch black billboards, Rule of Three, Bento Grids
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
.sl-canvas[data-philosophy="apple-keynote"] .sl-cover {
  align-items: center;
  text-align: center;
}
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
   4. SWISS-CONSULTING PYRAMID — Action titles, borderless mathematical grid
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
/* Abolish box-itis: clean mathematical columns separated by hairline rules */
.sl-canvas[data-philosophy="swiss-pyramid"] .sl-col-card,
.sl-canvas[data-philosophy="swiss-pyramid"] .sl-mod-card,
.sl-canvas[data-philosophy="swiss-pyramid"] .sl-metric-card {
  background: transparent;
  border: 0;
  border-radius: 0;
  border-top: 1.5px solid var(--sl-rule);
  padding: 14px 4px 8px;
}
.sl-canvas[data-philosophy="swiss-pyramid"] .sl-two-col {
  gap: 32px;
}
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
   5. KARPATHY WHITEBOARD — Dot-grid paper, first-principles marker accents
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
.sl-slide.sl-layout-bento-poster {
  padding: 0;
}

.sl-main {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.sl-header {
  margin-bottom: 18px;
}
.sl-header--with-partner {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 20px;
}
.sl-header-text {
  min-width: 0;
  flex: 1;
}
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
.sl-cover--with-visual .sl-cover-meta {
  grid-column: 1 / -1;
}
.sl-cover-visual {
  height: 310px;
}
.sl-eyebrow--cover {
  margin-bottom: 12px;
}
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

/* Billboard (Apple Keynote / High-Impact Pivot) */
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

/* Bento Grid (Apple Keynote) */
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

/* Bento + Hero Poster (SGLang V1.0 / Miles V0.2 style) */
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
.sl-canvas[data-philosophy="swiss-pyramid"] .sl-bp-poster {
  background: #141715;
}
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
.sl-bp-poster-svg {
  height: 120px;
}
.sl-bp-poster-badge {
  font-family: var(--sl-font-mono);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.06em;
  color: rgba(255, 255, 255, 0.88);
}

/* 3-Zone Engineering Blueprint (SGLang Slides 9-11, 27-28) */
.sl-blueprint-grid {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 1fr 224px;
  gap: 24px;
  align-items: center;
}
.sl-blueprint-grid--full {
  grid-template-columns: 1fr;
}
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

/* Panoramic Timeline (SGLang Slides 3-5) */
.sl-timeline-wrap {
  width: 100%;
  height: 100%;
  display: grid;
  grid-template-columns: 1fr;
}
.sl-timeline-wrap--left {
  grid-template-columns: 248px 1fr;
}
.sl-timeline-wrap--right {
  grid-template-columns: 1fr 248px;
}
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
.sl-tl-header {
  margin-bottom: 12px;
}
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
.sl-tl-node {
  position: relative;
  height: 100%;
}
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
.sl-tl-card {
  position: absolute;
  left: 20px;
  right: 4px;
}
.sl-tl-node--top .sl-tl-stem {
  bottom: 50%;
  height: 76px;
}
.sl-tl-node--top .sl-tl-card {
  bottom: calc(50% + 26px);
}
.sl-tl-node--bottom .sl-tl-stem {
  top: 50%;
  height: 76px;
}
.sl-tl-node--bottom .sl-tl-card {
  top: calc(50% + 26px);
}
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
.sl-tl-detail {
  font-size: 11.5px;
  line-height: 1.4;
  color: var(--sl-muted);
}

/* Diagram Slide */
.sl-diagram-body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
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
.sl-diagram-aside {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.sl-side-metrics {
  display: grid;
  grid-template-columns: 1fr;
  gap: 14px;
}
.sl-side-metric {
  border-left: 2px solid var(--sl-accent);
  padding-left: 14px;
}

/* Modular Grid (Claude Editorial / Swiss Pyramid) */
.sl-mod-grid {
  flex: 1;
  min-height: 0;
  display: grid;
  gap: 16px;
  align-content: stretch;
}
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
.sl-mod-card--accent {
  background: var(--sl-accent-soft);
  border-color: var(--sl-accent-border);
}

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
.sl-tile-body {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.48;
  color: var(--sl-ink-secondary);
}
.sl-chip-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
}
.sl-chip {
  font-family: var(--sl-font-sans);
  font-size: 11.5px;
  font-weight: 500;
  padding: 3px 8px;
  border-radius: 5px;
  background: var(--sl-surface-2);
  color: var(--sl-ink-strong);
}

/* Two-column & Incident Postmortem */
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
.sl-col-card--svg {
  justify-content: center;
}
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
.sl-col-body {
  margin: 0;
  font-size: 14.5px;
  line-height: 1.52;
  color: var(--sl-ink-secondary);
}
.sl-col-sections {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 4px;
}
.sl-col-sec-label {
  font-family: var(--sl-font-mono);
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--sl-accent);
  margin-bottom: 3px;
}
.sl-col-sec-text {
  font-size: 13.5px;
  line-height: 1.48;
  color: var(--sl-ink);
}

/* Metrics (Standard + Chart-Split Quad) */
.sl-metrics {
  display: grid;
  gap: 18px;
  margin-bottom: 16px;
}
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
.sl-metrics-chart {
  height: 100%;
  min-height: 0;
}
.sl-metrics-quad {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 24px 22px;
}
.sl-quad-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.sl-metric-idx {
  font-family: var(--sl-font-sans);
  font-size: 11.5px;
  font-weight: 600;
  color: var(--sl-ink-secondary);
}
.sl-metric-value {
  font-family: var(--sl-font-heading);
  font-size: 46px;
  font-weight: 700;
  line-height: 1.05;
  letter-spacing: -0.03em;
  color: var(--sl-accent);
  font-variant-numeric: tabular-nums;
}
.sl-metric-value--sm {
  font-size: 32px;
}
.sl-metric-label {
  font-family: var(--sl-font-sans);
  font-size: 13.5px;
  font-weight: 600;
  color: var(--sl-ink-strong);
}
.sl-metric-detail {
  font-size: 12.5px;
  line-height: 1.42;
  color: var(--sl-muted);
}

/* Bullets */
.sl-content-body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
}
.sl-bullets {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.sl-bullets li {
  display: flex;
  align-items: flex-start;
  gap: 13px;
  font-size: 17.5px;
  line-height: 1.5;
  color: var(--sl-ink);
}
.sl-bullets li strong {
  color: var(--sl-ink-strong);
  font-weight: 600;
}
.sl-bullet-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--sl-accent);
  margin-top: 10px;
  flex-shrink: 0;
}
.sl-bullets--compact { gap: 9px; }
.sl-bullets--compact li { font-size: 14.5px; line-height: 1.46; gap: 9px; }
.sl-bullets--compact .sl-bullet-dot { width: 5px; height: 5px; margin-top: 8px; }

/* Code */
.sl-code-grid {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.sl-code-grid--split {
  display: grid;
  grid-template-columns: 1.35fr 0.85fr;
  gap: 22px;
  align-items: start;
}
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
.sl-code-aside {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-top: 4px;
}

/* Quote */
.sl-quote-wrap {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 0 28px;
}
.sl-quote-kicker {
  font-size: 14px;
  color: var(--sl-muted);
  margin-bottom: 12px;
}
.sl-quote-text {
  margin: 0;
  padding-left: 24px;
  border-left: 3px solid var(--sl-accent);
  font-family: var(--sl-font-serif);
  font-size: 30px;
  line-height: 1.4;
  color: var(--sl-ink-strong);
}
.sl-quote-attr {
  margin-top: 20px;
  padding-left: 27px;
  font-size: 15px;
  font-weight: 500;
  color: var(--sl-muted);
}

/* Table */
.sl-table-wrap {
  flex: 1;
  min-height: 0;
  overflow: auto;
}
.sl-table {
  width: 100%;
  border-collapse: collapse;
  font-family: var(--sl-font-sans);
  font-size: 14px;
  line-height: 1.45;
  border-top: 2px solid var(--sl-rule-strong);
  border-bottom: 2px solid var(--sl-rule-strong);
}
.sl-table th {
  text-align: left;
  padding: 10px 14px;
  font-weight: 600;
  color: var(--sl-ink-strong);
  border-bottom: 1px solid var(--sl-rule-strong);
}
.sl-table td {
  padding: 10px 14px;
  color: var(--sl-ink);
  border-bottom: 1px solid var(--sl-rule);
}
.sl-table tbody tr:last-child td { border-bottom: 0; }
.sl-table tbody tr.sl-row-highlight { background: var(--sl-highlight-row); }
.sl-table tbody tr.sl-row-highlight td { color: var(--sl-ink-strong); font-weight: 500; }

/* Bottom Takeaway */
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

/* Slide Footer */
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
.sl-footer-source {
  font-style: italic;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sl-footer-num {
  font-family: var(--sl-font-mono);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}
`;

function safeJsonForScript(obj: unknown): string {
  return JSON.stringify(obj).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");
}

/**
 * Exports a self-contained, zero-dependency HTML presentation with its philosophy
 * permanently locked (no runtime theme switcher, ignores ?theme= overrides).
 * Compatible with strict opaque-origin sandbox CSP and ?embed=1 mode.
 */
export function exportStandaloneHtml(deck: DeckRecord): string {
  const philosophy: PhilosophyId = deck.philosophy;
  const meta = PHILOSOPHIES[philosophy];
  const renderedSlides = deck.slides.map((slide, idx) => ({
    id: slide.id,
    title: slide.title,
    notes: slide.notes || "",
    html: renderSlideInnerHtml(slide, idx, deck.slides.length, deck),
  }));

  const safeTitle = escapeHtml(deck.title);
  const shellTone = meta.isDarkShell ? "dark" : "light";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${safeTitle}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@400;500;600;700&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;0,6..72,600;1,6..72,400&family=Noto+Serif+SC:wght@400;500;600&display=swap">
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      font-family: "IBM Plex Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
    }
    body[data-shell-tone="dark"] {
      background: #050608;
      color: #d9dde4;
      --bar-border: rgba(255, 255, 255, 0.10);
      --bar-bg: #0c0d11;
      --badge-bg: rgba(255, 255, 255, 0.08);
      --progress: ${philosophy === "systems-keynote" ? "#FF5A1F" : "#2997FF"};
    }
    body[data-shell-tone="light"] {
      background: #EAE9E4;
      color: #1F2320;
      --bar-border: rgba(24, 24, 27, 0.12);
      --bar-bg: #F4F3EE;
      --badge-bg: rgba(24, 24, 27, 0.07);
      --progress: ${philosophy === "swiss-pyramid" ? "#2D6A4F" : philosophy === "karpathy-whiteboard" ? "#1D4ED8" : "#C25B3A"};
    }

    .deck-shell {
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column;
    }

    .topbar {
      height: 46px;
      padding: 0 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      background: var(--bar-bg);
      border-bottom: 1px solid var(--bar-border);
      font-size: 13px;
      flex-shrink: 0;
    }
    body[data-embed="1"] .topbar { display: none; }

    .topbar-left {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }
    .deck-name {
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .philosophy-badge {
      font-size: 11px;
      font-weight: 500;
      padding: 2px 8px;
      border-radius: 99px;
      background: var(--badge-bg);
      opacity: 0.85;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .topbar-right {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }

    .ctrl-btn {
      appearance: none;
      background: transparent;
      color: inherit;
      border: 1px solid var(--bar-border);
      border-radius: 6px;
      padding: 5px 10px;
      font: inherit;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
    }
    .ctrl-btn:hover:not(:disabled) { background: var(--badge-bg); }
    .ctrl-btn:disabled { opacity: 0.38; cursor: default; }

    .stage-wrap {
      flex: 1;
      min-height: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 18px 20px;
      position: relative;
      overflow: hidden;
    }
    body[data-embed="1"] .stage-wrap { padding: 10px; }

    .stage-box {
      position: relative;
      border-radius: 8px;
      overflow: hidden;
      box-shadow: 0 12px 36px rgba(0, 0, 0, 0.28), 0 0 0 1px var(--bar-border);
    }
    .stage-scaler { transform-origin: top left; }

    .grid-view {
      position: absolute;
      inset: 0;
      overflow: auto;
      padding: 20px;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
      gap: 16px;
      align-content: start;
      background: inherit;
    }
    .grid-view[hidden] { display: none; }

    .thumb-card {
      appearance: none;
      border: 2px solid transparent;
      border-radius: 8px;
      padding: 6px;
      background: var(--badge-bg);
      color: inherit;
      cursor: pointer;
      text-align: left;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .thumb-card.active { border-color: var(--progress); }
    .thumb-frame {
      position: relative;
      width: 100%;
      aspect-ratio: 16 / 9;
      overflow: hidden;
      border-radius: 4px;
      pointer-events: none;
    }
    .thumb-scaler {
      position: absolute;
      top: 0;
      left: 0;
      transform-origin: top left;
    }
    .thumb-meta {
      font-size: 11.5px;
      display: flex;
      gap: 6px;
      opacity: 0.85;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .notes-bar {
      padding: 10px 18px;
      background: var(--bar-bg);
      border-top: 1px solid var(--bar-border);
      font-size: 13px;
      line-height: 1.5;
      max-height: 110px;
      overflow: auto;
      flex-shrink: 0;
    }
    .notes-bar[hidden] { display: none; }

    .bottombar {
      height: 46px;
      padding: 0 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      background: var(--bar-bg);
      border-top: 1px solid var(--bar-border);
      font-size: 12.5px;
      flex-shrink: 0;
    }
    .progress-track {
      flex: 1;
      max-width: 340px;
      height: 4px;
      background: var(--badge-bg);
      border-radius: 99px;
      overflow: hidden;
    }
    .progress-fill {
      height: 100%;
      background: var(--progress);
      width: 0%;
    }
    .nav-group { display: flex; align-items: center; gap: 8px; }
    .counter { font-family: "IBM Plex Mono", monospace; font-variant-numeric: tabular-nums; min-width: 54px; text-align: center; }

    ${SLIDE_CANVAS_CSS}
  </style>
</head>
<body data-shell-tone="${shellTone}">
  <div class="deck-shell">
    <header class="topbar">
      <div class="topbar-left">
        <span class="deck-name">${safeTitle}</span>
        <span class="philosophy-badge">${escapeHtml(meta.shortName)}</span>
      </div>
      <div class="topbar-right">
        <button class="ctrl-btn" id="btn-grid" type="button">Grid</button>
        <button class="ctrl-btn" id="btn-notes" type="button" hidden>Notes</button>
        <button class="ctrl-btn" id="btn-fs" type="button">Fullscreen</button>
      </div>
    </header>

    <main class="stage-wrap" id="stage-wrap">
      <div class="stage-box" id="stage-box">
        <div class="stage-scaler" id="stage-scaler">
          <div class="sl-canvas" id="slide-canvas" data-philosophy="${philosophy}"></div>
        </div>
      </div>
      <div class="grid-view" id="grid-view" hidden></div>
    </main>

    <aside class="notes-bar" id="notes-bar" hidden></aside>

    <footer class="bottombar">
      <div class="nav-group">
        <button class="ctrl-btn" id="btn-prev" type="button">← Prev</button>
        <span class="counter" id="counter">1 / ${renderedSlides.length}</span>
        <button class="ctrl-btn" id="btn-next" type="button">Next →</button>
      </div>
      <div class="progress-track" aria-hidden="true">
        <div class="progress-fill" id="progress-fill"></div>
      </div>
      <div style="opacity:0.62;font-size:11.5px;">← / → · G Grid</div>
    </footer>
  </div>

  <script type="application/json" id="slides-deck-data">${safeJsonForScript(deck)}</script>
  <script type="application/json" id="slides-rendered-data">${safeJsonForScript(renderedSlides)}</script>
  <script>
    (function () {
      const SLIDE_W = ${SLIDE_WIDTH};
      const SLIDE_H = ${SLIDE_HEIGHT};
      const PHILOSOPHY = ${JSON.stringify(philosophy)};
      const slides = JSON.parse(document.getElementById("slides-rendered-data").textContent || "[]");
      let current = 0;
      let gridOpen = false;
      let notesOpen = false;

      try {
        const params = new URLSearchParams(window.location.search);
        if (params.get("embed") === "1") document.body.dataset.embed = "1";
        const hashNum = parseInt((window.location.hash || "").replace(/^#/, ""), 10);
        if (!Number.isNaN(hashNum) && hashNum >= 1 && hashNum <= slides.length) {
          current = hashNum - 1;
        }
      } catch (_) {}

      const stageWrap = document.getElementById("stage-wrap");
      const stageBox = document.getElementById("stage-box");
      const stageScaler = document.getElementById("stage-scaler");
      const canvas = document.getElementById("slide-canvas");
      const gridView = document.getElementById("grid-view");
      const notesBar = document.getElementById("notes-bar");
      const counter = document.getElementById("counter");
      const progressFill = document.getElementById("progress-fill");
      const btnPrev = document.getElementById("btn-prev");
      const btnNext = document.getElementById("btn-next");
      const btnGrid = document.getElementById("btn-grid");
      const btnNotes = document.getElementById("btn-notes");
      const btnFs = document.getElementById("btn-fs");

      function esc(str) {
        return String(str || "")
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;");
      }

      function fitStage() {
        const padX = document.body.dataset.embed === "1" ? 20 : 40;
        const padY = document.body.dataset.embed === "1" ? 20 : 36;
        const availW = Math.max(240, stageWrap.clientWidth - padX);
        const availH = Math.max(135, stageWrap.clientHeight - padY);
        const scale = Math.min(availW / SLIDE_W, availH / SLIDE_H);
        stageBox.style.width = Math.floor(SLIDE_W * scale) + "px";
        stageBox.style.height = Math.floor(SLIDE_H * scale) + "px";
        stageScaler.style.transform = "scale(" + scale + ")";
      }

      function renderSlide() {
        const item = slides[current] || { html: "", notes: "" };
        canvas.innerHTML = item.html;
        counter.textContent = (current + 1) + " / " + Math.max(1, slides.length);
        progressFill.style.width = (slides.length ? ((current + 1) / slides.length) * 100 : 0) + "%";
        btnPrev.disabled = current <= 0;
        btnNext.disabled = current >= slides.length - 1;

        const hasNotes = Boolean(item.notes && item.notes.trim());
        btnNotes.hidden = !hasNotes;
        if (hasNotes && notesOpen) {
          notesBar.textContent = item.notes;
          notesBar.hidden = false;
        } else {
          notesBar.hidden = true;
        }
        fitStage();
      }

      function renderGrid() {
        gridView.innerHTML = slides
          .map((s, idx) =>
            '<button type="button" class="thumb-card' + (idx === current ? " active" : "") + '" data-idx="' + idx + '">' +
              '<div class="thumb-frame"><div class="thumb-scaler"><div class="sl-canvas" data-philosophy="' + PHILOSOPHY + '">' + s.html + '</div></div></div>' +
              '<div class="thumb-meta"><span>' + (idx + 1) + '.</span><span>' + esc(s.title || "Slide") + '</span></div>' +
            '</button>'
          )
          .join("");
        gridView.querySelectorAll(".thumb-card").forEach((card) => {
          const frame = card.querySelector(".thumb-frame");
          const scaler = card.querySelector(".thumb-scaler");
          const scale = (frame.clientWidth || 240) / SLIDE_W;
          scaler.style.transform = "scale(" + scale + ")";
          card.addEventListener("click", () => {
            current = Number(card.dataset.idx);
            gridOpen = false;
            gridView.hidden = true;
            renderSlide();
          });
        });
      }

      function go(delta) {
        const next = Math.max(0, Math.min(slides.length - 1, current + delta));
        if (next !== current) {
          current = next;
          renderSlide();
        }
      }

      btnPrev.addEventListener("click", () => go(-1));
      btnNext.addEventListener("click", () => go(1));
      btnGrid.addEventListener("click", () => {
        gridOpen = !gridOpen;
        gridView.hidden = !gridOpen;
        if (gridOpen) renderGrid();
      });
      btnNotes.addEventListener("click", () => {
        notesOpen = !notesOpen;
        renderSlide();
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

      window.addEventListener("keydown", (e) => {
        if (e.key === "ArrowRight" || e.key === " " || e.key === "PageDown") {
          e.preventDefault();
          if (gridOpen) { gridOpen = false; gridView.hidden = true; }
          go(1);
        } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
          e.preventDefault();
          if (gridOpen) { gridOpen = false; gridView.hidden = true; }
          go(-1);
        } else if (e.key === "Home") {
          current = 0; renderSlide();
        } else if (e.key === "End") {
          current = Math.max(0, slides.length - 1); renderSlide();
        } else if (e.key === "g" || e.key === "G") {
          gridOpen = !gridOpen;
          gridView.hidden = !gridOpen;
          if (gridOpen) renderGrid();
        } else if (e.key === "Escape" && gridOpen) {
          gridOpen = false;
          gridView.hidden = true;
        } else if (e.key === "n" || e.key === "N") {
          notesOpen = !notesOpen;
          renderSlide();
        } else if (e.key === "f" || e.key === "F") {
          btnFs.click();
        }
      });

      if (typeof ResizeObserver !== "undefined") {
        new ResizeObserver(() => {
          fitStage();
          if (gridOpen) renderGrid();
        }).observe(stageWrap);
      } else {
        window.addEventListener("resize", fitStage);
      }

      renderSlide();
    })();
  </script>
</body>
</html>
`;
}
