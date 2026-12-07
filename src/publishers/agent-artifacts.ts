import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
  type DeckRecord,
  PHILOSOPHIES,
  type PhilosophyId,
  type PublicationRecord,
  type PublisherInfo,
  sanitizeUserSlug,
  suggestReadableSlug,
} from "../schema.js";
import type { PublishOptions, SlidePublisher } from "./types.js";

const execFileAsync = promisify(execFile);

/**
 * Adapter-local mapping from slide philosophy -> Agent Artifacts wrapper theme.
 * Kept strictly inside this adapter so the core slide engine stays host-agnostic.
 */
function mapPhilosophyToAaTheme(philosophy: PhilosophyId): "tml" | "obsidian" | "swiss" {
  switch (philosophy) {
    case "systems-keynote":
    case "apple-keynote":
      return "obsidian";
    case "swiss-pyramid":
      return "swiss";
    case "claude-editorial":
    case "karpathy-whiteboard":
    default:
      return "tml";
  }
}

async function resolveAaBinary(): Promise<string | null> {
  if (process.env.AA_PUBLISHER_DISABLED === "1") return null;

  const candidates = [
    process.env.AA_CLI_PATH,
    "/opt/homebrew/bin/aa",
    "/usr/local/bin/aa",
  ].filter((x): x is string => Boolean(x && x.trim()));

  for (const bin of candidates) {
    try {
      await fs.access(bin, fs.constants.X_OK);
      return bin;
    } catch {
      // try next
    }
  }

  // Fallback: check PATH via `which aa`
  try {
    const { stdout } = await execFileAsync("which", ["aa"], {
      env: {
        ...process.env,
        PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH || "/usr/bin:/bin"}`,
      },
      timeout: 3_000,
    });
    const found = stdout.trim();
    if (found) return found;
  } catch {
    // not on PATH
  }
  return null;
}

interface AaConfigStatus {
  configured: boolean;
  hostLabel: string;
}

/**
 * Checks whether Agent Artifacts credentials exist without ever exposing the raw key.
 */
async function probeAaConfig(): Promise<AaConfigStatus> {
  let url = process.env.ARTIFACTS_URL?.trim() || "";
  let hasKey = Boolean(process.env.ARTIFACTS_API_KEY?.trim());

  const configCandidates = [
    process.env.AA_CONFIG_PATH,
    path.join(os.homedir(), ".config", "aa", "config.json"),
    path.join(os.homedir(), ".config", "artpub", "config.json"),
  ].filter((x): x is string => Boolean(x && x.trim()));

  for (const cfgPath of configCandidates) {
    try {
      const raw = await fs.readFile(cfgPath, "utf-8");
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (!url && typeof parsed.url === "string" && parsed.url.trim()) {
        url = parsed.url.trim();
      }
      if (!hasKey && typeof parsed.key === "string" && parsed.key.trim()) {
        hasKey = true;
      }
      if (url && hasKey) break;
    } catch {
      // ignore missing/unreadable config
    }
  }

  let hostLabel = "Agent Artifacts";
  if (url) {
    try {
      hostLabel = new URL(url).host || hostLabel;
    } catch {
      // keep default label
    }
  }

  return {
    configured: Boolean(url && hasKey),
    hostLabel,
  };
}

async function runAaCommand(bin: string, args: string[]): Promise<Record<string, unknown>> {
  const env = {
    ...process.env,
    PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH || "/usr/bin:/bin"}`,
  };
  try {
    const { stdout } = await execFileAsync(bin, args, {
      env,
      timeout: 60_000,
      maxBuffer: 4 * 1024 * 1024,
    });
    return JSON.parse(stdout.trim()) as Record<string, unknown>;
  } catch (err) {
    const e = err as { stderr?: string; stdout?: string; message?: string };
    const detail = (e.stderr || e.stdout || e.message || String(err)).trim();
    throw new Error(`aa CLI failed: ${detail}`);
  }
}

/**
 * Optional publisher adapter for Agent Artifacts (`aa` CLI).
 * Automatically activates when the `aa` binary and credentials are present,
 * and degrades cleanly on machines without Agent Artifacts configured.
 */
export function createAgentArtifactsPublisher(): SlidePublisher {
  return {
    id: "agent-artifacts",
    name: "Agent Artifacts",
    kind: "remote",

    async probe(): Promise<PublisherInfo> {
      const bin = await resolveAaBinary();
      if (!bin) {
        return {
          id: "agent-artifacts",
          name: "Agent Artifacts",
          shortLabel: "Agent Artifacts",
          kind: "remote",
          available: false,
          reason: "aa CLI binary not found on this machine",
        };
      }
      const cfg = await probeAaConfig();
      if (!cfg.configured) {
        return {
          id: "agent-artifacts",
          name: "Agent Artifacts",
          shortLabel: cfg.hostLabel,
          kind: "remote",
          available: false,
          reason: "aa CLI is installed but missing URL/API key (~/.config/aa/config.json)",
        };
      }
      return {
        id: "agent-artifacts",
        name: `Agent Artifacts (${cfg.hostLabel})`,
        shortLabel: cfg.hostLabel,
        kind: "remote",
        available: true,
      };
    },

    async publish(
      deck: DeckRecord,
      standaloneHtml: string,
      existing?: PublicationRecord,
      options?: PublishOptions,
    ): Promise<PublicationRecord> {
      const bin = await resolveAaBinary();
      if (!bin) {
        throw new Error("Agent Artifacts CLI (`aa`) is not installed on this machine.");
      }
      const cfg = await probeAaConfig();
      if (!cfg.configured) {
        throw new Error(
          "Agent Artifacts is not configured. Run `aa config set --url <URL> --key <KEY>` first.",
        );
      }

      const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "slides-aa-"));
      const htmlFile = path.join(tmpDir, "index.html");
      await fs.writeFile(htmlFile, standaloneHtml, "utf-8");

      const philMeta = PHILOSOPHIES[deck.philosophy];
      const wrapperTheme = mapPhilosophyToAaTheme(deck.philosophy);
      const visibility: "unlisted" | "published" =
        options?.visibility ??
        (existing?.visibility === "published" ? "published" : "unlisted");
      const allTags = Array.from(
        new Set(["slides", `philosophy:${deck.philosophy}`, ...deck.tags.filter(Boolean)]),
      );
      const desc =
        deck.subtitle?.trim() ||
        `${deck.slides.length}-slide interactive presentation (${philMeta.name})`;

      try {
        const existingSlug = !options?.forceNew ? existing?.slug || existing?.id : undefined;
        const explicitSlug = options?.slug?.trim() ? sanitizeUserSlug(options.slug.trim()) : undefined;
        if (options?.slug?.trim() && (!explicitSlug || explicitSlug.length < 2)) {
          throw new Error(
            "Invalid slug: use 2–64 lowercase letters, digits, '-' or '_' (e.g. my-deck-slides).",
          );
        }
        const shouldEditInPlace = Boolean(
          existingSlug && (!explicitSlug || explicitSlug === existingSlug),
        );

        let data: Record<string, unknown> | null = null;

        if (shouldEditInPlace && existingSlug) {
          try {
            data = await runAaCommand(bin, [
              "edit",
              existingSlug,
              "--file",
              htmlFile,
              "--title",
              deck.title,
              "--desc",
              desc,
              "--theme",
              wrapperTheme,
              "--visibility",
              visibility,
              "--tags",
              allTags.join(","),
              "--json",
            ]);
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            if (!msg.includes("HTTP 404")) {
              throw err;
            }
          }
        }

        if (!data) {
          const basePubArgs = [
            "publish",
            htmlFile,
            "--title",
            deck.title,
            "--desc",
            desc,
            "--theme",
            wrapperTheme,
            "--tags",
            allTags.join(","),
            visibility === "published" ? "--published" : "--unlisted",
            "--json",
          ];

          if (explicitSlug) {
            data = await runAaCommand(bin, [...basePubArgs, "--slug", explicitSlug]);
          } else {
            // Auto-suggest a clean word-bounded readable slug (no mid-word truncation),
            // retrying with -2..-9 if that slug already exists on the remote service.
            const autoBase = suggestReadableSlug(deck.title, 42, "slides");
            let attemptErr: unknown = null;
            for (let attempt = 0; attempt < 9; attempt++) {
              const candidate = attempt === 0 ? autoBase : `${autoBase}-${attempt + 1}`;
              try {
                data = await runAaCommand(bin, [...basePubArgs, "--slug", candidate]);
                attemptErr = null;
                break;
              } catch (err) {
                const msg = err instanceof Error ? err.message : String(err);
                if (msg.includes("HTTP 409")) {
                  attemptErr = err;
                  continue;
                }
                throw err;
              }
            }
            if (!data) {
              if (attemptErr) {
                // Final fallback: let server pick a unique slug
                data = await runAaCommand(bin, basePubArgs);
              }
            }
          }
        }

        const art = (data?.artifact as Record<string, unknown> | undefined) ?? {};
        const slug = String(data?.slug || art.slug || data?.id || art.id || "");
        const id = String(data?.id || art.id || slug);
        const url = String(data?.url || art.url || "");
        const sandboxUrl = (data?.sandbox_url ?? art.sandbox_url ?? null) as string | null;
        const resolvedVis =
          art.visibility === "published" || data?.visibility === "published"
            ? "published"
            : art.visibility === "unlisted" || data?.visibility === "unlisted"
              ? "unlisted"
              : visibility;

        if (!url || !slug) {
          throw new Error(`Unexpected aa CLI response: ${JSON.stringify(data)}`);
        }

        return {
          provider: "agent-artifacts",
          label: cfg.hostLabel,
          id,
          slug,
          url,
          visibility: resolvedVis,
          publishedAt: new Date().toISOString(),
          meta: sandboxUrl ? { sandboxUrl } : undefined,
        };
      } finally {
        await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
      }
    },
  };
}
