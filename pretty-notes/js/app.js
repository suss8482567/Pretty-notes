import { renderBackendOptions } from "../../shared/js/providers-ui.js";
import { GLOBAL_KEYS } from "../../shared/js/storage.js";
import { PROMPTS } from "./constants.js";
import { buildFinal, chunk, esc, repair } from "./diff-repair.js";
import { checkAborted, loadClassifier, raceWithAbort, resolveRunner } from "./ai-runtime.js";
import { setupDialogs } from "./dialogs.js";
import { getIconSvg, hydrateIcons } from "./icons.js";
import { createLiveEditor } from "./live-editor.js";
import { createMobileEditor } from "./mobile-editor.js";
import { setupNotifications } from "./notifications.js";
import { computeNoteStats, deriveSnippet, formatRelativeTime } from "./preferences.js";
import { renderMarkdownInto } from "./preview.js";
import {
  buildExportMarkdown,
  deriveTitle,
  downloadText,
  generateId,
  loadJSON,
  loadNotesState,
  loadProvidersState,
  loadSelectedBackend,
  saveJSON
} from "./storage.js";
import { getTestTextPreset, TEST_TEXT_PRESETS } from "./test-texts.js";
import { watchDocumentAppearance } from "./theme.js";
import {
  animateNoteSwitch,
  cancelTaggedAnimations,
  runViewTransition,
  settleDrawerGesture
} from "./motion.js";

const $ = id => document.getElementById(id);
const shellEl = document.querySelector(".app-shell");
const noteDocumentEl = $("noteDocument");
const statusEl = $("status");

const initialNotes = loadNotesState();
const state = {
  notes: initialNotes.notes,
  activeNoteId: initialNotes.activeNoteId,
  providers: loadProvidersState(),
  customTemplates: loadJSON("pn_custom_templates", []),
  selectedBackend: loadSelectedBackend()
};

let runs = [];
let prev = "";
let final = "";
let reviewMode = "pretty";
let showAllFlags = false;
let abortController = null;
let activeRequestId = 0;
let lastAiRaw = "";
let lastDeleted = null;

const getActiveNote = () => state.notes.find(n => n.id === state.activeNoteId) || state.notes[0];

const studioColEl = document.querySelector(".studio-col");
const mobileEditorShellEl = $("mobileEditorShell");
const mobileBottomDockEl = $("mobileBottomDock");
const mobilePrimaryBarEl = $("mobilePrimaryBar");
const mobileListsBarEl = $("mobileListsBar");
const mobileFormatBarEl = $("mobileFormatBar");
const mobileActionBarEl = $("mobileActionBar");

let mobileDockMode = "primary"; // "primary" | "lists" | "format" | "action"
let mobileEditingActive = false;
let isReviewing = false;
let isAiBusy = false;

const notifications = setupNotifications({
  isEditing: () => (
    document.activeElement?.tagName === "TEXTAREA" ||
    document.activeElement?.classList?.contains("tbl-cell") ||
    Boolean(document.activeElement?.isContentEditable) ||
    document.activeElement?.id === "mobileTitleInput"
  )
});

function setMobileDockMode(nextMode) {
  mobileDockMode = nextMode;
  if (mobilePrimaryBarEl) mobilePrimaryBarEl.hidden = nextMode !== "primary";
  if (mobileListsBarEl) mobileListsBarEl.hidden = nextMode !== "lists";
  if (mobileFormatBarEl) mobileFormatBarEl.hidden = nextMode !== "format";
  if (mobileActionBarEl) mobileActionBarEl.hidden = nextMode !== "action";
  if (mobileBottomDockEl) mobileBottomDockEl.dataset.dockMode = nextMode;
}

function syncMobileTopControls() {
  const undoBtn = $("mobileUndoBtn");
  const redoBtn = $("mobileRedoBtn");
  const doneBtn = $("mobileDoneBtn");
  const moreBtn = $("mobileMoreBtn");
  if (undoBtn) undoBtn.disabled = isReviewing || isAiBusy || !mobileEditor.canUndo();
  if (redoBtn) redoBtn.disabled = isReviewing || isAiBusy || !mobileEditor.canRedo();
  const showDone = mobileEditingActive && !isReviewing && !isAiBusy;
  if (doneBtn) doneBtn.hidden = !showDone;
  if (moreBtn) moreBtn.hidden = showDone;
}

function updateMobileFormatPressed(fmtState) {
  if (!mobileBottomDockEl || !fmtState) return;
  mobileBottomDockEl.querySelectorAll("[data-fmt]").forEach(btn => {
    const k = btn.dataset.fmt;
    if (k in fmtState && typeof fmtState[k] === "boolean") {
      btn.setAttribute("aria-pressed", fmtState[k] ? "true" : "false");
    }
  });
}

const liveEditor = createLiveEditor({
  container: noteDocumentEl,
  onInput: nextMd => {
    const n = getActiveNote();
    n.body = nextMd;
    n.updatedAt = Date.now();
    saveJSON("pn_notes", state.notes);
    updateActiveHeaderMeta();
    renderSidebarList();
    $("undo").hidden = true;
  },
  onOpenTemplates: () => dialogs.openTemplates(),
  onOpenTestText: () => {
    try {
      $("testTextMenu").showPopover?.();
    } catch {
      $("openTestText")?.click();
    }
  },
  onEditingStateChange: ({ active }) => {
    studioColEl?.classList.toggle("is-editing-any", Boolean(active));
  }
});

