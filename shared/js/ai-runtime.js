import { CLASSIFIER_ID, TF, WEBGPU_MODELS } from "./ai-constants.js";
import { recordDownloadedModel } from "./storage.js";

let classifierInstance = null;
let classifierPromise = null;
let activeGen = null;
const genLoadPromises = new Map();
let tfPromise = null;

export const checkAborted = signal => {
  if (signal?.aborted) throw new DOMException("Cancelled.", "AbortError");
};

export function raceWithAbort(promise, signal, onAbort = null) {
  if (!signal) return promise;
  if (signal.aborted) {
    try {
      onAbort?.();
    } catch {
      // Ignore abort hook errors.
    }
    return Promise.reject(new DOMException("Cancelled.", "AbortError"));
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    const handleAbort = () => {
      if (settled) return;
      settled = true;
      try {
        onAbort?.();
      } catch {
        // Ignore abort hook errors.
      }
      reject(new DOMException("Cancelled.", "AbortError"));
    };
    signal.addEventListener("abort", handleAbort, { once: true });
    Promise.resolve(promise).then(
      val => {
        if (settled) return;
        settled = true;
        signal.removeEventListener("abort", handleAbort);
        resolve(val);
      },
      err => {
        if (settled) return;
        settled = true;
        signal.removeEventListener("abort", handleAbort);
        reject(err);
      }
    );
  });
}

const getTF = () => tfPromise || (tfPromise = import(/* @vite-ignore */ TF));

function makeProgressTracker(prefix, onStatus, signal) {
  const files = {};
  return {
    callback: p => {
      if (p.status === "progress" && p.total) {
        files[p.file] = [p.loaded, p.total];
        if (!signal?.aborted) {
          let l = 0;
          let t = 0;
          for (const [a, b] of Object.values(files)) {
            l += a;
            t += b;
          }
          onStatus?.(`${prefix} ${Math.round((100 * l) / t)}%`);
        }
      } else if (p.status === "done" && !signal?.aborted) {
        onStatus?.(`${prefix} ready…`);
      }
    },
    getStats: () => {
      const entries = Object.values(files);
      const totalBytes = entries.reduce((sum, [, total]) => sum + (Number(total) || 0), 0);
      return { fileCount: entries.length, totalBytes };
    }
  };
}

function createInterruptibleStoppingCriteria(T, signal) {
  if (!signal || !T?.InterruptableStoppingCriteria) return null;
  try {
    const criteria = new T.InterruptableStoppingCriteria();
    const stop = () => {
      try {
        criteria.interrupt();
      } catch {
        // Ignore stopping criteria cleanup errors.
      }
    };
    if (signal.aborted) stop();
    else signal.addEventListener("abort", stop, { once: true });
    return {
      criteria,
      cleanup: () => signal.removeEventListener("abort", stop)
    };
  } catch {
    return null;
  }
}

export async function loadClassifier(onStatus, signal = null) {
  checkAborted(signal);
  if (classifierInstance) {
    recordDownloadedModel({ id: CLASSIFIER_ID, key: "classifier", label: "Zero-shot Router", kind: "classifier", dtype: "q8" });
    return classifierInstance;
  }

  const safeStatus = msg => {
    if (!signal?.aborted) onStatus?.(msg);
  };

  if (!classifierPromise) {
    const tracker = makeProgressTracker("Downloading decision model", msg => safeStatus(msg), signal);
    classifierPromise = (async () => {
      safeStatus("Loading decision model…");
      const T = await getTF();
      const clf = await T.pipeline("zero-shot-classification", CLASSIFIER_ID, {
        dtype: "q8",
        progress_callback: tracker.callback
      });
      const stats = tracker.getStats();
      recordDownloadedModel({
        id: CLASSIFIER_ID,
        key: "classifier",
        label: "Zero-shot Router",
        kind: "classifier",
        dtype: "q8",
        ...stats
      });
      classifierInstance = clf;
      classifierPromise = null;
      return clf;
    })().catch(e => {
      classifierPromise = null;
      throw e;
    });
  }

  return raceWithAbort(classifierPromise, signal);
}

export async function getWebGPUInfo() {
  if (!navigator.gpu) {
    throw new Error("WebGPU isn't available in this browser (configure an external provider in Global Settings).");
  }
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error("No WebGPU adapter found.");
  return { hasF16: adapter.features.has("shader-f16") };
}

