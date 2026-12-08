import {
  App,
  type McpUiHostContext,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";
import { getSlideField, setSlideField } from "./fields.js";
import {
  SLIDE_HEIGHT,
  SLIDE_WIDTH,
  escapeHtml,
  getSlideMaxStep,
  renderSlideInnerHtml,
} from "./renderer.js";
import {
  type DeckRecord,
  type DeckSummary,
  PHILOSOPHIES,
  type PhilosophyId,
  type PublicationRecord,
  type PublisherInfo,
  type Slide,
  type ViewerPayload,
  getPrimaryRemotePublication,
  normalizePhilosophy,
  sanitizeUserSlug,
  suggestReadableSlug,
} from "./schema.js";

const MAX_UNDO = 30;

const COMPACT_PHILOSOPHY_LABEL: Record<PhilosophyId, string> = {
  "claude-editorial": "Editorial",
  "systems-keynote": "Systems",
  "apple-keynote": "Apple",
  "swiss-pyramid": "Swiss",
  "karpathy-whiteboard": "Whiteboard",
};

const LOCAL_EXPORT_SUBTITLE: Record<string, string> = {
  "local-html": "Standalone + Presenter",
  "export-pdf": "16:9 Vector PDF",
  "export-images": "2× PNG + Overview Grid",
  "export-pptx": "Hybrid Editable Slides",
};

interface AppState {
  deck: DeckRecord | null;
  decks: DeckSummary[];
  publishers: PublisherInfo[];
  current: number;
  step: number;
  lastRenderedKey: string;
  renderRev: number;
  gridOpen: boolean;
  notesOpen: boolean;
  editMode: boolean;
  shareMenuOpen: boolean;
  loading: boolean;
  loadingTitle: string;
  busyPublisherId: string | null;
  busyVisibility: "unlisted" | "published" | null;
  slugDraft: string;
  slugEditedByUser: boolean;
  saving: boolean;
  undoStack: Slide[][];
  redoStack: Slide[][];
  attachedSlideKey: string | null;
  dragFromIdx: number | null;
  statusText: string;
  statusKind: "muted" | "ok" | "err";
  hostContext: McpUiHostContext | undefined;
}

const state: AppState = {
  deck: null,
  decks: [],
  publishers: [],
  current: 0,
  step: 0,
  lastRenderedKey: "",
  renderRev: 0,
  gridOpen: false,
  notesOpen: false,
  editMode: false,
  shareMenuOpen: false,
  loading: true,
  loadingTitle: "",
  busyPublisherId: null,
  busyVisibility: null,
  slugDraft: "",
  slugEditedByUser: false,
  saving: false,
  undoStack: [],
  redoStack: [],
  attachedSlideKey: null,
  dragFromIdx: null,
  statusText: "",
  statusKind: "muted",
  hostContext: undefined,
};

const app = new App({ name: "aa-slides", version: "0.5.9" }, {});

// DOM elements
const shellEl = document.getElementById("app-shell") as HTMLElement;
const deckSelect = document.getElementById("deck-select") as HTMLSelectElement;
const deckTitleEl = document.getElementById("deck-title") as HTMLElement;
const philosophyBadge = document.getElementById("philosophy-badge") as HTMLElement;
const historyGroup = document.getElementById("history-group") as HTMLElement;
const btnUndo = document.getElementById("btn-undo") as HTMLButtonElement;
const btnRedo = document.getElementById("btn-redo") as HTMLButtonElement;
const btnEdit = document.getElementById("btn-edit") as HTMLButtonElement;
const btnEditLabel = document.getElementById("btn-edit-label") as HTMLElement;
const btnAskAi = document.getElementById("btn-ask-ai") as HTMLButtonElement;
const btnAskAiLabel = document.getElementById("btn-ask-ai-label") as HTMLElement;
const viewGroup = document.getElementById("view-group") as HTMLElement;
const btnGrid = document.getElementById("btn-grid") as HTMLButtonElement;
const btnNotes = document.getElementById("btn-notes") as HTMLButtonElement;
const notesDot = document.getElementById("notes-dot") as HTMLElement;
const shareDropdown = document.getElementById("share-dropdown") as HTMLElement;
const btnShareToggle = document.getElementById("btn-share-toggle") as HTMLButtonElement;
const btnShareLabel = document.getElementById("btn-share-label") as HTMLElement;
const shareLiveDot = document.getElementById("share-live-dot") as HTMLElement;
const shareMenu = document.getElementById("share-menu") as HTMLElement;
const stageWrap = document.getElementById("stage-wrap") as HTMLElement;
const stageBox = document.getElementById("stage-box") as HTMLElement;
const stageScaler = document.getElementById("stage-scaler") as HTMLElement;
const slideCanvas = document.getElementById("slide-canvas") as HTMLElement;
const emptyState = document.getElementById("empty-state") as HTMLElement;
const emptyTitle = document.getElementById("empty-title") as HTMLElement;
const emptyDesc = document.getElementById("empty-desc") as HTMLElement;
const btnSample = document.getElementById("btn-sample") as HTMLButtonElement;
const gridView = document.getElementById("grid-view") as HTMLElement;
const notesBar = document.getElementById("notes-bar") as HTMLElement;
const notesView = document.getElementById("notes-view") as HTMLElement;
const notesEditor = document.getElementById("notes-editor") as HTMLTextAreaElement;
const btnPrev = document.getElementById("btn-prev") as HTMLButtonElement;
const btnNext = document.getElementById("btn-next") as HTMLButtonElement;
const counterEl = document.getElementById("counter") as HTMLElement;
const stepDotsEl = document.getElementById("step-dots") as HTMLElement;
const progressTrack = document.getElementById("progress-track") as HTMLElement;
const progressFill = document.getElementById("progress-fill") as HTMLElement;
const statusEl = document.getElementById("status-text") as HTMLElement;

let persistChain: Promise<void> = Promise.resolve();
let saveSeq = 0;

function setStatus(text: string, kind: "muted" | "ok" | "err" = "muted"): void {
  state.statusText = text;
  state.statusKind = kind;
  statusEl.textContent = text;
  statusEl.title = text;
  statusEl.dataset.kind = kind;
}

function defaultIdleHint(): string {
  if (state.gridOpen) return "Drag to reorder · hover for actions";
  if (state.editMode) return "Click text · N notes · Esc done";
  return "←/→ · E edit · G grid";
}

function cloneSlides(slides: Slide[]): Slide[] {
  return JSON.parse(JSON.stringify(slides)) as Slide[];
}

function pushUndoSnapshot(): void {
  if (!state.deck) return;
  state.undoStack.push(cloneSlides(state.deck.slides));
  if (state.undoStack.length > MAX_UNDO) {
    state.undoStack.shift();
  }
  state.redoStack = [];
}

function generateLocalSlideId(slides: Slide[]): string {
  const existing = new Set(slides.map((s) => s.id));
  let n = slides.length + 1;
  while (existing.has(`s-${n}`)) n += 1;
  return `s-${n}`;
}

function computeRenderKey(): string {
  if (!state.deck) return "";
  return `${state.deck.id}:${state.deck.updatedAt}:${state.renderRev}:${state.current}:${state.editMode ? "edit" : "view"}`;
}

function getActiveRemotePublisher(): PublisherInfo | undefined {
  return state.publishers.find((p) => p.kind === "remote" && p.available);
}

function getLocalPublishers(): PublisherInfo[] {
  return state.publishers.filter((p) => p.kind === "local");
}

function isFocusInsideEditor(): boolean {
  const active = document.activeElement as HTMLElement | null;
  if (!active) return false;
  return active === notesEditor || (slideCanvas.contains(active) && active.isContentEditable);
}

let prevStepRenderedSlide = -1;
let prevStepRenderedDeck = "";
let prevStepValue = 0;

function applySteps(justRevealedStep: number): void {
  slideCanvas.querySelectorAll<HTMLElement>("[data-step]").forEach((el) => {
    const req = parseInt(el.getAttribute("data-step") || "0", 10);
    el.classList.toggle("sl-step-hidden", !state.editMode && req > state.step);
    if (!state.editMode && justRevealedStep > 0 && req === justRevealedStep) {
      el.classList.remove("sl-step-fresh");
      void el.offsetWidth;
      el.classList.add("sl-step-fresh");
    } else {
      el.classList.remove("sl-step-fresh");
    }
  });
}

function isFixedViewportSurface(): boolean {
  const dims = state.hostContext?.containerDimensions as
    | { height?: number; maxHeight?: number }
    | undefined;
  if (dims && typeof dims.height === "number" && dims.height > 0) {
    return true;
  }
  if (dims && dims.maxHeight === undefined && window.innerHeight > 320) {
    return true;
  }
  return false;
}

function fitStage(): void {
  if (!state.deck) return;

  const fixedSurface = isFixedViewportSurface();
  shellEl.classList.toggle("is-full-viewport", fixedSurface);

  const dims = state.hostContext?.containerDimensions as
    | { height?: number; maxHeight?: number }
    | undefined;

  const padX = 24;
  const padY = 20;
  const availW = Math.max(240, stageWrap.clientWidth - padX);

  let scale: number;
  if (fixedSurface) {
    const availH = Math.max(150, stageWrap.clientHeight - padY);
    scale = Math.min(availW / SLIDE_WIDTH, availH / SLIDE_HEIGHT);
  } else {
    const maxTotalH = Math.min(dims?.maxHeight || 760, 760);
    const chromeH = 82 + (notesBar.hidden ? 0 : 76);
    const maxStageH = Math.max(200, maxTotalH - chromeH - padY);
    scale = Math.min(availW / SLIDE_WIDTH, maxStageH / SLIDE_HEIGHT);
  }

  const boxW = Math.floor(SLIDE_WIDTH * scale);
  const boxH = Math.floor(SLIDE_HEIGHT * scale);
  stageBox.style.width = `${boxW}px`;
  stageBox.style.height = `${boxH}px`;
  stageScaler.style.transform = `scale(${scale})`;
}

function enqueuePersist(
  toolName: "app_patch_slide" | "app_mutate_slides",
  args: Record<string, unknown>,
  okMessage: string,
): void {
  const mySeq = ++saveSeq;
  state.saving = true;
  setStatus("Saving…", "muted");
  persistChain = persistChain
    .catch(() => {})
    .then(async () => {
      try {
        const res = await app.callServerTool({
          name: toolName,
          arguments: args,
        });
        if (res.isError) {
          const errMsg =
            res.content?.[0] && "text" in res.content[0]
              ? res.content[0].text
              : "Save failed";
          if (mySeq === saveSeq) {
            state.saving = false;
            setStatus(errMsg, "err");
          }
          return;
        }
        const sc = res.structuredContent as unknown as ViewerPayload | undefined;
        if (mySeq === saveSeq) {
          if (sc?.deck) {
            state.deck = sc.deck;
            state.lastRenderedKey = computeRenderKey();
          }
          if (sc?.decks) state.decks = sc.decks;
          if (sc?.publishers) state.publishers = sc.publishers;
          state.saving = false;
          setStatus(okMessage, "ok");
          if (isFocusInsideEditor()) {
            renderDeckSelector();
            renderEditControls(state.deck, Boolean(state.deck && state.deck.slides.length > 0));
          } else {
            render();
          }
        }
      } catch (err) {
        if (mySeq === saveSeq) {
          state.saving = false;
          const msg = err instanceof Error ? err.message : String(err);
          setStatus(`Save error: ${msg}`, "err");
        }
      }
    });
}

function commitSlideFieldEdit(fieldPath: string, nextValue: string, nextFocusField?: string): void {
  if (!state.deck) return;
  const idx = state.current;
  const slide = state.deck.slides[idx];
  if (!slide) return;

  pushUndoSnapshot();

  let updatedSlide: Slide;
  if (fieldPath === "notes" && nextValue.trim() === "") {
    updatedSlide = JSON.parse(JSON.stringify(slide)) as Slide;
    delete updatedSlide.notes;
  } else {
    updatedSlide = setSlideField(slide, fieldPath, nextValue);
  }

  state.deck.slides[idx] = updatedSlide;
  state.renderRev += 1;
  render();

  if (nextFocusField && state.editMode && !state.gridOpen) {
    const escaped = nextFocusField.replace(/["\\]/g, "\\$&");
    const target = slideCanvas.querySelector<HTMLElement>(`[data-field="${escaped}"]`);
    target?.focus();
  }

  enqueuePersist(
    "app_patch_slide",
    {
      deckId: state.deck.id,
      slideIndex: idx,
      slide: updatedSlide,
    },
    `Saved slide #${idx + 1}`,
  );
}

function bindInlineEditing(): void {
  if (!state.editMode || !state.deck) return;

  slideCanvas.querySelectorAll<HTMLElement>("[data-field]").forEach((el) => {
    const multiline = el.dataset.multiline === "1";
    el.setAttribute("contenteditable", "true");
    el.setAttribute("spellcheck", multiline ? "false" : "true");

    el.addEventListener("focus", () => {
      if (!state.deck || !state.editMode) return;
      const slide = state.deck.slides[state.current];
      const fieldPath = el.dataset.field || "";
      const raw = getSlideField(slide, fieldPath);
      el.dataset.origRaw = raw;
      el.dataset.cancelled = "0";
      if (el.children.length > 0 || el.textContent !== raw) {
        el.textContent = raw;
        const range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
    });

    el.addEventListener("paste", (e) => {
      e.preventDefault();
      const text = e.clipboardData?.getData("text/plain") ?? "";
      const clean = multiline ? text : text.replace(/\r?\n/g, " ");
      document.execCommand("insertText", false, clean);
    });

    el.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        el.dataset.cancelled = "1";
        el.textContent = el.dataset.origRaw ?? "";
        el.blur();
      } else if (e.key === "Enter" && !multiline) {
        e.preventDefault();
        e.stopPropagation();
        el.blur();
      }
    });

    el.addEventListener("blur", (e) => {
      if (!state.deck) return;
      const fieldPath = el.dataset.field || "";
      const origRaw = el.dataset.origRaw ?? "";
      const related = e.relatedTarget as HTMLElement | null;
      const nextFocusField =
        related && slideCanvas.contains(related) ? related.dataset.field : undefined;

      if (el.dataset.cancelled === "1") {
        state.renderRev += 1;
        render();
        return;
      }

      const nextRaw = multiline
        ? (el.innerText ?? el.textContent ?? "").replace(/\r\n/g, "\n")
        : (el.textContent ?? "").replace(/\r?\n/g, " ").trim();

      if (nextRaw === origRaw) {
        state.renderRev += 1;
        render();
        if (nextFocusField && state.editMode && !state.gridOpen) {
          const escaped = nextFocusField.replace(/["\\]/g, "\\$&");
          slideCanvas.querySelector<HTMLElement>(`[data-field="${escaped}"]`)?.focus();
        }
        return;
      }

      if (fieldPath === "title" && !nextRaw) {
        setStatus("Slide title cannot be empty.", "err");
        state.renderRev += 1;
        render();
        return;
      }

      commitSlideFieldEdit(fieldPath, nextRaw, nextFocusField);
    });
  });

  slideCanvas.querySelectorAll<HTMLElement>(".sl-svg-wrap").forEach((wrap) => {
    wrap.addEventListener("click", (e) => {
      if (!state.editMode) return;
      e.stopPropagation();
      setStatus("Use 'Ask AI' to edit SVG diagrams or charts via patch_slide.", "muted");
    });
  });
}

function mutateSlides(
  action: "reorder" | "duplicate" | "delete",
  opts: { fromIndex?: number; toIndex?: number; slideIndex?: number },
): void {
  if (!state.deck) return;
  const slides = state.deck.slides;

  if (action === "reorder") {
    const from = opts.fromIndex ?? -1;
    const to = opts.toIndex ?? -1;
    if (from < 0 || from >= slides.length || to < 0 || to >= slides.length || from === to) {
      return;
    }
    pushUndoSnapshot();
    const [moved] = slides.splice(from, 1);
    slides.splice(to, 0, moved);
    state.current = to;
    state.renderRev += 1;
    render();
    enqueuePersist(
      "app_mutate_slides",
      {
        deckId: state.deck.id,
        action: "reorder",
        fromIndex: from,
        toIndex: to,
        focusIndex: to,
      },
      `Moved slide to #${to + 1}`,
    );
  } else if (action === "duplicate") {
    const idx = opts.slideIndex ?? -1;
    if (idx < 0 || idx >= slides.length) return;
    pushUndoSnapshot();
    const copy: Slide = {
      ...(JSON.parse(JSON.stringify(slides[idx])) as Slide),
      id: generateLocalSlideId(slides),
    };
    slides.splice(idx + 1, 0, copy);
    state.current = idx + 1;
    state.renderRev += 1;
    render();
    enqueuePersist(
      "app_mutate_slides",
      {
        deckId: state.deck.id,
        action: "duplicate",
        slideIndex: idx,
        focusIndex: idx + 1,
      },
      `Duplicated slide #${idx + 1}`,
    );
  } else if (action === "delete") {
    const idx = opts.slideIndex ?? -1;
    if (idx < 0 || idx >= slides.length) return;
    if (slides.length <= 1) {
      setStatus("Cannot delete the last remaining slide.", "err");
      return;
    }
    pushUndoSnapshot();
    slides.splice(idx, 1);
    state.current = Math.max(0, Math.min(slides.length - 1, idx));
    state.renderRev += 1;
    render();
    enqueuePersist(
      "app_mutate_slides",
      {
        deckId: state.deck.id,
        action: "delete",
        slideIndex: idx,
        focusIndex: state.current,
      },
      `Deleted slide #${idx + 1}`,
    );
  }
}

function performUndo(): void {
  if (!state.deck || state.undoStack.length === 0) return;
  const prevSlides = state.undoStack.pop()!;
  state.redoStack.push(cloneSlides(state.deck.slides));
  state.deck.slides = prevSlides;
  state.current = Math.max(0, Math.min(prevSlides.length - 1, state.current));
  state.renderRev += 1;
  render();
  enqueuePersist(
    "app_mutate_slides",
    {
      deckId: state.deck.id,
      action: "replace_all",
      slides: prevSlides,
      focusIndex: state.current,
    },
    "Undone",
  );
}

function performRedo(): void {
  if (!state.deck || state.redoStack.length === 0) return;
  const nextSlides = state.redoStack.pop()!;
  state.undoStack.push(cloneSlides(state.deck.slides));
  state.deck.slides = nextSlides;
  state.current = Math.max(0, Math.min(nextSlides.length - 1, state.current));
  state.renderRev += 1;
  render();
  enqueuePersist(
    "app_mutate_slides",
    {
      deckId: state.deck.id,
      action: "replace_all",
      slides: nextSlides,
      focusIndex: state.current,
    },
    "Redone",
  );
}

function currentSlideAttachKey(deck: DeckRecord | null): string | null {
  if (!deck || deck.slides.length === 0) return null;
  const idx = Math.max(0, Math.min(deck.slides.length - 1, state.current));
  const slide = deck.slides[idx];
  return `${deck.id}:${idx}:${slide.id}`;
}

function buildSlideContextMarkdown(deck: DeckRecord, slideIndex: number): string {
  const slide = deck.slides[slideIndex];
  return [
    `[aa-slides attached slide context]`,
    `- deckId: ${deck.id}`,
    `- deckTitle: ${deck.title}`,
    `- lockedPhilosophy: ${deck.philosophy} (IMMUTABLE — never switch philosophy)`,
    `- slideIndex: ${slideIndex} (slide ${slideIndex + 1} of ${deck.slides.length})`,
    `- slideId: ${slide.id}`,
    `- layout: ${slide.layout}`,
    ``,
    `Use \`patch_slide\` with \`deckId: "${deck.id}"\`, \`action: "update"\`, and \`slideIndex: ${slideIndex}\` to apply the user's requested edits to this slide without regenerating the whole deck.`,
    ``,
    `Current slide JSON:`,
    "```json",
    JSON.stringify(slide, null, 2),
    "```",
  ].join("\n");
}

async function clearAskAiContext(silent = false): Promise<void> {
  const wasAttached = state.attachedSlideKey !== null;
  state.attachedSlideKey = null;
  if (wasAttached && app.getHostCapabilities()?.updateModelContext) {
    try {
      await app.updateModelContext({ content: [] });
    } catch {
      // Ignore host context clear errors
    }
  }
  if (!silent && wasAttached) {
    setStatus("Cleared attached slide context", "muted");
    render();
  }
}

async function handleAskAiToggle(): Promise<void> {
  if (!state.deck || !app.getHostCapabilities()?.updateModelContext) return;
  const key = currentSlideAttachKey(state.deck);
  if (!key) return;

  if (state.attachedSlideKey === key) {
    await clearAskAiContext(false);
    return;
  }

  try {
    const markdown = buildSlideContextMarkdown(state.deck, state.current);
    await app.updateModelContext({
      content: [{ type: "text", text: markdown }],
    });
    state.attachedSlideKey = key;
    setStatus(`Attached slide #${state.current + 1} — describe your edit in chat`, "ok");
    render();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    setStatus(`Could not attach slide: ${msg}`, "err");
  }
}

function renderGrid(): void {
  const deck = state.deck;
  if (!deck) return;
  const phil = normalizePhilosophy(deck.philosophy);
  const total = deck.slides.length;

  gridView.innerHTML = deck.slides
    .map((slide, idx) => {
      const inner = renderSlideInnerHtml(slide, idx, total, deck);
      const activeCls = idx === state.current ? " active" : "";
      return `
        <div class="thumb-card${activeCls}" role="button" tabindex="0" draggable="true" data-idx="${idx}">
          <div class="thumb-frame">
            <div class="thumb-scaler">
              <div class="sl-canvas" data-philosophy="${phil}" data-static="1">${inner}</div>
            </div>
            <div class="thumb-actions">
              <button type="button" class="thumb-act" data-act="left" data-idx="${idx}" title="Move earlier"${idx === 0 ? " disabled" : ""}>←</button>
              <button type="button" class="thumb-act" data-act="right" data-idx="${idx}" title="Move later"${idx === total - 1 ? " disabled" : ""}>→</button>
              <button type="button" class="thumb-act" data-act="dup" data-idx="${idx}" title="Duplicate slide">⧉</button>
              <button type="button" class="thumb-act thumb-act--danger" data-act="del" data-idx="${idx}" title="Delete slide"${total <= 1 ? " disabled" : ""}>×</button>
            </div>
          </div>
          <div class="thumb-meta">
            <span class="thumb-num">${idx + 1}</span>
            <span class="thumb-title">${escapeHtml(slide.title)}</span>
          </div>
        </div>
      `;
    })
    .join("");

  requestAnimationFrame(() => {
    gridView.querySelectorAll<HTMLElement>(".thumb-card").forEach((card) => {
      const idx = Number(card.dataset.idx);
      const frame = card.querySelector<HTMLElement>(".thumb-frame");
      const scaler = card.querySelector<HTMLElement>(".thumb-scaler");
      if (frame && scaler) {
        const scale = (frame.clientWidth || 200) / SLIDE_WIDTH;
        scaler.style.transform = `scale(${scale})`;
      }

      card.addEventListener("click", (e) => {
        if ((e.target as HTMLElement).closest(".thumb-actions")) return;
        state.current = idx;
        state.step = 0;
        state.gridOpen = false;
        setStatus(defaultIdleHint(), "muted");
        render();
      });

      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          if ((e.target as HTMLElement).closest(".thumb-actions")) return;
          e.preventDefault();
          state.current = idx;
          state.step = 0;
          state.gridOpen = false;
          setStatus(defaultIdleHint(), "muted");
          render();
        }
      });

      card.addEventListener("dragstart", (e) => {
        state.dragFromIdx = idx;
        card.classList.add("is-dragging");
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", String(idx));
        }
      });

      card.addEventListener("dragover", (e) => {
        if (state.dragFromIdx === null || state.dragFromIdx === idx) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
        card.classList.add("is-drag-over");
      });

      card.addEventListener("dragleave", () => {
        card.classList.remove("is-drag-over");
      });

      card.addEventListener("drop", (e) => {
        e.preventDefault();
        card.classList.remove("is-drag-over");
        const fromIdx = state.dragFromIdx;
        state.dragFromIdx = null;
        if (fromIdx !== null && fromIdx !== idx) {
          mutateSlides("reorder", { fromIndex: fromIdx, toIndex: idx });
        }
      });

      card.addEventListener("dragend", () => {
        state.dragFromIdx = null;
        gridView.querySelectorAll(".thumb-card").forEach((c) => {
          c.classList.remove("is-dragging", "is-drag-over");
        });
      });
    });

    gridView.querySelectorAll<HTMLButtonElement>(".thumb-act").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const act = btn.dataset.act;
        const idx = Number(btn.dataset.idx);
        if (act === "left") mutateSlides("reorder", { fromIndex: idx, toIndex: idx - 1 });
        else if (act === "right") mutateSlides("reorder", { fromIndex: idx, toIndex: idx + 1 });
        else if (act === "dup") mutateSlides("duplicate", { slideIndex: idx });
        else if (act === "del") mutateSlides("delete", { slideIndex: idx });
      });
    });
  });
}

