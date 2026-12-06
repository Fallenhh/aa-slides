import fs from "node:fs/promises";
import path from "node:path";
import PptxGenJS from "pptxgenjs";
import { resolveSlideVisualSvg } from "../renderer.js";
import type {
  DeckRecord,
  PhilosophyId,
  PublicationRecord,
  PublisherInfo,
  Slide,
} from "../schema.js";
import { defaultDownloadsDeckDir, rasterizeSvgToDataUri } from "./chrome.js";
import type { PublishOptions, SlidePublisher } from "./types.js";

interface PptxPalette {
  bg: string;
  coverBg: string;
  surface: string;
  surface2: string;
  ink: string;
  strong: string;
  coverStrong: string;
  coverMuted: string;
  muted: string;
  accent: string;
  coverAccent: string;
  rule: string;
  highlightRow: string;
  takeawayBg: string;
  takeawayInk: string;
  codeBg: string;
  posterBg: string;
  headingFont: string;
  bodyFont: string;
  monoFont: string;
  borderlessCards: boolean;
}

function getPptxPalette(philosophy: PhilosophyId): PptxPalette {
  switch (philosophy) {
    case "systems-keynote":
      return {
        bg: "08090B",
        coverBg: "060709",
        surface: "121419",
        surface2: "191C23",
        ink: "D4D7DF",
        strong: "FFFFFF",
        coverStrong: "FFFFFF",
        coverMuted: "9EA4B0",
        muted: "8A909E",
        accent: "FF5A1F",
        coverAccent: "FF6B35",
        rule: "262932",
        highlightRow: "2A1710",
        takeawayBg: "08090B",
        takeawayInk: "FF6B35",
        codeBg: "0E1014",
        posterBg: "D94510",
        headingFont: "Helvetica Neue",
        bodyFont: "Helvetica Neue",
        monoFont: "Menlo",
        borderlessCards: false,
      };
    case "apple-keynote":
      return {
        bg: "000000",
        coverBg: "000000",
        surface: "161618",
        surface2: "1E1E21",
        ink: "E5E5EA",
        strong: "F5F5F7",
        coverStrong: "F5F5F7",
        coverMuted: "A1A1A6",
        muted: "86868B",
        accent: "2997FF",
        coverAccent: "2997FF",
        rule: "2C2C2E",
        highlightRow: "0F253E",
        takeawayBg: "0F253E",
        takeawayInk: "F5F5F7",
        codeBg: "111113",
        posterBg: "1C64B8",
        headingFont: "Helvetica Neue",
        bodyFont: "Helvetica Neue",
        monoFont: "Menlo",
        borderlessCards: false,
      };
    case "swiss-pyramid":
      return {
        bg: "F8F8F6",
        coverBg: "F8F8F6",
        surface: "EFEFE9",
        surface2: "E6E5DE",
        ink: "1F2320",
        strong: "0B0D0B",
        coverStrong: "0B0D0B",
        coverMuted: "484E49",
        muted: "676D68",
        accent: "2D6A4F",
        coverAccent: "2D6A4F",
        rule: "D4D5D0",
        highlightRow: "E7F0EC",
        takeawayBg: "E7F0EC",
        takeawayInk: "0B0D0B",
        codeBg: "EEEDE7",
        posterBg: "141715",
        headingFont: "Helvetica Neue",
        bodyFont: "Helvetica Neue",
        monoFont: "Menlo",
        borderlessCards: true,
      };
    case "karpathy-whiteboard":
      return {
        bg: "FCFBF7",
        coverBg: "FCFBF7",
        surface: "FFFFFF",
        surface2: "F4F2EA",
        ink: "1F242D",
        strong: "0F131A",
        coverStrong: "0F131A",
        coverMuted: "475060",
        muted: "6B7280",
        accent: "1D4ED8",
        coverAccent: "1D4ED8",
        rule: "CBD5E1",
        highlightRow: "EFF6FF",
        takeawayBg: "FEF3C7",
        takeawayInk: "78350F",
        codeBg: "F3F4F6",
        posterBg: "1D4ED8",
        headingFont: "Helvetica Neue",
        bodyFont: "Helvetica Neue",
        monoFont: "Menlo",
        borderlessCards: false,
      };
    case "claude-editorial":
    default:
      return {
        bg: "FAF9F6",
        coverBg: "18181B",
        surface: "F2EFE9",
        surface2: "E8E4DC",
        ink: "27272A",
        strong: "121215",
        coverStrong: "FAF9F6",
        coverMuted: "A1A1AA",
        muted: "71717A",
        accent: "C25B3A",
        coverAccent: "E28162",
        rule: "E4E4E7",
        highlightRow: "F7ECE7",
        takeawayBg: "F7ECE7",
        takeawayInk: "121215",
        codeBg: "F3F1EC",
        posterBg: "18181B",
        headingFont: "Georgia",
        bodyFont: "Helvetica Neue",
        monoFont: "Menlo",
        borderlessCards: false,
      };
  }
}

function stripMarkdown(s: string): string {
  return s
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/(^|[^*])\*([^*]+)\*/g, "$1$2");
}

