import { useEffect, useRef } from "react";
import { Download } from "lucide-react";
import { useGraphStore } from "../store";
import { assembleExport, downloadFountain, parseFountain, renderPreview } from "../data/fountain";
import {
  getFontOption,
  loadScriptTypography,
  type ScriptTypographyState,
} from "./script/scriptTypography";
import "./script-downloads.css";

const escape = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );

type ScriptDownloadsProps = {
  typography?: ScriptTypographyState;
  iconOnly?: boolean;
};

export default function ScriptDownloads({ typography, iconOnly }: ScriptDownloadsProps) {
  const menu = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (menu.current?.open && !menu.current.contains(event.target as Node)) {
        menu.current.open = false;
      }
    };
    window.addEventListener("click", handleOutsideClick);
    return () => window.removeEventListener("click", handleOutsideClick);
  }, []);
  function exportAs(format: "fountain" | "pdf" | "json") {
    window.dispatchEvent(new Event("throughline:flush-script"));
    const state = useGraphStore.getState();
    const project = state.projectId ? state.nodes[state.projectId] : undefined;
    if (!project) return;
    if (menu.current) menu.current.open = false;
    if (format === "json") return state.exportProject();
    if (format === "fountain") return downloadFountain(project, state.nodes, state.edges);
    const parsed = parseFountain(assembleExport(project, state.nodes, state.edges));
    const font = getFontOption((typography ?? loadScriptTypography()).fontId);
    // Use an absolute first-party stylesheet from the temporary print document.
    const fontSheet = new URL("/fonts/screenplay.css", window.location.origin).href;
    const fontSize = typography?.fontSize ?? 12;
    const lineHeight = typography?.lineHeight ?? 1.65;
    const printHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escape(project.title)}</title>
      <link rel="stylesheet" href="${escape(fontSheet)}">
      <style>
      @page { size: letter; margin: 1in 1in 1in 1.5in; }
      body { font: ${fontSize}pt/${lineHeight} ${font.cssFamily}; color: #111; max-width: 6in; margin: 40px auto; padding: 24px; text-rendering: optimizeLegibility; }
      .title-page { text-align: center; padding-top: 2in; min-height: 6in; break-after: page; }
      h1 { font: inherit; text-transform: uppercase; }
      .tln-f-action,.tln-f-dlg { white-space: pre-wrap; margin: 12pt 0; }
      .tln-f-slug { margin: 24pt 0 12pt; break-after: avoid; }
      .tln-f-cue { margin: 12pt 0 0 2in; break-after: avoid; }
      .tln-f-paren { margin: 0 1.2in 0 1.6in; break-after: avoid; }
      .tln-f-dlg { margin: 0 1in 12pt 1in; }
      .tln-f-trans { text-align: right; margin: 12pt 0; }
      .tln-f-center { text-align: center; }
      .tln-f-break { break-before: page; }
      .tln-f-note,.tln-f-dual { display: none; }
      .print-help { font: 14px/1.5 system-ui; padding: 16px; background: #eee; }
      .print-help p { margin: 0; }
      .print-help button { margin-top: 10px; padding: 5px 10px; cursor: pointer; font: inherit; }
      @media print { body { margin: 0; padding: 0; max-width: none; } .print-help { display: none; } }
    </style></head><body><div class="print-help"><p>Choose Print, then select “Save as PDF”. Turn off browser headers and footers for a clean script.</p><button type="button" id="print-script" disabled>Preparing print…</button></div><section class="title-page"><h1>${escape(project.title)}</h1>${Object.entries(
      parsed.titlePage,
    )
      .filter(([key]) => key.toLowerCase() !== "title")
      .map(([, lines]) => `<p>${lines.map(escape).join("<br>")}</p>`)
      .join("")}</section><main>${renderPreview(parsed.els)}</main>
      <script>
        window.addEventListener("load", async () => {
          const link = document.querySelector('link[rel="stylesheet"]');
          const warning = document.querySelector(".print-help p");
          void document.body.offsetHeight;
          await document.fonts.ready;
          if (!link.sheet || [...document.fonts].some((font) => font.status === "error")) {
            warning.append(" The screenplay fonts couldn’t load; check the preview before saving.");
          }
          const button = document.getElementById("print-script");
          button.textContent = "Print…";
          button.disabled = false;
          button.onclick = () => window.print();
        });
      </script></body></html>`;
    const url = URL.createObjectURL(new Blob([printHtml], { type: "text/html;charset=utf-8" }));
    const popup = window.open(url, "_blank");
    if (!popup) {
      URL.revokeObjectURL(url);
      window.alert("Allow pop-ups to open the script print preview.");
      return;
    }
    popup.opener = null;
    // Keep the URL usable while the browser loads the document, then release the draft bytes.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  return (
    <details
      className="script-downloads"
      ref={menu}
      onKeyDown={(event) => {
        if (event.key === "Escape" && menu.current) menu.current.open = false;
      }}
    >
      <summary
        aria-haspopup="menu"
        className={`script-downloads__trigger${iconOnly ? " script-downloads__trigger--icon" : ""}`}
        title="Download / Export screenplay (.fountain, PDF, JSON)"
        aria-label="Export script"
      >
        <Download size={15} aria-hidden="true" />
        {!iconOnly && (
          <>
            <span>Download</span>
            <span aria-hidden="true">▾</span>
          </>
        )}
      </summary>
      <div
        className="script-downloads__scrim"
        aria-hidden="true"
        onClick={(event) => {
          event.preventDefault();
          if (menu.current) menu.current.open = false;
        }}
      />
      <div className="script-downloads__menu" role="menu">
        <div className="script-downloads__handle" aria-hidden="true" />
        <div className="script-downloads__header">
          <strong>Save your script</strong>
          <button
            type="button"
            className="script-downloads__close"
            aria-label="Close download menu"
            onClick={(event) => {
              event.preventDefault();
              if (menu.current) menu.current.open = false;
            }}
          >
            ×
          </button>
        </div>
        <button
          type="button"
          className="script-downloads__btn"
          onClick={() => exportAs("fountain")}
          role="menuitem"
        >
          <b>Fountain (.fountain) · Recommended</b>
          <span>
            Editable screenplay text. Best for continuing to write; import it back in Script view.
          </span>
        </button>
        <button
          type="button"
          className="script-downloads__btn"
          onClick={() => exportAs("pdf")}
          role="menuitem"
        >
          <b>Print / Save as PDF</b>
          <span>Formatted reading copy for sharing. Opens a print preview in a new tab.</span>
        </button>
        <button
          type="button"
          className="script-downloads__btn"
          onClick={() => exportAs("json")}
          role="menuitem"
        >
          <b>Story backup (.json)</b>
          <span>
            Restore your story, scenes, characters and connections in Throughline. Attachment files
            are excluded.
          </span>
        </button>
        <small>
          Exports follow your script order. Scenes without script text use their outline template.
        </small>
      </div>
    </details>
  );
}