function renderDeckSelector(): void {
  const decks = state.decks;
  const currentId = state.deck?.id || "";

  if (decks.length > 1) {
    deckSelect.hidden = false;
    deckTitleEl.hidden = true;
    deckSelect.innerHTML = decks
      .map(
        (d) =>
          `<option value="${escapeHtml(d.id)}"${d.id === currentId ? " selected" : ""}>${escapeHtml(d.title)} (${d.slideCount})</option>`,
      )
      .join("");
    deckSelect.title = state.deck?.title || "";
  } else {
    deckSelect.hidden = true;
    deckTitleEl.hidden = false;
    deckTitleEl.textContent = state.deck?.title || "Slides";
    deckTitleEl.title = state.deck?.title || "";
  }
}

function renderEditControls(deck: DeckRecord | null, hasDeck: boolean): void {
  const showHistory = hasDeck && (state.undoStack.length > 0 || state.redoStack.length > 0);
  historyGroup.hidden = !showHistory;
  btnUndo.disabled = state.undoStack.length === 0;
  btnRedo.disabled = state.redoStack.length === 0;

  btnEdit.hidden = !hasDeck;
  btnEdit.disabled = !hasDeck;
  btnEdit.setAttribute("aria-pressed", String(state.editMode));
  btnEditLabel.textContent = state.editMode ? "Done" : "Edit";
  btnEdit.title = state.editMode
    ? "Exit inline edit mode (Esc)"
    : "Inline edit slide text & notes (E)";

  const canAttach = hasDeck && Boolean(app.getHostCapabilities()?.updateModelContext);
  btnAskAi.hidden = !canAttach;
  if (canAttach && deck) {
    const key = currentSlideAttachKey(deck);
    const attached = Boolean(key && state.attachedSlideKey === key);
    btnAskAi.setAttribute("aria-pressed", String(attached));
    btnAskAi.classList.toggle("ctrl-btn--attached", attached);
    btnAskAiLabel.textContent = attached ? `✓ #${state.current + 1}` : "Ask AI";
    btnAskAi.title = attached
      ? `Slide #${state.current + 1} attached to next message (click to clear)`
      : `Attach slide #${state.current + 1} to next chat message for patch_slide`;
  }
}

