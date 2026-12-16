import {
  CLASSIFIER_ID,
  CLASSIFIER_LABEL,
  LFM3_OTHER_LANGUAGE_OPTION,
  LFM3_SUPPORTED_LANGUAGES,
  TF,
  WEBGPU_MODELS
} from "./ai-constants.js";
import { createLayaRunner } from "./laya-router.js";
import { recordDownloadedModel } from "./storage.js";

let classifierInstance = null;
let classifierPromise = null;
let classifierDtype = "fp16";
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
    recordDownloadedModel({
      id: CLASSIFIER_ID,
      key: "classifier",
      label: CLASSIFIER_LABEL,
      kind: "classifier",
      dtype: classifierDtype
    });
    return classifierInstance;
  }

  const safeStatus = msg => {
    if (!signal?.aborted) onStatus?.(msg);
  };

  if (!classifierPromise) {
    const tracker = makeProgressTracker("Downloading decision model", msg => safeStatus(msg), signal);
    classifierPromise = (async () => {
      safeStatus("Loading Laya decision model…");
      const T = await getTF();

      let hasGpu = false;
      let hasF16 = false;
      if (navigator.gpu) {
        try {
          const adapter = await navigator.gpu.requestAdapter();
          hasGpu = Boolean(adapter);
          hasF16 = Boolean(adapter?.features.has("shader-f16"));
        } catch {
          hasGpu = false;
        }
      }

      const candidates = hasGpu
        ? (hasF16
            ? [
                { device: "webgpu", dtype: "fp16" },
                { device: "webgpu", dtype: "fp32" },
                { device: "wasm", dtype: "fp32" }
              ]
            : [
                { device: "webgpu", dtype: "fp32" },
                { device: "wasm", dtype: "fp32" }
              ])
        : [{ device: "wasm", dtype: "fp32" }];

      const config = await T.AutoConfig.from_pretrained(CLASSIFIER_ID);
      const tokenizer = await T.AutoTokenizer.from_pretrained(CLASSIFIER_ID, {
        progress_callback: tracker.callback
      });

      let model;
      let usedDtype = candidates[0].dtype;
      for (let i = 0; i < candidates.length; i++) {
        try {
          usedDtype = candidates[i].dtype;
          model = await T.AutoModel.from_pretrained(CLASSIFIER_ID, {
            config,
            dtype: candidates[i].dtype,
            device: candidates[i].device,
            progress_callback: tracker.callback
          });
          break;
        } catch (e) {
          if (i === candidates.length - 1) throw e;
        }
      }

      const clf = createLayaRunner({
        model,
        tokenizer,
        config,
        Tensor: T.Tensor
      });
      classifierDtype = usedDtype;

      const stats = tracker.getStats();
      recordDownloadedModel({
        id: CLASSIFIER_ID,
        key: "classifier",
        label: CLASSIFIER_LABEL,
        kind: "classifier",
        dtype: usedDtype,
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

export function buildAutoRoutingQuestions() {
  const langOptions = [...LFM3_SUPPORTED_LANGUAGES, LFM3_OTHER_LANGUAGE_OPTION];
  const taskLabels = [
    "code, technical syntax, or structured tabular data",
    "multi-paragraph prose, detailed notes, or mixed topics",
    "a brief list, short reminder, or quick memo"
  ];
  return {
    langOptions,
    taskLabels,
    questions: [
      {
        type: "choice",
        instructions: "Respond: what language is this?",
        options: langOptions,
        descriptions: {
          [LFM3_OTHER_LANGUAGE_OPTION]: "another language not listed"
        }
      },
      {
        type: "noul",
        instructions: "Is this document tricky?",
        descriptions: {
          true: "yes, it contains code, tables, technical syntax, dense multi-paragraph prose, mixed topics, or messy unformatted text that needs careful structuring",
          false: "no, it is a short, simple note, brief list, reminder, or quick memo"
        }
      },
      {
        type: "choice",
        instructions: "What kind of note is this?",
        options: taskLabels
      }
    ]
  };
}

export function pickAutoModel({ text, langRes, trickyRes, taskRes, taskLabels }) {
  const detectedLanguage = langRes?.labels?.[0] || LFM3_OTHER_LANGUAGE_OPTION;
  const supportsLFM3 = detectedLanguage !== LFM3_OTHER_LANGUAGE_OPTION;
  const isTricky = trickyRes ? trickyRes.labels?.[0] === "true" : true;
  const top = taskRes?.labels?.[0];
  const hasCodeOrTable = /```|\|.+\|/.test(text);

  let key = "qwen08b";
  if (isTricky) {
    if (top === taskLabels[0] || hasCodeOrTable) {
      key = "qwen2b";
    } else {
      key = supportsLFM3 ? "lfm3" : "qwen2b";
    }
  }
  return { key, detectedLanguage, supportsLFM3, isTricky };
}

export async function routeModel(text, signal, onStatus) {
  const sample = text.slice(0, 1800);
  const clf = await loadClassifier(onStatus, signal);
  checkAborted(signal);
  if (!signal?.aborted) onStatus?.("Routing input…");

  const { taskLabels, questions } = buildAutoRoutingQuestions();
  const [langRes, trickyRes, taskRes] = await raceWithAbort(clf.decide(sample, questions), signal);
  checkAborted(signal);

  const { key, detectedLanguage } = pickAutoModel({ text, langRes, trickyRes, taskRes, taskLabels });
  if (!signal?.aborted) {
    onStatus?.(`Auto detected ${detectedLanguage} → selected ${WEBGPU_MODELS[key].label}…`);
  }
  return key;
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
