import type { ChartSpec, PhilosophyId } from "./schema.js";

interface ChartPalette {
  axis: string;
  grid: string;
  text: string;
  strong: string;
  accent: string;
  series: string[];
  calloutBg: string;
}

function getChartPalette(philosophy: PhilosophyId): ChartPalette {
  switch (philosophy) {
    case "systems-keynote":
      return {
        axis: "#3C424F",
        grid: "rgba(255,255,255,0.09)",
        text: "#9EA4B0",
        strong: "#FFFFFF",
        accent: "#FF5A1F",
        series: ["#565E6E", "#34D399", "#E879F9", "#60A5FA"],
        calloutBg: "#121419",
      };
    case "apple-keynote":
      return {
        axis: "#38383D",
        grid: "rgba(255,255,255,0.09)",
        text: "#A1A1A6",
        strong: "#F5F5F7",
        accent: "#2997FF",
        series: ["#6E6E73", "#30D158", "#BF5AF2", "#FF9F0A"],
        calloutBg: "#161618",
      };
    case "swiss-pyramid":
      return {
        axis: "#8A908B",
        grid: "rgba(20,23,21,0.10)",
        text: "#5A605B",
        strong: "#0B0D0B",
        accent: "#2D6A4F",
        series: ["#9BA19C", "#5C6B73", "#A36A3E", "#2C332E"],
        calloutBg: "#F8F8F6",
      };
    case "karpathy-whiteboard":
      return {
        axis: "#64748B",
        grid: "rgba(31,36,45,0.10)",
        text: "#475060",
        strong: "#0F131A",
        accent: "#1D4ED8",
        series: ["#94A3B8", "#15803D", "#B45309", "#7C3AED"],
        calloutBg: "#FCFBF7",
      };
    case "claude-editorial":
    default:
      return {
        axis: "#A1A1AA",
        grid: "rgba(24,24,27,0.09)",
        text: "#52525B",
        strong: "#121215",
        accent: "#C25B3A",
        series: ["#A8A29E", "#3D6B5B", "#4A6B8A", "#B45309"],
        calloutBg: "#FAF9F6",
      };
  }
}

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function niceCeiling(maxVal: number): number {
  if (!Number.isFinite(maxVal) || maxVal <= 0) return 10;
  const exp = Math.floor(Math.log10(maxVal));
  const frac = maxVal / 10 ** exp;
  let niceFrac = 1;
  if (frac <= 1) niceFrac = 1;
  else if (frac <= 1.5) niceFrac = 1.5;
  else if (frac <= 2) niceFrac = 2;
  else if (frac <= 3) niceFrac = 3;
  else if (frac <= 5) niceFrac = 5;
  else if (frac <= 8) niceFrac = 8;
  else niceFrac = 10;
  return niceFrac * 10 ** exp;
}

function formatTick(val: number, unit = ""): string {
  const abs = Math.abs(val);
  let base: string;
  if (abs >= 1_000_000) base = `${+(val / 1_000_000).toFixed(1)}M`;
  else if (abs >= 10_000) base = `${Math.round(val / 1000)}k`;
  else if (abs >= 1000) base = `${+(val / 1000).toFixed(1)}k`;
  else if (Number.isInteger(val)) base = String(val);
  else base = String(+val.toFixed(1));
  return unit ? `${base}${unit}` : base;
}

function pickSeriesColor(
  palette: ChartPalette,
  idx: number,
  accent?: boolean,
  hasExplicitAccent = false,
): string {
  if (accent) return palette.accent;
  if (!hasExplicitAccent && idx === 0) return palette.accent;
  return palette.series[idx % palette.series.length];
}

function renderLegend(
  series: ChartSpec["series"],
  colors: string[],
  palette: ChartPalette,
  x: number,
  y: number,
): string {
  if (series.length <= 1 && !series[0]?.name) return "";
  let cx = x;
  const parts: string[] = [];
  series.forEach((s, i) => {
    const label = s.name || `Series ${i + 1}`;
    parts.push(
      `<rect x="${cx}" y="${y - 8}" width="9" height="9" rx="2" fill="${colors[i]}"/>`,
      `<text x="${cx + 14}" y="${y}" fill="${palette.text}" font-size="11" font-weight="500" font-family="IBM Plex Sans, -apple-system, sans-serif">${esc(label)}</text>`,
    );
    cx += 26 + Math.min(180, label.length * 6.8);
  });
  return parts.join("");
}

