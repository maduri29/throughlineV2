// Fountain subset engine: parse, classify, render preview HTML, sequence, export & import.
import { TODS } from "../types";
import type { GraphEdge, GraphNode, Tod } from "../types";

export function slugFor(scene: GraphNode, locationTitle: string | null): string {
  const loc = (locationTitle ?? "UNTITLED").toUpperCase();
  const tod = scene.storyTime?.tod;
  return `${scene.intExt ?? "INT."} ${loc}${tod ? ` - ${tod.toUpperCase()}` : ""}`;
}

export function skeletonBody(scene: GraphNode): string {
  const intro = scene.synopsis ? `${scene.synopsis}\n\n` : "";
  return `${intro}[ACTION — what happens in this scene?]\n\nCHARACTER\n(optional parenthetical)\nDialogue goes here…`;
}

type ElType =
  | "scene_heading"
  | "action"
  | "character"
  | "parenthetical"
  | "dialogue"
  | "transition"
  | "centered"
  | "lyric"
  | "page_break"
  | "section"
  | "synopsis";

type El = { text: string; forced?: boolean; notes?: string[] } & (
  | { type: "character"; dual?: true }
  | { type: Exclude<ElType, "character">; dual?: never }
);

const HEADING_RE = /^(INT|EXT|EST|INT\.?\/EXT|I\/E)(\.|\s)/i;
const stripCaret = (s: string) => s.replace(/\^\s*$/, "").trimEnd();

function boneyardLines(lines: string[]): boolean[] {
  let inside = false;
  return lines.map((raw) => {
    if (inside) {
      if (raw.trim() === "*/") inside = false;
      return true;
    }
    if (!raw.startsWith("/*")) return false;
    inside = !raw.includes("*/", 2);
    return true;
  });
}

function pushEl(els: El[], el: El): void {
  const notes: string[] = [];
  const clean = el.text.replace(/\[\[(.+?)\]\]/g, (_, n: string) => {
    notes.push(n.trim());
    return "";
  });
  els.push(
    notes.length > 0 ? { ...el, text: clean.replace(/ {2,}/g, " ").trim(), notes } : { ...el },
  );
}

type LineToken =
  | { kind: "blank"; dialogue: false }
  | { kind: "line"; dialogue: boolean; element: El }
  | { kind: "paragraph"; type: "action" | "dialogue"; dialogue: boolean; forced?: true };

const line = (element: El, dialogue = false): LineToken => ({ kind: "line", element, dialogue });
const forced = (type: Exclude<ElType, "character">, text: string, d = false): LineToken =>
  line({ type, text, forced: true }, d);

