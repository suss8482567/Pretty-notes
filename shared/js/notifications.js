import { esc } from "./html.js";
import { getIconSvg } from "./icons.js";
import {
  formatRelativeTime,
  getToastDurationMs,
  normalizeNotificationPrefs
} from "./preferences.js";
import {
  GLOBAL_KEYS,
  loadNotificationHistoryState,
  loadNotificationPrefsState,
  saveJSON
} from "./storage.js";

const LEVEL_ICON = {
  info: "info",
  success: "success",
  warning: "warning",
  error: "error"
};

export function setupNotifications({ isEditing = null } = {}) {
  let prefs = loadNotificationPrefsState();
  let history = loadNotificationHistoryState();
  let activeToasts = [];
  let lastTriggerEl = null;
  let panelContainer = null;
  let onPanelChange = null;

  const region = document.getElementById("toastRegion");
  const announcer = document.getElementById("ariaAnnouncer");

  function syncRegionPrefs() {
    if (region) region.dataset.position = prefs.position;
  }

  function announce(text) {
    if (!text) return;
    if (typeof document.ariaNotify === "function") {
      document.ariaNotify(text);
    } else if (announcer) {
      announcer.textContent = "";
      requestAnimationFrame(() => {
        announcer.textContent = text;
      });
    }
  }

  function playSubtleChime(level) {
    if (!prefs.soundEnabled) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = level === "error" ? 330 : level === "success" ? 587 : 440;
      gain.gain.setValueAtTime(0.03, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.15);
      setTimeout(() => ctx.close?.(), 240);
    } catch {
      // Ignore blocked audio context errors without user gesture.
    }
  }

  function dismissToast(entry, restoreFocus = false) {
    if (!entry || entry.closed) return;
    entry.closed = true;
    clearTimeout(entry.timer);
    const el = entry.el;
    el.dataset.leaving = "true";

    const finalize = () => {
      el.remove();
      activeToasts = activeToasts.filter(t => t !== entry);
      if (activeToasts.length === 0 && region) {
        try {
          if (region.matches(":popover-open")) region.hidePopover?.();
        } catch {
          region.style.display = "none";
        }
      }
      if (restoreFocus) {
        if (activeToasts.length > 0) {
          activeToasts[activeToasts.length - 1].closeBtn?.focus();
        } else if (lastTriggerEl && document.contains(lastTriggerEl)) {
          lastTriggerEl.focus();
        }
      }
    };

    const reduced = document.documentElement.dataset.motion === "reduced"
      || window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    setTimeout(finalize, reduced ? 120 : 280);
  }

  function showToast({ level = "info", title, message = "", actionLabel = "", onAction = null }) {
    if (!region) return;
    if (!prefs.toastsEnabled) return;
    if (prefs.suppressInWriteMode && level !== "error" && isEditing?.()) return;
    if (document.querySelector("dialog[open]")) return;

    while (activeToasts.length >= 3) {
      dismissToast(activeToasts[0], false);
    }

    if (document.activeElement && !region.contains(document.activeElement)) {
      lastTriggerEl = document.activeElement;
    }

    const el = document.createElement("div");
    el.className = "toast-popover";
    el.dataset.level = level;

    const actionsHtml = actionLabel
      ? `<div class="toast-actions"><button type="button" class="ghost sm toast-action-btn">${esc(actionLabel)}</button></div>`
      : "";

    el.innerHTML = `
      <span class="toast-icon">${getIconSvg(LEVEL_ICON[level] || "info")}</span>
      <div class="toast-content">
        <div class="toast-title">${esc(title)}</div>
        ${message ? `<div class="toast-msg">${esc(message)}</div>` : ""}
        ${actionsHtml}
      </div>
      <button type="button" class="ghost sm toast-close" aria-label="Dismiss notification">
        <span class="btn-icon">${getIconSvg("x")}</span>
      </button>
    `;

    region.appendChild(el);
    try {
      if (!region.matches(":popover-open")) region.showPopover?.();
    } catch {
      region.style.display = "flex";
    }

    const closeBtn = el.querySelector(".toast-close");
    const entry = {
      el,
      closeBtn,
      closed: false,
      timer: null,
      duration: getToastDurationMs(level, prefs.duration),
      hovered: false,
      focused: false
    };

    const startTimer = () => {
      clearTimeout(entry.timer);
      if (entry.duration > 0 && !entry.hovered && !entry.focused && document.visibilityState === "visible") {
        entry.timer = setTimeout(() => dismissToast(entry, false), entry.duration);
      }
    };

    const pauseTimer = () => clearTimeout(entry.timer);

    el.addEventListener("mouseenter", () => {
      entry.hovered = true;
      pauseTimer();
    });
    el.addEventListener("mouseleave", () => {
      entry.hovered = false;
      startTimer();
    });
    el.addEventListener("focusin", () => {
      entry.focused = true;
      pauseTimer();
    });
    el.addEventListener("focusout", () => {
      entry.focused = el.contains(document.activeElement);
      if (!entry.focused) startTimer();
    });

    closeBtn.onclick = () => dismissToast(entry, true);

    const actionBtn = el.querySelector(".toast-action-btn");
    if (actionBtn && onAction) {
      actionBtn.onclick = () => {
        onAction();
        dismissToast(entry, false);
      };
    }

    let swipe = null;
    el.addEventListener("pointerdown", e => {
      if (e.button > 0 || swipe || e.target.closest("button, a")) return;
      swipe = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startTime: performance.now(),
        dx: 0,
        active: false
      };
      pauseTimer();
    });

    el.addEventListener("pointermove", e => {
      if (!swipe || e.pointerId !== swipe.pointerId) return;
      const dx = e.clientX - swipe.startX;
      const dy = e.clientY - swipe.startY;
      if (!swipe.active) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
          swipe = null;
          startTimer();
          return;
        }
        if (Math.abs(dx) < 8) return;
        swipe.active = true;
        el.dataset.swiping = "true";
        el.setPointerCapture?.(e.pointerId);
      }
      swipe.dx = dx;
      const opacity = Math.max(0.15, 1 - Math.abs(dx) / 220);
      el.style.transform = `translate3d(${dx}px, 0, 0)`;
      el.style.opacity = String(opacity);
    });

    const endToastSwipe = e => {
      if (!swipe || e.pointerId !== swipe.pointerId) return;
      const activeSwipe = swipe;
      swipe = null;
      delete el.dataset.swiping;
      if (!activeSwipe.active) {
        startTimer();
        return;
      }
      const elapsed = Math.max(1, performance.now() - activeSwipe.startTime);
      const velocity = Math.abs(activeSwipe.dx) / elapsed;
      if (Math.abs(activeSwipe.dx) >= 88 || velocity > 0.25) {
        el.style.transform = `translate3d(${activeSwipe.dx < 0 ? "-110%" : "110%"}, 0, 0)`;
        el.style.opacity = "0";
        dismissToast(entry, false);
      } else {
        el.style.transform = "";
        el.style.opacity = "";
        startTimer();
      }
    };
    el.addEventListener("pointerup", endToastSwipe);
    el.addEventListener("pointercancel", endToastSwipe);

    activeToasts.push(entry);
    startTimer();
    playSubtleChime(level);

    const spoken = `${title}${message ? `: ${message}` : ""}${actionLabel ? ". Actions available" : ""}`;
    announce(spoken);
  }

  function renderPanel() {
    if (!panelContainer) return;
    const historyHtml = history.length
      ? history.map(item => `
          <div class="notif-entry" data-level="${esc(item.level)}">
            <span class="notif-entry-icon">${getIconSvg(LEVEL_ICON[item.level] || "info")}</span>
            <div class="notif-entry-body">
              <div class="notif-entry-head">
                <span>${esc(item.title)}</span>
                <span class="muted tabular">${esc(formatRelativeTime(item.ts))}</span>
              </div>
              ${item.message ? `<div class="notif-entry-msg">${esc(item.message)}</div>` : ""}
            </div>
          </div>
        `).join("")
      : `<p class="muted m0">No recent notifications yet.</p>`;

    panelContainer.innerHTML = `
      <fieldset class="pref-group">
        <legend>Delivery Preferences</legend>
        <label class="pref-switch">
          <span>Show toast popups</span>
          <input type="checkbox" data-pref-check="toastsEnabled" ${prefs.toastsEnabled ? "checked" : ""}>
        </label>
        <label class="pref-switch">
          <span>Suppress non-error toasts while typing</span>
          <input type="checkbox" data-pref-check="suppressInWriteMode" ${prefs.suppressInWriteMode ? "checked" : ""}>
        </label>
        <label class="pref-switch">
          <span>Subtle audio chime</span>
          <input type="checkbox" data-pref-check="soundEnabled" ${prefs.soundEnabled ? "checked" : ""}>
        </label>
        <div class="choice-grid cols-2">
          <button type="button" class="choice-btn np-pos" data-val="bottom-right" aria-pressed="${prefs.position === "bottom-right"}">Bottom Right</button>
          <button type="button" class="choice-btn np-pos" data-val="top-right" aria-pressed="${prefs.position === "top-right"}">Top Right</button>
        </div>
        <div class="choice-grid">
          <button type="button" class="choice-btn np-dur" data-val="short" aria-pressed="${prefs.duration === "short"}">Short (2.8s)</button>
          <button type="button" class="choice-btn np-dur" data-val="standard" aria-pressed="${prefs.duration === "standard"}">Standard (4.5s)</button>
          <button type="button" class="choice-btn np-dur" data-val="persistent" aria-pressed="${prefs.duration === "persistent"}">Sticky</button>
        </div>
        <div class="row row-between">
          <span class="muted">Errors always stay visible until dismissed.</span>
          <button type="button" class="ghost sm np-test-btn">Send Test Toast</button>
        </div>
      </fieldset>

      <div class="row row-between">
        <strong>Recent Activity (${history.length})</strong>
        <div class="row">
          <button type="button" class="ghost sm np-clear-btn" ${history.length ? "" : "disabled"}>Clear Log</button>
        </div>
      </div>
      <div class="notif-history">${historyHtml}</div>
    `;

    panelContainer.querySelectorAll("[data-pref-check]").forEach(cb => {
      cb.onchange = e => updatePrefs({ [cb.dataset.prefCheck]: e.target.checked });
    });

    panelContainer.querySelectorAll(".np-pos").forEach(b => {
      b.onclick = () => updatePrefs({ position: b.dataset.val });
    });
    panelContainer.querySelectorAll(".np-dur").forEach(b => {
      b.onclick = () => updatePrefs({ duration: b.dataset.val });
    });

    const testBtn = panelContainer.querySelector(".np-test-btn");
    if (testBtn) {
      testBtn.onclick = () => {
        notify({
          level: "info",
          title: "Sample notification",
          message: "Toast placement, timing, and focus handling are working."
        });
      };
    }

    const clearBtn = panelContainer.querySelector(".np-clear-btn");
    if (clearBtn) {
      clearBtn.onclick = () => {
        history = [];
        saveJSON(GLOBAL_KEYS.notifHistory, []);
        renderPanel();
        onPanelChange?.(prefs, history);
      };
    }
  }

  function updatePrefs(patch) {
    prefs = normalizeNotificationPrefs({ ...prefs, ...patch });
    saveJSON(GLOBAL_KEYS.notifPrefs, prefs);
    syncRegionPrefs();
    renderPanel();
    onPanelChange?.(prefs, history);
  }

  function notify({
    level = "info",
    title,
    message = "",
    actionLabel = "",
    onAction = null,
    silentToast = false
  }) {
    const record = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ts: Date.now(),
      level,
      title,
      message
    };
    history = [record, ...history].slice(0, 40);
    saveJSON(GLOBAL_KEYS.notifHistory, history);

    if (!silentToast) {
      showToast({ level, title, message, actionLabel, onAction });
    }
    renderPanel();
    onPanelChange?.(prefs, history);
  }

  function mountPanel(container, { onUpdated = null } = {}) {
    panelContainer = container;
    onPanelChange = onUpdated;
    renderPanel();
  }

  function reloadFromStorage() {
    prefs = loadNotificationPrefsState();
    history = loadNotificationHistoryState();
    syncRegionPrefs();
    renderPanel();
  }

  window.addEventListener("storage", e => {
    if (e.key === GLOBAL_KEYS.notifPrefs || e.key === GLOBAL_KEYS.notifHistory) {
      reloadFromStorage();
      onPanelChange?.(prefs, history);
    }
  });
  window.addEventListener("pageshow", reloadFromStorage);

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      for (const entry of activeToasts) {
        if (!entry.hovered && !entry.focused && entry.duration > 0) {
          clearTimeout(entry.timer);
          entry.timer = setTimeout(() => dismissToast(entry, false), entry.duration);
        }
      }
    } else {
      for (const entry of activeToasts) clearTimeout(entry.timer);
    }
  });

  syncRegionPrefs();

  return {
    notify,
    mountPanel,
    getPrefs: () => prefs,
    getHistory: () => history
  };
}