/**
 * Renders a declarative ChartSpec into a crisp, self-contained inline <svg>
 * styled strictly in the deck's locked philosophy palette.
 */
export function renderChartSvg(
  spec: ChartSpec,
  philosophy: PhilosophyId,
  width = 640,
  height = 320,
): string {
  const pal = getChartPalette(philosophy);
  const hasExplicitAccent = spec.series.some((s) => s.accent);
  const colors = spec.series.map((s, i) => pickSeriesColor(pal, i, s.accent, hasExplicitAccent));
  const unit = spec.yUnit || "";
  const titleOffset = spec.title ? 20 : 0;
  const legendY = 18 + titleOffset;
  const padTop = 34 + titleOffset;
  const padRight = 24;
  const padBottom = spec.xLabel ? 50 : 34;
  const padLeft = spec.type === "horizontal-bar" ? 132 : spec.yLabel ? 62 : 48;

  const plotW = Math.max(120, width - padLeft - padRight);
  const plotH = Math.max(100, height - padTop - padBottom);

  const headerParts: string[] = [];
  if (spec.title) {
    headerParts.push(
      `<text x="${padLeft}" y="16" fill="${pal.strong}" font-size="12.5" font-weight="600" font-family="IBM Plex Sans, -apple-system, sans-serif">${esc(spec.title)}</text>`,
    );
  }
  headerParts.push(renderLegend(spec.series, colors, pal, padLeft, legendY));

  const bodyParts: string[] = [];

  if (spec.type === "horizontal-bar") {
    const cats =
      spec.categories && spec.categories.length > 0
        ? spec.categories
        : (spec.series[0]?.values || []).map((_, i) => `Item ${i + 1}`);
    const n = Math.max(1, cats.length);
    const allVals = spec.series.flatMap((s) => s.values || []);
    const maxVal = niceCeiling(Math.max(1, ...allVals));
    const rowH = plotH / n;
    const barGap = 4;
    const sCount = spec.series.length;
    const singleBarH = Math.max(8, Math.min(26, (rowH * 0.68 - barGap * (sCount - 1)) / sCount));
    const groupH = singleBarH * sCount + barGap * (sCount - 1);

    // Vertical gridlines
    for (let t = 0; t <= 4; t++) {
      const val = (maxVal * t) / 4;
      const gx = padLeft + (plotW * t) / 4;
      bodyParts.push(
        `<line x1="${gx.toFixed(1)}" y1="${padTop}" x2="${gx.toFixed(1)}" y2="${padTop + plotH}" stroke="${pal.grid}" stroke-width="1"/>`,
        `<text x="${gx.toFixed(1)}" y="${padTop + plotH + 16}" text-anchor="middle" fill="${pal.text}" font-size="10.5" font-family="IBM Plex Mono, monospace">${esc(formatTick(val, unit))}</text>`,
      );
    }

    cats.forEach((cat, ci) => {
      const cy = padTop + ci * rowH + rowH / 2;
      bodyParts.push(
        `<text x="${padLeft - 10}" y="${(cy + 4).toFixed(1)}" text-anchor="end" fill="${pal.strong}" font-size="11.5" font-weight="500" font-family="IBM Plex Sans, -apple-system, sans-serif">${esc(cat.slice(0, 22))}</text>`,
      );
      spec.series.forEach((s, si) => {
        const v = s.values?.[ci] ?? 0;
        const bw = Math.max(2, (Math.max(0, v) / maxVal) * plotW);
        const by = cy - groupH / 2 + si * (singleBarH + barGap);
        bodyParts.push(
          `<rect x="${padLeft}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="${singleBarH.toFixed(1)}" rx="3" fill="${colors[si]}"/>`,
        );
        if (spec.showValues !== false) {
          bodyParts.push(
            `<text x="${(padLeft + bw + 6).toFixed(1)}" y="${(by + singleBarH / 2 + 4).toFixed(1)}" fill="${pal.strong}" font-size="10.5" font-weight="600" font-family="IBM Plex Mono, monospace">${esc(formatTick(v, unit))}</text>`,
          );
        }
      });
    });

    bodyParts.push(
      `<line x1="${padLeft}" y1="${padTop}" x2="${padLeft}" y2="${padTop + plotH}" stroke="${pal.axis}" stroke-width="1.2"/>`,
    );
  } else if (spec.type === "bar" || spec.type === "stacked-bar") {
    const isStacked = spec.type === "stacked-bar";
    const cats =
      spec.categories && spec.categories.length > 0
        ? spec.categories
        : (spec.series[0]?.values || []).map((_, i) => String(i + 1));
    const n = Math.max(1, cats.length);

    let maxVal = 1;
    if (isStacked) {
      for (let i = 0; i < n; i++) {
        const sum = spec.series.reduce((acc, s) => acc + Math.max(0, s.values?.[i] ?? 0), 0);
        if (sum > maxVal) maxVal = sum;
      }
    } else {
      maxVal = Math.max(1, ...spec.series.flatMap((s) => s.values || []));
    }
    maxVal = niceCeiling(maxVal);

    // Horizontal gridlines
    for (let t = 0; t <= 4; t++) {
      const val = (maxVal * t) / 4;
      const gy = padTop + plotH - (plotH * t) / 4;
      bodyParts.push(
        `<line x1="${padLeft}" y1="${gy.toFixed(1)}" x2="${padLeft + plotW}" y2="${gy.toFixed(1)}" stroke="${pal.grid}" stroke-width="1"/>`,
        `<text x="${padLeft - 8}" y="${(gy + 3.5).toFixed(1)}" text-anchor="end" fill="${pal.text}" font-size="10.5" font-family="IBM Plex Mono, monospace">${esc(formatTick(val, unit))}</text>`,
      );
    }

    const slotW = plotW / n;
    const sCount = spec.series.length;

    cats.forEach((cat, ci) => {
      const cx = padLeft + ci * slotW + slotW / 2;
      if (isStacked) {
        const barW = Math.max(6, Math.min(44, slotW * 0.64));
        let cum = 0;
        spec.series.forEach((s, si) => {
          const v = Math.max(0, s.values?.[ci] ?? 0);
          const bh = (v / maxVal) * plotH;
          const by = padTop + plotH - ((cum + v) / maxVal) * plotH;
          cum += v;
          if (bh > 0.4) {
            bodyParts.push(
              `<rect x="${(cx - barW / 2).toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="1.5" fill="${colors[si]}"/>`,
            );
          }
        });
        if (spec.showValues && cum > 0) {
          const topY = padTop + plotH - (cum / maxVal) * plotH;
          bodyParts.push(
            `<text x="${cx.toFixed(1)}" y="${(topY - 5).toFixed(1)}" text-anchor="middle" fill="${pal.strong}" font-size="10" font-family="IBM Plex Mono, monospace">${esc(formatTick(cum, unit))}</text>`,
          );
        }
      } else {
        const groupW = Math.min(slotW * 0.72, sCount * 34);
        const gap = sCount > 1 ? 3 : 0;
        const barW = Math.max(6, (groupW - gap * (sCount - 1)) / sCount);
        spec.series.forEach((s, si) => {
          const v = Math.max(0, s.values?.[ci] ?? 0);
          const bh = (v / maxVal) * plotH;
          const bx = cx - groupW / 2 + si * (barW + gap);
          const by = padTop + plotH - bh;
          bodyParts.push(
            `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="2.5" fill="${colors[si]}"/>`,
          );
          if (spec.showValues) {
            bodyParts.push(
              `<text x="${(bx + barW / 2).toFixed(1)}" y="${(by - 5).toFixed(1)}" text-anchor="middle" fill="${pal.strong}" font-size="10" font-family="IBM Plex Mono, monospace">${esc(formatTick(v, unit))}</text>`,
            );
          }
        });
      }

      // Show every label when <= 10 categories, else thin automatically
      const step = n > 10 ? Math.ceil(n / 6) : 1;
      if (ci % step === 0 || ci === n - 1) {
        bodyParts.push(
          `<text x="${cx.toFixed(1)}" y="${padTop + plotH + 17}" text-anchor="middle" fill="${pal.text}" font-size="10.5" font-family="IBM Plex Sans, -apple-system, sans-serif">${esc(cat)}</text>`,
        );
      }
    });

    // Optional milestone annotations on bar / stacked-bar
    (spec.annotations || []).forEach((ann, ai) => {
      if (ann.categoryIndex === undefined) return;
      const idx = Math.max(0, Math.min(n - 1, ann.categoryIndex));
      const ax = padLeft + idx * slotW + slotW / 2;
      const topY = padTop + 14 + (ai % 3) * 18;
      bodyParts.push(
        `<line x1="${ax.toFixed(1)}" y1="${topY + 4}" x2="${ax.toFixed(1)}" y2="${padTop + plotH}" stroke="${pal.accent}" stroke-width="1" stroke-dasharray="3 3" opacity="0.75"/>`,
        `<text x="${(ax - 6).toFixed(1)}" y="${topY}" text-anchor="end" fill="${pal.strong}" font-size="10.5" font-weight="600" font-family="IBM Plex Sans, -apple-system, sans-serif">${esc(ann.label)}</text>`,
      );
    });

    bodyParts.push(
      `<line x1="${padLeft}" y1="${padTop + plotH}" x2="${padLeft + plotW}" y2="${padTop + plotH}" stroke="${pal.axis}" stroke-width="1.2"/>`,
    );
  } else {
    // line or pareto chart
    const usesPoints = spec.series.some((s) => s.points && s.points.length > 0);
    const cats = spec.categories || [];
    const normalized = spec.series.map((s) => {
      if (s.points && s.points.length > 0) return s.points;
      return (s.values || []).map((y, idx) => ({ x: idx, y }));
    });
    const allPts = normalized.flat();
    const xs = allPts.map((p) => p.x);
    const ys = allPts.map((p) => p.y);
    const minX = usesPoints ? Math.min(0, ...xs) : 0;
    const maxX = usesPoints
      ? Math.max(1, niceCeiling(Math.max(...xs, 1)))
      : Math.max(1, (cats.length || normalized[0]?.length || 2) - 1);
    const maxY = niceCeiling(Math.max(1, ...ys));
    const minY = 0;

    const mapX = (x: number) => padLeft + ((x - minX) / Math.max(1e-6, maxX - minX)) * plotW;
    const mapY = (y: number) => padTop + plotH - ((y - minY) / Math.max(1e-6, maxY - minY)) * plotH;

    // Gridlines
    for (let t = 0; t <= 4; t++) {
      const yv = (maxY * t) / 4;
      const gy = mapY(yv);
      bodyParts.push(
        `<line x1="${padLeft}" y1="${gy.toFixed(1)}" x2="${padLeft + plotW}" y2="${gy.toFixed(1)}" stroke="${pal.grid}" stroke-width="1"/>`,
        `<text x="${padLeft - 8}" y="${(gy + 3.5).toFixed(1)}" text-anchor="end" fill="${pal.text}" font-size="10.5" font-family="IBM Plex Mono, monospace">${esc(formatTick(yv, unit))}</text>`,
      );
    }

    if (usesPoints) {
      for (let t = 0; t <= 4; t++) {
        const xv = minX + ((maxX - minX) * t) / 4;
        const gx = mapX(xv);
        bodyParts.push(
          `<text x="${gx.toFixed(1)}" y="${padTop + plotH + 17}" text-anchor="middle" fill="${pal.text}" font-size="10.5" font-family="IBM Plex Mono, monospace">${esc(formatTick(xv))}</text>`,
        );
      }
    } else {
      const n = cats.length || normalized[0]?.length || 0;
      for (let i = 0; i < n; i++) {
        const gx = mapX(i);
        bodyParts.push(
          `<text x="${gx.toFixed(1)}" y="${padTop + plotH + 17}" text-anchor="middle" fill="${pal.text}" font-size="10.5" font-family="IBM Plex Sans, -apple-system, sans-serif">${esc(cats[i] || String(i + 1))}</text>`,
        );
      }
    }

    // Series polylines + points
    normalized.forEach((pts, si) => {
      if (!pts.length) return;
      const s = spec.series[si];
      const pathD = pts
        .map((p, pi) => `${pi === 0 ? "M" : "L"}${mapX(p.x).toFixed(1)},${mapY(p.y).toFixed(1)}`)
        .join(" ");
      const dashAttr = s.dashed ? ' stroke-dasharray="5 4"' : "";
      const flowCls =
        (philosophy === "systems-keynote" || philosophy === "karpathy-whiteboard") &&
        (s.accent || (!hasExplicitAccent && si === 0))
          ? ' class="sl-flow"'
          : "";
      bodyParts.push(
        `<path d="${pathD}" fill="none" stroke="${colors[si]}" stroke-width="2.4"${dashAttr}${flowCls}/>`,
      );
      pts.forEach((p) => {
        const px = mapX(p.x);
        const py = mapY(p.y);
        bodyParts.push(
          `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3.6" fill="${pal.calloutBg}" stroke="${colors[si]}" stroke-width="2"/>`,
        );
        if (spec.showValues) {
          bodyParts.push(
            `<text x="${px.toFixed(1)}" y="${(py - 8).toFixed(1)}" text-anchor="middle" fill="${pal.strong}" font-size="10" font-family="IBM Plex Mono, monospace">${esc(formatTick(p.y, unit))}</text>`,
          );
        }
      });
    });

    // Annotations (SGLang Slide 19 style jump callout arrow!)
    (spec.annotations || []).forEach((ann) => {
      if (ann.x === undefined || ann.y === undefined) return;
      const tx = mapX(ann.x);
      const ty = mapY(ann.y);
      if (ann.fromX !== undefined && ann.fromY !== undefined) {
        const fx = mapX(ann.fromX);
        const fy = mapY(ann.fromY);
        bodyParts.push(
          `<line x1="${fx.toFixed(1)}" y1="${fy.toFixed(1)}" x2="${tx.toFixed(1)}" y2="${ty.toFixed(1)}" stroke="${pal.accent}" stroke-width="1.8" stroke-dasharray="5 4" marker-end="url(#chart-arr)"/>`,
        );
      }
      const labelX = Math.min(padLeft + plotW - 10, Math.max(padLeft + 10, tx));
      const anchor = tx > padLeft + plotW * 0.65 ? "end" : tx < padLeft + plotW * 0.35 ? "start" : "middle";
      const hasSub = Boolean(ann.sublabel);
      const labelY = Math.max(padTop + 20, ty - (hasSub ? 26 : 12));
      bodyParts.push(
        `<text x="${labelX.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="${anchor}" fill="${pal.strong}" font-size="22" font-weight="700" font-family="IBM Plex Sans, -apple-system, sans-serif">${esc(ann.label)}</text>`,
      );
      if (ann.sublabel) {
        bodyParts.push(
          `<text x="${labelX.toFixed(1)}" y="${(labelY + 16).toFixed(1)}" text-anchor="${anchor}" fill="${pal.accent}" font-size="11.5" font-weight="600" font-family="IBM Plex Sans, -apple-system, sans-serif">${esc(ann.sublabel)}</text>`,
        );
      }
    });

    bodyParts.push(
      `<line x1="${padLeft}" y1="${padTop}" x2="${padLeft}" y2="${padTop + plotH}" stroke="${pal.axis}" stroke-width="1.2"/>`,
      `<line x1="${padLeft}" y1="${padTop + plotH}" x2="${padLeft + plotW}" y2="${padTop + plotH}" stroke="${pal.axis}" stroke-width="1.2"/>`,
    );
  }

  // Axis labels
  if (spec.xLabel) {
    bodyParts.push(
      `<text x="${(padLeft + plotW / 2).toFixed(1)}" y="${height - 8}" text-anchor="middle" fill="${pal.text}" font-size="11" font-family="IBM Plex Sans, -apple-system, sans-serif">${esc(spec.xLabel)}</text>`,
    );
  }
  if (spec.yLabel && spec.type !== "horizontal-bar") {
    bodyParts.push(
      `<text x="15" y="${(padTop + plotH / 2).toFixed(1)}" text-anchor="middle" fill="${pal.text}" font-size="11" font-family="IBM Plex Sans, -apple-system, sans-serif" transform="rotate(-90 15 ${(padTop + plotH / 2).toFixed(1)})">${esc(spec.yLabel)}</text>`,
    );
  }

  return `<svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet" class="sl-svg-graphic"><defs><marker id="chart-arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,1 L9,5 L0,9 z" fill="${pal.accent}"/></marker></defs>${headerParts.join("")}${bodyParts.join("")}</svg>`;
}
