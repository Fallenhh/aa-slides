import {
  App,
  type McpUiHostContext,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";
import {
  SLIDE_HEIGHT,
  SLIDE_WIDTH,
  escapeHtml,
  renderSlideInnerHtml,
} from "./renderer.js";
import {
  type DeckRecord,
  type DeckSummary,
  PHILOSOPHIES,
  type PublicationRecord,
  type PublisherInfo,
  type ViewerPayload,
  getPrimaryRemotePublication,
  normalizePhilosophy,
} from "./schema.js";

interface AppState {
  deck: DeckRecord | null;
  decks: DeckSummary[];
  publishers: PublisherInfo[];
  current: number;
  gridOpen: boolean;
  notesOpen: boolean;
  loading: boolean;
  loadingTitle: string;
  busyPublisherId: string | null;
  statusText: string;
  statusKind: "muted" | "ok" | "err";
  hostContext: McpUiHostContext | undefined;
}

const state: AppState = {
  deck: null,
  decks: [],
  publishers: [],
  current: 0,
  gridOpen: false,
  notesOpen: false,
  loading: true,
  loadingTitle: "",
  busyPublisherId: null,
  statusText: "",
  statusKind: "muted",
  hostContext: undefined,
};

const app = new App({ name: "aa-slides", version: "0.3.0" }, {});

// DOM elements
const shellEl = document.getElementById("app-shell") as HTMLElement;
const deckSelect = document.getElementById("deck-select") as HTMLSelectElement;
const deckTitleEl = document.getElementById("deck-title") as HTMLElement;
const philosophyBadge = document.getElementById("philosophy-badge") as HTMLElement;
const btnGrid = document.getElementById("btn-grid") as HTMLButtonElement;
const btnNotes = document.getElementById("btn-notes") as HTMLButtonElement;
const btnExportLocal = document.getElementById("btn-export-local") as HTMLButtonElement;
const btnPublishRemote = document.getElementById("btn-publish-remote") as HTMLButtonElement;
const btnOpenLink = document.getElementById("btn-open-link") as HTMLButtonElement;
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
const btnPrev = document.getElementById("btn-prev") as HTMLButtonElement;
const btnNext = document.getElementById("btn-next") as HTMLButtonElement;
const counterEl = document.getElementById("counter") as HTMLElement;
const progressFill = document.getElementById("progress-fill") as HTMLElement;
const statusEl = document.getElementById("status-text") as HTMLElement;

function setStatus(text: string, kind: "muted" | "ok" | "err" = "muted"): void {
  state.statusText = text;
  state.statusKind = kind;
  statusEl.textContent = text;
  statusEl.dataset.kind = kind;
}

function getActiveRemotePublisher(): PublisherInfo | undefined {
  return state.publishers.find((p) => p.kind === "remote" && p.available);
}

function getLocalPublisher(): PublisherInfo | undefined {
  return state.publishers.find((p) => p.kind === "local" && p.available);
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

  const padX = 28;
  const padY = 24;
  const availW = Math.max(260, stageWrap.clientWidth - padX);

  let scale: number;
  if (fixedSurface) {
    const availH = Math.max(160, stageWrap.clientHeight - padY);
    scale = Math.min(availW / SLIDE_WIDTH, availH / SLIDE_HEIGHT);
  } else {
    const maxTotalH = Math.min(dims?.maxHeight || 760, 760);
    const chromeH = 92 + (notesBar.hidden ? 0 : 96);
    const maxStageH = Math.max(220, maxTotalH - chromeH - padY);
    scale = Math.min(availW / SLIDE_WIDTH, maxStageH / SLIDE_HEIGHT);
  }

  const boxW = Math.floor(SLIDE_WIDTH * scale);
  const boxH = Math.floor(SLIDE_HEIGHT * scale);
  stageBox.style.width = `${boxW}px`;
  stageBox.style.height = `${boxH}px`;
  stageScaler.style.transform = `scale(${scale})`;
}

function renderGrid(): void {
  const deck = state.deck;
  if (!deck) return;
  const phil = normalizePhilosophy(deck.philosophy);

  gridView.innerHTML = deck.slides
    .map((slide, idx) => {
      const inner = renderSlideInnerHtml(slide, idx, deck.slides.length, deck);
      const activeCls = idx === state.current ? " active" : "";
      return `
        <button type="button" class="thumb-card${activeCls}" data-idx="${idx}">
          <div class="thumb-frame">
            <div class="thumb-scaler">
              <div class="sl-canvas" data-philosophy="${phil}">${inner}</div>
            </div>
          </div>
          <div class="thumb-meta">
            <span class="thumb-num">${idx + 1}.</span>
            <span class="thumb-title">${escapeHtml(slide.title)}</span>
          </div>
        </button>
      `;
    })
    .join("");

  requestAnimationFrame(() => {
    gridView.querySelectorAll<HTMLButtonElement>(".thumb-card").forEach((card) => {
      const frame = card.querySelector<HTMLElement>(".thumb-frame");
      const scaler = card.querySelector<HTMLElement>(".thumb-scaler");
      if (frame && scaler) {
        const scale = (frame.clientWidth || 200) / SLIDE_WIDTH;
        scaler.style.transform = `scale(${scale})`;
      }
      card.addEventListener("click", () => {
        state.current = Number(card.dataset.idx);
        state.gridOpen = false;
        render();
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
  } else {
    deckSelect.hidden = true;
    deckTitleEl.hidden = false;
    deckTitleEl.textContent = state.deck?.title || "Slides";
  }
}

function renderPublisherControls(deck: DeckRecord | null, hasDeck: boolean): void {
  const remotePub = getActiveRemotePublisher();
  const localPub = getLocalPublisher();
  const isBusy = state.busyPublisherId !== null;

  // Local HTML export button (always available when local-html adapter is registered)
  if (localPub) {
    btnExportLocal.hidden = false;
    btnExportLocal.disabled = !hasDeck || isBusy;
    btnExportLocal.textContent =
      state.busyPublisherId === localPub.id ? "Exporting…" : localPub.shortLabel;
  } else {
    btnExportLocal.hidden = true;
  }

  // Optional remote publisher button (dynamically surfaced only when probed available)
  if (remotePub) {
    const existingRemote = deck?.publications?.[remotePub.id];
    btnPublishRemote.hidden = false;
    btnPublishRemote.disabled = !hasDeck || isBusy;
    if (state.busyPublisherId === remotePub.id) {
      btnPublishRemote.textContent = "Publishing…";
    } else if (existingRemote?.url) {
      btnPublishRemote.textContent = `Sync ${remotePub.shortLabel}`;
    } else {
      btnPublishRemote.textContent = `Publish · ${remotePub.shortLabel}`;
    }
    btnPublishRemote.title = remotePub.name;
  } else {
    btnPublishRemote.hidden = true;
  }

  // Clickable remote permalink pill (if published to any remote adapter)
  const primaryRemote = deck ? getPrimaryRemotePublication(deck) : undefined;
  if (primaryRemote?.url) {
    btnOpenLink.hidden = false;
    btnOpenLink.title = primaryRemote.url;
    btnOpenLink.textContent = primaryRemote.slug
      ? `/${primaryRemote.slug} ↗`
      : "Open ↗";
  } else {
    btnOpenLink.hidden = true;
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
    philosophyBadge.textContent = meta.shortName;
    philosophyBadge.title = `${meta.name} (locked for this deck) — ${meta.tagline}`;
  } else {
    philosophyBadge.hidden = true;
  }

  btnGrid.disabled = !hasDeck;
  btnGrid.setAttribute("aria-pressed", String(state.gridOpen));
  renderPublisherControls(deck, hasDeck);

  if (!hasDeck || !deck) {
    stageBox.hidden = true;
    gridView.hidden = true;
    emptyState.hidden = false;
    notesBar.hidden = true;
    btnNotes.hidden = true;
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
  const phil = normalizePhilosophy(deck.philosophy);

  if (state.gridOpen) {
    stageBox.hidden = true;
    gridView.hidden = false;
    renderGrid();
  } else {
    gridView.hidden = true;
    stageBox.hidden = false;
    slideCanvas.dataset.philosophy = phil;
    slideCanvas.innerHTML = renderSlideInnerHtml(
      slide,
      state.current,
      deck.slides.length,
      deck,
    );
  }

  const total = deck.slides.length;
  counterEl.textContent = `${state.current + 1} / ${total}`;
  progressFill.style.width = `${((state.current + 1) / total) * 100}%`;
  btnPrev.disabled = state.current <= 0;
  btnNext.disabled = state.current >= total - 1;

  const hasNotes = Boolean(slide.notes && slide.notes.trim());
  btnNotes.hidden = !hasNotes;
  btnNotes.setAttribute("aria-pressed", String(state.notesOpen && hasNotes));
  if (hasNotes && state.notesOpen) {
    notesBar.textContent = slide.notes || "";
    notesBar.hidden = false;
  } else {
    notesBar.hidden = true;
  }

  if (!state.statusText) {
    setStatus("← / → navigate · G grid", "muted");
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
    state.deck = payload.deck ?? null;
    if (typeof payload.initialSlide === "number") {
      state.current = payload.initialSlide;
    } else if (prevDeckId !== state.deck?.id) {
      state.current = 0;
    }
    state.gridOpen = false;
  }
  if (payload.message) {
    setStatus(payload.message, "muted");
  }
  render();
}

function go(delta: number): void {
  if (!state.deck) return;
  const next = Math.max(0, Math.min(state.deck.slides.length - 1, state.current + delta));
  if (next !== state.current) {
    state.current = next;
    render();
  }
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
    setStatus("← / → navigate · G grid", "muted");
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    setStatus(`Failed to load deck: ${msg}`, "err");
  }
}

async function handlePublishVia(publisherId: string, label: string): Promise<void> {
  if (!state.deck || state.busyPublisherId) return;
  state.busyPublisherId = publisherId;
  setStatus(`Running ${label}…`, "muted");
  render();
  try {
    const res = await app.callServerTool({
      name: "publish_deck",
      arguments: { deckId: state.deck.id, publisher: publisherId },
    });
    if (res.isError) {
      const errMsg =
        res.content?.[0] && "text" in res.content[0]
          ? res.content[0].text
          : "Publish failed";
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
      if (sc?.deck) state.deck = sc.deck;
      if (sc?.decks) state.decks = sc.decks;
      if (sc?.publishers) state.publishers = sc.publishers;
      const dest = sc?.publication?.url || sc?.publication?.filePath || label;
      setStatus(
        sc?.publication?.url ? `Published: ${dest}` : `Exported: ${dest}`,
        "ok",
      );
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    setStatus(`Failed: ${msg}`, "err");
  } finally {
    state.busyPublisherId = null;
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
btnPrev.addEventListener("click", () => go(-1));
btnNext.addEventListener("click", () => go(1));
btnGrid.addEventListener("click", () => {
  state.gridOpen = !state.gridOpen;
  render();
});
btnNotes.addEventListener("click", () => {
  state.notesOpen = !state.notesOpen;
  render();
});
btnExportLocal.addEventListener("click", () => {
  const localPub = getLocalPublisher();
  if (localPub) void handlePublishVia(localPub.id, localPub.shortLabel);
});
btnPublishRemote.addEventListener("click", () => {
  const remotePub = getActiveRemotePublisher();
  if (remotePub) void handlePublishVia(remotePub.id, remotePub.shortLabel);
});
btnOpenLink.addEventListener("click", () => {
  void handleOpenPublished();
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
        text: "Use aa-slides with the systems-keynote philosophy to create a crisp 5-slide architecture deck.",
      },
    ],
  });
});

window.addEventListener("keydown", (e) => {
  const target = e.target as HTMLElement | null;
  if (
    target &&
    (target.tagName === "SELECT" || target.tagName === "INPUT" || target.tagName === "TEXTAREA")
  ) {
    return;
  }
  if (e.key === "ArrowRight" || e.key === " " || e.key === "PageDown") {
    e.preventDefault();
    if (state.gridOpen) state.gridOpen = false;
    go(1);
  } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
    e.preventDefault();
    if (state.gridOpen) state.gridOpen = false;
    go(-1);
  } else if (e.key === "Home") {
    state.current = 0;
    render();
  } else if (e.key === "End" && state.deck) {
    state.current = Math.max(0, state.deck.slides.length - 1);
    render();
  } else if (e.key === "g" || e.key === "G") {
    if (state.deck) {
      state.gridOpen = !state.gridOpen;
      render();
    }
  } else if (e.key === "Escape" && state.gridOpen) {
    state.gridOpen = false;
    render();
  } else if (e.key === "n" || e.key === "N") {
    state.notesOpen = !state.notesOpen;
    render();
  }
});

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
  } catch (err) {
    state.loading = false;
    const msg = err instanceof Error ? err.message : String(err);
    setStatus(`Host connection error: ${msg}`, "err");
    render();
  }
}

void boot();
