import fs from "node:fs/promises";
import path from "node:path";
import type { DeckRecord, PublicationRecord, PublisherInfo } from "../schema.js";
import { defaultDownloadsDeckDir } from "./chrome.js";
import type { PublishOptions, SlidePublisher } from "./types.js";

/**
 * Built-in, zero-dependency publisher that writes a self-contained HTML presentation
 * to local disk. Defaults to ~/Downloads/aa-slides/<deck-id>/<deck-id>.html.
 */
export function createLocalHtmlPublisher(): SlidePublisher {
  return {
    id: "local-html",
    name: "Local HTML Export",
    kind: "local",

    async probe(): Promise<PublisherInfo> {
      return {
        id: "local-html",
        name: "Local HTML Export",
        shortLabel: "HTML",
        kind: "local",
        available: true,
      };
    },

    async publish(
      deck: DeckRecord,
      standaloneHtml: string,
      _existing?: PublicationRecord,
      options?: PublishOptions,
    ): Promise<PublicationRecord> {
      let targetPath: string;
      if (options?.outputPath?.trim()) {
        const raw = path.resolve(options.outputPath.trim());
        targetPath =
          raw.endsWith(".html") || raw.endsWith(".htm")
            ? raw
            : path.join(raw, `${deck.id}.html`);
      } else {
        targetPath = path.join(defaultDownloadsDeckDir(deck.id), `${deck.id}.html`);
      }

      await fs.mkdir(path.dirname(targetPath), { recursive: true });
      await fs.writeFile(targetPath, standaloneHtml, "utf-8");

      return {
        provider: "local-html",
        label: "HTML",
        id: path.basename(targetPath),
        filePath: targetPath,
        visibility: "local",
        publishedAt: new Date().toISOString(),
      };
    },
  };
}