function parseRichText(
  raw: string,
  pal: PptxPalette,
  fontSize: number,
  color = pal.ink,
): PptxGenJS.TextProps[] {
  const runs: PptxGenJS.TextProps[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(raw)) !== null) {
    if (match.index > last) {
      runs.push({
        text: raw.slice(last, match.index),
        options: { fontFace: pal.bodyFont, fontSize, color },
      });
    }
    const tok = match[0];
    if (tok.startsWith("**")) {
      runs.push({
        text: tok.slice(2, -2),
        options: { fontFace: pal.bodyFont, fontSize, bold: true, color: pal.strong },
      });
    } else if (tok.startsWith("`")) {
      runs.push({
        text: tok.slice(1, -1),
        options: { fontFace: pal.monoFont, fontSize: Math.max(9, fontSize - 1), color: pal.strong },
      });
    }
    last = match.index + tok.length;
  }
  if (last < raw.length) {
    runs.push({
      text: raw.slice(last),
      options: { fontFace: pal.bodyFont, fontSize, color },
    });
  }
  return runs.length ? runs : [{ text: raw, options: { fontFace: pal.bodyFont, fontSize, color } }];
}

function addHeader(
  pSlide: PptxGenJS.Slide,
  slide: Slide,
  pal: PptxPalette,
  philosophy: PhilosophyId,
): number {
  let y = 0.38;
  if (slide.eyebrow) {
    pSlide.addText(slide.eyebrow.toUpperCase(), {
      x: 0.54,
      y,
      w: 7.2,
      h: 0.24,
      fontFace: pal.bodyFont,
      fontSize: 9.5,
      bold: true,
      color: pal.accent,
      charSpacing: 1.4,
      margin: 0,
    });
    y += 0.24;
  }
  if (slide.partner) {
    pSlide.addText(slide.partner.toUpperCase(), {
      x: 7.4,
      y: 0.38,
      w: 2.06,
      h: 0.28,
      align: "right",
      fontFace: pal.bodyFont,
      fontSize: 10.5,
      bold: true,
      color: pal.muted,
      margin: 0,
    });
  }
  const titleSize = philosophy === "swiss-pyramid" ? 20 : 23;
  pSlide.addText(stripMarkdown(slide.title), {
    x: 0.54,
    y,
    w: slide.partner ? 6.8 : 8.92,
    h: 0.44,
    fontFace: pal.headingFont,
    fontSize: titleSize,
    bold: philosophy !== "claude-editorial",
    color: pal.strong,
    valign: "top",
    margin: 0,
  });
  y += 0.44;
  const lead = slide.lead || slide.subtitle;
  if (lead) {
    pSlide.addText(stripMarkdown(lead), {
      x: 0.54,
      y,
      w: 8.92,
      h: 0.34,
      fontFace: pal.bodyFont,
      fontSize: 12,
      color: pal.muted,
      valign: "top",
      margin: 0,
    });
    y += 0.36;
  }
  if (philosophy === "swiss-pyramid") {
    pSlide.addShape("line", {
      x: 0.54,
      y: y + 0.04,
      w: 8.92,
      h: 0,
      line: { color: pal.strong, width: 1.2 },
    });
    y += 0.14;
  }
  return y + 0.1;
}

function addTakeaway(
  pSlide: PptxGenJS.Slide,
  slide: Slide,
  pal: PptxPalette,
  philosophy: PhilosophyId,
): void {
  const text = slide.takeaway || slide.callout;
  if (!text) return;
  if (philosophy === "systems-keynote") {
    pSlide.addText(stripMarkdown(text), {
      x: 0.54,
      y: 4.82,
      w: 8.92,
      h: 0.32,
      fontFace: pal.bodyFont,
      fontSize: 11.5,
      bold: true,
      color: pal.accent,
      margin: 0,
    });
  } else {
    pSlide.addShape("roundRect", {
      x: 0.54,
      y: 4.76,
      w: 8.92,
      h: 0.38,
      rectRadius: 0.06,
      fill: { color: pal.takeawayBg },
      line: { color: pal.rule, width: 0.6 },
    });
    pSlide.addText(stripMarkdown(text), {
      x: 0.68,
      y: 4.8,
      w: 8.64,
      h: 0.3,
      fontFace: pal.bodyFont,
      fontSize: 11,
      color: pal.takeawayInk,
      valign: "middle",
      margin: 0,
    });
  }
}

function addFooter(
  pSlide: PptxGenJS.Slide,
  deck: DeckRecord,
  slide: Slide,
  idx: number,
  pal: PptxPalette,
): void {
  const hide =
    slide.layout === "cover" ||
    slide.layout === "closing" ||
    slide.layout === "timeline" ||
    slide.layout === "bento-poster" ||
    (deck.philosophy === "apple-keynote" && slide.layout === "billboard");
  if (hide) return;

  pSlide.addShape("line", {
    x: 0.54,
    y: 5.22,
    w: 8.92,
    h: 0,
    line: { color: pal.rule, width: 0.6 },
  });
  pSlide.addText(slide.source || deck.title, {
    x: 0.54,
    y: 5.28,
    w: 7.4,
    h: 0.24,
    fontFace: pal.bodyFont,
    fontSize: 9,
    italic: Boolean(slide.source),
    color: pal.muted,
    margin: 0,
  });
  const pad = (n: number) => (n < 10 ? `0${n}` : String(n));
  pSlide.addText(`${pad(idx + 1)} / ${pad(deck.slides.length)}`, {
    x: 8.1,
    y: 5.28,
    w: 1.36,
    h: 0.24,
    align: "right",
    fontFace: pal.monoFont,
    fontSize: 9,
    color: pal.muted,
    margin: 0,
  });
}