const mobileEditor = createMobileEditor({
  container: mobileEditorShellEl,
  onChange: ({ title, body }) => {
    const n = getActiveNote();
    n.title = title;
    n.body = body;
    n.updatedAt = Date.now();
    saveJSON("pn_notes", state.notes);
    updateActiveHeaderMeta();
    renderSidebarList();
    $("undo").hidden = true;
  },
  onHistoryChange: () => syncMobileTopControls(),
  onEditingStateChange: ({ active }) => {
    mobileEditingActive = Boolean(active);
    studioColEl?.classList.toggle("is-editing-any", Boolean(active));
    syncMobileTopControls();
  },
  onFormatStateChange: fmtState => updateMobileFormatPressed(fmtState)
});

const appearance = watchDocumentAppearance({
  onThemeApplied: () => {
    liveEditor.refreshTheme();
    mobileEditor.refreshTheme();
  }
});

const mobileMql = window.matchMedia?.("(max-width: 820px)");

function isMobileViewport() {
  return mobileMql?.matches ?? false;
}

function syncActiveViewportEditorMode() {
  const mobile = isMobileViewport();
  if (noteDocumentEl) noteDocumentEl.hidden = mobile;
  if (mobileEditorShellEl) mobileEditorShellEl.hidden = !mobile;
  if (!mobile) {
    setMobileDockMode("primary");
  }
}

function setSidebarOpen(open, persistDesktop = true) {
  const rail = $("notesRail");
  const backdrop = $("railBackdrop");
  delete rail.dataset.swiping;
  delete backdrop.dataset.swiping;
  rail.style.transform = "";
  backdrop.style.opacity = "";

  shellEl.classList.toggle("rail-collapsed", !open);
  $("toggleRail").setAttribute("aria-expanded", open ? "true" : "false");
  const mobile = isMobileViewport();
  backdrop.hidden = !mobile || !open;
  if (open) {
    try {
      $("mobileMoreMenu")?.hidePopover?.();
    } catch {
      // Ignore unsupported popover state.
    }
  }
  if (!mobile && persistDesktop) {
    appearance.update({ sidebarOpen: open });
  }
}

mobileMql?.addEventListener?.("change", e => {
  if (e.matches) {
    liveEditor.commit();
  } else {
    mobileEditor.commit();
  }
  syncActiveViewportEditorMode();
  loadActiveNoteIntoUI();
  setSidebarOpen(e.matches ? false : appearance.getState().sidebarOpen, false);
});