export async function loadGen(key, signal, onStatus) {
  checkAborted(signal);
  const M = WEBGPU_MODELS[key];
  if (activeGen?.key === key) {
    recordDownloadedModel({ id: M.id, key, label: M.label, kind: "webgpu" });
    return activeGen.fn;
  }

  const safeStatus = msg => {
    if (!signal?.aborted) onStatus?.(msg);
  };

  let task = genLoadPromises.get(key);
  if (!task) {
    task = (async () => {
      const { hasF16 } = await getWebGPUInfo();
      navigator.storage?.persist?.();

      if (activeGen && activeGen.key !== key) {
        safeStatus(`Unloading ${WEBGPU_MODELS[activeGen.key].label}…`);
        try {
          await activeGen.dispose();
        } catch {
          // Ignore disposal errors when switching models.
        }
        activeGen = null;
      }

      safeStatus("Loading model library…");
      const T = await getTF();
      const dtypes = hasF16 ? ["q4f16", "q4"] : ["q4", "q4f16"];
      const tracker = makeProgressTracker(`Downloading ${M.label}`, msg => safeStatus(msg), signal);
      let usedDtype = dtypes[0];
      let entry;

      if (!M.qwen) {
        let g;
        for (let i = 0; i < dtypes.length; i++) {
          try {
            usedDtype = dtypes[i];
            g = await T.pipeline("text-generation", M.id, {
              dtype: usedDtype,
              device: "webgpu",
              progress_callback: tracker.callback
            });
            break;
          } catch (e) {
            if (i === dtypes.length - 1) throw e;
          }
        }
        entry = {
          key,
          dispose: () => g.dispose(),
          fn: async (system, user, n, runSignal) => {
            checkAborted(runSignal);
            const stop = createInterruptibleStoppingCriteria(T, runSignal);
            try {
              const genPromise = g(
                [{ role: "system", content: system }, { role: "user", content: user }],
                {
                  max_new_tokens: n,
                  do_sample: false,
                  tokenizer_encode_kwargs: { enable_thinking: false },
                  ...(stop ? { stopping_criteria: [stop.criteria] } : {})
                }
              );
              const res = await raceWithAbort(genPromise, runSignal);
              return res[0].generated_text.at(-1).content;
            } finally {
              stop?.cleanup();
            }
          }
        };
      } else {
        const tok = await T.AutoTokenizer.from_pretrained(M.id);
        let model;
        for (let i = 0; i < dtypes.length; i++) {
          try {
            usedDtype = dtypes[i];
            model = await T.Qwen3_5ForCausalLM.from_pretrained(M.id, {
              device: "webgpu",
              dtype: { embed_tokens: usedDtype, decoder_model_merged: usedDtype },
              progress_callback: tracker.callback
            });
            break;
          } catch (e) {
            if (i === dtypes.length - 1) throw e;
          }
        }
        entry = {
          key,
          dispose: () => model.dispose(),
          fn: async (system, user, n, runSignal) => {
            checkAborted(runSignal);
            const stop = createInterruptibleStoppingCriteria(T, runSignal);
            try {
              const inp = tok.apply_chat_template(
                [{ role: "system", content: system }, { role: "user", content: user }],
                { add_generation_prompt: true, return_dict: true, enable_thinking: false }
              );
              const genPromise = model.generate({
                ...inp,
                max_new_tokens: n,
                do_sample: false,
                ...(stop ? { stopping_criteria: [stop.criteria] } : {})
              });
              const out = await raceWithAbort(genPromise, runSignal);
              return tok.batch_decode(out.slice(null, [inp.input_ids.dims.at(-1), null]), { skip_special_tokens: true })[0]
                .replace(/<think>[\s\S]*?(<\/think>|$)/g, "");
            } finally {
              stop?.cleanup();
            }
          }
        };
      }

      const stats = tracker.getStats();
      recordDownloadedModel({
        id: M.id,
        key,
        label: M.label,
        kind: "webgpu",
        dtype: usedDtype,
        ...stats
      });

      activeGen = entry;
      genLoadPromises.delete(key);
      return entry.fn;
    })().catch(e => {
      genLoadPromises.delete(key);
      throw e;
    });

    genLoadPromises.set(key, task);
  }

  return raceWithAbort(task, signal);
}