function renderShareControls(deck: DeckRecord | null, hasDeck: boolean): void {
  const remotePub = getActiveRemotePublisher();
  const localPubs = getLocalPublishers();
  const primaryRemote = deck ? getPrimaryRemotePublication(deck) : undefined;
  const hasAny = Boolean(remotePub || localPubs.length > 0);

  if (!hasAny) {
    shareDropdown.hidden = true;
    return;
  }

  const isBusy = state.busyPublisherId !== null;
  const busyPub = state.publishers.find((p) => p.id === state.busyPublisherId);

  shareDropdown.hidden = false;
  btnShareToggle.disabled = !hasDeck || isBusy;
  btnShareToggle.setAttribute("aria-expanded", String(state.shareMenuOpen));

  const isPublishedLive = primaryRemote?.visibility === "published";
  shareLiveDot.hidden = !Boolean(primaryRemote?.url) || isBusy;
  shareLiveDot.classList.toggle("live-dot--unlisted", Boolean(primaryRemote?.url) && !isPublishedLive);

  if (busyPub) {
    if (busyPub.kind === "remote") {
      btnShareLabel.textContent = state.busyVisibility === "unlisted" ? "Uploading…" : "Publishing…";
    } else {
      btnShareLabel.textContent = "Exporting…";
    }
  } else {
    btnShareLabel.textContent = remotePub ? "Share" : "Export";
  }

  shareMenu.hidden = !state.shareMenuOpen;
  if (!state.shareMenuOpen) return;

  const sections: string[] = [];

  if (remotePub && deck) {
    const existingRemote = deck.publications?.[remotePub.id];
    const defaultSlug = existingRemote?.slug || suggestReadableSlug(deck.title, 42, "slides");
    if (!state.slugEditedByUser) {
      state.slugDraft = defaultSlug;
    }
    const cleanDraft = sanitizeUserSlug(state.slugDraft);
    const sameSlug = Boolean(existingRemote?.slug && cleanDraft === existingRemote.slug);
    const isActiveUnlisted = sameSlug && existingRemote?.visibility !== "published";
    const isActivePublished = sameSlug && existingRemote?.visibility === "published";

    const uploadTitle = isActiveUnlisted
      ? "✓ Unlisted"
      : isActivePublished
        ? "Unlist"
        : "Upload";
    const uploadSub = isActiveUnlisted
      ? "Active · click to sync"
      : isActivePublished
        ? "Hide from gallery"
        : "Unlisted link";

    const publishTitle = isActivePublished ? "✓ Published" : "Publish";
    const publishSub = isActivePublished ? "Active · click to sync" : "Show in gallery";

    const uploadCls = isActiveUnlisted ? " menu-card-btn--active-unlisted" : "";
    const publishCls = isActivePublished ? " menu-card-btn--active-published" : "";

    let remoteItems = `
      <div class="menu-section">${escapeHtml(remotePub.shortLabel)}</div>
      <div class="menu-slug-row" title="Custom readable URL slug">
        <span class="menu-slug-prefix">/</span>
        <input type="text" class="menu-slug-input" id="share-slug-input" value="${escapeHtml(state.slugDraft)}" placeholder="readable-slug" spellcheck="false" autocomplete="off" />
      </div>
      <div class="menu-action-pair">
        <button type="button" class="menu-card-btn${uploadCls}" id="btn-remote-upload" data-remote-vis="unlisted" data-pub-id="${escapeHtml(remotePub.id)}" data-pub-label="${escapeHtml(remotePub.shortLabel)}" title="Upload as unlisted link (hidden from gallery)">
          <span class="menu-card-title" id="btn-upload-title">${escapeHtml(uploadTitle)}</span>
          <span class="menu-card-sub" id="btn-upload-sub">${escapeHtml(uploadSub)}</span>
        </button>
        <button type="button" class="menu-card-btn${publishCls}" id="btn-remote-publish" data-remote-vis="published" data-pub-id="${escapeHtml(remotePub.id)}" data-pub-label="${escapeHtml(remotePub.shortLabel)}" title="Publish publicly to the gallery">
          <span class="menu-card-title" id="btn-publish-title">${escapeHtml(publishTitle)}</span>
          <span class="menu-card-sub" id="btn-publish-sub">${escapeHtml(publishSub)}</span>
        </button>
      </div>
    `;

    if (primaryRemote?.url) {
      const slugText = primaryRemote.slug ? `/${primaryRemote.slug}` : primaryRemote.url;
      const visLabel = primaryRemote.visibility === "published" ? "Published" : "Unlisted";
      const visCls = primaryRemote.visibility === "published" ? "vis-pill--pub" : "vis-pill--unlisted";
      remoteItems += `
        <button type="button" class="menu-item menu-item--link" data-open-url="${escapeHtml(primaryRemote.url)}" title="${escapeHtml(primaryRemote.url)}">
          <span class="menu-link-head">
            <span class="menu-item-title">Open live link ↗</span>
            <span class="vis-pill ${visCls}">${visLabel}</span>
          </span>
          <span class="menu-item-sub menu-item-mono">${escapeHtml(slugText)}</span>
        </button>
      `;
    }
    sections.push(remoteItems);
  }

  if (localPubs.length > 0) {
    const localItems = localPubs
      .map((p) => {
        const disabledAttr = p.available ? "" : " disabled";
        const sub = p.available
          ? LOCAL_EXPORT_SUBTITLE[p.id] || p.name
          : p.reason || "Unavailable";
        return `
          <button type="button" class="menu-item menu-item--row" data-pub-id="${escapeHtml(p.id)}" data-pub-label="${escapeHtml(p.shortLabel)}"${disabledAttr} title="${escapeHtml(p.name)}">
            <span class="menu-item-title">${escapeHtml(p.shortLabel)}</span>
            <span class="menu-item-sub">${escapeHtml(sub)}</span>
          </button>
        `;
      })
      .join("");
    sections.push(`<div class="menu-section">Export Local</div>${localItems}`);
  }

  shareMenu.innerHTML = sections.join('<div class="menu-divider"></div>');

  const slugInput = shareMenu.querySelector<HTMLInputElement>("#share-slug-input");
  if (slugInput && remotePub && deck) {
    const existingRemote = deck.publications?.[remotePub.id];
    slugInput.addEventListener("click", (e) => e.stopPropagation());
    slugInput.addEventListener("input", () => {
      state.slugDraft = slugInput.value;
      state.slugEditedByUser = true;
      const clean = sanitizeUserSlug(slugInput.value);
      const isSame = Boolean(existingRemote?.slug && clean === existingRemote.slug);
      const actUnlisted = isSame && existingRemote?.visibility !== "published";
      const actPublished = isSame && existingRemote?.visibility === "published";
      const upBtn = shareMenu.querySelector("#btn-remote-upload");
      const pubBtn = shareMenu.querySelector("#btn-remote-publish");
      const upT = shareMenu.querySelector("#btn-upload-title");
      const upS = shareMenu.querySelector("#btn-upload-sub");
      const pubT = shareMenu.querySelector("#btn-publish-title");
      const pubS = shareMenu.querySelector("#btn-publish-sub");
      upBtn?.classList.toggle("menu-card-btn--active-unlisted", actUnlisted);
      pubBtn?.classList.toggle("menu-card-btn--active-published", actPublished);
      if (upT && upS) {
        upT.textContent = actUnlisted ? "✓ Unlisted" : actPublished ? "Unlist" : "Upload";
        upS.textContent = actUnlisted
          ? "Active · click to sync"
          : actPublished
            ? "Hide from gallery"
            : "Unlisted link";
      }
      if (pubT && pubS) {
        pubT.textContent = actPublished ? "✓ Published" : "Publish";
        pubS.textContent = actPublished ? "Active · click to sync" : "Show in gallery";
      }
    });
  }

  shareMenu.querySelectorAll<HTMLButtonElement>("[data-remote-vis]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const pubId = btn.dataset.pubId;
      const label = btn.dataset.pubLabel || pubId || "Remote";
      const vis = btn.dataset.remoteVis === "published" ? "published" : "unlisted";
      const existingRemote = pubId && deck ? deck.publications?.[pubId] : undefined;
      const rawDraft = slugInput ? slugInput.value.trim() : state.slugDraft.trim();
      const cleaned = rawDraft ? sanitizeUserSlug(rawDraft) : "";
      if (rawDraft && cleaned.length < 2) {
        setStatus("Slug must be 2–64 lowercase letters, digits, '-' or '_'.", "err");
        slugInput?.focus();
        return;
      }
      // Pass explicit slug if user customized it OR if updating an existing linked slug;
      // omit on untouched fresh decks so the server's readable slug + collision retry runs cleanly.
      const slugToPass =
        state.slugEditedByUser || existingRemote?.slug ? cleaned || undefined : undefined;
      state.shareMenuOpen = false;
      shareMenu.hidden = true;
      if (pubId) {
        void handlePublishVia(pubId, label, { visibility: vis, slug: slugToPass });
      }
    });
  });

  shareMenu.querySelectorAll<HTMLButtonElement>(".menu-item[data-pub-id]").forEach((item) => {
    item.addEventListener("click", () => {
      const pubId = item.dataset.pubId;
      const label = item.dataset.pubLabel || pubId || "Export";
      state.shareMenuOpen = false;
      shareMenu.hidden = true;
      if (pubId) void handlePublishVia(pubId, label);
    });
  });

  shareMenu.querySelectorAll<HTMLButtonElement>("[data-open-url]").forEach((item) => {
    item.addEventListener("click", () => {
      state.shareMenuOpen = false;
      shareMenu.hidden = true;
      void handleOpenPublished();
    });
  });
}

