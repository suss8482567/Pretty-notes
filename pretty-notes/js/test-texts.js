export const TEST_TEXT_PRESETS = [
  {
    id: "unformatted-text",
    name: "Unformatted text only",
    desc: "Plain unformatted prose paragraphs with no headings, lists, or tables.",
    body: `we spent three hours reviewing customer feedback from the autumn release and the clearest pattern across interviews was onboarding friction most new writers understood the editor within two minutes once they saw an example note yet nearly half hesitated when staring at a blank screen they were unsure whether to paste rough thoughts first or format manually from the start

another recurring theme was trust in automated cleanup people actually like automated formatting when it keeps their wording intact they immediately notice when a tool quietly rewrites names phrasing or domain terminology so showing exact word changes before saving makes a major difference in confidence especially for bilingual teams working across english french and spanish notes

finally several respondents asked for calmer reading typography when reviewing longer drafts on desktop screens narrower line lengths around seventy characters and warm low glare surfaces reduced eye fatigue compared to wide stark white panes`
  },
  {
    id: "unformatted-all",
    name: "Unformatted all modes",
    desc: "Raw messy notes combining implied sections, tasks, tabular metrics, code, and a workflow.",
    body: `q4 release readiness sync nov 18 attendees maya liam sora

overview we are moving pretty notes out of prototype into general release next tuesday primary goal is zero data loss offline reliability and crisp rendering across light and dark palettes

action items maya finish safari dialog light dismiss test by wednesday liam audit mermaid foreignobject sanitization before thursday sora verify webgpu fallback message on firefox and mobile safari

latency and size metrics browser desktop chrome webgpu 420ms cold load 85mb memory external groq llama 3.3 610ms average local ollama qwen3 4b 1.4s average

release pipeline steps start with running unit tests then run typescript check and production vite build next launch headless browser verification capture desktop and mobile screenshots and finally deploy static bundle

note from security lead always sanitize mermaid svg output with foreignobject enabled and keep localstorage keys strictly client side

sample config snippet fetch baseurl slash chat slash completions method post headers authorization bearer token`
  },
  {
    id: "formatted-text",
    name: "Formatted text only",
    desc: "Structured Markdown prose with headings, emphasis, inline code, and blockquotes (no lists or tables).",
    body: `# On Calm Writing Tools

Software built for thinking should stay out of the way until structure is genuinely needed. A quiet surface invites rough drafts, while deliberate typography makes reviewing those drafts feel effortless.

## Why Fidelity Matters

When automated tools tidy up messy notes, **preserving the author's exact voice** matters more than chasing clever phrasing. Even small substitutions—changing a product term, flattening a regional idiom, or dropping a qualifier—erode trust faster than leaving a typo behind.

> Good editing software acts like a careful typesetter: it clarifies hierarchy and rhythm without rewriting what you meant to say.

### Reading Comfort and Measure

Long-form notes read best when lines settle between *sixty-five and seventy-five characters*. Combined with steady ` + "`tabular-nums`" + ` metadata and restrained surface contrast, the page supports sustained focus rather than competing for attention.`
  },
  {
    id: "formatted-all",
    name: "Formatted all modes",
    desc: "Complete Markdown showcase with tables, checklists, lists, code, quotes, and Mermaid diagrams.",
    body: `# Product Architecture & Launch Spec

A complete multi-mode note covering prose, **interactive checklists**, structured tables, fenced code, and live Mermaid diagrams baked directly into the document.

> Every block renders inline where you read it—click any section to inspect or edit its Markdown source directly.

## Launch Checklist

- [x] Bake live Markdown and Mermaid rendering directly into the note surface
- [x] Add four Test Text presets covering formatted and unformatted modes
- [ ] Run end-to-end verification across desktop and mobile viewports

## Key Principles

1. **Zero silent rewrites:** Keep original words verifiable via word-level LCS diffing.
2. **Local-first storage:** Notes, custom templates, and appearance preferences stay in \`localStorage\`.
3. **Accessible primitives:** Native dialogs, top-layer popovers, and roving toolbar focus.

- Works offline with WebGPU models or locally via Ollama and \`llama.cpp\`
- Supports \`Paper\`, \`Slate\`, and \`Contrast\` palettes in light and dark schemes

## Mode Comparison

| Mode | Formatting | Best Use Case |
| --- | --- | --- |
| Unformatted text only | None (prose) | Testing cleanup on raw paragraphs |
| Unformatted all modes | None (mixed) | Stress-testing tables, tasks, and structure extraction |
| Formatted text only | Headings & quotes | Testing long-form typography and reading width |
| Formatted all modes | Full Markdown + Mermaid | Verifying every rendered block type |

## Sanitization Helper

\`\`\`javascript
export function sanitizeSvg(DOMPurify, svg) {
  return DOMPurify.sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true, html: true },
    ADD_TAGS: ["foreignObject"],
    ADD_ATTR: ["xmlns"],
    HTML_INTEGRATION_POINTS: { foreignobject: true }
  });
}
\`\`\`

---

## System Flow & Topic Map

\`\`\`mermaid
mindmap
  root((Pretty notes))
    Input
      Raw Text
      Formatted Markdown
      Test Presets
    Processing
      WebGPU Router
      External Providers
      LCS Diff Repair
    Output
      Baked-in Preview
      Mermaid SVG
      Markdown Export
\`\`\`

\`\`\`mermaid
pie title Note Content Distribution
  "Prose & Headings" : 45
  "Lists & Checklists" : 25
  "Tables & Code" : 15
  "Mermaid Diagrams" : 15
\`\`\`
`
  }
];

export function getTestTextPreset(id) {
  return TEST_TEXT_PRESETS.find(p => p.id === id) || null;
}