function scanLine(
  at: (index: number) => string,
  blank: (index: number) => boolean,
  i: number,
  dialogue: boolean,
): LineToken {
  const raw = at(i);
  const text = raw.trim();
  if (!text) return { kind: "blank", dialogue: false };
  if (/^#{1,6}\s*\S/.test(raw)) return forced("section", raw.replace(/^#+\s*/, ""), dialogue);
  if (/^={3,}$/.test(text)) return forced("page_break", "", dialogue);
  if (raw.startsWith("=")) return forced("synopsis", raw.replace(/^=+\s*/, ""), dialogue);
  if (raw.startsWith("~")) return forced("lyric", raw.slice(1).trim(), dialogue);
  if (/^>.*<$/.test(text)) return forced("centered", text.slice(1, -1).trim(), dialogue);
  if (/^\.[A-Za-z0-9]/.test(raw)) return forced("scene_heading", raw.slice(1).trim());
  if (raw.startsWith("!"))
    return { kind: "paragraph", type: "action", dialogue: false, forced: true };
  if (raw.startsWith("@"))
    return line({ type: "character", text: stripCaret(raw.slice(1).trim()), forced: true }, true);
  if (raw.startsWith(">") && text.length > 1) return forced("transition", raw.slice(1).trim());
  if (HEADING_RE.test(raw) && blank(i - 1) && blank(i + 1))
    return line({ type: "scene_heading", text });
  if (/^[A-Z0-9\s()'!,.-]+TO:\s*$/.test(raw) && blank(i - 1) && blank(i + 1))
    return line({ type: "transition", text, forced: false });
  if (
    !dialogue &&
    /^[A-Z0-9\s().,'’#\-/&"!?^]+$/.test(raw) &&
    /[A-Z]/.test(raw) &&
    (i === 0 || (blank(i - 1) && !blank(i - 2))) &&
    !blank(i + 1)
  ) {
    const dual = /\^\s*$/.test(raw);
    return line(
      dual ? { type: "character", text: stripCaret(raw), dual: true } : { type: "character", text },
      true,
    );
  }
  if (dialogue && /^\(.+\)$/.test(text)) return line({ type: "parenthetical", text }, true);
  return { kind: "paragraph", type: dialogue ? "dialogue" : "action", dialogue };
}

export function parseFountain(src: string): { titlePage: Record<string, string[]>; els: El[] } {
  const raw = src.replace(/\r\n?/g, "\n").split("\n");
  const privateLines = boneyardLines(raw);
  const lines = raw.map((v, idx) => (privateLines[idx] ? "" : v));
  const at = (idx: number) => lines[idx] ?? "";
  const blank = (idx: number) => at(idx).trim() === "";

  let i = 0;
  const titlePage: Record<string, string[]> = {};
  let lastKey: string | null = null;
  for (; i < lines.length && !blank(i); i++) {
    const text = at(i);
    const entry = /^([^a-z][^:]{0,48}):\s*(.*)$/.exec(text);
    if (entry && !/^\s/.test(text)) {
      lastKey = (entry[1] ?? "").trim();
      const val = (entry[2] ?? "").trim();
      titlePage[lastKey] = val ? [val] : [];
    } else if (lastKey && /^\s{3,}|\t/.test(text)) {
      titlePage[lastKey]?.push(text.trim());
    } else break;
  }
  const hasTitlePage = Object.keys(titlePage).length > 0 && i < lines.length;
  if (!hasTitlePage) i = 0;

  const els: El[] = [];
  let dialogue = false;
  while (i < lines.length) {
    const token = scanLine(at, blank, i, dialogue);
    dialogue = token.dialogue;
    if (token.kind === "paragraph") {
      const start = i++;
      while (i < lines.length && !blank(i)) i++;
      const text = lines.slice(start, i).join("\n").trim();
      pushEl(
        els,
        token.forced
          ? { type: token.type, text: text.replace(/^!\s*/, ""), forced: true }
          : { type: token.type, text },
      );
      continue;
    }
    if (token.kind === "line") pushEl(els, token.element);
    i++;
  }
  return { titlePage: hasTitlePage ? titlePage : {}, els };
}

export type LineKind = ElType | "boneyard" | "blank";
type LineSpan = { from: number; to: number; kind: LineKind };

export function classifySceneLines(text: string): LineSpan[] {
  const lines = text.split("\n");
  const privateLines = boneyardLines(lines);
  const at = (i: number) => (lines[i] ?? "").replace(/\r$/, "");
  const blank = (i: number) => privateLines[i] === true || at(i).trim() === "";
  let from = 0;
  let dialogue = false;
  return lines.map((raw, i): LineSpan => {
    const start = from;
    const to = (from += raw.length + 1) - 1;
    if (privateLines[i]) {
      dialogue = false;
      return { from: start, to, kind: "boneyard" };
    }
    const token = scanLine(at, blank, i, dialogue);
    dialogue = token.dialogue;
    const kind =
      token.kind === "line"
        ? token.element.type
        : token.kind === "paragraph"
          ? token.type
          : "blank";
    return { from: start, to, kind };
  });
}

export function findNoteRanges(text: string): Array<{ from: number; to: number }> {
  return [...text.matchAll(/\[\[.+?\]\]/g)].flatMap((m) =>
    m.index === undefined ? [] : [{ from: m.index, to: m.index + m[0].length }],
  );
}

const esc = (s: string): string =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const CLASS: Partial<Record<ElType, string>> = {
  scene_heading: "tln-f-slug",
  action: "tln-f-action",
  character: "tln-f-cue",
  parenthetical: "tln-f-paren",
  dialogue: "tln-f-dlg",
  transition: "tln-f-trans",
  centered: "tln-f-center",
  lyric: "tln-f-lyric",
};

export function renderPreview(els: El[]): string {
  return els
    .map((el) => {
      if (el.type === "page_break") return `<div class="tln-f-break"></div>`;
      const cls = CLASS[el.type];
      if (!cls) return "";
      const notes = (el.notes ?? [])
        .map((n) => `<span class="tln-f-note">[[${esc(n)}]]</span>`)
        .join("");
      const dual = el.type === "character" && el.dual ? `<span class="tln-f-dual">dual</span>` : "";
      return `<div class="${cls}${el.forced ? " tln-f-forced" : ""}">${notes}${dual}${esc(el.text)}</div>`;
    })
    .join("\n");
}

export type SequenceItem = { container: GraphNode | null; scene: GraphNode };

function pushMap<T>(map: Map<string, T[]>, key: string, value: T): void {
  const list = map.get(key) ?? [];
  if (!map.has(key)) map.set(key, list);
  list.push(value);
}

export function scriptSequence(
  project: GraphNode,
  nodes: Record<string, GraphNode>,
  edges: Record<string, GraphEdge>,
): SequenceItem[] {
  const flashbackBefore = new Map<string, GraphNode[]>();
  for (const e of Object.values(edges)) {
    if (e.type !== "flashback_of") continue;
    const fb = nodes[e.from];
    const parent = fb?.parentId ? nodes[fb.parentId] : undefined;
    if (fb && !parent?.order?.includes(fb.id)) pushMap(flashbackBefore, e.to, fb);
  }

  const scenesByParent = new Map<string, GraphNode[]>();
  for (const n of Object.values(nodes)) {
    if (n.type === "scene" && n.parentId) pushMap(scenesByParent, n.parentId, n);
  }

  const out: SequenceItem[] = [];
  const placedIds = new Set<string>();
  const place = (container: GraphNode | null, scene: GraphNode): void => {
    if (placedIds.has(scene.id)) return;
    placedIds.add(scene.id);
    out.push({ container, scene });
  };

  const emitContainer = (container: GraphNode): void => {
    const ordered = container.order ?? [];
    const orderedSet = new Set(ordered);
    const extra = (scenesByParent.get(container.id) ?? [])
      .filter((n) => !orderedSet.has(n.id))
      .map((n) => n.id);
    for (const sid of [...ordered, ...extra]) {
      const sc = nodes[sid];
      if (!sc || sc.type !== "scene" || placedIds.has(sc.id)) continue;
      for (const fb of flashbackBefore.get(sid) ?? []) place(container, fb);
      place(container, sc);
    }
  };

  const containers = (project.order ?? [])
    .map((id) => nodes[id])
    .filter((c): c is GraphNode => c?.type === "episode");

  emitContainer({
    ...project,
    order: (project.order ?? []).filter((id) => nodes[id]?.type === "scene"),
  });
  for (const container of containers) emitContainer(container);
  for (const fbs of flashbackBefore.values()) for (const fb of fbs) place(null, fb);
  return out;
}

export function kebab(title: string): string {
  return (
    title
      .trim()
      .replace(/[^\p{L}\p{N}\p{M}]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .toLowerCase() || "untitled"
  );
}

export function assembleExport(
  project: GraphNode,
  nodes: Record<string, GraphNode>,
  edges: Record<string, GraphEdge>,
): string {
  const meta: Array<[string, string[]]> = [
    ["Title:", [project.title]],
    ["Credit:", project.format === "movie" && !project.author ? [] : ["Written by"]],
    ["Author:", project.author ? [project.author] : []],
    ["Draft date:", [new Date().toLocaleDateString()]],
    ["Contact:", project.contact ? project.contact.split("\n") : []],
  ];
  const titlePage = meta
    .filter(([, v]) => v.length > 0)
    .map(([k, v]) => `${k}\n${v.map((l) => `\t${l}`).join("\n")}`)
    .join("\n");

  const parts = [titlePage];
  const hasEpisodes = (project.order ?? []).some((id) => nodes[id]?.type === "episode");
  const allEdges = Object.values(edges);
  let currentContainerId: string | null | undefined;
  for (const { container, scene } of scriptSequence(project, nodes, edges)) {
    if (project.format === "movie" && !scene.fountain?.trim()) continue;
    const cid = container?.id ?? null;
    if (cid !== currentContainerId) {
      currentContainerId = cid;
      if (project.format !== "movie" && container && hasEpisodes)
        parts.push(`# ${container.title}`);
    }
    const locEdge = allEdges.find((e) => e.type === "takes_place_at" && e.from === scene.id);
    const locTitle = locEdge ? (nodes[locEdge.to]?.title ?? null) : null;
    parts.push(`${slugFor(scene, locTitle)}\n\n${scene.fountain?.trim() || skeletonBody(scene)}`);
  }
  return `${parts.join("\n\n")}\n`;
}

export function downloadFountain(
  project: GraphNode,
  nodes: Record<string, GraphNode>,
  edges: Record<string, GraphEdge>,
): void {
  const doc = assembleExport(project, nodes, edges);
  const url = URL.createObjectURL(new Blob([doc], { type: "text/fountain;charset=utf-8" }));
  Object.assign(document.createElement("a"), {
    href: url,
    download: `${kebab(project.title)}.fountain`,
  }).click();
  URL.revokeObjectURL(url);
}

type SceneChunk = {
  body: string;
  intExt: "INT." | "EXT." | "EST." | "INT./EXT.";
  location: string;
  tod: Tod | null;
};

const INT_EXT_MAP: Record<string, SceneChunk["intExt"]> = {
  EXT: "EXT.",
  EST: "EST.",
  "I/E": "INT./EXT.",
};

export function splitSceneChunks(src: string): SceneChunk[] {
  const parts = src.split(/(\r\n?|\n)/);
  const lines: string[] = [];
  const offsets: number[] = [];
  for (let i = 0, offset = 0; i < parts.length; i += 2) {
    offsets.push(offset);
    lines.push(parts[i] ?? "");
    offset += (parts[i] ?? "").length + (parts[i + 1] ?? "").length;
  }
  const privateLines = boneyardLines(lines);
  const blank = (k: number) => privateLines[k] === true || (lines[k] ?? "").trim() === "";
  const starts: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (
      !privateLines[i] &&
      HEADING_RE.test(lines[i] ?? "") &&
      (i === 0 || blank(i - 1)) &&
      (i + 1 >= lines.length || blank(i + 1))
    )
      starts.push(i);
  }

  return starts.map((start, si) => {
    const end = si + 1 < starts.length ? (starts[si + 1] ?? 0) : lines.length;
    const headingLine = lines[start] ?? "";
    const body = src
      .slice(offsets[start] ?? 0, offsets[end] ?? src.length)
      .replace(/[\r\n]+$/, "")
      .slice(headingLine.length)
      .replace(/^[\r\n]+/, "");
    const m = /^(I\/E|INT\.?\/EXT|INT|EXT|EST)\.?\s+(.*)$/i.exec(headingLine);
    const prefix = (m?.[1] ?? "INT").toUpperCase();
    const intExt = INT_EXT_MAP[prefix] ?? (prefix.startsWith("INT./") ? "INT./EXT." : "INT.");
    const rest = m?.[2]?.trim() ?? "";
    const dash = rest.lastIndexOf(" - ");
    const rawTod =
      dash >= 0
        ? rest
            .slice(dash + 3)
            .trim()
            .toUpperCase()
        : "";
    const tod = rawTod ? (TODS.find((c) => c.toUpperCase() === rawTod) ?? null) : null;
    return { body, intExt, location: tod ? rest.slice(0, dash) : rest, tod };
  });
}