function setupDrawerSwipe() {
  const rail = $("notesRail");
  const backdrop = $("railBackdrop");
  if (!rail || !backdrop) return;

  let activePointerId = null;
  let startX = 0;
  let startY = 0;
  let startTime = 0;
  let railWidth = 300;
  let axis = null;
  let lastDx = 0;
  let baseDx = 0;
  let activeSettle = null;

  const resetGesture = () => {
    activePointerId = null;
    axis = null;
    lastDx = 0;
    baseDx = 0;
    delete rail.dataset.swiping;
    delete backdrop.dataset.swiping;
    rail.style.transform = "";
    backdrop.style.opacity = "";
  };

  rail.addEventListener("pointerdown", e => {
    if (!isMobileViewport() || shellEl.classList.contains("rail-collapsed")) return;
    if (e.isPrimary === false || (e.pointerType === "mouse" && e.button !== 0)) return;
    if (e.target.closest("input, textarea, select")) return;
    if (activeSettle) {
      const m41 = new DOMMatrixReadOnly(getComputedStyle(rail).transform).m41;
      baseDx = Number.isFinite(m41) ? Math.min(0, m41) : 0;
      activeSettle.cancel();
      activeSettle = null;
    } else {
      baseDx = 0;
    }
    cancelTaggedAnimations(rail, "pn-drawer-settle");
    cancelTaggedAnimations(backdrop, "pn-drawer-settle");
    activePointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    startTime = performance.now();
    railWidth = Math.max(180, rail.getBoundingClientRect().width || 300);
    axis = null;
    lastDx = baseDx;
  });

  rail.addEventListener("pointermove", e => {
    if (e.pointerId !== activePointerId) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;

    if (!axis) {
      if (Math.hypot(dx, dy) < 8) return;
      if (Math.abs(dy) > Math.abs(dx) || (baseDx === 0 && dx > 4)) {
        activePointerId = null;
        return;
      }
      axis = "x";
      rail.dataset.swiping = "true";
      backdrop.dataset.swiping = "true";
      try {
        rail.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failures on synthetic pointers.
      }
    }

    const clamped = Math.min(0, Math.max(-railWidth, baseDx + dx));
    lastDx = clamped;
    const progress = Math.min(1, Math.abs(clamped) / railWidth);
    rail.style.transform = `translate3d(${clamped}px, 0, 0)`;
    backdrop.style.opacity = String(1 - progress);
  });

  const finishGesture = e => {
    if (e.pointerId !== activePointerId) return;
    const wasHorizontal = axis === "x";
    const dx = lastDx;
    const width = railWidth;
    const elapsed = Math.max(16, performance.now() - startTime);
    const velocity = Math.max(0, (baseDx - dx) / elapsed);
    try {
      if (rail.hasPointerCapture?.(e.pointerId)) {
        rail.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors.
    }
    if (wasHorizontal && e.type === "pointerup") {
      const shouldClose = Math.abs(dx) >= width * 0.35 || velocity > 0.25;
      activePointerId = null;
      axis = null;
      activeSettle = settleDrawerGesture({
        rail,
        backdrop,
        currentDx: dx,
        width,
        velocity,
        shouldClose,
        onFinish: () => {
          activeSettle = null;
          resetGesture();
          if (shouldClose) {
            setSidebarOpen(false, false);
          }
        }
      });
      return;
    }
    resetGesture();
  };

  rail.addEventListener("pointerup", finishGesture);
  rail.addEventListener("pointercancel", finishGesture);
}

function commitActiveEditor() {
  if (isMobileViewport()) mobileEditor.commit();
  else liveEditor.commit();
}

function getActiveBodyMarkdown() {
  return isMobileViewport()
    ? mobileEditor.getNoteSnapshot().body
    : liveEditor.getValue();
}

function renderSidebarList() {
  const query = ($("noteSearch").value || "").trim().toLowerCase();
  const list = $("noteList");
  list.innerHTML = "";

  const filtered = query
    ? state.notes.filter(n => `${n.title || ""}\n${n.body || ""}`.toLowerCase().includes(query))
    : state.notes;

  $("railCount").textContent = `${state.notes.length} note${state.notes.length === 1 ? "" : "s"}`;

  if (!filtered.length) {
    list.innerHTML = `<p class="muted m0" style="padding:10px">No notes matching "${esc(query)}".</p>`;
    return;
  }

  for (const n of filtered) {
    const title = deriveTitle(n.body, n.title);
    const snippet = deriveSnippet(n.body, 64);
    const stats = computeNoteStats(n.body);
    const active = n.id === state.activeNoteId;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `note-item${active ? " active" : ""}`;
    btn.setAttribute("aria-current", active ? "page" : "false");
    btn.setAttribute("aria-label", `Open note: ${title}`);
    btn.innerHTML = `
      <span class="note-item-title">${esc(title)}</span>
      <span class="note-item-snippet">${esc(snippet)}</span>
      <span class="note-item-meta tabular">
        <span>${stats.words} word${stats.words === 1 ? "" : "s"}</span>
        <span>${esc(formatRelativeTime(n.updatedAt))}</span>
      </span>
    `;
    btn.onclick = () => {
      const switched = state.activeNoteId !== n.id;
      commitActiveEditor();
      state.activeNoteId = n.id;
      saveJSON("pn_active_id", state.activeNoteId);
      loadActiveNoteIntoUI({ animateSwitch: switched });
      if (isMobileViewport()) setSidebarOpen(false, false);
    };
    list.appendChild(btn);
  }
}

function updateActiveHeaderMeta() {
  const n = getActiveNote();
  const body = n?.body || "";
  $("activeTitle").textContent = deriveTitle(body, n?.title || "");
  $("noteStats").textContent = computeNoteStats(body).label;
}

function loadActiveNoteIntoUI({ focusEmpty = false, animateSwitch = false } = {}) {
  const cur = getActiveNote();
  const body = cur?.body || "";
  if (isMobileViewport()) {
    mobileEditor.setNote(cur, { focusEmpty });
    syncMobileTopControls();
    if (animateSwitch) animateNoteSwitch(mobileEditorShellEl);
  } else {
    liveEditor.setValue(body, { focusEmpty });
    if (animateSwitch) animateNoteSwitch(noteDocumentEl);
  }
  updateActiveHeaderMeta();
  renderSidebarList();
  $("undo").hidden = true;
}

function applyTestTextPreset(presetId) {
  const preset = getTestTextPreset(presetId);
  if (!preset) return;
  commitActiveEditor();
  const openInNew = $("testTextNewNote").checked;
  const cur = getActiveNote();
  const previousBody = cur.body || "";
  const previousTitle = cur.title || "";

  if (openInNew) {
    const n = { id: generateId(), title: "", body: preset.body, updatedAt: Date.now() };
    state.notes.unshift(n);
    state.activeNoteId = n.id;
    saveJSON("pn_notes", state.notes);
    saveJSON("pn_active_id", state.activeNoteId);
    loadActiveNoteIntoUI();
  } else {
    cur.title = "";
    cur.body = preset.body;
    cur.updatedAt = Date.now();
    saveJSON("pn_notes", state.notes);
    loadActiveNoteIntoUI();
  }

  try {
    $("testTextMenu").hidePopover?.();
  } catch {
    // Ignore popover fallback errors.
  }

  notifications.notify({
    level: "success",
    title: `Loaded: ${preset.name}`,
    message: openInNew ? "Created a new sample note" : "Inserted preset into active note",
    actionLabel: !openInNew && previousBody.trim() ? "Undo" : "",
    onAction: !openInNew && previousBody.trim() ? () => {
      cur.title = previousTitle;
      cur.body = previousBody;
      cur.updatedAt = Date.now();
      saveJSON("pn_notes", state.notes);
      loadActiveNoteIntoUI();
    } : null
  });
}

function setupTestTextMenu() {
  const menu = $("testTextMenu");
  const trigger = $("openTestText");
  const list = $("testTextList");
  const newNoteCheck = $("testTextNewNote");

  newNoteCheck.checked = Boolean(loadJSON("pn_test_text_new_note", false));
  newNoteCheck.onchange = () => saveJSON("pn_test_text_new_note", newNoteCheck.checked);

  const iconByPreset = {
    "unformatted-text": "text",
    "unformatted-all": "flask",
    "formatted-text": "edit",
    "formatted-all": "layout"
  };

  list.innerHTML = TEST_TEXT_PRESETS.map(p => `
    <button type="button" class="tt-item" role="menuitem" data-preset="${esc(p.id)}">
      <span class="tt-item-title">
        <span class="btn-icon">${getIconSvg(iconByPreset[p.id] || "flask")}</span>
        <span>${esc(p.name)}</span>
      </span>
      <span class="tt-item-desc">${esc(p.desc)}</span>
    </button>
  `).join("");

  list.querySelectorAll(".tt-item").forEach(btn => {
    btn.onclick = () => applyTestTextPreset(btn.dataset.preset);
  });

  menu.addEventListener("toggle", ({ newState }) => {
    const open = newState === "open";
    trigger?.setAttribute("aria-expanded", open ? "true" : "false");
    if (open && !CSS.supports("position-area", "block-end")) {
      const t = trigger?.getBoundingClientRect();
      if (!t || t.width === 0) {
        menu.style.top = "56px";
        menu.style.right = "12px";
        menu.style.left = "auto";
        return;
      }
      const m = menu.getBoundingClientRect();
      const below = t.bottom + 6 + m.height <= innerHeight;
      menu.style.top = `${below ? t.bottom + 6 : Math.max(8, t.top - m.height - 6)}px`;
      menu.style.left = `${Math.max(8, Math.min(t.right - m.width, innerWidth - m.width - 8))}px`;
      menu.style.right = "auto";
    }
  });
}

function setupMobileMoreMenu() {
  const menu = $("mobileMoreMenu");
  const trigger = $("mobileMoreBtn");
  if (!menu || !trigger) return;

  menu.addEventListener("toggle", ({ newState }) => {
    const open = newState === "open";
    trigger.setAttribute("aria-expanded", open ? "true" : "false");
    if (open && !CSS.supports("position-area", "block-end")) {
      const t = trigger.getBoundingClientRect();
      const m = menu.getBoundingClientRect();
      menu.style.top = `${t.bottom + 6}px`;
      menu.style.left = `${Math.max(8, Math.min(t.right - m.width, innerWidth - m.width - 8))}px`;
      menu.style.right = "auto";
    }
  });

  menu.querySelectorAll("[data-more-action]").forEach(btn => {
    btn.onclick = () => {
      try {
        menu.hidePopover?.();
      } catch {
        // Ignore popover close errors.
      }
      switch (btn.dataset.moreAction) {
        case "new-note":
          createAndOpenNote();
          break;
        case "test-text":
          try {
            $("testTextMenu").showPopover?.();
          } catch {
            $("openTestText")?.click();
          }
          break;
        case "duplicate":
          $("duplicateNote")?.click();
          break;
        case "export":
          $("exportMd")?.click();
          break;
        case "delete":
          $("delNote")?.click();
          break;
      }
    };
  });
}

function renderBackendSelect() {
  state.selectedBackend = renderBackendOptions($("backend"), state.providers, state.selectedBackend);
  const mobBackend = $("mobileBackend");
  if (mobBackend) {
    renderBackendOptions(mobBackend, state.providers, state.selectedBackend);
  }
}

function syncGlobalAiConfig() {
  state.providers = loadProvidersState();
  state.selectedBackend = loadSelectedBackend();
  renderBackendSelect();
}

function syncMobileActionBar() {
  const statusTxt = statusEl?.textContent || "";
  if ($("mobileActionStatus")) $("mobileActionStatus").textContent = statusTxt;
  if ($("mobileCancelAi")) {
    $("mobileCancelAi").hidden = !isAiBusy;
    $("mobileCancelAi").disabled = $("cancel")?.disabled ?? false;
  }
  if ($("mobileDiscardDiff")) $("mobileDiscardDiff").hidden = !isReviewing || isAiBusy;
  if ($("mobileAcceptDiff")) $("mobileAcceptDiff").hidden = !isReviewing || isAiBusy;

  if (isReviewing || isAiBusy) {
    setMobileDockMode("action");
  } else if (mobileDockMode === "action") {
    setMobileDockMode("primary");
  }
  syncMobileTopControls();
}

function setStatusMessage(msg) {
  statusEl.textContent = msg;
  if ($("mobileActionStatus")) $("mobileActionStatus").textContent = msg;
}

function mode(reviewing) {
  const nextReviewing = Boolean(reviewing);
  if (isReviewing === nextReviewing) {
    syncMobileActionBar();
    return;
  }
  runViewTransition({
    update: () => {
      isReviewing = nextReviewing;
      $("workspace").hidden = nextReviewing;
      $("toolbar").hidden = nextReviewing;
      $("review").hidden = !nextReviewing;
      $("backend").hidden = nextReviewing;
      for (const id of ["pretty", "polish", "summarize", "suggest", "diagram"]) {
        $(id).hidden = nextReviewing;
      }
      $("accept").hidden = !nextReviewing;
      $("discard").hidden = !nextReviewing;
      $("cancel").hidden = true;
      if (nextReviewing) {
        $("undo").hidden = true;
        $("aiPanel").hidden = true;
        studioColEl?.classList.remove("is-editing-any");
      }
      syncMobileActionBar();
    },
    getFocusTarget: () => (
      nextReviewing
        ? $("review")
        : (isMobileViewport() ? mobileEditorShellEl : $("noteCanvas"))
    )
  });
}

function setBusy(busy) {
  isAiBusy = Boolean(busy);
  for (const id of ["pretty", "polish", "summarize", "suggest", "diagram", "backend"]) {
    $(id).disabled = busy;
  }
  if ($("mobileBackend")) $("mobileBackend").disabled = busy;
  const cancelBtn = $("cancel");
  cancelBtn.hidden = !busy;
  cancelBtn.disabled = false;
  syncMobileActionBar();
}

function show() {
  const keep = $("keepcase").checked;
  const res = runs.map((r, idx) => repair(r, idx, keep, reviewMode));
  final = res.map(r => buildFinal(r.parts)).join("\n\n");
  $("diff").innerHTML = res.map(r => r.parts.map(p => (
    p.k === "fix" ? `<ins>${esc(p.t)}</ins>`
      : p.k === "mod" ? `<ins class="mod">${esc(p.t)}</ins>`
        : p.k === "del" ? `<del>${esc(p.t)}</del>`
          : esc(p.t)
  )).join("")).join("\n\n");

  const f = res.flatMap(r => r.flags);
  const cases = res.reduce((n, r) => n + r.cases, 0);
  const fb = res.filter(r => r.fallback).length;
  const keptModel = f.filter(x => x.choice === "model").length;
  const rest = res.some(r => r.restructured);

  $("sum").textContent = [
    rest
      ? "Note reorganized into template (review before accepting)"
      : f.length
        ? `${f.length} word diff${f.length > 1 ? "s" : ""} (${f.length - keptModel} restored, ${keptModel} model kept)`
        : "All words & accents preserved",
    cases ? `${cases} capitalisation change${cases > 1 ? "s" : ""} ${keep ? "reverted" : "kept"}` : "",
    fb ? `${fb} part${fb > 1 ? "s" : ""} left unformatted` : ""
  ].filter(Boolean).join(" · ");

  $("autoclean").hidden = f.length === 0;
  const visible = showAllFlags ? f : f.slice(0, 60);
  let html = visible.map(x => {
    const desc = x.type === "changed"
      ? `“${esc(x.was)}” → “${esc(x.now)}”`
      : x.type === "removed"
        ? `“${esc(x.was)}” dropped`
        : `“${esc(x.now)}” added`;
    const stateLabel = x.choice === "orig" ? "restored original" : "kept model";
    return `<li>${desc} (<em>${stateLabel}</em>) <button type="button" class="ghost flag-btn" data-run="${x.runIdx}" data-flag="${x.flagIdx}">${x.choice === "orig" ? "Keep model" : "Restore original"}</button></li>`;
  }).join("");
  if (f.length > 60 && !showAllFlags) {
    html += `<li><button type="button" id="showallflags" class="ghost sm">Show all ${f.length} diffs</button></li>`;
  }
  $("flags").innerHTML = html;

  $("flags").querySelectorAll(".flag-btn").forEach(b => {
    b.onclick = () => {
      const r = Number(b.dataset.run);
      const fl = Number(b.dataset.flag);
      const cur = runs[r].choices[fl] || runs[r].defaultChoice || "orig";
      runs[r].choices[fl] = cur === "model" ? "orig" : "model";
      show();
    };
  });
  const sab = $("showallflags");
  if (sab) {
    sab.onclick = () => {
      showAllFlags = true;
      show();
    };
  }
  mode(true);
}

const DIFF_REVIEW_ACTIONS = new Set([
  "pretty",
  "polish",
  "proofread",
  "polishGeneral",
  "polishProfessional",
  "polishSimple",
  "polishFriendly",
  "template"
]);

async function runAction(action, extraParam = null) {
  commitActiveEditor();
  const text = getActiveBodyMarkdown();
  if (!text.trim()) {
    setStatusMessage("Write some text first");
    notifications.notify({
      level: "warning",
      title: "Empty note",
      message: "Write text or load a sample note first"
    });
    return;
  }

  const reqId = ++activeRequestId;
  abortController?.abort();
  abortController = new AbortController();
  const { signal } = abortController;
  setBusy(true);

  const setSafeStatus = msg => {
    if (reqId === activeRequestId && !signal.aborted) {
      setStatusMessage(msg);
    }
  };

  try {
    const runner = await resolveRunner({
      selectedBackend: state.selectedBackend,
      providers: state.providers,
      text,
      signal,
      onStatus: setSafeStatus,
      appTitle: "Pretty notes"
    });
    checkAborted(signal);

    if (DIFF_REVIEW_ACTIONS.has(action)) {
      reviewMode = action === "pretty" ? "pretty" : action === "template" ? "template" : "polish";
      const sys = action === "template" ? PROMPTS.template(extraParam) : PROMPTS[action];
      const cs = action === "template"
        ? [text]
        : chunk(text, runner.isExternal ? 4500 : 1000, runner.isExternal ? 7000 : 2200);
      runs = [];
      showAllFlags = false;
      const statusVerb = action === "pretty"
        ? "Formatting"
        : action === "template"
          ? "Organizing"
          : action === "proofread"
            ? "Proofreading"
            : "Polishing";
      for (let i = 0; i < cs.length; i++) {
        checkAborted(signal);
        setSafeStatus(`[${runner.label}] ${statusVerb} part ${i + 1} of ${cs.length}…`);
        const budget = Math.min(4096, Math.max(768, cs[i].length + 512));
        const out = await runner.run(sys, cs[i], budget);
        checkAborted(signal);
        runs.push({ orig: cs[i], out, choices: {}, defaultChoice: action === "pretty" ? "orig" : "model" });
      }
      if (reqId !== activeRequestId) return;
      setStatusMessage("");
      prev = text;
      show();
    } else {
      setSafeStatus(`[${runner.label}] Working…`);
      const input = text.length > 10000 && !runner.isExternal ? text.slice(0, 6000) : text;
      const sys = action === "custom" ? PROMPTS.custom(extraParam) : PROMPTS[action];
      const out = await runner.run(sys, input, action === "diagram" ? 1400 : 1024);
      checkAborted(signal);
      if (reqId !== activeRequestId) return;
      lastAiRaw = out.trim();
      const titleMap = {
        summary: "Summary",
        suggest: "Suggestions",
        extend: "Extend",
        diagram: "Diagram",
        custom: "Writing tools"
      };
      $("aiTitle").textContent = titleMap[action] || "Result";
      $("aiPanel").hidden = false;
      await renderMarkdownInto($("aiBody"), lastAiRaw);
      setStatusMessage("");
      notifications.notify({
        level: "success",
        title: `${$("aiTitle").textContent} ready`,
        message: `Generated via ${runner.label}.`,
        silentToast: true
      });
    }
  } catch (e) {
    if (reqId !== activeRequestId) return;
    const msg = e.name === "AbortError" ? "Cancelled." : e.message;
    setStatusMessage(msg);
    if (e.name !== "AbortError") {
      notifications.notify({
        level: "error",
        title: "AI request failed",
        message: msg
      });
    }
  } finally {
    if (reqId === activeRequestId) {
      setBusy(false);
      abortController = null;
    }
  }
}

function setupToolbarRovingFocus() {
  const bar = $("toolbar");
  if (!bar || "focusGroup" in HTMLElement.prototype) return;
  const items = [...bar.querySelectorAll("button")];
  items.forEach((b, i) => { b.tabIndex = i === 0 ? 0 : -1; });
  bar.addEventListener("focusin", ({ target }) => {
    if (items.includes(target)) {
      items.forEach(b => { b.tabIndex = b === target ? 0 : -1; });
    }
  });
  bar.addEventListener("keydown", e => {
    const idx = items.indexOf(document.activeElement);
    if (idx === -1) return;
    const rtl = getComputedStyle(bar).direction === "rtl";
    const step = e.key === "ArrowRight" ? (rtl ? -1 : 1)
      : e.key === "ArrowLeft" ? (rtl ? 1 : -1)
        : 0;
    let nextIdx = -1;
    if (step) nextIdx = (idx + step + items.length) % items.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = items.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      items[nextIdx].focus();
    }
  });
}

