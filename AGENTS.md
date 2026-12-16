# AGENTS.md

## Skills for this project

Do not load or use any account-level (global) skills in this project. For this repo, use only the project skills in .agents/skills.

## Project Overview

**Pretty notes** is a local-first Markdown notes workspace and multi-app launcher built with vanilla HTML, CSS, and ES modules on top of Vite. It combines a clean editorial writing surface with in-browser WebGPU AI models, external OpenAI-compatible AI providers, word-fidelity LCS diff review, interactive Markdown tables, live Mermaid diagrams, and customizable reading typography.

All notes, templates, provider configurations, appearance preferences, and notification logs persist locally in the browser's `localStorage` with zero required backend or database.

---

## Tech Stack

- **Frontend Runtime**: Vanilla JavaScript ES modules (`"type": "module"`), semantic HTML5 (`<dialog>`, Popover API), and modular CSS (`shared/styles/` + app-specific stylesheets).
- **Build & Dev Server**: Vite (`vite.config.ts`) configured as a multi-page build (`index.html` and `pretty-notes/index.html`) running on port `3000`.
- **Type Checking & Tests**: TypeScript (`tsconfig.json` with `allowJs: true`, `noEmit: true` covering `pretty-notes/` and `vite.config.ts`) and Node's built-in test runner via `tsx --test`.
- **Browser Libraries (loaded via ESM CDN)**:
  - `@huggingface/transformers` for client-side WebGPU inference and Laya Multilingual decision routing (`onnx-community/laya-multilingual-ONNX`).
  - `marked` for Markdown parsing and tokenization.
  - `DOMPurify` for sanitizing rendered HTML and Mermaid SVG output.
  - `mermaid` for rendering flowcharts, mindmaps, timelines, and charts directly inside notes.

---

## Repository Structure

```text
.
├── index.html                  # Workspace Launcher & Global Settings entry point
├── package.json                # Dev, build, and lint scripts
├── tsconfig.json               # Type-checking configuration (allowJs + test files)
├── vite.config.ts              # Multi-entry Vite build + static asset copy plugin
├── metadata.json               # App name, description, and capabilities metadata
├── public/                     # Static assets served from root
│   └── assets/
├── root/                       # Workspace Hub & Global Settings UI
│   ├── launcher.js             # Hub tabs, app registry cards, global settings forms
│   └── launcher.css            # Styles for launcher grid and settings layout
├── shared/                     # Shared foundation imported by root and workspace apps
│   ├── js/
│   │   ├── ai-constants.js     # WebGPU model IDs, CDN URLs, default external providers
│   │   ├── ai-runtime.js       # WebGPU router, local inference, and external API client
│   │   ├── app-registry.js     # Workspace app catalog and live config/storage summaries
│   │   ├── html.js             # HTML escaping helpers
│   │   ├── icons.js            # Shared SVG icon registry
│   │   ├── laya-router.js      # Laya Multilingual sequence encoder, batch collator, and ONNX runner
│   │   ├── notifications.js    # Toast center + activity history management
│   │   ├── preferences.js      # Appearance, typography, palette, and notification defaults
│   │   ├── providers-ui.js     # Provider configuration card rendering
│   │   ├── storage-inspector.js# localStorage key enumeration and export/clear helpers
│   │   ├── storage-ui.js       # Storage & downloaded model management UI
│   │   ├── storage.js          # Shared localStorage read/write helpers
│   │   └── theme.js            # Palette, color scheme, font, and motion application
│   ├── styles/
│   │   ├── tokens.css          # CSS custom properties (paper/slate/contrast, spacing, radii)
│   │   └── components.css      # Shared buttons, popovers, dialogs, and form controls
│   └── tests/
│       ├── laya-router.test.ts
│       └── shared-settings.test.ts
└── pretty-notes/               # Pretty notes application (/pretty-notes/)
    ├── index.html              # Main notes workspace shell (desktop + mobile markup)
    ├── js/
    │   ├── ai-runtime.js       # App wrapper over shared AI runtime
    │   ├── app.js              # App state, sidebar/drawer, AI actions, diff review, history
    │   ├── constants.js        # Built-in note templates and AI prompt presets
    │   ├── dialogs.js          # Template picker, diagrams sheet, and AI writing modal logic
    │   ├── diff-repair.js      # Word-level LCS alignment, repair guard, chunked diff builder
    │   ├── icons.js            # App-specific icon exports
    │   ├── live-editor.js      # Desktop block-based Markdown & interactive table editor
    │   ├── markdown-blocks.js  # Tokenized block splitting, lossless round-trip, task toggles
    │   ├── mobile-editor.js    # Mobile continuous rich-text editor & table/Mermaid cards
    │   ├── motion.js           # View Transitions, WAAPI height/row/switch & drawer swipe settle
    │   ├── notifications.js    # App wrapper over shared toast/activity system
    │   ├── preferences.js      # Note statistics, snippet derivation, and shared prefs
    │   ├── preview.js          # Lazy Markdown/DOMPurify/Mermaid rendering & SVG export
    │   ├── rich-document.js    # Rich-text segment splitting & HTML-to-Markdown conversion
    │   ├── rich-editing.js     # List continuation, indent/outdent, slash context helpers
    │   ├── storage.js          # Starter notes, title derivation, Markdown export, persistence
    │   ├── test-texts.js       # Built-in formatted/unformatted sample presets for testing
    │   └── theme.js            # App wrapper over shared theme engine
    ├── styles/
    │   ├── layout.css          # App shell, sidebar/drawer, editor/diff/AI panel layout, motion
    │   └── components.css      # Toolbar, table editor, slash menu, mobile dock, dialogs
    └── tests/
        ├── diff-repair.test.ts
        ├── motion.test.ts
        ├── preferences.test.ts
        ├── rich-document.test.ts
        ├── rich-editing.test.ts
        └── test-texts-blocks.test.ts
```

