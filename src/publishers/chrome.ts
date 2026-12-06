import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter((x): x is string => Boolean(x && x.trim()));

export async function findChromeBinary(): Promise<string | null> {
  if (process.env.AA_SLIDES_DISABLE_CHROME === "1") return null;

  for (const bin of CHROME_CANDIDATES) {
    try {
      await fs.access(bin, fs.constants.X_OK);
      return bin;
    } catch {
      // try next
    }
  }

  for (const name of ["google-chrome", "chromium", "chromium-browser"]) {
    try {
      const { stdout } = await execFileAsync("which", [name], { timeout: 3_000 });
      const found = stdout.trim();
      if (found) return found;
    } catch {
      // ignore
    }
  }
  return null;
}

async function withTempWorkDir<T>(prefix: string, fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  try {
    return await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

function fileUrl(p: string): string {
  return `file://${encodeURI(path.resolve(p))}`;
}

export async function renderHtmlToPdf(html: string, outputPdfPath: string): Promise<void> {
  const chrome = await findChromeBinary();
  if (!chrome) {
    throw new Error(
      "No Chromium/Chrome browser found. Install Google Chrome or set CHROME_PATH to enable PDF export.",
    );
  }

  await fs.mkdir(path.dirname(path.resolve(outputPdfPath)), { recursive: true });

  await withTempWorkDir("slides-pdf-", async (tmpDir) => {
    const htmlPath = path.join(tmpDir, "print.html");
    const profileDir = path.join(tmpDir, "profile");
    await fs.writeFile(htmlPath, html, "utf-8");

    await execFileAsync(
      chrome,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-sandbox",
        "--disable-dev-shm-usage",
        "--disable-extensions",
        "--no-first-run",
        `--user-data-dir=${profileDir}`,
        "--no-pdf-header-footer",
        `--print-to-pdf=${path.resolve(outputPdfPath)}`,
        fileUrl(htmlPath),
      ],
      { timeout: 60_000, maxBuffer: 8 * 1024 * 1024 },
    );
  });
}

export async function renderHtmlToPng(
  html: string,
  outputPngPath: string,
  width: number,
  height: number,
  scaleFactor = 2,
): Promise<void> {
  const chrome = await findChromeBinary();
  if (!chrome) {
    throw new Error(
      "No Chromium/Chrome browser found. Install Google Chrome or set CHROME_PATH to enable PNG export.",
    );
  }

  await fs.mkdir(path.dirname(path.resolve(outputPngPath)), { recursive: true });

  await withTempWorkDir("slides-png-", async (tmpDir) => {
    const htmlPath = path.join(tmpDir, "slide.html");
    const profileDir = path.join(tmpDir, "profile");
    await fs.writeFile(htmlPath, html, "utf-8");

    await execFileAsync(
      chrome,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-sandbox",
        "--disable-dev-shm-usage",
        "--disable-extensions",
        "--no-first-run",
        "--hide-scrollbars",
        `--user-data-dir=${profileDir}`,
        `--force-device-scale-factor=${scaleFactor}`,
        `--window-size=${Math.round(width)},${Math.round(height)}`,
        `--screenshot=${path.resolve(outputPngPath)}`,
        fileUrl(htmlPath),
      ],
      { timeout: 45_000, maxBuffer: 8 * 1024 * 1024 },
    );
  });
}

/**
 * Rasterizes an inline SVG graphic to a high-DPI PNG data URI for embedding in PPTX slides.
 * Returns null gracefully if no Chromium browser is available.
 */
export async function rasterizeSvgToDataUri(
  svgHtml: string,
  widthPx: number,
  heightPx: number,
  bgColor = "transparent",
): Promise<string | null> {
  const chrome = await findChromeBinary();
  if (!chrome) return null;

  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0;
    width: ${Math.round(widthPx)}px;
    height: ${Math.round(heightPx)}px;
    overflow: hidden;
    background: ${bgColor};
    display: flex;
    align-items: center;
    justify-content: center;
    font-family: "IBM Plex Sans", -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
  }
  svg { width: 100%; height: 100%; display: block; }
</style>
</head>
<body>${svgHtml}</body>
</html>`;

  return withTempWorkDir("slides-svg-", async (tmpDir) => {
    const pngPath = path.join(tmpDir, "graphic.png");
    await renderHtmlToPng(html, pngPath, widthPx, heightPx, 2);
    const buf = await fs.readFile(pngPath);
    return `image/png;base64,${buf.toString("base64")}`;
  });
}

export function defaultDownloadsDeckDir(deckId: string): string {
  const customBase = process.env.AA_SLIDES_EXPORT_DIR?.trim();
  const base = customBase || path.join(os.homedir(), "Downloads", "aa-slides");
  return path.join(base, deckId);
}