/* ---------- Event Listeners ---------- */
document.addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && e.key === "\\") {
    e.preventDefault();
    setSidebarOpen(shellEl.classList.contains("rail-collapsed"));
  } else if (e.key === "Escape" && isMobileViewport() && !shellEl.classList.contains("rail-collapsed")) {
    setSidebarOpen(false, false);
  }
});

document.querySelectorAll("[data-nav-commit]").forEach(link => {
  link.addEventListener("click", () => commitActiveEditor());
});
window.addEventListener("pagehide", () => commitActiveEditor());

window.addEventListener("storage", e => {
  if (e.key === GLOBAL_KEYS.providers || e.key === GLOBAL_KEYS.backend) {
    syncGlobalAiConfig();
  }
});
window.addEventListener("pageshow", syncGlobalAiConfig);

$("noteSearch").oninput = renderSidebarList;
$("toggleRail").onclick = () => setSidebarOpen(shellEl.classList.contains("rail-collapsed"));
$("closeRail").onclick = () => setSidebarOpen(false, false);
$("railBackdrop").onclick = () => setSidebarOpen(false, false);

const createAndOpenNote = () => {
  commitActiveEditor();
  const n = { id: generateId(), title: "", body: "", updatedAt: Date.now() };
  state.notes.unshift(n);
  state.activeNoteId = n.id;
  saveJSON("pn_notes", state.notes);
  saveJSON("pn_active_id", state.activeNoteId);
  loadActiveNoteIntoUI({ focusEmpty: true, animateSwitch: true });
  if (isMobileViewport()) setSidebarOpen(false, false);
};

