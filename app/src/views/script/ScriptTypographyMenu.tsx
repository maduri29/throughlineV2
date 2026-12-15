import { useRef, useState } from "react";
import { Type } from "lucide-react";
import {
  FONT_SIZES,
  LINE_HEIGHTS,
  SCRIPT_FONTS,
  getFontOption,
  type ScriptTypographyState,
} from "./scriptTypography";
import { bem, btn, useOutsideClose } from "./scriptWorkspace";
import "./script-typography.css";

const LH_VALUES = LINE_HEIGHTS.map((x) => x.value);
type Props = {
  typography: ScriptTypographyState;
  onChange: (next: ScriptTypographyState) => void;
  onInsertCueSnippet?: () => void;
  compact?: boolean;
};

export default function ScriptTypographyMenu({
  typography,
  onChange,
  onInsertCueSnippet,
  compact,
}: Props) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const close = () => setOpen(false);
  const closeAndReturnFocus = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };
  useOutsideClose(open, containerRef, close);
  const currentFont = getFontOption(typography.fontId);
  const patch = (next: Partial<ScriptTypographyState>) => onChange({ ...typography, ...next });
  const pillRow = <K extends "fontSize" | "lineHeight">(
    label: string,
    values: readonly ScriptTypographyState[K][],
    unit: string,
    key: K,
  ) => (
    <div className="tln-script-typo__section">
      <span className="tln-script-typo__label">{label}</span>
      <div className="tln-script-typo__row">
        {values.map((v) => (
          <button
            key={v}
            {...btn(bem("tln-script-typo__pill", typography[key] === v), () => patch({ [key]: v }))}
          >
            {v}
            {unit}
          </button>
        ))}
      </div>
    </div>
  );

  const popover = open && (
    <>
      <div className="tln-script-typo__scrim" aria-hidden="true" onClick={close} />
      <div
        className="tln-script-typo__popover"
        role="dialog"
        aria-label="Script Typography"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            closeAndReturnFocus();
          }
        }}
      >
        <div className="tln-script-typo__handle" aria-hidden="true" />
        <div className="tln-script-typo__header">
          <div>
            <div className="tln-script-typo__title">Telugu & Script Typography</div>
            <div className="tln-script-typo__sub">తెలుగు ఫాంట్ & అక్షర అమరికలు</div>
          </div>
          <button
            type="button"
            className="tln-script-typo__close"
            onClick={closeAndReturnFocus}
            aria-label="Close typography menu"
          >
            ×
          </button>
        </div>
        <div className="tln-script-typo__section">
          <span className="tln-script-typo__label">Screenplay Font (తెలుగు ఫాంట్లు)</span>
          <div className="tln-script-typo__fonts">
            {SCRIPT_FONTS.map((f) => (
              <button
                key={f.id}
                {...btn(bem("tln-script-typo__font-item", f.id === typography.fontId), () =>
                  patch({ fontId: f.id }),
                )}
              >
                <div className="tln-script-typo__font-name">
                  <span>{f.name}</span>
                  <span className="tln-script-typo__font-native">{f.nativeName}</span>
                </div>
                <div className="tln-script-typo__font-sample" style={{ fontFamily: f.cssFamily }}>
                  {f.sampleText}
                </div>
              </button>
            ))}
          </div>
        </div>
        {pillRow("Size (అక్షర పరిమాణం)", FONT_SIZES, "px", "fontSize")}
        {pillRow("Line Height (వరుసల ఎడం)", LH_VALUES, "x", "lineHeight")}
        <div className="tln-script-typo__tip">
          <strong>Telugu Screenplay Tip:</strong> Character names in Telugu Fountain format use{" "}
          <code>@</code> (e.g. <code>@రమేష్</code> or <code>@రమేష్ (నవ్వుతూ)</code>) so they align as
          dialogue cues.
          {onInsertCueSnippet && (
            <button
              {...btn("tln-btn", () => {
                onInsertCueSnippet();
                close();
              })}
              style={{ marginTop: "6px", width: "100%", justifyContent: "center" }}
            >
              + Insert Telugu Character Cue (@)
            </button>
          )}
        </div>
      </div>
    </>
  );

  const tip = `Screenplay Typography: ${currentFont.name} (${typography.fontSize}pt) · Telugu font support`;
  return (
    <div className="tln-script-typo" ref={containerRef}>
      <button
        ref={triggerRef}
        {...btn(bem("tln-script-typo__btn", compact, "--compact"), () => setOpen((p) => !p), tip)}
        aria-label="Screenplay typography and Telugu fonts"
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <Type size={15} aria-hidden="true" />
        {!compact && (
          <>
            <span>Font / అక్షరాలు</span>
            <span className="tln-script-typo__badge">{currentFont.name}</span>
            <span aria-hidden="true">▾</span>
          </>
        )}
      </button>
      {popover}
    </div>
  );
}
