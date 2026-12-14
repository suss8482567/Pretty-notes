import {
  downloadText,
  generateId,
  loadAppearanceState,
  loadJSON,
  loadNotificationHistoryState,
  loadNotificationPrefsState,
  loadProvidersState,
  loadSelectedBackend,
  saveJSON
} from "../../shared/js/storage.js";

export {
  downloadText,
  generateId,
  loadAppearanceState,
  loadJSON,
  loadNotificationHistoryState,
  loadNotificationPrefsState,
  loadProvidersState,
  loadSelectedBackend,
  saveJSON
};

const STARTER_NOTES = [
  {
    id: "starter-launch-brief",
    body: `# Q4 Editorial Workspace Brief

Capture rough drafts quickly, keep every original word intact with **Pretty**, or click any block to edit Markdown with live preview and Mermaid diagrams baked directly into the note.

## Key Capabilities
- [x] Multi-note workspace with local browser persistence
- [x] Word-fidelity LCS diff review before accepting AI edits
- [ ] Configure Groq, OpenRouter, Ollama, or use local WebGPU

## Format Comparison
| Action | Preserves Words | Best For |
| --- | --- | --- |
| Pretty | Exact match | Turning raw dumps into structure |
| Polish | Light copy edit | Fixing typos and grammar |
| Summarize | Condenses text | Executive overview and action items |

\`\`\`mermaid
mindmap
  root((Pretty notes))
    Capture
      Quick Markdown
      Templates
    Refine
      WebGPU Router
      Diff Review
    Visualize
      Mermaid SVG
      Baked Preview
\`\`\`
`,
    updatedAt: Date.now() - 180_000
  },
  {
    id: "starter-scratchpad",
    body: `# Meeting Scratchpad

met with design and eng today need to tighten up the mobile drawer spacing check contrast in paper dark mode and test mermaid svg export before release friday
`,
    updatedAt: Date.now() - 3_600_000
  }
];

export function deriveTitle(body) {
  const line = (body || "").split("\n").find(l => l.trim());
  return line ? line.replace(/^#+\s*/, "").trim().slice(0, 34) || "Untitled note" : "Untitled note";
}

export function loadNotesState() {
  let notes = loadJSON("pn_notes", null);
  if (!Array.isArray(notes) || !notes.length) {
    let legacy = "";
    try {
      legacy = localStorage.getItem("note") || "";
    } catch {
      legacy = "";
    }
    if (legacy.trim()) {
      notes = [{ id: generateId(), body: legacy, updatedAt: Date.now() }];
    } else {
      notes = structuredClone(STARTER_NOTES);
    }
    saveJSON("pn_notes", notes);
  }
  let activeNoteId = loadJSON("pn_active_id", notes[0].id);
  if (!notes.some(n => n.id === activeNoteId)) {
    activeNoteId = notes[0].id;
  }
  return { notes, activeNoteId };
}