$("newNote").onclick = createAndOpenNote;

$("duplicateNote").onclick = () => {
  commitActiveEditor();
  const cur = getActiveNote();
  const copy = {
    id: generateId(),
    title: cur.title || "",
    body: cur.body ? `${cur.body}` : "",
    updatedAt: Date.now()
  };
  state.notes.unshift(copy);
  state.activeNoteId = copy.id;
  saveJSON("pn_notes", state.notes);
  saveJSON("pn_active_id", state.activeNoteId);
  loadActiveNoteIntoUI({ animateSwitch: true });
  notifications.notify({
    level: "success",
    title: "Note duplicated",
    message: `Created a copy of "${deriveTitle(copy.body, copy.title)}".`
  });
};

$("delNote").onclick = () => {
  commitActiveEditor();
  const cur = getActiveNote();
  const prevTitle = deriveTitle(cur.body, cur.title);
  const idx = state.notes.findIndex(n => n.id === state.activeNoteId);
  lastDeleted = { note: structuredClone(cur), index: idx };

  if (state.notes.length === 1) {
    state.notes[0].title = "";
    state.notes[0].body = "";
    state.notes[0].updatedAt = Date.now();
  } else {
    state.notes = state.notes.filter(n => n.id !== state.activeNoteId);
    state.activeNoteId = state.notes[Math.max(0, Math.min(idx, state.notes.length - 1))].id;
  }
  saveJSON("pn_notes", state.notes);
  saveJSON("pn_active_id", state.activeNoteId);
  loadActiveNoteIntoUI({ animateSwitch: true });

  notifications.notify({
    level: "info",
    title: "Note deleted",
    message: `Removed "${prevTitle}".`,
    actionLabel: "Undo Delete",
    onAction: () => {
      if (!lastDeleted) return;
      const restored = lastDeleted.note;
      if (!state.notes.some(n => n.id === restored.id)) {
        state.notes.splice(Math.min(lastDeleted.index, state.notes.length), 0, restored);
      } else {
        state.notes[0].title = restored.title || "";
        state.notes[0].body = restored.body;
        state.notes[0].updatedAt = restored.updatedAt;
      }
      state.activeNoteId = restored.id;
      saveJSON("pn_notes", state.notes);
      saveJSON("pn_active_id", state.activeNoteId);
      loadActiveNoteIntoUI({ animateSwitch: true });
      lastDeleted = null;
    }
  });
};

