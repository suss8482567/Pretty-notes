const attrs = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

export const SVG_ICONS = {
  brand: `<svg ${attrs}><path d="M5 4h10l4 4v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z"/><path d="M14 4v5h5"/><path d="M8 13h8"/><path d="M8 17h5"/></svg>`,
  home: `<svg ${attrs}><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h5v-6h4v6h5V9.5"/></svg>`,
  grid: `<svg ${attrs}><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>`,
  cards: `<svg ${attrs}><rect x="5" y="6" width="14" height="14" rx="2"/><path d="M9 3h10a2 2 0 0 1 2 2v11"/></svg>`,
  arrowRight: `<svg ${attrs}><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></svg>`,
  external: `<svg ${attrs}><path d="M14 5h5v5"/><path d="M10 14 19 5"/><path d="M19 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4"/></svg>`,
  sidebar: `<svg ${attrs}><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/></svg>`,
  plus: `<svg ${attrs}><path d="M12 5v14"/><path d="M5 12h14"/></svg>`,
  trash: `<svg ${attrs}><path d="M4 7h16"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"/><path d="M9 7V4h6v3"/></svg>`,
  download: `<svg ${attrs}><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/></svg>`,
  search: `<svg ${attrs}><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`,
  duplicate: `<svg ${attrs}><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
  edit: `<svg ${attrs}><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`,
  columns: `<svg ${attrs}><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/></svg>`,
  eye: `<svg ${attrs}><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/></svg>`,
  layout: `<svg ${attrs}><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18"/><path d="M10 10v10"/></svg>`,
  h1: `<svg ${attrs}><path d="M4 6v12"/><path d="M12 6v12"/><path d="M4 12h8"/><path d="m16 10 2-2v10"/></svg>`,
  h2: `<svg ${attrs}><path d="M3 6v12"/><path d="M10 6v12"/><path d="M3 12h7"/><path d="M14 10a2.5 2.5 0 0 1 5 0c0 2-5 3.5-5 8h5"/></svg>`,
  bold: `<svg ${attrs}><path d="M6 4h7a4 4 0 0 1 0 8H6z"/><path d="M6 12h8a4 4 0 0 1 0 8H6z"/></svg>`,
  italic: `<svg ${attrs}><path d="M14 4h6"/><path d="M4 20h6"/><path d="M15 4 9 20"/></svg>`,
  list: `<svg ${attrs}><path d="M9 6h11"/><path d="M9 12h11"/><path d="M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/></svg>`,
  checklist: `<svg ${attrs}><path d="m4 7 2 2 3-3"/><path d="m4 17 2 2 3-3"/><path d="M12 7h8"/><path d="M12 17h8"/></svg>`,
  quote: `<svg ${attrs}><path d="M10 7H6a2 2 0 0 0-2 2v3h4v5H4"/><path d="M20 7h-4a2 2 0 0 0-2 2v3h4v5h-4"/></svg>`,
  code: `<svg ${attrs}><path d="m8 7-5 5 5 5"/><path d="m16 7 5 5-5 5"/><path d="m14 4-4 16"/></svg>`,
  table: `<svg ${attrs}><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18"/><path d="M3 15h18"/><path d="M10 4v16"/></svg>`,
  mindmap: `<svg ${attrs}><circle cx="12" cy="12" r="3"/><circle cx="5" cy="6" r="2"/><circle cx="19" cy="6" r="2"/><circle cx="5" cy="18" r="2"/><circle cx="19" cy="18" r="2"/><path d="M9.7 10.3 6.6 7.4"/><path d="M14.3 10.3 17.4 7.4"/><path d="M9.7 13.7 6.6 16.6"/><path d="M14.3 13.7 17.4 16.6"/></svg>`,
  chart: `<svg ${attrs}><circle cx="12" cy="12" r="9"/><path d="M12 3v9l7.5 4.5"/></svg>`,
  settings: `<svg ${attrs}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>`,
  sparkles: `<svg ${attrs}><path d="M12 3l1.8 4.6L18.5 9.5l-4.7 1.9L12 16l-1.8-4.6L5.5 9.5l4.7-1.9L12 3z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z"/></svg>`,
  wand: `<svg ${attrs}><path d="m15 4 5 5L8 21l-5-5Z"/><path d="m12 7 5 5"/><path d="M5 3v4"/><path d="M3 5h4"/><path d="M19 15v4"/><path d="M17 17h4"/></svg>`,
  summary: `<svg ${attrs}><path d="M4 6h16"/><path d="M4 11h12"/><path d="M4 16h8"/></svg>`,
  lightbulb: `<svg ${attrs}><path d="M9 18h6"/><path d="M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.7.5 1.1 1.3 1.2 2.1h4.6c.1-.8.5-1.6 1.2-2.1A6 6 0 0 0 12 3Z"/></svg>`,
  cpu: `<svg ${attrs}><rect x="6" y="6" width="12" height="12" rx="2"/><rect x="10" y="10" width="4" height="4"/><path d="M9 2v4"/><path d="M15 2v4"/><path d="M9 18v4"/><path d="M15 18v4"/><path d="M2 9h4"/><path d="M2 15h4"/><path d="M18 9h4"/><path d="M18 15h4"/></svg>`,
  undo: `<svg ${attrs}><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>`,
  check: `<svg ${attrs}><path d="m5 12 5 5L20 7"/></svg>`,
  x: `<svg ${attrs}><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`,
  copy: `<svg ${attrs}><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
  append: `<svg ${attrs}><path d="M12 5v14"/><path d="M5 12h14"/><path d="M4 19h5"/></svg>`,
  refresh: `<svg ${attrs}><path d="M21 12a9 9 0 0 0-15.4-6.4L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 15.4 6.4L21 16"/><path d="M16 16h5v5"/></svg>`,
  sliders: `<svg ${attrs}><path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/><circle cx="9" cy="6" r="2" fill="var(--panel)"/><circle cx="15" cy="12" r="2" fill="var(--panel)"/><circle cx="11" cy="18" r="2" fill="var(--panel)"/></svg>`,
  sun: `<svg ${attrs}><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.9 4.9 1.4 1.4"/><path d="m17.7 17.7 1.4 1.4"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.3 17.7-1.4 1.4"/><path d="m19.1 4.9-1.4 1.4"/></svg>`,
  moon: `<svg ${attrs}><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z"/></svg>`,
  monitor: `<svg ${attrs}><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8"/><path d="M12 16v4"/></svg>`,
  bell: `<svg ${attrs}><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>`,
  info: `<svg ${attrs}><circle cx="12" cy="12" r="9"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>`,
  success: `<svg ${attrs}><circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/></svg>`,
  warning: `<svg ${attrs}><path d="M10.3 3.9 1.8 18.2A2 2 0 0 0 3.5 21h17a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>`,
  error: `<svg ${attrs}><circle cx="12" cy="12" r="9"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/></svg>`,
  more: `<svg ${attrs}><circle cx="12" cy="5" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="19" r="1.2" fill="currentColor"/></svg>`,
  flask: `<svg ${attrs}><path d="M9 3h6"/><path d="M10 3v5.2L4.8 18.1A2 2 0 0 0 6.6 21h10.8a2 2 0 0 0 1.8-2.9L14 8.2V3"/><path d="M7.5 15h9"/></svg>`,
  text: `<svg ${attrs}><path d="M4 7V5h16v2"/><path d="M12 5v14"/><path d="M8 19h8"/></svg>`,
  numbered: `<svg ${attrs}><path d="M10 6h11"/><path d="M10 12h11"/><path d="M10 18h11"/><path d="M4 6h1v4"/><path d="M4 10h2"/><path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"/></svg>`,
  indent: `<svg ${attrs}><path d="M3 6h18"/><path d="M11 12h10"/><path d="M11 18h10"/><path d="m3 10 4 3-4 3"/></svg>`,
  outdent: `<svg ${attrs}><path d="M3 6h18"/><path d="M11 12h10"/><path d="M11 18h10"/><path d="m7 10-4 3 4 3"/></svg>`,
  slash: `<svg ${attrs}><rect x="3" y="3" width="18" height="18" rx="3"/><path d="m14 7-4 10"/></svg>`,
  alignLeft: `<svg ${attrs}><path d="M4 6h16"/><path d="M4 12h10"/><path d="M4 18h14"/></svg>`,
  alignCenter: `<svg ${attrs}><path d="M4 6h16"/><path d="M7 12h10"/><path d="M5 18h14"/></svg>`,
  alignRight: `<svg ${attrs}><path d="M4 6h16"/><path d="M10 12h10"/><path d="M6 18h14"/></svg>`
};

export function getIconSvg(name) {
  return SVG_ICONS[name] || "";
}

export function hydrateIcons(root = document) {
  for (const el of root.querySelectorAll("[data-icon]")) {
    const svg = SVG_ICONS[el.dataset.icon];
    if (svg) el.innerHTML = svg;
  }
}