function renderStepDots(maxStep: number, didStepChange: boolean): void {
  if (state.editMode || state.gridOpen || maxStep <= 0) {
    stepDotsEl.hidden = true;
    stepDotsEl.dataset.slide = "";
    stepDotsEl.innerHTML = "";
    return;
  }
  stepDotsEl.hidden = false;
  const totalDots = maxStep + 1;
  const deckKey = `${state.deck?.id || ""}:${state.current}`;
  stepDotsEl.title = `Step ${state.step + 1} of ${totalDots} (click segment or press →; Shift+→ skips slide)`;

  // Reuse DOM nodes on the same slide so the active segment smoothly morphs width!
  if (stepDotsEl.dataset.slide !== deckKey || stepDotsEl.dataset.total !== String(totalDots)) {
    stepDotsEl.dataset.slide = deckKey;
    stepDotsEl.dataset.total = String(totalDots);
    const segs = Array.from(
      { length: totalDots },
      (_, i) =>
        `<button type="button" class="step-seg" data-seg="${i}" aria-label="Step ${i + 1} of ${totalDots}"></button>`,
    ).join("");
    stepDotsEl.innerHTML = `${segs}<span class="step-label"></span>`;
    stepDotsEl.querySelectorAll<HTMLButtonElement>(".step-seg").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = parseInt(btn.dataset.seg || "0", 10);
        if (!Number.isNaN(target) && target !== state.step) {
          state.step = target;
          render();
        }
      });
    });
  }

  stepDotsEl.querySelectorAll<HTMLButtonElement>(".step-seg").forEach((btn, i) => {
    btn.classList.toggle("is-done", i < state.step);
    btn.classList.toggle("is-current", i === state.step);
  });
  const lbl = stepDotsEl.querySelector<HTMLElement>(".step-label");
  if (lbl) lbl.textContent = `${state.step + 1}/${totalDots}`;

  if (didStepChange) {
    stepDotsEl.classList.remove("is-pulsing");
    void stepDotsEl.offsetWidth;
    stepDotsEl.classList.add("is-pulsing");
  }
}