$("exportMd").onclick = () => {
  commitActiveEditor();
  const cur = getActiveNote();
  const text = buildExportMarkdown(cur);
  const title = deriveTitle(cur.body, cur.title).replace(/[^\p{L}\p{N}_-]+/gu, "_").toLowerCase() || "note";
  downloadText(`${title}.md`, text);
  notifications.notify({
    level: "success",
    title: "Markdown exported",
    message: `Saved ${title}.md.`
  });
};

const preventBtnFocusLoss = e => {
  if (e.target.closest("button")) e.preventDefault();
};

$("toolbar").addEventListener("pointerdown", preventBtnFocusLoss);
$("toolbar").addEventListener("click", e => {
  const btn = e.target.closest("button");
  if (btn) liveEditor.applyToolbar(btn);
});

/* ---------- Xiaomi Mobile Topbar, Bottom Dock & Sheets ---------- */
$("mobileBackBtn")?.addEventListener("click", () => setSidebarOpen(true, false));
$("mobileUndoBtn")?.addEventListener("click", () => mobileEditor.undo());
$("mobileRedoBtn")?.addEventListener("click", () => mobileEditor.redo());
$("mobileDoneBtn")?.addEventListener("click", () => {
  mobileEditor.commit();
  setMobileDockMode("primary");
});

