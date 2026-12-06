import fs from "node:fs/promises";
import path from "node:path";
import {
  SLIDE_HEIGHT,
  SLIDE_WIDTH,
  exportOverviewGridHtml,
  exportSingleSlideHtml,
} from "../renderer.js";
import type { DeckRecord, PublicationRecord, PublisherInfo } from "../schema.js";
import { defaultDownloadsDeckDir, findChromeBinary, renderHtmlToPng } from "./chrome.js";
import type { PublishOptions, SlidePublisher } from "./types.js";

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/**
 * Exports every slide as a 2x Retina PNG (1920x1080) in final complete state,
 * plus a composite overview contact sheet (`overview-grid.png`).
 */
export function createImagesPublisher(): SlidePublisher {
  return {
    id: "export-images",
    name: "PNG Slides + Overview Grid",
    kind: "local",

    async probe(): Promise<PublisherInfo> {
      const chrome = await findChromeBinary();
      if (!chrome) {
        return {
          id: "export-images",
          name: "PNG Slides + Overview Grid",
          shortLabel: "PNG + Overview",
          kind: "local",
          available: false,
          reason: "Chrome/Chromium not found (install Google Chrome or set CHROME_PATH)",
        };
      }
      return {
        id: "export-images",
        name: "PNG Slides + Overview Grid",
        shortLabel: "PNG + Overview",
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
      const outDir = options?.outputPath?.trim()
        ? path.resolve(options.outputPath.trim())
        : path.join(defaultDownloadsDeckDir(deck.id), "images");

      await fs.mkdir(outDir, { recursive: true });

      const files: string[] = [];

      // Render slides with bounded concurrency (3) for fast, stable Chrome execution
      const concurrency = 3;
      let cursor = 0;
      const runWorker = async () => {
        while (cursor < deck.slides.length) {
          const idx = cursor++;
          const outFile = path.join(outDir, `slide-${pad2(idx + 1)}.png`);
          const html = exportSingleSlideHtml(deck, idx);
          await renderHtmlToPng(html, outFile, SLIDE_WIDTH, SLIDE_HEIGHT, 2);
          files[idx] = outFile;
        }
      };
      await Promise.all(
        Array.from({ length: Math.min(concurrency, deck.slides.length) }, () => runWorker()),
      );

      // Render composite overview contact sheet
      const overview = exportOverviewGridHtml(deck);
      const overviewPath = path.join(outDir, "overview-grid.png");
      await renderHtmlToPng(overview.html, overviewPath, overview.width, overview.height, 2);
      files.push(overviewPath);

      return {
        provider: "export-images",
        label: "PNG + Overview",
        id: path.basename(outDir),
        filePath: overviewPath,
        files,
        visibility: "local",
        publishedAt: new Date().toISOString(),
        meta: { outputDir: outDir, slideCount: deck.slides.length },
      };
    },
  };
}
