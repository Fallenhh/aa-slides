import path from "node:path";
import { exportPrintHtml } from "../renderer.js";
import type { DeckRecord, PublicationRecord, PublisherInfo } from "../schema.js";
import { defaultDownloadsDeckDir, findChromeBinary, renderHtmlToPdf } from "./chrome.js";
import type { PublishOptions, SlidePublisher } from "./types.js";

/**
 * Exports a crisp 16:9 vector PDF (exact 960x540 pages, final complete state)
 * using the user's locally installed Chromium/Chrome browser.
 */
export function createPdfPublisher(): SlidePublisher {
  return {
    id: "export-pdf",
    name: "PDF Export (16:9)",
    kind: "local",

    async probe(): Promise<PublisherInfo> {
      const chrome = await findChromeBinary();
      if (!chrome) {
        return {
          id: "export-pdf",
          name: "PDF Export (16:9)",
          shortLabel: "PDF",
          kind: "local",
          available: false,
          reason: "Chrome/Chromium not found (install Google Chrome or set CHROME_PATH)",
        };
      }
      return {
        id: "export-pdf",
        name: "PDF Export (16:9)",
        shortLabel: "PDF",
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
        targetPath = raw.toLowerCase().endsWith(".pdf")
          ? raw
          : path.join(raw, `${deck.id}.pdf`);
      } else {
        targetPath = path.join(defaultDownloadsDeckDir(deck.id), `${deck.id}.pdf`);
      }

      const printHtml = exportPrintHtml(deck);
      await renderHtmlToPdf(printHtml, targetPath);

      return {
        provider: "export-pdf",
        label: "PDF",
        id: path.basename(targetPath),
        filePath: targetPath,
        visibility: "local",
        publishedAt: new Date().toISOString(),
      };
    },
  };
}