function render(): void {
  renderDeckSelector();

  const deck = state.deck;
  const hasDeck = Boolean(deck && deck.slides.length > 0);

  if (hasDeck && deck) {
    const phil = normalizePhilosophy(deck.philosophy);
    const meta = PHILOSOPHIES[phil];
    philosophyBadge.hidden = false;
    philosophyBadge.textContent = COMPACT_PHILOSOPHY_LABEL[phil] || meta.shortName;
    philosophyBadge.title = `${meta.name} (locked) — ${meta.tagline}`;
  } else {
    philosophyBadge.hidden = true;
  }

  viewGroup.hidden = !hasDeck;
  btnGrid.disabled = !hasDeck;
  btnGrid.setAttribute("aria-pressed", String(state.gridOpen));
  btnNotes.disabled = !hasDeck || state.gridOpen;
  btnNotes.setAttribute("aria-pressed", String(state.notesOpen && !state.gridOpen));

  renderEditControls(deck, hasDeck);
  renderShareControls(deck, hasDeck);

  if (!hasDeck || !deck) {
    stageBox.hidden = true;
    gridView.hidden = true;
    emptyState.hidden = false;
    notesBar.hidden = true;
    notesDot.hidden = true;
    stepDotsEl.hidden = true;
    btnPrev.disabled = true;
    btnNext.disabled = true;
    counterEl.textContent = "0 / 0";
    progressFill.style.width = "0%";

    if (state.loading) {
      emptyTitle.textContent = state.loadingTitle
        ? `Building "${state.loadingTitle}"…`
        : "Loading slide deck…";
      emptyDesc.textContent = "Composing 16:9 presentation canvas.";
      btnSample.hidden = true;
    } else {
      emptyTitle.textContent = "No slide decks yet";
      emptyDesc.textContent =
        "Pick a slide philosophy (Claude Editorial, Systems Keynote, Apple Keynote, Swiss Pyramid, or Karpathy Whiteboard) and ask Antigravity to craft your deck.";
      const caps = app.getHostCapabilities();
      btnSample.hidden = !caps?.message;
    }
    return;
  }

  emptyState.hidden = true;
  state.current = Math.max(0, Math.min(deck.slides.length - 1, state.current));
  const slide = deck.slides[state.current];
  const maxStep = getSlideMaxStep(slide);
  state.step = Math.max(0, Math.min(maxStep, state.step));
  const phil = normalizePhilosophy(deck.philosophy);

  stageBox.classList.toggle("is-editing", state.editMode && !state.gridOpen);

  const sameSlideForStep =
    prevStepRenderedDeck === deck.id && prevStepRenderedSlide === state.current;
  const didStepChange = !state.editMode && sameSlideForStep && prevStepValue !== state.step;
  const justRevealed =
    !state.editMode && sameSlideForStep && state.step > prevStepValue ? state.step : 0;

  if (state.gridOpen) {
    stageBox.hidden = true;
    gridView.hidden = false;
    renderGrid();
  } else {
    gridView.hidden = true;
    stageBox.hidden = false;
    const renderKey = computeRenderKey();
    if (state.lastRenderedKey !== renderKey) {
      slideCanvas.dataset.philosophy = phil;
      slideCanvas.dataset.editing = state.editMode ? "1" : "0";
      if (state.editMode) {
        slideCanvas.dataset.static = "1";
      } else {
        delete slideCanvas.dataset.static;
      }
      slideCanvas.innerHTML = renderSlideInnerHtml(
        slide,
        state.current,
        deck.slides.length,
        deck,
      );
      if (state.editMode) {
        bindInlineEditing();
      }
      state.lastRenderedKey = renderKey;
    }
    applySteps(justRevealed);
  }
  prevStepRenderedDeck = deck.id;
  prevStepRenderedSlide = state.current;
  prevStepValue = state.step;

  const total = deck.slides.length;
  // Counter strictly shows "N / M" inside a fixed-width slot so Prev/Next buttons never shift
  counterEl.textContent = `${state.current + 1} / ${total}`;
  renderStepDots(maxStep, didStepChange);

  progressFill.style.width = `${((state.current + 1) / total) * 100}%`;
  btnPrev.disabled = state.current <= 0 && (state.editMode || state.step <= 0);
  btnNext.disabled = state.current >= total - 1 && (state.editMode || state.step >= maxStep);
  const hasNextStep = !state.editMode && !state.gridOpen && maxStep > 0 && state.step < maxStep;
  btnNext.classList.toggle("is-step-next", hasNextStep);
  btnNext.title = hasNextStep
    ? `Reveal next step (${state.step + 2}/${maxStep + 1}) · Shift+→ skips slide`
    : "Next slide (→ / Space)";

  // Notes button stays permanently mounted; subtle dot indicates whether this slide has notes.
  // When notesOpen is true, notesBar maintains a fixed height across all slides (zero vertical jitter).
  const hasNotes = Boolean(slide.notes && slide.notes.trim());
  notesDot.hidden = !hasNotes;

  if (!state.gridOpen && state.notesOpen) {
    notesBar.hidden = false;
    if (state.editMode) {
      notesView.hidden = true;
      notesEditor.hidden = false;
      if (document.activeElement !== notesEditor) {
        notesEditor.value = slide.notes || "";
      }
    } else {
      notesEditor.hidden = true;
      notesView.hidden = false;
      notesView.classList.toggle("is-empty", !hasNotes);
      notesView.textContent = hasNotes
        ? slide.notes || ""
        : "No speaker notes on this slide. Press E to add notes.";
    }
  } else {
    notesBar.hidden = true;
  }

  if (!state.statusText) {
    setStatus(defaultIdleHint(), "muted");
  }

  requestAnimationFrame(fitStage);
}