export async function routeModel(text, signal, onStatus) {
  const sample = text.slice(0, 1200);
  let supportsLFM3;

  if (/[ăășțĂȘȚ]|\p{Script=Greek}|\p{Script=Hebrew}|\p{Script=Bengali}/u.test(sample)) {
    supportsLFM3 = false;
  } else if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Arabic}\p{Script=Thai}\p{Script=Devanagari}]/u.test(sample)) {
    supportsLFM3 = true;
  }

  const clf = await loadClassifier(onStatus, signal);
  checkAborted(signal);
  if (!signal?.aborted) onStatus?.("Routing input…");

  if (supportsLFM3 === undefined) {
    const langLabels = [
      "written in English, Spanish, French, German, Italian, Portuguese, Polish, or Russian",
      "written in Vietnamese or Indonesian",
      "written in Romanian, Turkish, Dutch, Ukrainian, Swedish, Czech, Hungarian, or another language"
    ];
    const langRes = await raceWithAbort(
      clf(sample, langLabels, { hypothesis_template: "This note is {}." }),
      signal
    );
    checkAborted(signal);
    supportsLFM3 = langRes.labels[0] !== langLabels[2] && langRes.scores[0] >= 0.58;
  }

  const taskLabels = [
    "code, technical syntax, or structured tabular data",
    "multi-paragraph prose, detailed notes, or mixed topics",
    "a brief list, short reminder, or quick memo"
  ];
  const res = await raceWithAbort(
    clf(sample, taskLabels, { hypothesis_template: "This note is {}." }),
    signal
  );
  checkAborted(signal);
  const top = res.labels[0];
  const hasCodeOrTable = /```|\|.+\|/.test(text);

  if (top === taskLabels[0] && (text.length >= 140 || hasCodeOrTable)) return "qwen2b";
  if (top === taskLabels[1] || text.length > 1600) return supportsLFM3 ? "lfm3" : "qwen2b";
  return "qwen08b";
}

export async function callOpenAICompat(p, system, user, maxTokens, signal, appTitle = "Workspace") {
  checkAborted(signal);
  if (p.needsKey && !p.apiKey) throw new Error(`Add your ${p.name} API key in Global Settings.`);
  if (!p.model?.trim()) throw new Error(`Set a model ID for ${p.name} in Global Settings.`);

  const headers = { "Content-Type": "application/json" };
  if (p.apiKey) headers["Authorization"] = `Bearer ${p.apiKey}`;
  if (p.baseUrl.includes("openrouter.ai")) {
    headers["HTTP-Referer"] = location.origin === "null" ? "https://pretty-notes.local" : location.origin;
    headers["X-Title"] = appTitle;
  }

  const body = {
    model: p.model.trim(),
    messages: [{ role: "system", content: system }, { role: "user", content: user }],
    temperature: 0.1,
    max_tokens: maxTokens
  };
  if (p.isOllama) body.reasoning_effort = "none";

  const res = await fetch(`${p.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal
  });
  checkAborted(signal);
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`${p.name} HTTP ${res.status}${txt ? `: ${txt.slice(0, 140)}` : ""}`);
  }
  const data = await raceWithAbort(res.json(), signal);
  checkAborted(signal);
  if (data.error) throw new Error(data.error.message || JSON.stringify(data.error));
  return (data.choices?.[0]?.message?.content || "").replace(/<think>[\s\S]*?(<\/think>|$)/g, "");
}

export async function resolveRunner({ selectedBackend, providers, text, signal, onStatus, appTitle = "Workspace" }) {
  checkAborted(signal);
  if (selectedBackend.startsWith("ext:")) {
    const key = selectedBackend.slice(4);
    const p = providers[key];
    if (!p) throw new Error("Selected external provider is not configured. Check Global Settings.");
    return {
      isExternal: true,
      label: `${p.name} (${p.model})`,
      run: (sys, usr, maxTok) => callOpenAICompat(p, sys, usr, maxTok, signal, appTitle)
    };
  }
  let key = selectedBackend;
  if (!WEBGPU_MODELS[key] && key !== "auto") {
    key = "auto";
  }
  if (key === "auto") {
    key = await routeModel(text, signal, onStatus);
    checkAborted(signal);
    onStatus?.(`Auto selected ${WEBGPU_MODELS[key].label}…`);
  }
  const fn = await loadGen(key, signal, onStatus);
  checkAborted(signal);
  return {
    isExternal: false,
    label: WEBGPU_MODELS[key].label,
    run: (sys, usr, maxTok) => fn(sys, usr, maxTok, signal)
  };
}

export function getBackendDisplayLabel(selectedBackend, providers = {}) {
  if (!selectedBackend || selectedBackend === "auto") return "Auto (WebGPU Router)";
  if (WEBGPU_MODELS[selectedBackend]) return `${WEBGPU_MODELS[selectedBackend].label} (WebGPU)`;
  if (selectedBackend.startsWith("ext:")) {
    const p = providers[selectedBackend.slice(4)];
    if (p) return `${p.name}: ${p.model || "unset"}`;
  }
  return "Auto (WebGPU Router)";
}
