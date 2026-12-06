import fs from "node:fs/promises";
import path from "node:path";

export interface ImportedDeckResult {
  rawDeck: Record<string, unknown>;
  sourceUrl?: string;
  linkedHost?: string;
  linkedSlug?: string;
}

/**
 * Extracts embedded deck JSON from an exported standalone HTML presentation.
 * Supports both canonical `slides-deck-data` and legacy `aa-deck-data` script IDs.
 */
export function extractDeckJsonFromHtml(html: string): Record<string, unknown> | null {
  const match = html.match(
    /<script[^>]+id=["'](?:slides-deck-data|aa-deck-data)["'][^>]*>([\s\S]*?)<\/script>/i,
  );
  if (!match || !match[1]) return null;
  const raw = match[1].trim().replace(/<\\\//g, "</");
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }
  return parsed as Record<string, unknown>;
}

/**
 * Finds a sandboxed iframe URL on wrapper pages (e.g. `https://<host>/<slug>` wrapping `/sandbox/<id>/index.html`).
 */
export function extractSandboxIframeUrl(html: string, baseUrl: string): string | null {
  const iframeMatches = html.matchAll(/<iframe\b([^>]*)>/gi);
  let fallbackSrc: string | null = null;
  for (const m of iframeMatches) {
    const attrs = m[1] || "";
    const srcMatch = attrs.match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    const src = (srcMatch?.[1] || srcMatch?.[2] || "").trim();
    if (!src) continue;
    const isSandboxFrame =
      /\bid\s*=\s*["']sandbox-frame["']/i.test(attrs) || /\/sandbox\//i.test(src);
    try {
      const resolved = new URL(src, baseUrl);
      if (resolved.protocol !== "http:" && resolved.protocol !== "https:") continue;
      if (isSandboxFrame) return resolved.toString();
      if (!fallbackSrc) fallbackSrc = resolved.toString();
    } catch {
      // ignore invalid URLs
    }
  }
  return fallbackSrc;
}

async function fetchText(url: string): Promise<{ text: string; contentType: string; finalUrl: string }> {
  const res = await fetch(url, {
    headers: {
      "User-Agent": "aa-slides/0.5",
      Accept: "text/html,application/json;q=0.9,*/*;q=0.8",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  const text = await res.text();
  return {
    text,
    contentType: (res.headers.get("content-type") || "").toLowerCase(),
    finalUrl: res.url || url,
  };
}

function parseRootSlug(rawUrl: string): { host: string; slug?: string } | null {
  try {
    const u = new URL(rawUrl);
    const segs = u.pathname.split("/").filter(Boolean);
    if (segs.length === 1 && /^[A-Za-z0-9_-]{2,64}$/.test(segs[0])) {
      return { host: u.host, slug: segs[0] };
    }
    if (segs.length >= 2 && (segs[0] === "sandbox" || segs[0] === "raw")) {
      return { host: u.host, slug: segs[1] };
    }
    return { host: u.host };
  } catch {
    return null;
  }
}

/**
 * Imports a slide deck from:
 * - A local standalone `.html` file exported by `aa-slides`
 * - A local `.json` DeckRecord file
 * - A remote `http(s)://` URL (including wrapper pages embedding a `/sandbox/` iframe)
 */
export async function importDeckFromSource(source: string): Promise<ImportedDeckResult> {
  const trimmed = source.trim();
  if (!trimmed) {
    throw new Error("Empty import source.");
  }

  if (/^https?:\/\//i.test(trimmed)) {
    const first = await fetchText(trimmed);
    const meta = parseRootSlug(trimmed);

    if (first.contentType.includes("application/json") || first.text.trimStart().startsWith("{")) {
      const parsed = JSON.parse(first.text) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return {
          rawDeck: parsed as Record<string, unknown>,
          sourceUrl: trimmed,
          linkedHost: meta?.host,
          linkedSlug: meta?.slug,
        };
      }
    }

    const direct = extractDeckJsonFromHtml(first.text);
    if (direct) {
      return {
        rawDeck: direct,
        sourceUrl: trimmed,
        linkedHost: meta?.host,
        linkedSlug: meta?.slug,
      };
    }

    const iframeUrl = extractSandboxIframeUrl(first.text, first.finalUrl);
    if (iframeUrl) {
      const inner = await fetchText(iframeUrl);
      const nested = extractDeckJsonFromHtml(inner.text);
      if (nested) {
        return {
          rawDeck: nested,
          sourceUrl: trimmed,
          linkedHost: meta?.host,
          linkedSlug: meta?.slug,
        };
      }
    }

    throw new Error(
      `No embedded slide deck JSON (slides-deck-data / aa-deck-data) found at ${trimmed}.`,
    );
  }

  const resolved = path.resolve(trimmed);
  const content = await fs.readFile(resolved, "utf-8");
  if (resolved.toLowerCase().endsWith(".json") || content.trimStart().startsWith("{")) {
    const parsed = JSON.parse(content) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error(`Invalid JSON deck file: ${resolved}`);
    }
    return { rawDeck: parsed as Record<string, unknown> };
  }

  const extracted = extractDeckJsonFromHtml(content);
  if (!extracted) {
    throw new Error(
      `No embedded slide deck JSON (slides-deck-data / aa-deck-data) found in ${resolved}.`,
    );
  }
  return { rawDeck: extracted };
}