function applyPayload(payload: ViewerPayload | undefined): void {
  state.loading = false;
  if (!payload || typeof payload !== "object") {
    render();
    return;
  }
  if (Array.isArray(payload.decks)) {
    state.decks = payload.decks;
  }
  if (Array.isArray(payload.publishers)) {
    state.publishers = payload.publishers;
  }
  if ("deck" in payload) {
    const prevDeckId = state.deck?.id;
    const nextDeck = payload.deck ?? null;
    const switchingDecks = prevDeckId !== nextDeck?.id;

    state.deck = nextDeck;
    state.lastRenderedKey = "";
    if (switchingDecks) {
      state.undoStack = [];
      state.redoStack = [];
      state.editMode = false;
      state.slugDraft = "";
      state.slugEditedByUser = false;
    }
    if (state.attachedSlideKey) {
      void clearAskAiContext(true);
    }

    if (typeof payload.initialSlide === "number") {
      state.current = payload.initialSlide;
      state.step = 0;
    } else if (switchingDecks) {
      state.current = 0;
      state.step = 0;
    }
    state.gridOpen = false;
  }
  if (payload.message) {
    setStatus(payload.message, "muted");
  }
  render();
}

function advance(delta: number, skipSteps = false): void {
  if (!state.deck) return;
  const slide = state.deck.slides[state.current];
  const curMax = slide ? getSlideMaxStep(slide) : 0;
  const effectiveSkip = skipSteps || state.editMode;

  if (delta > 0) {
    if (!effectiveSkip && state.step < curMax) {
      state.step += 1;
      render();
      return;
    }
    if (state.current < state.deck.slides.length - 1) {
      state.current += 1;
      state.step = 0;
      render();
    }
  } else if (delta < 0) {
    if (!effectiveSkip && state.step > 0) {
      state.step -= 1;
      render();
      return;
    }
    if (state.current > 0) {
      state.current -= 1;
      const prevSlide = state.deck.slides[state.current];
      state.step = effectiveSkip ? 0 : getSlideMaxStep(prevSlide);
      render();
    }
  }
}