---

## Core Architecture & Features

### 1. Workspace Launcher & Global Settings (`/`)
- Displays available workspace apps (currently **Pretty notes**, with shared foundation prepared for future apps) along with live summaries of local storage and AI status.
- **Global Settings** (`#settings`) synchronizes across apps via `localStorage` keys (`pn_backend`, `pn_providers`, `pn_appearance`, `pn_notif_prefs`, `pn_downloaded_models`) and `storage` events:
  - **AI & Providers**: Choose local WebGPU models (`Auto` router powered by Laya Multilingual `onnx-community/laya-multilingual-ONNX` `fp16` with `fp32`/WASM fallback, `Qwen3.5 2B`, `Qwen3.5 0.8B`, `LFM3 1.7B`) or external OpenAI-compatible providers (`Groq`, `OpenRouter`, `Ollama`, `llama.cpp`).
  - **Appearance & Typography**: Configure color scheme (`System`, `Light`, `Dark`), surface palette (`Paper`, `Slate`, `Contrast`), editor/preview font families, reading measure, density, font size, and motion preference (`standard` vs. `reduced`).
  - **Notifications & Storage**: Toggle toast popups/sound, review activity logs, inspect tracked WebGPU downloads, and inspect/clear `localStorage` keys.

### 2. Pretty notes Editor (`/pretty-notes/`)
- **Visual Language & Palettes (`layout.css`, `components.css`, `icons.js`)**: Uses an archival ink accent across `Paper`, `Slate`, and `Contrast` (light and dark), `Literata` serif display headings, a 4px spacing scale, flattened single-surface chrome without nested button boxes, and monochrome `1.75`-stroke line icons.
- **Desktop Block Editor (`live-editor.js`)**: Splits Markdown into discrete editable blocks using `markdown-blocks.js` with lossless separators. Clicking a block opens inline Markdown editing, an interactive grid table editor (wrapping auto-sized `<textarea>` cells with `9–18ch` column widths, horizontal scroll overflow, add/delete rows & columns, column alignment, and keyboard cell navigation), or Mermaid source editing; clicking task checkboxes updates the underlying Markdown directly. Supports a `/` slash insert menu and formatting toolbar.
- **Mobile Rich Editor (`mobile-editor.js`)**: Provides a borderless editorial title (automatically hidden when a note starts with `# Heading` and has no separate stored title to avoid duplicate headings) + continuous rich-text flow (`contenteditable` synced back to Markdown via `rich-document.js`), inline interactive table and Mermaid cards with mobile header tool wrapping, a swipeable notes drawer with velocity-aware settling, a two-tier bottom formatting dock, and accessible bottom-sheet dialogs (`Writing tools`, `Insert diagram or table`).
- **Palette-Aware Mermaid Previews (`preview.js`)**: Renders diagrams using Mermaid `theme: "base"` with light/dark `themeVariables` harmonized to the active `Paper`, `Slate`, or `Contrast` palette, invalidating cached SVGs when theme settings change.
- **Templates & Test Presets**: Includes six built-in Markdown templates (`Meeting Notes`, `Study / Cornell Notes`, `Project Brief`, `Bug / Issue Report`, `Decision Matrix`, `Daily Log`), custom user-saved templates, and four built-in sample text presets for testing formatting pipelines.

### 3. AI Pipelines & Word-Fidelity Diff Review
- **Decision Routing (`laya-router.js` + `ai-runtime.js`)**: Uses `onnx-community/laya-multilingual-ONNX` (322M `mmBERT-base`, `fp16` on WebGPU with `fp32`/WASM fallback) to batch Auto language/task routing into a single forward pass, as well as power diff auto-cleanup and template matching.
- **AI Modes**: `Pretty` (structures raw notes into Markdown while preserving every original word), `Polish` (general, professional, simple, friendly), `Proofread`, `Extend`, `Summarize`, `Suggest`, `Diagram` (outputs a single `mermaid` code block), `Template` reorganization, and custom mobile prompts.
- **Diff & Repair (`diff-repair.js`)**: Uses Longest Common Subsequence (LCS) alignment to compare original vs. model text. In `pretty` mode, repair logic preserves original words/casing and rejects heavy rewrites while presenting word-level additions, modifications, and deletions in an interactive Diff Review panel (`#review`) where changes can be inspected and accepted or discarded.

### 4. Motion & Transitions (`motion.js`)
- Coordinates View Transitions (`document.startViewTransition`) for workspace ↔ diff review swaps with focus routing.
- Uses CSS `@starting-style` and `allow-discrete` transitions for dialogs, bottom sheets, backdrop scrims, the AI output panel, and a 100ms opacity-only slash menu fade.
- Uses the Web Animations API (`WAAPI`) for measured height expansion on inline tables/Mermaid cards, newly added table rows, note switches, checkbox pulses, and interruptible mobile drawer swipe settles.
- Honors both OS `prefers-reduced-motion: reduce` and the app's `data-motion="reduced"` setting by replacing movement/scale with brief opacity fades.

---

## Common Commands

- **Start development server (port 3000)**: `npm run dev`
- **Production build**: `npm run build`
- **Type-check**: `npm run lint` (`tsc --noEmit`)
- **Run unit tests**:
  ```bash
  npx tsx --test pretty-notes/tests/*.test.ts shared/tests/*.test.ts
  ```