mobileBottomDockEl?.addEventListener("pointerdown", preventBtnFocusLoss);
mobileBottomDockEl?.addEventListener("click", e => {
  const closeBtn = e.target.closest("[data-close-subbar]");
  if (closeBtn) {
    setMobileDockMode("primary");
    return;
  }

  const dockBtn = e.target.closest("[data-dock-action]");
  if (dockBtn) {
    const action = dockBtn.dataset.dockAction;
    if (action === "ai") {
      $("aiWritingDlg")?.showModal();
      $("aiWritingHeading")?.focus({ preventScroll: true });
    } else if (action === "templates") {
      dialogs.openTemplates();
    } else if (action === "lists") {
      setMobileDockMode("lists");
    } else if (action === "diagrams") {
      $("diagramsDlg")?.showModal();
      $("diagramsHeading")?.focus({ preventScroll: true });
    } else if (action === "format") {
      setMobileDockMode("format");
    }
    return;
  }

  const fmtBtn = e.target.closest("[data-fmt]");
  if (fmtBtn) {
    mobileEditor.applyFormat(fmtBtn.dataset.fmt);
  }
});

$("closeDiagrams")?.addEventListener("click", () => $("diagramsDlg")?.close());
$("diagramsDlg")?.addEventListener("click", e => {
  const btn = e.target.closest("[data-diag-action]");
  if (!btn) return;
  const act = btn.dataset.diagAction;
  $("diagramsDlg").close();
  if (act === "aiDiagram") {
    runAction("diagram");
  } else {
    mobileEditor.applyFormat(act);
  }
});

$("closeAiWriting")?.addEventListener("click", () => $("aiWritingDlg")?.close());
$("aiPromptInput")?.addEventListener("keydown", e => {
  const composing = e.isComposing || e.keyCode === 229;
  if (e.key === "Enter" && composing) {
    e.preventDefault();
  }
});
$("aiPromptForm")?.addEventListener("submit", e => {
  e.preventDefault();
  const q = ($("aiPromptInput")?.value || "").trim();
  if (!q) {
    $("aiPromptInput")?.focus();
    return;
  }
  $("aiPromptInput").value = "";
  $("aiWritingDlg").close();
  runAction("custom", q);
});
$("aiWritingDlg")?.addEventListener("click", e => {
  const btn = e.target.closest("[data-aiw-action]");
  if (!btn) return;
  const act = btn.dataset.aiwAction;
  $("aiWritingDlg").close();
  runAction(act);
});

$("backend").onchange = () => {
  state.selectedBackend = $("backend").value;
  saveJSON("pn_backend", state.selectedBackend);
  if ($("mobileBackend")) $("mobileBackend").value = state.selectedBackend;
};

$("mobileBackend")?.addEventListener("change", () => {
  state.selectedBackend = $("mobileBackend").value;
  saveJSON("pn_backend", state.selectedBackend);
  $("backend").value = state.selectedBackend;
});

const cancelActiveAi = () => {
  const controller = abortController;
  if (!controller) return;
  $("cancel").disabled = true;
  if ($("mobileCancelAi")) $("mobileCancelAi").disabled = true;
  setStatusMessage("Cancelled.");
  controller.abort();
};

$("cancel").onclick = cancelActiveAi;
$("mobileCancelAi")?.addEventListener("click", cancelActiveAi);
$("mobileAcceptDiff")?.addEventListener("click", () => $("accept").click());
$("mobileDiscardDiff")?.addEventListener("click", () => $("discard").click());

for (const id of ["pretty", "polish", "summarize", "suggest", "diagram"]) {
  $(id).onclick = () => runAction($(id).dataset.action);
}

$("aiClose").onclick = () => {
  $("aiPanel").hidden = true;
};

$("aiCopy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(lastAiRaw);
    setStatusMessage("Copied AI output.");
    notifications.notify({
      level: "success",
      title: "Copied to clipboard",
      message: "AI output copied as Markdown."
    });
  } catch {
    setStatusMessage("Copy failed.");
    notifications.notify({
      level: "error",
      title: "Copy failed",
      message: "Clipboard permission was denied."
    });
  }
};