function addBulletList(
  pSlide: PptxGenJS.Slide,
  bullets: string[],
  x: number,
  y: number,
  w: number,
  h: number,
  pal: PptxPalette,
  fontSize = 13,
): void {
  const runs: PptxGenJS.TextProps[] = [];
  bullets.forEach((b, i) => {
    const lineRuns = parseRichText(b, pal, fontSize, pal.ink);
    if (lineRuns.length > 0) {
      lineRuns[0] = {
        ...lineRuns[0],
        options: {
          ...lineRuns[0].options,
          bullet: { type: "bullet" },
          paraSpaceAfter: 6,
        },
      };
      if (i < bullets.length - 1) {
        lineRuns[lineRuns.length - 1] = {
          ...lineRuns[lineRuns.length - 1],
          options: { ...lineRuns[lineRuns.length - 1].options, breakLine: true },
        };
      }
      runs.push(...lineRuns);
    }
  });
  pSlide.addText(runs, { x, y, w, h, valign: "top", margin: 2 });
}

async function addVisualGraphic(
  pSlide: PptxGenJS.Slide,
  svgHtml: string,
  x: number,
  y: number,
  w: number,
  h: number,
  bgHex: string,
  pal: PptxPalette,
): Promise<void> {
  if (!svgHtml) return;
  const dataUri = await rasterizeSvgToDataUri(svgHtml, Math.round(w * 96), Math.round(h * 96), `#${bgHex}`);
  if (dataUri) {
    pSlide.addImage({
      data: dataUri,
      x,
      y,
      w,
      h,
      sizing: { type: "contain", w, h },
    });
  } else {
    pSlide.addShape("roundRect", {
      x,
      y,
      w,
      h,
      rectRadius: 0.08,
      fill: { color: pal.surface },
      line: { color: pal.rule, width: 0.8 },
    });
    pSlide.addText("[Vector Diagram / Chart — Install Chrome for 2× PNG embed]", {
      x: x + 0.2,
      y: y + h / 2 - 0.2,
      w: w - 0.4,
      h: 0.4,
      align: "center",
      fontFace: pal.bodyFont,
      fontSize: 11,
      color: pal.muted,
    });
  }
}

/**
 * Hybrid Native Editable PPTX Publisher (pptxgenjs):
 * - Titles, bullets, KPI cards, Bento tiles, tables, code blocks, and Speaker Notes are
 *   100% native editable PowerPoint elements.
 * - Custom inline SVGs and declarative charts are rasterized at 2x DPI via local Chrome
 *   and embedded crisply in-place.
 */
