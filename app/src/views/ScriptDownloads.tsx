import { useEffect, useRef } from "react";
import { Download } from "lucide-react";
import { useGraphStore } from "../store";
import { assembleExport, downloadFountain, parseFountain, renderPreview } from "../data/fountain";
import {
  getFontOption,
  loadScriptTypography,
  type ScriptTypographyState,
} from "./script/scriptTypography";
import { bem } from "./script/scriptWorkspace";
import { flushPendingScripts } from "./script/useScriptBuffers";
import "./script-downloads.css";

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
const PRINT_STYLES = `@page{size:letter;margin:1in 1in 1in 1.5in}.title-page{text-align:center;padding-top:2in;min-height:6in;break-after:page}h1{font:inherit;text-transform:uppercase}.tln-f-action,.tln-f-dlg{white-space:pre-wrap;margin:12pt 0}.tln-f-slug{margin:24pt 0 12pt;break-after:avoid}.tln-f-cue{margin:12pt 0 0 2in;break-after:avoid}.tln-f-paren{margin:0 1.2in 0 1.6in;break-after:avoid}.tln-f-dlg{margin:0 1in 12pt 1in}.tln-f-trans{text-align:right;margin:12pt 0}.tln-f-center{text-align:center}.tln-f-break{break-before:page}.tln-f-note,.tln-f-dual{display:none}.print-help{font:14px/1.5 system-ui;padding:16px;background:#eee}.print-help p{margin:0}.print-help button{margin-top:10px;padding:5px 10px;cursor:pointer;font:inherit}@media screen and (max-width:600px){body{box-sizing:border-box;margin:0 auto;padding:16px;overflow-wrap:anywhere}.title-page{padding-top:2rem;min-height:0;padding-bottom:2rem}.tln-f-cue{margin-left:22%}.tln-f-paren{margin-left:18%;margin-right:15%}.tln-f-dlg{margin-left:10%;margin-right:10%}}@media print{body{margin:0;padding:0;max-width:none}.print-help{display:none}}`;
const PRINT_SCRIPT = `window.addEventListener("load",async()=>{const l=document.querySelector('link[rel="stylesheet"]'),w=document.querySelector(".print-help p");void document.body.offsetHeight;await document.fonts.ready;if(!l.sheet||[...document.fonts].some(f=>f.status==="error"))w.append(" The screenplay fonts couldn’t load; check the preview before saving.");const b=document.getElementById("print-script");b.textContent="Print…";b.disabled=false;b.onclick=()=>window.print();});`;

type ScriptDownloadsProps = { typography?: ScriptTypographyState; iconOnly?: boolean };