$("aiInsert").onclick = () => {
  if (!lastAiRaw) return;
  commitActiveEditor();
  const cur = getActiveNote();
  const curText = cur.body || "";
  const sep = curText.trim() ? "\n\n" : "";
  cur.body = curText.replace(/\s+$/, "") + sep + lastAiRaw + "\n";
  cur.updatedAt = Date.now();
  saveJSON("pn_notes", state.notes);
  loadActiveNoteIntoUI();
  setStatusMessage("Appended to note.");
  notifications.notify({
    level: "success",
    title: "Appended to note",
    message: "Inserted AI output at the bottom of the active note."
  });
};

$("aiReplace")?.addEventListener("click", () => {
  if (!lastAiRaw) return;
  commitActiveEditor();
  const cur = getActiveNote();
  const prevBody = cur.body || "";
  cur.body = lastAiRaw + "\n";
  cur.updatedAt = Date.now();
  saveJSON("pn_notes", state.notes);
  loadActiveNoteIntoUI();
  $("aiPanel").hidden = true;
  notifications.notify({
    level: "success",
    title: "Note replaced",
    message: "Updated the active note with AI output.",
    actionLabel: prevBody.trim() ? "Undo" : "",
    onAction: prevBody.trim() ? () => {
      cur.body = prevBody;
      cur.updatedAt = Date.now();
      saveJSON("pn_notes", state.notes);
      loadActiveNoteIntoUI();
    } : null
  });
});

$("autoclean").onclick = async () => {
  const btn = $("autoclean");
  const cancelBtn = $("cancel");
  const reqId = ++activeRequestId;
  btn.disabled = true;
  cancelBtn.hidden = false;
  cancelBtn.disabled = false;
  abortController?.abort();
  abortController = new AbortController();
  const { signal } = abortController;

  const setSafeStatus = msg => {
    if (reqId === activeRequestId && !signal.aborted) {
      statusEl.textContent = msg;
    }
  };

  try {
    const clf = await loadClassifier(setSafeStatus, signal);
    checkAborted(signal);
    const keep = $("keepcase").checked;
    const allFlags = runs.map((r, idx) => repair(r, idx, keep, reviewMode)).flatMap(r => r.flags);
    if (!allFlags.length) {
      statusEl.textContent = "No flags to clean up.";
      return;
    }

    const labels = [
      "a harmless formatting artifact or obvious spelling typo",
      "a changed, added, or missing word that alters the note"
    ];
    for (let i = 0; i < allFlags.length; i++) {
      checkAborted(signal);
      const f = allFlags[i];
      setSafeStatus(`Auto cleanup: ${i + 1} / ${allFlags.length}…`);
      const premise = `Original snippet: "${f.origCtx}" -> Edited snippet: "${f.modCtx}"`;
      const out = await raceWithAbort(
        clf(premise, labels, {
          question: "Which description best fits this edit?",
          hypothesis_template: "This edit is {}."
        }),
        signal
      );
      checkAborted(signal);
      runs[f.runIdx].choices[f.flagIdx] = out.labels[0] === labels[0] ? "model" : "orig";
    }
    if (reqId !== activeRequestId) return;
    statusEl.textContent = "Auto cleanup complete.";
    show();
  } catch (e) {
    if (reqId !== activeRequestId) return;
    statusEl.textContent = e.name === "AbortError" ? "Auto cleanup cancelled." : e.message;
  } finally {
    if (reqId === activeRequestId) {
      cancelBtn.hidden = true;
      cancelBtn.disabled = false;
      btn.disabled = false;
      abortController = null;
    }
  }
};

$("keepcase").onchange = show;

$("accept").onclick = () => {
  const cur = getActiveNote();
  cur.body = final;
  cur.updatedAt = Date.now();
  saveJSON("pn_notes", state.notes);
  mode(false);
  loadActiveNoteIntoUI();
  $("undo").hidden = false;
  notifications.notify({
    level: "success",
    title: "Formatting applied",
    message: "Review accepted and rendered in your note.",
    actionLabel: "Undo",
    onAction: () => $("undo").click()
  });
};

$("discard").onclick = () => {
  mode(false);
  notifications.notify({
    level: "info",
    title: "Changes discarded",
    message: "Your original note remains unchanged",
    silentToast: true
  });
};

$("undo").onclick = () => {
  const cur = getActiveNote();
  cur.body = prev;
  cur.updatedAt = Date.now();
  saveJSON("pn_notes", state.notes);
  loadActiveNoteIntoUI();
  $("undo").hidden = true;
  notifications.notify({
    level: "info",
    title: "Reverted edit",
    message: "Restored the note to its prior state."
  });
};

const editorFacade = {
  commit: () => commitActiveEditor(),
  getValue: () => getActiveBodyMarkdown(),
  focus: () => {
    if (!isMobileViewport()) liveEditor.focus();
  },
  setValue: (md, opts) => {
    if (isMobileViewport()) mobileEditor.setNote(getActiveNote(), opts);
    else liveEditor.setValue(md, opts);
  }
};

const dialogs = setupDialogs({
  $,
  editor: editorFacade,
  state,
  notify: notifications.notify,
  onNoteChanged: loadActiveNoteIntoUI,
  onRunTemplate: tpl => runAction("template", tpl)
});

/* ---------- Init ---------- */
hydrateIcons();
setupToolbarRovingFocus();
setupTestTextMenu();
setupMobileMoreMenu();
setupDrawerSwipe();
renderBackendSelect();
syncActiveViewportEditorMode();
setSidebarOpen(isMobileViewport() ? false : appearance.getState().sidebarOpen, false);
loadActiveNoteIntoUI();
