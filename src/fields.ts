import type { Slide } from "./schema.js";

/**
 * Reads a string value from a Slide object using a dot-separated field path
 * (e.g. "title", "bullets.1", "tiles.0.title", "table.rows.2.1", "columns.0.sections.1.text").
 */
export function getSlideField(slide: Slide, fieldPath: string): string {
  const parts = fieldPath.split(".");
  let cur: unknown = slide;
  for (const part of parts) {
    if (cur === null || cur === undefined || typeof cur !== "object") return "";
    if (Array.isArray(cur)) {
      const idx = Number(part);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cur.length) return "";
      cur = cur[idx];
    } else {
      cur = (cur as Record<string, unknown>)[part];
    }
  }
  return typeof cur === "string" ? cur : cur !== null && cur !== undefined ? String(cur) : "";
}

/**
 * Returns a deep-cloned Slide with the string value at `fieldPath` updated.
 */
export function setSlideField(slide: Slide, fieldPath: string, value: string): Slide {
  const cloned = JSON.parse(JSON.stringify(slide)) as Record<string, unknown>;
  const parts = fieldPath.split(".");
  if (parts.length === 0) return cloned as unknown as Slide;

  let cur: unknown = cloned;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (cur === null || cur === undefined || typeof cur !== "object") {
      return cloned as unknown as Slide;
    }
    if (Array.isArray(cur)) {
      const idx = Number(part);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cur.length) {
        return cloned as unknown as Slide;
      }
      cur = cur[idx];
    } else {
      const obj = cur as Record<string, unknown>;
      if (obj[part] === undefined || obj[part] === null) {
        const nextIsIdx = /^\d+$/.test(parts[i + 1]);
        obj[part] = nextIsIdx ? [] : {};
      }
      cur = obj[part];
    }
  }

  const last = parts[parts.length - 1];
  if (Array.isArray(cur)) {
    const idx = Number(last);
    if (Number.isInteger(idx) && idx >= 0 && idx < cur.length) {
      cur[idx] = value;
    }
  } else if (cur && typeof cur === "object") {
    (cur as Record<string, unknown>)[last] = value;
  }

  return cloned as unknown as Slide;
}