export default function ScriptDownloads({ typography, iconOnly }: ScriptDownloadsProps) {
  const menu = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (menu.current?.open && !menu.current.contains(e.target as Node)) menu.current.open = false;
    };
    const mq = window.matchMedia("(max-width: 768px)");
    const onResize = () => {
      if (menu.current) menu.current.open = false;
      sheet.current?.close();
    };
    mq.addEventListener("change", onResize);
    window.addEventListener("click", onOutside);
    return () => {
      mq.removeEventListener("change", onResize);
      window.removeEventListener("click", onOutside);
    };
  }, []);

  function exportAs(format: "fountain" | "pdf" | "json") {
    flushPendingScripts();
    const s = useGraphStore.getState();
    const project = s.projectId ? s.nodes[s.projectId] : undefined;
    if (!project) return;
    if (sheet.current?.open) sheet.current.close();
    if (menu.current?.open) {
      menu.current.open = false;
      summary.current?.focus();
    }
    if (format === "json") return s.exportProject();
    if (format === "fountain") return downloadFountain(project, s.nodes, s.edges);
    const parsed = parseFountain(assembleExport(project, s.nodes, s.edges));
    const movie = project.format === "movie";
    const font = getFontOption(movie ? "courier" : (typography ?? loadScriptTypography()).fontId);
    const fontSheet = new URL("/fonts/screenplay.css", window.location.origin).href;
    const titleMeta = Object.entries(parsed.titlePage)
      .filter(([k]) => k.toLowerCase() !== "title")
      .map(([, lines]) => `<p>${lines.map(esc).join("<br>")}</p>`)
      .join("");
    const bodyCss = `body{font:${movie ? 12 : (typography?.fontSize ?? 12)}pt/${movie ? 1 : (typography?.lineHeight ?? 1.65)} ${font.cssFamily};color:#111;max-width:6in;margin:40px auto;padding:24px;text-rendering:optimizeLegibility}`;
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(project.title)}</title><link rel="stylesheet" href="${esc(fontSheet)}"><style>${bodyCss}${PRINT_STYLES}</style></head><body><div class="print-help"><p>Choose Print, then select “Save as PDF”. Turn off browser headers and footers for a clean script.</p><button type="button" id="print-script" disabled>Preparing print…</button></div><section class="title-page"><h1>${esc(project.title)}</h1>${titleMeta}</section><main>${renderPreview(parsed.els)}</main><script>${PRINT_SCRIPT}</script></body></html>`;
    const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
    const popup = window.open(url, "_blank");
    if (!popup) {
      URL.revokeObjectURL(url);
      window.alert("Allow pop-ups to open the script print preview.");
      return;
    }
    popup.opener = null;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  const cls = bem("script-downloads__trigger", iconOnly, "--icon");
  const label = (
    <>
      <Download size={15} aria-hidden="true" />
      {!iconOnly && (
        <>
          <span>Download</span>
          <span aria-hidden="true">▾</span>
        </>
      )}
    </>
  );
  const options = (
    <>
      <button type="button" className="script-downloads__btn" onClick={() => exportAs("fountain")}>
        <b>Fountain (.fountain) · Recommended</b>
        <span>
          Editable screenplay text. Best for continuing to write; import it back in Script view.
        </span>
      </button>
      <button type="button" className="script-downloads__btn" onClick={() => exportAs("pdf")}>
        <b>Print / Save as PDF</b>
        <span>Formatted reading copy for sharing. Opens a print preview in a new tab.</span>
      </button>
      <button type="button" className="script-downloads__btn" onClick={() => exportAs("json")}>
        <b>Story backup (.json)</b>
        <span>
          Restore your story, scenes, characters and connections in Throughline. Attachment files
          are excluded.
        </span>
      </button>
      <small>
        Exports follow your script order. Scenes without script text use their outline template.
      </small>
    </>
  );
  const onMenuKey = (e: React.KeyboardEvent<HTMLDetailsElement>) => {
    if (e.key !== "Escape" || !e.currentTarget.open) return;
    e.stopPropagation();
    e.currentTarget.open = false;
    summary.current?.focus();
  };
  const onBackdrop = (e: React.MouseEvent<HTMLDialogElement>) => {
    if (e.target === e.currentTarget && e.clientY < e.currentTarget.getBoundingClientRect().top)
      e.currentTarget.close();
  };
  const onSheetClose = () =>
    (trigger.current?.offsetWidth ? trigger.current : summary.current)?.focus();

  return (
    <div className="script-downloads">
      <details className="script-downloads__disclosure" ref={menu} onKeyDown={onMenuKey}>
        <summary ref={summary} className={cls} aria-label="Export script">
          {label}
        </summary>
        <div className="script-downloads__menu">
          <div className="script-downloads__header">
            <strong>Save your script</strong>
          </div>
          {options}
        </div>
      </details>
      <button
        ref={trigger}
        className={`${cls} script-downloads__sheet-trigger`}
        type="button"
        aria-haspopup="dialog"
        aria-label="Export script"
        onClick={() => sheet.current?.showModal()}
      >
        {label}
      </button>
      <dialog
        ref={sheet}
        className="script-downloads__menu script-downloads__sheet"
        aria-label="Save your script"
        onClose={onSheetClose}
        onClick={onBackdrop}
      >
        <div className="script-downloads__handle" aria-hidden="true" />
        <div className="script-downloads__header">
          <strong>Save your script</strong>
          <button
            type="button"
            className="script-downloads__close"
            aria-label="Close download menu"
            autoFocus
            onClick={() => sheet.current?.close()}
          >
            ×
          </button>
        </div>
        {options}
      </dialog>
    </div>
  );
}