export function createPptxPublisher(): SlidePublisher {
  return {
    id: "export-pptx",
    name: "PowerPoint PPTX (Editable)",
    kind: "local",

    async probe(): Promise<PublisherInfo> {
      return {
        id: "export-pptx",
        name: "PowerPoint PPTX (Editable)",
        shortLabel: "PPTX",
        kind: "local",
        available: true,
      };
    },

    async publish(
      deck: DeckRecord,
      _standaloneHtml: string,
      _existing?: PublicationRecord,
      options?: PublishOptions,
    ): Promise<PublicationRecord> {
      let targetPath: string;
      if (options?.outputPath?.trim()) {
        const raw = path.resolve(options.outputPath.trim());
        targetPath = raw.toLowerCase().endsWith(".pptx")
          ? raw
          : path.join(raw, `${deck.id}.pptx`);
      } else {
        targetPath = path.join(defaultDownloadsDeckDir(deck.id), `${deck.id}.pptx`);
      }

      await fs.mkdir(path.dirname(targetPath), { recursive: true });

      const pptx = new PptxGenJS();
      pptx.layout = "LAYOUT_16x9";
      pptx.title = deck.title;
      pptx.author = deck.author || "aa-slides";
      pptx.subject = `Presentation (${deck.philosophy})`;

      const pal = getPptxPalette(deck.philosophy);

      for (let idx = 0; idx < deck.slides.length; idx++) {
        const slide = deck.slides[idx];
        const pSlide = pptx.addSlide();
        const isCoverOrClosing = slide.layout === "cover" || slide.layout === "closing";
        const bgHex = isCoverOrClosing ? pal.coverBg : pal.bg;
        pSlide.background = { color: bgHex };

        if (slide.notes?.trim()) {
          pSlide.addNotes(slide.notes.trim());
        }

        if (slide.layout === "cover" || slide.layout === "closing") {
          const centered = deck.philosophy === "apple-keynote";
          if (deck.philosophy === "systems-keynote") {
            // Subtle warm horizon accent bar at bottom
            pSlide.addShape("rect", {
              x: 0,
              y: 5.44,
              w: 10,
              h: 0.185,
              fill: { color: pal.accent },
            });
          }
          if (slide.eyebrow) {
            pSlide.addText(slide.eyebrow.toUpperCase(), {
              x: 0.65,
              y: 1.35,
              w: 8.7,
              h: 0.3,
              align: centered ? "center" : "left",
              fontFace: pal.bodyFont,
              fontSize: 10.5,
              bold: true,
              charSpacing: 1.6,
              color: pal.coverAccent,
            });
          }
          pSlide.addText(stripMarkdown(slide.title), {
            x: 0.65,
            y: 1.72,
            w: 8.7,
            h: 1.45,
            align: centered ? "center" : "left",
            fontFace: pal.headingFont,
            fontSize: 40,
            bold: deck.philosophy !== "claude-editorial",
            color: pal.coverStrong,
            valign: "top",
          });
          const sub = slide.subtitle || slide.lead || (slide.layout === "cover" ? deck.subtitle : slide.takeaway);
          if (sub) {
            pSlide.addText(stripMarkdown(sub), {
              x: 0.65,
              y: 3.25,
              w: 8.2,
              h: 0.9,
              align: centered ? "center" : "left",
              fontFace: pal.bodyFont,
              fontSize: 16,
              color: pal.coverMuted,
            });
          }
          const metaLine = [slide.author || deck.author, slide.date].filter(Boolean).join("  ·  ");
          if (metaLine) {
            pSlide.addText(metaLine, {
              x: 0.65,
              y: 4.78,
              w: 8.7,
              h: 0.32,
              align: centered ? "center" : "left",
              fontFace: pal.bodyFont,
              fontSize: 11,
              color: pal.coverMuted,
            });
          }
        } else if (slide.layout === "section") {
          const num = slide.sectionNumber || (idx + 1 < 10 ? `0${idx + 1}` : String(idx + 1));
          pSlide.addText(num, {
            x: 0.6,
            y: 1.9,
            w: 1.7,
            h: 1.4,
            fontFace: pal.monoFont,
            fontSize: 52,
            bold: true,
            color: pal.accent,
          });
          pSlide.addShape("line", {
            x: 2.35,
            y: 1.85,
            w: 0,
            h: 1.6,
            line: { color: pal.rule, width: 1.5 },
          });
          pSlide.addText(stripMarkdown(slide.title), {
            x: 2.7,
            y: 1.95,
            w: 6.7,
            h: 1.0,
            fontFace: pal.headingFont,
            fontSize: 32,
            bold: true,
            color: pal.strong,
          });
          if (slide.subtitle || slide.lead) {
            pSlide.addText(stripMarkdown(slide.subtitle || slide.lead || ""), {
              x: 2.7,
              y: 3.0,
              w: 6.7,
              h: 0.8,
              fontFace: pal.bodyFont,
              fontSize: 15,
              color: pal.muted,
            });
          }
        } else if (slide.layout === "billboard") {
          let y = 1.2;
          if (slide.eyebrow) {
            pSlide.addText(slide.eyebrow.toUpperCase(), {
              x: 0.8,
              y,
              w: 8.4,
              h: 0.28,
              align: "center",
              fontFace: pal.bodyFont,
              fontSize: 10.5,
              bold: true,
              color: pal.accent,
            });
            y += 0.35;
          }
          if (slide.heroMetric?.value) {
            pSlide.addText(slide.heroMetric.value, {
              x: 0.8,
              y,
              w: 8.4,
              h: 1.15,
              align: "center",
              fontFace: pal.headingFont,
              fontSize: 66,
              bold: true,
              color: pal.accent,
            });
            y += 1.15;
          }
          pSlide.addText(stripMarkdown(slide.title), {
            x: 0.8,
            y,
            w: 8.4,
            h: 1.2,
            align: "center",
            fontFace: pal.headingFont,
            fontSize: 38,
            bold: true,
            color: pal.strong,
          });
          y += 1.25;
          const sub = slide.subtitle || slide.lead || slide.quote;
          if (sub) {
            pSlide.addText(stripMarkdown(sub), {
              x: 1.2,
              y,
              w: 7.6,
              h: 0.8,
              align: "center",
              fontFace: pal.bodyFont,
              fontSize: 16,
              color: pal.muted,
            });
          }
        } else if (slide.layout === "rule-of-three") {
          const topY = addHeader(pSlide, slide, pal, deck.philosophy);
          const cols = (slide.columns || []).slice(0, 3);
          const colW = 2.75;
          const gap = 0.33;
          cols.forEach((col, ci) => {
            const x = 0.54 + ci * (colW + gap);
            pSlide.addShape("line", {
              x,
              y: topY + 0.15,
              w: colW,
              h: 0,
              line: { color: pal.rule, width: 1.2 },
            });
            pSlide.addText((col.kicker || `0${ci + 1}`).toUpperCase(), {
              x,
              y: topY + 0.3,
              w: colW,
              h: 0.25,
              fontFace: pal.monoFont,
              fontSize: 10,
              bold: true,
              color: pal.accent,
            });
            if (col.heading) {
              pSlide.addText(stripMarkdown(col.heading), {
                x,
                y: topY + 0.62,
                w: colW,
                h: 0.62,
                fontFace: pal.headingFont,
                fontSize: 20,
                bold: true,
                color: pal.strong,
              });
            }
            if (col.body) {
              pSlide.addText(stripMarkdown(col.body), {
                x,
                y: topY + 1.32,
                w: colW,
                h: 1.8,
                fontFace: pal.bodyFont,
                fontSize: 12.5,
                color: pal.muted,
              });
            }
          });
          addTakeaway(pSlide, slide, pal, deck.philosophy);
        } else if (slide.layout === "bento" || slide.layout === "modular-grid") {
          const topY = addHeader(pSlide, slide, pal, deck.philosophy);
          const tiles = (slide.tiles || []).slice(0, 6);
          const cols = tiles.length <= 2 ? 2 : tiles.length === 4 ? 2 : 3;
          const rows = Math.max(1, Math.ceil(tiles.length / cols));
          const availW = 8.92;
          const availH = (slide.takeaway || slide.callout ? 4.6 : 5.05) - topY;
          const gap = 0.16;
          const tileW = (availW - gap * (cols - 1)) / cols;
          const tileH = (availH - gap * (rows - 1)) / rows;

          tiles.forEach((t, ti) => {
            const r = Math.floor(ti / cols);
            const c = ti % cols;
            const x = 0.54 + c * (tileW + gap);
            const y = topY + r * (tileH + gap);

            if (pal.borderlessCards) {
              pSlide.addShape("line", {
                x,
                y,
                w: tileW,
                h: 0,
                line: { color: pal.rule, width: 1.2 },
              });
            } else {
              pSlide.addShape("roundRect", {
                x,
                y,
                w: tileW,
                h: tileH,
                rectRadius: deck.philosophy === "apple-keynote" ? 0.16 : 0.1,
                fill: { color: t.accent ? pal.highlightRow : pal.surface },
                line: { color: t.accent ? pal.accent : pal.rule, width: 0.75 },
              });
            }

            let ty = y + 0.14;
            if (t.badge) {
              pSlide.addText(t.badge.toUpperCase(), {
                x: x + 0.16,
                y: ty,
                w: tileW - 0.32,
                h: 0.22,
                fontFace: pal.monoFont,
                fontSize: 8.5,
                bold: true,
                color: pal.accent,
                margin: 0,
              });
              ty += 0.22;
            }
            if (t.value) {
              pSlide.addText(t.value, {
                x: x + 0.16,
                y: ty,
                w: tileW - 0.32,
                h: 0.44,
                fontFace: pal.headingFont,
                fontSize: 24,
                bold: true,
                color: pal.accent,
                margin: 0,
              });
              ty += 0.44;
            }
            pSlide.addText(stripMarkdown(t.title), {
              x: x + 0.16,
              y: ty,
              w: tileW - 0.32,
              h: 0.34,
              fontFace: pal.headingFont,
              fontSize: 13.5,
              bold: true,
              color: pal.strong,
              margin: 0,
            });
            ty += 0.34;
            const bodyText = [t.body, t.items?.join(" · ")].filter(Boolean).join("\n");
            if (bodyText) {
              pSlide.addText(stripMarkdown(bodyText), {
                x: x + 0.16,
                y: ty,
                w: tileW - 0.32,
                h: Math.max(0.3, y + tileH - ty - 0.1),
                fontFace: pal.bodyFont,
                fontSize: 10.5,
                color: pal.muted,
                valign: "top",
                margin: 0,
              });
            }
          });
          addTakeaway(pSlide, slide, pal, deck.philosophy);
        } else if (slide.layout === "bento-poster") {
          const tiles = (slide.tiles || []).slice(0, 3);
          const leftW = 5.4;
          const gap = 0.16;
          const totalH = 5.15;
          const tileH = (totalH - gap * (Math.max(1, tiles.length) - 1)) / Math.max(1, tiles.length);

          tiles.forEach((t, ti) => {
            const y = 0.24 + ti * (tileH + gap);
            pSlide.addShape("roundRect", {
              x: 0.24,
              y,
              w: leftW,
              h: tileH,
              rectRadius: 0.12,
              fill: { color: pal.surface },
              line: { color: pal.rule, width: 0.75 },
            });
            pSlide.addText(stripMarkdown(t.title), {
              x: 0.44,
              y: y + 0.16,
              w: leftW - 0.4,
              h: 0.32,
              fontFace: pal.headingFont,
              fontSize: 14,
              bold: true,
              color: pal.strong,
            });
            const detail = [t.body, t.items?.join("  ·  ")].filter(Boolean).join("\n\n");
            if (detail) {
              pSlide.addText(stripMarkdown(detail), {
                x: 0.44,
                y: y + 0.52,
                w: leftW - 0.4,
                h: tileH - 0.66,
                fontFace: pal.bodyFont,
                fontSize: 11,
                color: pal.ink,
                valign: "top",
              });
            }
          });

          // Right Hero Poster Card
          const poster = slide.poster || { title: slide.title, kicker: slide.eyebrow, subtitle: slide.subtitle };
          pSlide.addShape("roundRect", {
            x: 5.84,
            y: 0.24,
            w: 3.92,
            h: 5.15,
            rectRadius: 0.14,
            fill: { color: pal.posterBg },
          });
          if (poster.kicker) {
            pSlide.addText(stripMarkdown(poster.kicker), {
              x: 6.14,
              y: 0.56,
              w: 3.3,
              h: 0.65,
              fontFace: pal.bodyFont,
              fontSize: 14,
              bold: true,
              color: "FFFFFF",
            });
          }
          pSlide.addText(stripMarkdown(poster.title), {
            x: 6.14,
            y: 1.9,
            w: 3.3,
            h: 1.6,
            fontFace: pal.headingFont,
            fontSize: 36,
            bold: true,
            color: "FFFFFF",
          });
          if (poster.badge) {
            pSlide.addText(poster.badge, {
              x: 6.14,
              y: 4.82,
              w: 3.3,
              h: 0.32,
              fontFace: pal.monoFont,
              fontSize: 11,
              bold: true,
              color: "FFFFFF",
            });
          }
        } else if (slide.layout === "blueprint") {
          const topY = addHeader(pSlide, slide, pal, deck.philosophy);
          const hm = slide.heroMetric || slide.metrics?.[0];
          const svg = resolveSlideVisualSvg(slide, deck.philosophy, 640, 310);
          const stageW = hm ? 6.45 : 8.92;
          const stageH = (slide.takeaway || slide.callout ? 4.66 : 5.05) - topY;
          if (svg) {
            await addVisualGraphic(pSlide, svg, 0.54, topY, stageW, stageH, bgHex, pal);
          } else if (slide.bullets?.length) {
            addBulletList(pSlide, slide.bullets, 0.54, topY, stageW, stageH, pal, 13);
          }
          if (hm) {
            pSlide.addShape("line", {
              x: 7.22,
              y: topY + 0.15,
              w: 0,
              h: stageH - 0.3,
              line: { color: pal.rule, width: 0.8 },
            });
            pSlide.addText(hm.value, {
              x: 7.42,
              y: topY + stageH * 0.22,
              w: 2.08,
              h: 0.72,
              fontFace: pal.headingFont,
              fontSize: 34,
              bold: true,
              color: pal.accent,
            });
            pSlide.addText(stripMarkdown(hm.label), {
              x: 7.42,
              y: topY + stageH * 0.22 + 0.74,
              w: 2.08,
              h: 0.45,
              fontFace: pal.bodyFont,
              fontSize: 12.5,
              bold: true,
              color: pal.strong,
            });
            if (hm.detail) {
              pSlide.addText(stripMarkdown(hm.detail), {
                x: 7.42,
                y: topY + stageH * 0.22 + 1.24,
                w: 2.08,
                h: 1.0,
                fontFace: pal.bodyFont,
                fontSize: 10.5,
                color: pal.muted,
              });
            }
          }
          addTakeaway(pSlide, slide, pal, deck.philosophy);
        } else if (slide.layout === "timeline") {
          const bookend = slide.bookend;
          const hasLeft = bookend?.side === "left";
          const hasRight = bookend?.side === "right";
          if (bookend) {
            const bx = hasLeft ? 0 : 7.45;
            pSlide.addShape("rect", {
              x: bx,
              y: 0,
              w: 2.55,
              h: 5.625,
              fill: { color: pal.accent },
            });
            pSlide.addText(stripMarkdown(bookend.heading), {
              x: bx + 0.28,
              y: 0.45,
              w: 2.0,
              h: 1.4,
              fontFace: pal.headingFont,
              fontSize: 22,
              bold: true,
              color: "FFFFFF",
            });
            if (bookend.body) {
              pSlide.addText(stripMarkdown(bookend.body), {
                x: bx + 0.28,
                y: 3.6,
                w: 2.0,
                h: 1.6,
                fontFace: pal.bodyFont,
                fontSize: 11.5,
                color: "FFFFFF",
                valign: "bottom",
              });
            }
          }
          const axisX = hasLeft ? 2.85 : 0.45;
          const axisW = bookend ? 6.8 : 9.1;
          const axisY = 2.85;
          pSlide.addShape("line", {
            x: axisX,
            y: axisY,
            w: axisW,
            h: 0,
            line: { color: pal.accent, width: 1.8 },
          });
          const milestones = (slide.milestones || []).slice(0, 6);
          const stepW = axisW / Math.max(1, milestones.length);
          milestones.forEach((m, mi) => {
            const mx = axisX + mi * stepW + 0.1;
            const isTop = mi % 2 === 0;
            pSlide.addShape("ellipse", {
              x: mx - 0.05,
              y: axisY - 0.05,
              w: 0.1,
              h: 0.1,
              fill: { color: pal.accent },
            });
            pSlide.addText(m.date.toUpperCase(), {
              x: mx,
              y: isTop ? 1.15 : 3.1,
              w: stepW - 0.12,
              h: 0.24,
              fontFace: pal.monoFont,
              fontSize: 8.5,
              bold: true,
              color: pal.accent,
            });
            pSlide.addText(stripMarkdown(m.title), {
              x: mx,
              y: isTop ? 1.4 : 3.35,
              w: stepW - 0.12,
              h: 0.46,
              fontFace: pal.bodyFont,
              fontSize: 11.5,
              bold: true,
              color: pal.strong,
            });
            if (m.detail) {
              pSlide.addText(stripMarkdown(m.detail), {
                x: mx,
                y: isTop ? 1.88 : 3.84,
                w: stepW - 0.12,
                h: 0.75,
                fontFace: pal.bodyFont,
                fontSize: 9.5,
                color: pal.muted,
              });
            }
          });
        } else if (slide.layout === "diagram") {
          const topY = addHeader(pSlide, slide, pal, deck.philosophy);
          const hasSide = Boolean(slide.bullets?.length || slide.metrics?.length);
          const svg = resolveSlideVisualSvg(slide, deck.philosophy, hasSide ? 560 : 840, 320);
          const stageH = (slide.takeaway || slide.callout ? 4.66 : 5.05) - topY;
          await addVisualGraphic(pSlide, svg, 0.54, topY, hasSide ? 5.85 : 8.92, stageH, bgHex, pal);
          if (hasSide) {
            let sy = topY;
            for (const m of (slide.metrics || []).slice(0, 3)) {
              pSlide.addText(m.value, {
                x: 6.65,
                y: sy,
                w: 2.8,
                h: 0.42,
                fontFace: pal.headingFont,
                fontSize: 24,
                bold: true,
                color: pal.accent,
              });
              pSlide.addText(stripMarkdown(m.label), {
                x: 6.65,
                y: sy + 0.42,
                w: 2.8,
                h: 0.34,
                fontFace: pal.bodyFont,
                fontSize: 11,
                color: pal.strong,
              });
              sy += 0.92;
            }
            if (slide.bullets?.length) {
              addBulletList(pSlide, slide.bullets, 6.65, sy, 2.8, Math.max(1.0, 4.6 - sy), pal, 11.5);
            }
          }
          addTakeaway(pSlide, slide, pal, deck.philosophy);
        } else if (slide.layout === "two-column") {
          const topY = addHeader(pSlide, slide, pal, deck.philosophy);
          const cols = (slide.columns || []).slice(0, 2);
          const colW = 4.3;
          const colH = (slide.takeaway || slide.callout ? 4.62 : 5.02) - topY;
          cols.forEach((col, ci) => {
            const x = 0.54 + ci * (colW + 0.32);
            if (!pal.borderlessCards && deck.philosophy !== "systems-keynote") {
              pSlide.addShape("roundRect", {
                x,
                y: topY,
                w: colW,
                h: colH,
                rectRadius: 0.1,
                fill: { color: pal.surface },
                line: { color: pal.rule, width: 0.7 },
              });
            } else if (ci === 1 && pal.borderlessCards) {
              pSlide.addShape("line", {
                x: x - 0.16,
                y: topY,
                w: 0,
                h: colH,
                line: { color: pal.rule, width: 0.8 },
              });
            }
            let cy = topY + 0.16;
            if (col.heading) {
              pSlide.addText(stripMarkdown(col.heading), {
                x: x + 0.18,
                y: cy,
                w: colW - 0.36,
                h: 0.36,
                fontFace: pal.bodyFont,
                fontSize: 14,
                bold: true,
                color: pal.strong,
              });
              cy += 0.42;
            }
            if (col.body) {
              pSlide.addText(stripMarkdown(col.body), {
                x: x + 0.18,
                y: cy,
                w: colW - 0.36,
                h: 0.72,
                fontFace: pal.bodyFont,
                fontSize: 12,
                color: pal.muted,
              });
              cy += 0.76;
            }
            if (col.sections?.length) {
              for (const sec of col.sections) {
                pSlide.addText(sec.label.toUpperCase(), {
                  x: x + 0.18,
                  y: cy,
                  w: colW - 0.36,
                  h: 0.22,
                  fontFace: pal.monoFont,
                  fontSize: 8.5,
                  bold: true,
                  color: pal.accent,
                });
                pSlide.addText(stripMarkdown(sec.text), {
                  x: x + 0.18,
                  y: cy + 0.22,
                  w: colW - 0.36,
                  h: 0.56,
                  fontFace: pal.bodyFont,
                  fontSize: 11,
                  color: pal.ink,
                });
                cy += 0.86;
              }
            }
            if (col.bullets?.length) {
              addBulletList(pSlide, col.bullets, x + 0.18, cy, colW - 0.36, Math.max(0.8, topY + colH - cy - 0.1), pal, 12);
            }
          });
          if (cols.length === 1) {
            const svg = resolveSlideVisualSvg(slide, deck.philosophy, 420, 300);
            if (svg) await addVisualGraphic(pSlide, svg, 5.16, topY, colW, colH, bgHex, pal);
          }
          addTakeaway(pSlide, slide, pal, deck.philosophy);
        } else if (slide.layout === "metrics") {
          const topY = addHeader(pSlide, slide, pal, deck.philosophy);
          const metrics = (slide.metrics || []).slice(0, 4);
          const svg = resolveSlideVisualSvg(slide, deck.philosophy, 460, 310);
          const availH = (slide.takeaway || slide.callout ? 4.62 : 5.02) - topY;
          if (svg) {
            await addVisualGraphic(pSlide, svg, 0.54, topY, 4.75, availH, bgHex, pal);
            metrics.forEach((m, mi) => {
              const r = Math.floor(mi / 2);
              const c = mi % 2;
              const x = 5.55 + c * 2.02;
              const y = topY + 0.2 + r * 1.6;
              if (m.index) {
                pSlide.addText(m.index, { x, y, w: 1.9, h: 0.22, fontFace: pal.bodyFont, fontSize: 9.5, bold: true, color: pal.muted });
              }
              pSlide.addText(m.value, { x, y: y + 0.24, w: 1.9, h: 0.58, fontFace: pal.headingFont, fontSize: 30, bold: true, color: pal.accent });
              pSlide.addText(stripMarkdown(m.label), { x, y: y + 0.84, w: 1.9, h: 0.45, fontFace: pal.bodyFont, fontSize: 11, color: pal.strong });
            });
          } else {
            const count = Math.max(1, metrics.length);
            const gap = 0.2;
            const cardW = (8.92 - gap * (count - 1)) / count;
            metrics.forEach((m, mi) => {
              const x = 0.54 + mi * (cardW + gap);
              if (!pal.borderlessCards) {
                pSlide.addShape("roundRect", {
                  x,
                  y: topY,
                  w: cardW,
                  h: 2.15,
                  rectRadius: 0.1,
                  fill: { color: pal.surface },
                  line: { color: pal.rule, width: 0.7 },
                });
              }
              pSlide.addText(m.value, { x: x + 0.16, y: topY + 0.2, w: cardW - 0.32, h: 0.65, fontFace: pal.headingFont, fontSize: 34, bold: true, color: pal.accent });
              pSlide.addText(stripMarkdown(m.label), { x: x + 0.16, y: topY + 0.9, w: cardW - 0.32, h: 0.36, fontFace: pal.bodyFont, fontSize: 12.5, bold: true, color: pal.strong });
              if (m.detail) {
                pSlide.addText(stripMarkdown(m.detail), { x: x + 0.16, y: topY + 1.3, w: cardW - 0.32, h: 0.7, fontFace: pal.bodyFont, fontSize: 10.5, color: pal.muted });
              }
            });
            if (slide.bullets?.length) {
              addBulletList(pSlide, slide.bullets, 0.54, topY + 2.35, 8.92, 1.3, pal, 12);
            }
          }
          addTakeaway(pSlide, slide, pal, deck.philosophy);
        } else if (slide.layout === "code") {
          const topY = addHeader(pSlide, slide, pal, deck.philosophy);
          const hasSide = Boolean(slide.codeCaption || slide.bullets?.length);
          const boxW = hasSide ? 5.65 : 8.92;
          const boxH = (slide.takeaway || slide.callout ? 4.62 : 5.02) - topY;
          pSlide.addShape("roundRect", {
            x: 0.54,
            y: topY,
            w: boxW,
            h: boxH,
            rectRadius: 0.1,
            fill: { color: pal.codeBg },
            line: { color: pal.rule, width: 0.75 },
          });
          pSlide.addText(slide.code || "", {
            x: 0.72,
            y: topY + 0.18,
            w: boxW - 0.36,
            h: boxH - 0.36,
            fontFace: pal.monoFont,
            fontSize: 10.5,
            color: pal.strong,
            valign: "top",
          });
          if (hasSide) {
            let ay = topY + 0.08;
            if (slide.codeCaption) {
              pSlide.addText(stripMarkdown(slide.codeCaption), {
                x: 6.45,
                y: ay,
                w: 3.0,
                h: 1.0,
                fontFace: pal.bodyFont,
                fontSize: 12,
                color: pal.muted,
              });
              ay += 1.08;
            }
            if (slide.bullets?.length) {
              addBulletList(pSlide, slide.bullets, 6.45, ay, 3.0, Math.max(1.2, boxH - 1.1), pal, 12);
            }
          }
          addTakeaway(pSlide, slide, pal, deck.philosophy);
        } else if (slide.layout === "table" && slide.table) {
          const topY = addHeader(pSlide, slide, pal, deck.philosophy);
          const rows: PptxGenJS.TableRow[] = [
            slide.table.headers.map((h) => ({
              text: stripMarkdown(h),
              options: {
                bold: true,
                fontFace: pal.bodyFont,
                fontSize: 11.5,
                color: pal.strong,
                fill: { color: pal.surface },
                border: [
                  { pt: 1.4, color: pal.strong },
                  { pt: 0, color: pal.bg },
                  { pt: 1.0, color: pal.strong },
                  { pt: 0, color: pal.bg },
                ] as [PptxGenJS.BorderProps, PptxGenJS.BorderProps, PptxGenJS.BorderProps, PptxGenJS.BorderProps],
              },
            })),
            ...slide.table.rows.map((r, rIdx) => {
              const isHl = slide.table?.highlightRow === rIdx;
              const isLast = rIdx === (slide.table?.rows.length || 1) - 1;
              return r.map((cell) => ({
                text: stripMarkdown(cell),
                options: {
                  bold: isHl,
                  fontFace: pal.bodyFont,
                  fontSize: 11,
                  color: isHl ? pal.strong : pal.ink,
                  fill: { color: isHl ? pal.highlightRow : pal.bg },
                  border: [
                    { pt: 0, color: pal.bg },
                    { pt: 0, color: pal.bg },
                    { pt: isLast ? 1.4 : 0.5, color: isLast ? pal.strong : pal.rule },
                    { pt: 0, color: pal.bg },
                  ] as [PptxGenJS.BorderProps, PptxGenJS.BorderProps, PptxGenJS.BorderProps, PptxGenJS.BorderProps],
                },
              }));
            }),
          ];
          pSlide.addTable(rows, {
            x: 0.54,
            y: topY,
            w: 8.92,
            margin: [6, 8, 6, 8],
          });
          addTakeaway(pSlide, slide, pal, deck.philosophy);
        } else if (slide.layout === "quote") {
          pSlide.addShape("rect", {
            x: 0.9,
            y: 1.55,
            w: 0.06,
            h: 2.0,
            fill: { color: pal.accent },
          });
          pSlide.addText(`“${stripMarkdown(slide.quote || slide.title)}”`, {
            x: 1.18,
            y: 1.5,
            w: 7.9,
            h: 2.1,
            fontFace: "Georgia",
            fontSize: 25,
            color: pal.strong,
            valign: "middle",
          });
          if (slide.attribution) {
            pSlide.addText(`— ${slide.attribution}`, {
              x: 1.18,
              y: 3.75,
              w: 7.9,
              h: 0.4,
              fontFace: pal.bodyFont,
              fontSize: 13.5,
              color: pal.muted,
            });
          }
        } else {
          // Default bullets
          const topY = addHeader(pSlide, slide, pal, deck.philosophy);
          if (slide.bullets?.length) {
            addBulletList(
              pSlide,
              slide.bullets,
              0.54,
              topY + 0.1,
              8.92,
              (slide.takeaway || slide.callout ? 4.5 : 4.95) - topY,
              pal,
              15,
            );
          }
          addTakeaway(pSlide, slide, pal, deck.philosophy);
        }

        addFooter(pSlide, deck, slide, idx, pal);
      }

      await pptx.writeFile({ fileName: targetPath });

      return {
        provider: "export-pptx",
        label: "PPTX",
        id: path.basename(targetPath),
        filePath: targetPath,
        visibility: "local",
        publishedAt: new Date().toISOString(),
      };
    },
  };
}
