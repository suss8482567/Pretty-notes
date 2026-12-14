import { MARKED_CDN, MERMAID_CDN, PURIFY_CDN } from "./constants.js";
import { downloadText } from "./storage.js";

let previewLibsPromise = null;
let currentMermaidTheme = null;

function getResolvedIsDark() {
  const meta = document.querySelector('meta[name="color-scheme"]')?.content;
  if (meta === "dark") return true;
  if (meta === "light") return false;
  return Boolean(window.matchMedia?.("(prefers-color-scheme: dark)").matches);
}

export async function getPreviewLibs() {
  if (!previewLibsPromise) {
    previewLibsPromise = (async () => {
      const [{ marked }, { default: DOMPurify }, { default: mermaid }] = await Promise.all([
        import(/* @vite-ignore */ MARKED_CDN),
        import(/* @vite-ignore */ PURIFY_CDN),
        import(/* @vite-ignore */ MERMAID_CDN)
      ]);
      return { marked, DOMPurify, mermaid };
    })();
  }
  const libs = await previewLibsPromise;
  const isDark = getResolvedIsDark();
  const targetTheme = isDark ? "dark" : "default";
  if (currentMermaidTheme !== targetTheme) {
    libs.mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: isDark ? "base" : "default",
      themeVariables: isDark ? {
        background: "#1d1d1b",
        primaryColor: "#282825",
        primaryTextColor: "#eae7df",
        primaryBorderColor: "#54524b",
        secondaryColor: "#22293a",
        secondaryTextColor: "#eae7df",
        tertiaryColor: "#242421",
        lineColor: "#9c978c",
        textColor: "#eae7df"
      } : undefined
    });
    currentMermaidTheme = targetTheme;
  }
  return libs;
}

export async function renderMarkdownInto(container, mdText, emptyHandlers = null) {
  const trimmed = (mdText || "").trim();
  if (!trimmed) {
    if (emptyHandlers) {
      container.innerHTML = `
        <div class="empty-preview">
          <h2>Nothing to preview yet</h2>
          <p>Write in Markdown on the editor pane, or start quickly with a structured template.</p>
          <div class="row">
            <button type="button" class="ghost sm empty-tpl-btn">Browse Templates</button>
            <button type="button" class="sm empty-write-btn">Start Writing</button>
          </div>
        </div>
      `;
      container.querySelector(".empty-tpl-btn")?.addEventListener("click", emptyHandlers.onOpenTemplates);
      container.querySelector(".empty-write-btn")?.addEventListener("click", emptyHandlers.onFocusEditor);
    } else {
      container.innerHTML = '<p class="muted">Nothing to preview yet.</p>';
    }
    return;
  }

  const { marked, DOMPurify, mermaid } = await getPreviewLibs();
  const clean = DOMPurify.sanitize(marked.parse((mdText || "").replace(/^[\u200B-\u200F\uFEFF]/, "")));
  container.innerHTML = clean || '<p class="muted">Nothing to preview yet.</p>';

  const blocks = [...container.querySelectorAll("pre > code.language-mermaid")];
  for (let i = 0; i < blocks.length; i++) {
    const codeEl = blocks[i];
    const preEl = codeEl.parentElement;
    const def = codeEl.textContent.trim();
    if (!def) continue;
    try {
      const { svg } = await mermaid.render(`mmd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${i}`, def);
      const wrap = document.createElement("div");
      wrap.className = "mmd-wrap";
      wrap.innerHTML = DOMPurify.sanitize(svg, {
        USE_PROFILES: { svg: true, svgFilters: true, html: true },
        ADD_TAGS: ["foreignObject"],
        ADD_ATTR: ["xmlns"],
        HTML_INTEGRATION_POINTS: { foreignobject: true }
      });
      const dl = document.createElement("button");
      dl.type = "button";
      dl.className = "ghost sm mmd-dl";
      dl.textContent = "Download SVG";
      dl.onclick = () => downloadText(
        `diagram-${i + 1}.svg`,
        wrap.querySelector("svg")?.outerHTML || svg,
        "image/svg+xml"
      );
      wrap.appendChild(dl);
      preEl.replaceWith(wrap);
    } catch (err) {
      const errEl = document.createElement("div");
      errEl.className = "mmd-err";
      errEl.textContent = `Mermaid syntax error: ${err?.message || err}`;
      preEl.after(errEl);
    }
  }
}
