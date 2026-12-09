#!/usr/bin/env node
/**
 * End-to-end smoke test for aa-slides MCP App plugin / server.
 * Spawns bin/aa-slides-server over stdio against a temporary data directory,
 * verifies tool discovery, UI resource bundling, create_deck, patch_slide,
 * and local-html export, then cleans up completely.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SERVER_BIN = path.join(ROOT, "bin", "aa-slides-server");

function checkNodeVersion() {
  const major = Number.parseInt(process.versions.node.split(".")[0] || "0", 10);
  assert.ok(major >= 20, `Node.js 20+ required (found ${process.versions.node})`);
  console.log(`PASS [env]: Node.js v${process.versions.node}`);
}

function detectOptionalTools() {
  // Check Chrome/Chromium for PDF/PNG export
  const chromeCandidates = [
    process.env.CHROME_PATH,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);
  let chromeFound = chromeCandidates.find((p) => fs.existsSync(p)) || null;
  if (!chromeFound) {
    for (const cmd of ["google-chrome", "chromium", "chromium-browser"]) {
      try {
        chromeFound = execFileSync("which", [cmd], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
        if (chromeFound) break;
      } catch {
        // not found
      }
    }
  }
  console.log(
    chromeFound
      ? `INFO [opt]: Chrome/Chromium detected (${chromeFound}) — PDF & PNG exports ready`
      : "INFO [opt]: Chrome/Chromium not detected — HTML & PPTX exports ready (install Chrome/Chromium for PDF & PNG)",
  );

  // Check optional Agent Artifacts (`aa`) CLI without printing any credentials
  let aaBin = null;
  for (const candidate of [
    path.join(os.homedir(), ".local", "bin", "aa"),
    "/opt/homebrew/bin/aa",
    "/usr/local/bin/aa",
  ]) {
    if (fs.existsSync(candidate)) {
      aaBin = candidate;
      break;
    }
  }
  if (!aaBin) {
    try {
      aaBin = execFileSync("which", ["aa"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    } catch {
      aaBin = null;
    }
  }
  if (aaBin) {
    try {
      execFileSync(aaBin, ["whoami"], { stdio: ["ignore", "ignore", "ignore"], timeout: 6000 });
      console.log(`INFO [opt]: Agent Artifacts CLI detected & authenticated (${aaBin}) — one-click web Upload/Publish ready`);
    } catch {
      console.log(`INFO [opt]: Agent Artifacts CLI found (${aaBin}) but not authenticated yet (run \`aa whoami\` or configure via agent-artifacts)`);
    }
  } else {
    console.log("INFO [opt]: Agent Artifacts (`aa`) CLI not installed — local HTML/PDF/PNG/PPTX exports work; install https://github.com/Fallenhh/agent-artifacts for 1-click web hosting");
  }
}

async function runMcpSmoke() {
  assert.ok(fs.existsSync(path.join(ROOT, "dist", "server.mjs")), "dist/server.mjs missing — run `npm run build` first");
  assert.ok(fs.existsSync(path.join(ROOT, "dist", "viewer.html")), "dist/viewer.html missing — run `npm run build` first");

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "aa-slides-smoke-"));
  const proc = spawn("bash", [SERVER_BIN, `--data-dir=${tmpDir}`], {
    stdio: ["pipe", "pipe", "pipe"],
  });

  let stderr = "";
  proc.stderr.on("data", (d) => {
    stderr += d.toString();
  });

  const pending = new Map();
  let buf = "";
  let nextId = 1;

  proc.stdout.on("data", (chunk) => {
    buf += chunk.toString();
    const lines = buf.split("\n");
    buf = lines.pop() || "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const msg = JSON.parse(trimmed);
        if (msg.id != null && pending.has(msg.id)) {
          const { resolve, reject } = pending.get(msg.id);
          pending.delete(msg.id);
          if (msg.error) reject(new Error(JSON.stringify(msg.error)));
          else resolve(msg.result);
        }
      } catch {
        // ignore non-JSON stdout noise
      }
    }
  });

  const call = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timeout waiting for ${method} (stderr: ${stderr.slice(0, 300)})`));
      }, 15000);
      pending.set(id, {
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      proc.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });

  try {
    await call("initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "aa-slides-smoke", version: "1.0.0" },
    });
    proc.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);

    const tools = await call("tools/list");
    const toolNames = (tools.tools || []).map((t) => t.name);
    for (const required of ["create_deck", "patch_slide", "import_deck", "open_slides", "publish_deck", "list_decks"]) {
      assert.ok(toolNames.includes(required), `Missing expected MCP tool: ${required}`);
    }
    console.log(`PASS [mcp]: tools/list (${toolNames.length} tools registered)`);

    const uiRes = await call("resources/read", { uri: "ui://aa-slides/viewer.html" });
    const viewerHtml = uiRes.contents?.[0]?.text || "";
    assert.ok(viewerHtml.includes("aa-slides") && viewerHtml.length > 50000, "viewer.html resource invalid or truncated");
    console.log(`PASS [ui]: ui://aa-slides/viewer.html (${(viewerHtml.length / 1024).toFixed(1)} KB)`);

    const created = await call("tools/call", {
      name: "create_deck",
      arguments: {
        title: "Smoke Test Deck",
        philosophy: "claude-editorial",
        slides: [
          {
            layout: "cover",
            eyebrow: "VERIFICATION",
            title: "Smoke Test Deck",
            subtitle: "Automated end-to-end check for aa-slides",
          },
          {
            layout: "metrics",
            title: "Everything Renders Cleanly",
            metrics: [
              { value: "5", label: "Locked Philosophies" },
              { value: "16:9", label: "Fixed Logical Canvas" },
            ],
          },
        ],
      },
    });
    assert.ok(!created.isError, `create_deck failed: ${JSON.stringify(created)}`);
    const deckId = created.structuredContent?.deck?.id;
    assert.ok(deckId, "create_deck did not return deck.id");
    console.log(`PASS [deck]: create_deck (${deckId}, 2 slides)`);

    const patched = await call("tools/call", {
      name: "patch_slide",
      arguments: {
        deckId,
        action: "update",
        slideIndex: 0,
        slide: { subtitle: "Patched subtitle verified cleanly" },
      },
    });
    assert.ok(!patched.isError, `patch_slide failed: ${JSON.stringify(patched)}`);
    assert.equal(patched.structuredContent?.deck?.slides?.[0]?.subtitle, "Patched subtitle verified cleanly");
    console.log("PASS [patch]: patch_slide surgical update verified");

    const outHtml = path.join(tmpDir, "smoke.html");
    const published = await call("tools/call", {
      name: "publish_deck",
      arguments: {
        deckId,
        publisher: "local-html",
        outputPath: outHtml,
        recordPublication: false,
      },
    });
    assert.ok(!published.isError, `publish_deck failed: ${JSON.stringify(published)}`);
    assert.ok(fs.existsSync(outHtml), "local-html output file not created");
    const html = fs.readFileSync(outHtml, "utf8");
    assert.ok(html.includes("Patched subtitle verified cleanly"), "exported HTML missing patched content");
    assert.ok(html.includes('addEventListener("wheel"'), "exported HTML missing wheel navigation");
    assert.ok(html.includes('addEventListener("touchend"'), "exported HTML missing touch gestures");
    console.log(`PASS [export]: local-html exported (${(html.length / 1024).toFixed(1)} KB)`);
  } finally {
    proc.kill("SIGTERM");
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

checkNodeVersion();
detectOptionalTools();
await runMcpSmoke();
console.log("VERIFIED: aa-slides is built, healthy, and ready to use.");
