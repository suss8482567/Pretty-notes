import { WEBGPU_BACKEND_OPTIONS } from "./ai-constants.js";
import { esc } from "./html.js";
import { GLOBAL_KEYS, loadProvidersState, loadSelectedBackend, saveJSON } from "./storage.js";

export function renderBackendOptions(selectEl, providers, selectedBackend) {
  if (!selectEl) return selectedBackend;
  selectEl.innerHTML = "";

  const grpLocal = document.createElement("optgroup");
  grpLocal.label = "In-Browser WebGPU";
  for (const opt of WEBGPU_BACKEND_OPTIONS) {
    const o = document.createElement("option");
    o.value = opt.value;
    o.textContent = opt.label;
    grpLocal.appendChild(o);
  }
  selectEl.appendChild(grpLocal);

  const grpExt = document.createElement("optgroup");
  grpExt.label = "External / Local Servers";
  for (const [k, p] of Object.entries(providers)) {
    const o = document.createElement("option");
    o.value = `ext:${k}`;
    const ready = !p.needsKey || !!p.apiKey;
    o.textContent = `${p.name}: ${p.model || "unset"}${ready ? "" : " (needs key)"}`;
    grpExt.appendChild(o);
  }
  selectEl.appendChild(grpExt);

  if ([...selectEl.options].some(o => o.value === selectedBackend)) {
    selectEl.value = selectedBackend;
    return selectedBackend;
  }
  selectEl.value = "auto";
  return "auto";
}

export function mountAiSettings({
  backendSelect = null,
  providerCardsContainer,
  notify = null,
  onChanged = null
}) {
  let providers = loadProvidersState();
  let selectedBackend = loadSelectedBackend();

  function syncBackendSelect() {
    selectedBackend = renderBackendOptions(backendSelect, providers, selectedBackend);
  }

  function renderCards() {
    if (!providerCardsContainer) return;
    providerCardsContainer.innerHTML = "";

    for (const [key, p] of Object.entries(providers)) {
      const isDefault = selectedBackend === `ext:${key}`;
      const ready = (!p.needsKey || !!p.apiKey) && !!p.model?.trim() && !!p.baseUrl?.trim();
      const statusText = isDefault
        ? "Active default"
        : ready
          ? "Ready"
          : p.needsKey && !p.apiKey
            ? "Needs API key"
            : "Needs model ID";

      const card = document.createElement("div");
      card.className = "provider-item grid";
      card.innerHTML = `
        <h4>
          <span>${esc(p.name)} <span class="muted tabular" style="font-weight:500">· ${esc(statusText)}</span></span>
          <button type="button" class="${isDefault ? "sm" : "ghost sm"} use-btn" aria-pressed="${isDefault ? "true" : "false"}">${isDefault ? "Default" : "Set as Default"}</button>
        </h4>
        <div class="row">
          <input type="url" class="p-url field-grow" value="${esc(p.baseUrl)}" placeholder="Base URL (/v1)" aria-label="${esc(p.name)} Base URL">
          <input type="password" class="p-key field-grow-sm" value="${esc(p.apiKey || "")}" placeholder="${p.needsKey ? "API Key" : "API Key (optional)"}" aria-label="${esc(p.name)} API Key">
        </div>
        <div class="row">
          <input type="text" class="p-model field-grow" list="dl-${key}" value="${esc(p.model)}" placeholder="Model ID" aria-label="${esc(p.name)} Model ID">
          <datalist id="dl-${key}"></datalist>
          <button type="button" class="ghost sm fetch-btn" aria-label="Fetch models for ${esc(p.name)}">Fetch Models</button>
        </div>
        <div class="muted p-msg"></div>
      `;

      const saveFields = () => {
        p.baseUrl = card.querySelector(".p-url").value.trim();
        p.apiKey = card.querySelector(".p-key").value.trim();
        p.model = card.querySelector(".p-model").value.trim();
        saveJSON(GLOBAL_KEYS.providers, providers);
        syncBackendSelect();
        onChanged?.({ providers, selectedBackend });
      };

      card.querySelectorAll("input").forEach(inp => {
        inp.onchange = () => {
          saveFields();
          renderCards();
        };
      });

      card.querySelector(".use-btn").onclick = () => {
        saveFields();
        selectedBackend = `ext:${key}`;
        saveJSON(GLOBAL_KEYS.backend, selectedBackend);
        syncBackendSelect();
        renderCards();
        onChanged?.({ providers, selectedBackend });
        notify?.({
          level: "success",
          title: "Default AI updated",
          message: `Switched default backend to ${p.name} (${p.model || "unset"}).`
        });
      };

      card.querySelector(".fetch-btn").onclick = async () => {
        saveFields();
        const msg = card.querySelector(".p-msg");
        msg.textContent = "Fetching models…";
        try {
          const headers = p.apiKey ? { Authorization: `Bearer ${p.apiKey}` } : {};
          const r = await fetch(`${p.baseUrl.replace(/\/+$/, "")}/models`, { headers });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          const data = await r.json();
          const ids = (data.data || data.models || []).map(m => m.id || m.name).filter(Boolean).slice(0, 80);
          const dl = card.querySelector(`#dl-${key}`);
          dl.innerHTML = ids.map(id => `<option value="${esc(id)}">`).join("");
          if (ids.length && !ids.includes(p.model)) {
            p.model = ids[0];
            card.querySelector(".p-model").value = ids[0];
            saveFields();
          }
          msg.textContent = `Loaded ${ids.length} model(s). Pick from the Model ID field.`;
        } catch (err) {
          msg.textContent = `Failed: ${err.message}${p.isOllama ? ' (check OLLAMA_ORIGINS="*")' : ""}`;
        }
      };

      providerCardsContainer.appendChild(card);
    }
  }

  if (backendSelect) {
    backendSelect.onchange = () => {
      selectedBackend = backendSelect.value;
      saveJSON(GLOBAL_KEYS.backend, selectedBackend);
      renderCards();
      onChanged?.({ providers, selectedBackend });
      notify?.({
        level: "success",
        title: "Default AI updated",
        message: "Shared default AI backend saved across workspace apps."
      });
    };
  }

  window.addEventListener("storage", e => {
    if (e.key === GLOBAL_KEYS.providers || e.key === GLOBAL_KEYS.backend) {
      providers = loadProvidersState();
      selectedBackend = loadSelectedBackend();
      syncBackendSelect();
      renderCards();
      onChanged?.({ providers, selectedBackend });
    }
  });

  syncBackendSelect();
  renderCards();

  return {
    refresh() {
      providers = loadProvidersState();
      selectedBackend = loadSelectedBackend();
      syncBackendSelect();
      renderCards();
    }
  };
}