function toggleEditMode(force?: boolean): void {
  if (!state.deck) return;
  const next = typeof force === "boolean" ? force : !state.editMode;
  if (next === state.editMode) return;
  state.editMode = next;
  state.shareMenuOpen = false;
  if (next) {
    state.gridOpen = false;
  }
  setStatus(defaultIdleHint(), "muted");
  state.renderRev += 1;
  render();
}

async function handleDeckSwitch(deckId: string): Promise<void> {
  if (!deckId || deckId === state.deck?.id) return;
  setStatus("Loading deck…", "muted");
  try {
    const res = await app.callServerTool({
      name: "app_get_deck",
      arguments: { deckId },
    });
    applyPayload(res.structuredContent as unknown as ViewerPayload | undefined);
    setStatus(defaultIdleHint(), "muted");
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    setStatus(`Failed to load deck: ${msg}`, "err");
  }
}

async function handlePublishVia(
  publisherId: string,
  label: string,
  opts?: { visibility?: "unlisted" | "published"; slug?: string },
): Promise<void> {
  if (!state.deck || state.busyPublisherId) return;
  state.busyPublisherId = publisherId;
  state.busyVisibility = opts?.visibility ?? null;
  const actionVerb =
    opts?.visibility === "unlisted"
      ? `Uploading to ${label} (unlisted)…`
      : opts?.visibility === "published"
        ? `Publishing to ${label} (gallery)…`
        : `Running ${label}…`;
  setStatus(actionVerb, "muted");
  render();
  try {
    const toolArgs: Record<string, unknown> = {
      deckId: state.deck.id,
      publisher: publisherId,
    };
    if (opts?.visibility) toolArgs.visibility = opts.visibility;
    if (opts?.slug) toolArgs.slug = opts.slug;

    const res = await app.callServerTool({
      name: "publish_deck",
      arguments: toolArgs,
    });
    if (res.isError) {
      const errMsg =
        res.content?.[0] && "text" in res.content[0]
          ? res.content[0].text
          : "Export/Publish failed";
      setStatus(errMsg, "err");
    } else {
      const sc = res.structuredContent as
        | {
            deck?: DeckRecord;
            decks?: DeckSummary[];
            publishers?: PublisherInfo[];
            publication?: PublicationRecord;
          }
        | undefined;
      if (sc?.deck) {
        state.deck = sc.deck;
        state.lastRenderedKey = computeRenderKey();
      }
      if (sc?.decks) state.decks = sc.decks;
      if (sc?.publishers) state.publishers = sc.publishers;
      state.slugEditedByUser = false;
      const pub = sc?.publication;
      if (pub?.url) {
        const tag = pub.visibility === "published" ? "Published (gallery)" : "Uploaded (unlisted)";
        setStatus(`${tag}: ${pub.url}`, "ok");
      } else if (pub?.filePath) {
        const shortPath = pub.filePath.replace(/^\/Users\/[^/]+/, "~");
        setStatus(`Saved: ${shortPath}`, "ok");
      } else {
        setStatus(`${label} complete`, "ok");
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    setStatus(`Failed: ${msg}`, "err");
  } finally {
    state.busyPublisherId = null;
    state.busyVisibility = null;
    render();
  }
}

async function handleOpenPublished(): Promise<void> {
  const remote = state.deck ? getPrimaryRemotePublication(state.deck) : undefined;
  const url = remote?.url;
  if (!url) return;
  const caps = app.getHostCapabilities();
  if (caps?.openLinks) {
    try {
      await app.openLink({ url });
      return;
    } catch {
      // Fall through to status display
    }
  }
  setStatus(url, "ok");
}

function applyHostContext(ctx: McpUiHostContext | undefined): void {
  if (!ctx) return;
  state.hostContext = { ...state.hostContext, ...ctx };
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  requestAnimationFrame(fitStage);
}

// Event listeners
btnPrev.addEventListener("click", (e) => advance(-1, e.shiftKey));
btnNext.addEventListener("click", (e) => advance(1, e.shiftKey));
btnUndo.addEventListener("click", () => performUndo());
btnRedo.addEventListener("click", () => performRedo());
btnEdit.addEventListener("click", () => toggleEditMode());
btnAskAi.addEventListener("click", () => {
  void handleAskAiToggle();
});
btnGrid.addEventListener("click", () => {
  state.gridOpen = !state.gridOpen;
  state.shareMenuOpen = false;
  setStatus(defaultIdleHint(), "muted");
  render();
});
btnNotes.addEventListener("click", () => {
  state.notesOpen = !state.notesOpen;
  render();
});
notesEditor.addEventListener("blur", () => {
  if (!state.deck || !state.editMode) return;
  const slide = state.deck.slides[state.current];
  if (!slide) return;
  const prev = (slide.notes || "").trim();
  const next = notesEditor.value.trim();
  if (next !== prev) {
    commitSlideFieldEdit("notes", next);
  }
});
notesEditor.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.preventDefault();
    notesEditor.blur();
  }
});
btnShareToggle.addEventListener("click", (e) => {
  e.stopPropagation();
  state.shareMenuOpen = !state.shareMenuOpen;
  render();
});
document.addEventListener("click", (e) => {
  if (state.shareMenuOpen && !shareDropdown.contains(e.target as Node)) {
    state.shareMenuOpen = false;
    render();
  }
});
progressTrack.addEventListener("click", (e) => {
  if (!state.deck || state.deck.slides.length <= 1) return;
  const rect = progressTrack.getBoundingClientRect();
  if (rect.width <= 0) return;
  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  const targetIdx = Math.min(
    state.deck.slides.length - 1,
    Math.floor(ratio * state.deck.slides.length),
  );
  if (targetIdx !== state.current || state.gridOpen) {
    state.current = targetIdx;
    state.step = 0;
    state.gridOpen = false;
    render();
  }
});
deckSelect.addEventListener("change", () => {
  void handleDeckSwitch(deckSelect.value);
});
btnSample.addEventListener("click", () => {
  const caps = app.getHostCapabilities();
  if (!caps?.message) return;
  void app.sendMessage({
    role: "user",
    content: [
      {
        type: "text",
        text: "Use aa-slides with the systems-keynote philosophy to create a crisp 5-slide architecture deck with progressive steps and a declarative chart.",
      },
    ],
  });
});

