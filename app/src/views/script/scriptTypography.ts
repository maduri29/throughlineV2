const SAMPLE = "రమేష్: కథ ఇప్పుడే మొదలైంది.";
const FB = '"Courier Prime", "Courier New"';
const mk = <Id extends string>(
  id: Id,
  name: string,
  nativeName: string,
  family: string,
  sampleText = SAMPLE,
) => ({
  id,
  name,
  nativeName,
  cssFamily: family.includes(",") ? family : `"${name}", ${FB}, ${family}`,
  sampleText,
});

export const SCRIPT_FONTS = [
  mk("noto-sans", "Noto Sans Telugu", "నోటో సాన్స్ తెలుగు", "sans-serif"),
  mk("mandali", "Mandali", "మండలి", "serif"),
  mk("ramabhadra", "Ramabhadra", "రామభద్ర", "sans-serif"),
  mk("noto-serif", "Noto Serif Telugu", "నోటో సెరిఫ్ తెలుగు", "serif"),
  mk("suranna", "Suranna", "సూరన్న", "serif"),
  mk(
    "courier",
    "Courier Prime + Telugu",
    "క్లాసిక్ స్క్రిప్ట్",
    `${FB}, "Noto Sans Telugu", monospace`,
    "RAMESH / రమేష్: It begins now.",
  ),
];

export type ScriptFontId = (typeof SCRIPT_FONTS)[number]["id"];
export type ScriptFontSize = 13 | 14 | 15 | 16 | 18;
export type ScriptLineHeight = 1.5 | 1.65 | 1.8;
export type ScriptTypographyState = {
  fontId: ScriptFontId;
  fontSize: ScriptFontSize;
  lineHeight: ScriptLineHeight;
};

export const FONT_SIZES: ScriptFontSize[] = [13, 14, 15, 16, 18];
export const LINE_HEIGHTS: { value: ScriptLineHeight; label: string }[] = [
  { value: 1.5, label: "Compact (1.5x)" },
  { value: 1.65, label: "Optimal Telugu (1.65x)" },
  { value: 1.8, label: "Relaxed (1.8x)" },
];
export const DEFAULT_SCRIPT_TYPOGRAPHY: ScriptTypographyState = {
  fontId: "noto-sans",
  fontSize: 15,
  lineHeight: 1.65,
};
const KEYS = [
  "throughline.script_font_id",
  "throughline.script_font_size",
  "throughline.script_line_height",
] as const;

export const getFontOption = (id: string) =>
  SCRIPT_FONTS.find((f) => f.id === id) ?? SCRIPT_FONTS[0]!;

export function loadScriptTypography(): ScriptTypographyState {
  const d = DEFAULT_SCRIPT_TYPOGRAPHY;
  if (typeof window === "undefined") return d;
  try {
    const [rawFont, rawSize, rawLh] = KEYS.map((k) => localStorage.getItem(k));
    const size = Number(rawSize ?? NaN);
    const lh = Number(rawLh ?? NaN);
    return {
      fontId: SCRIPT_FONTS.some((f) => f.id === rawFont) ? (rawFont as ScriptFontId) : d.fontId,
      fontSize: FONT_SIZES.includes(size as ScriptFontSize) ? (size as ScriptFontSize) : d.fontSize,
      lineHeight: LINE_HEIGHTS.some((x) => Math.abs(x.value - lh) < 0.01)
        ? (lh as ScriptLineHeight)
        : d.lineHeight,
    };
  } catch {
    return d;
  }
}

export function saveScriptTypography(state: ScriptTypographyState): void {
  if (typeof window === "undefined") return;
  try {
    [state.fontId, String(state.fontSize), String(state.lineHeight)].forEach((v, i) =>
      localStorage.setItem(KEYS[i]!, v),
    );
  } catch {
    // Ignore storage quota errors
  }
}
