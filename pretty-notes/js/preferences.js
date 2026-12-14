export {
  COLOR_SCHEMES,
  DEFAULT_APPEARANCE,
  DEFAULT_NOTIFICATION_PREFS,
  DENSITIES,
  EDITOR_FONTS,
  FONT_SIZES,
  MEASURES,
  MOTION_MODES,
  PALETTES,
  PALETTE_META_COLORS,
  PALETTE_SWATCHES,
  PREVIEW_FONTS,
  TOAST_DURATIONS,
  TOAST_POSITIONS,
  formatRelativeTime,
  getMetaColorScheme,
  getNextColorSchemeToggle,
  getThemeBgColor,
  getToastDurationMs,
  normalizeAppearance,
  normalizeNotificationPrefs,
  resolveColorScheme
} from "../../shared/js/preferences.js";

export function computeNoteStats(body) {
  const text = body || "";
  const trimmed = text.trim();
  if (!trimmed) {
    return { words: 0, chars: 0, lines: 0, readingMinutes: 0, label: "0 words" };
  }
  const wordMatches = trimmed.match(/\S+/g);
  const wordCount = wordMatches ? wordMatches.length : 0;
  const charCount = text.length;
  const lines = text.split("\n").length;
  const readingMinutes = Math.max(1, Math.ceil(wordCount / 220));
  return {
    words: wordCount,
    chars: charCount,
    lines,
    readingMinutes,
    label: `${wordCount} word${wordCount === 1 ? "" : "s"} · ${readingMinutes} min read`
  };
}

export function deriveSnippet(body, maxLen = 78) {
  const lines = (body || "").split("\n").map(l => l.trim()).filter(Boolean);
  if (lines.length <= 1) return "Empty body";
  const rest = lines.slice(1).find(l => !/^```/.test(l)) || "";
  if (!rest) return "Empty body";
  const cleaned = rest.replace(/^[-*+>\s#`[\]]+/, "").trim();
  if (!cleaned) return "Markdown block";
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 1)}…` : cleaned;
}