window.addEventListener("keydown", (e) => {
  const target = e.target as HTMLElement | null;
  if (
    target &&
    (target.tagName === "SELECT" ||
      target.tagName === "INPUT" ||
      target.tagName === "TEXTAREA" ||
      target.isContentEditable)
  ) {
    return;
  }

  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === "z" && !e.shiftKey) {
    if (state.undoStack.length > 0) {
      e.preventDefault();
      performUndo();
    }
    return;
  }
  if (mod && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) {
    if (state.redoStack.length > 0) {
      e.preventDefault();
      performRedo();
    }
    return;
  }

  if (e.key === "ArrowRight" || e.key === " " || e.key === "PageDown") {
    e.preventDefault();
    if (state.gridOpen) state.gridOpen = false;
    advance(1, e.shiftKey);
  } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
    e.preventDefault();
    if (state.gridOpen) state.gridOpen = false;
    advance(-1, e.shiftKey);
  } else if (e.key === "Home") {
    state.current = 0;
    state.step = 0;
    render();
  } else if (e.key === "End" && state.deck) {
    state.current = Math.max(0, state.deck.slides.length - 1);
    state.step = 0;
    render();
  } else if (e.key === "e" || e.key === "E") {
    if (state.deck) {
      e.preventDefault();
      toggleEditMode();
    }
  } else if (e.key === "g" || e.key === "G") {
    if (state.deck) {
      state.gridOpen = !state.gridOpen;
      setStatus(defaultIdleHint(), "muted");
      render();
    }
  } else if (e.key === "Escape") {
    if (state.shareMenuOpen) {
      state.shareMenuOpen = false;
      render();
    } else if (state.gridOpen) {
      state.gridOpen = false;
      setStatus(defaultIdleHint(), "muted");
      render();
    } else if (state.editMode) {
      toggleEditMode(false);
    }
  } else if (e.key === "n" || e.key === "N") {
    if (state.deck && !state.gridOpen) {
      state.notesOpen = !state.notesOpen;
      render();
    }
  }
});

stageWrap.addEventListener("pointerdown", (e) => {
  if (state.editMode) return;
  const target = e.target as HTMLElement | null;
  if (!target?.closest("button, a, input, textarea, select")) {
    try {
      shellEl.focus({ preventScroll: true });
    } catch {
      // ignore
    }
  }
});

// Mouse wheel & trackpad scroll navigation (yields cleanly at first/last slide so outer host chat can scroll)
const WHEEL_THRESHOLD = 40;
const WHEEL_COOLDOWN_MS = 240;
const WHEEL_GESTURE_GAP_MS = 130;
let wheelAccum = 0;
let wheelLastTs = 0;
let wheelLockedUntil = 0;
let wheelTriggered = false;
let wheelLastDir = 0;
let wheelPostCooldownMin = Infinity;

function hasScrollableAncestor(target: EventTarget | null, root: HTMLElement, dy: number): boolean {
  let el: HTMLElement | null = target instanceof HTMLElement ? target : null;
  while (el && el !== root) {
    const oy = window.getComputedStyle(el).overflowY;
    if ((oy === "auto" || oy === "scroll") && el.scrollHeight > el.clientHeight + 2) {
      if (dy > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1) return true;
      if (dy < 0 && el.scrollTop > 1) return true;
    }
    el = el.parentElement;
  }
  return false;
}

stageWrap.addEventListener(
  "wheel",
  (e) => {
    if (!state.deck || state.gridOpen || state.editMode || e.ctrlKey || e.metaKey) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("textarea, select, input")) return;

    const mult = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 320 : 1;
    const dx = e.deltaX * mult;
    const dy = e.deltaY * mult;
    const primary = Math.abs(dy) >= Math.abs(dx) ? dy : dx;
    if (Math.abs(primary) < 0.5) return;
    if (Math.abs(dy) >= Math.abs(dx) && hasScrollableAncestor(target, stageWrap, dy)) return;

    const dir = primary > 0 ? 1 : -1;
    const activeSlide = state.deck.slides[state.current];
    const maxStep = activeSlide ? getSlideMaxStep(activeSlide) : 0;
    const atStart = state.current === 0 && state.step === 0;
    const atEnd =
      state.current >= state.deck.slides.length - 1 && (e.shiftKey || state.step >= maxStep);
    // At deck boundaries outside an active inertia tail, let the outer host scroll naturally
    const now = performance.now();
    const gap = now - wheelLastTs;
    if (gap > WHEEL_GESTURE_GAP_MS) {
      wheelAccum = 0;
      wheelTriggered = false;
      wheelPostCooldownMin = Infinity;
    }
    if (!wheelTriggered && ((dir < 0 && atStart) || (dir > 0 && atEnd))) {
      return;
    }

    e.preventDefault();

    const abs = Math.abs(primary);
    if (wheelTriggered) {
      wheelLastTs = now;
      if (now < wheelLockedUntil) return;
      const isDirectionFlip = dir !== wheelLastDir && abs >= 12;
      const isFreshFlick =
        wheelPostCooldownMin !== Infinity &&
        abs >= 24 &&
        abs > wheelPostCooldownMin * 2.5 + 12;
      if (isDirectionFlip || isFreshFlick) {
        wheelTriggered = false;
        wheelAccum = 0;
        wheelPostCooldownMin = Infinity;
      } else {
        wheelPostCooldownMin = Math.min(wheelPostCooldownMin, abs);
        return;
      }
    }

    wheelLastTs = now;
    if (now < wheelLockedUntil) return;

    if (wheelAccum !== 0 && Math.sign(wheelAccum) !== dir) {
      wheelAccum = 0;
    }
    wheelAccum += primary;

    if (Math.abs(wheelAccum) >= WHEEL_THRESHOLD) {
      wheelAccum = 0;
      wheelTriggered = true;
      wheelLastDir = dir;
      wheelLockedUntil = now + WHEEL_COOLDOWN_MS;
      wheelPostCooldownMin = Infinity;
      advance(dir, e.shiftKey);
    }
  },
  { passive: false },
);

if (typeof ResizeObserver !== "undefined") {
  new ResizeObserver(() => {
    fitStage();
    if (state.gridOpen) renderGrid();
  }).observe(stageWrap);
} else {
  window.addEventListener("resize", fitStage);
}

// Register MCP App handlers BEFORE app.connect()
app.ontoolinput = ({ arguments: args }) => {
  if (!state.deck) {
    state.loading = true;
    state.loadingTitle = typeof args?.title === "string" ? args.title : "";
    render();
  }
};

app.ontoolresult = (result) => {
  applyPayload(result.structuredContent as unknown as ViewerPayload | undefined);
};

app.ontoolcancelled = ({ reason }) => {
  state.loading = false;
  setStatus(reason ? `Cancelled: ${reason}` : "Cancelled", "muted");
  render();
};

app.onhostcontextchanged = (ctx) => {
  applyHostContext(ctx);
};

async function boot(): Promise<void> {
  render();
  try {
    await app.connect();
    applyHostContext(app.getHostContext());
    render();
    try {
      shellEl.focus({ preventScroll: true });
    } catch {
      // ignore
    }
  } catch (err) {
    state.loading = false;
    const msg = err instanceof Error ? err.message : String(err);
    setStatus(`Host connection error: ${msg}`, "err");
    render();
  }
}

void boot();
