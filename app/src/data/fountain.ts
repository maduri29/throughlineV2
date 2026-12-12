// Fountain subset engine (T2 spec: research/fountain-subset.md).
// Pure functions only — parse, render preview HTML, build skeletons, assemble export.
import { TODS } from "../types";
import type { GraphEdge, GraphNode, Tod } from "../types";

/* ---------------------------------- slugs --------------------------------- */

/** Synced slug per §4: `{PREFIX} {LOCATION} - {TIME}`; UNTITLED degrades, DAY default. */
export function slugFor(scene: GraphNode, locationTitle: string | null): string {
  const prefix = scene.intExt ?? "INT.";
  const loc = (locationTitle ?? "UNTITLED").toUpperCase();
  const tod = scene.storyTime?.tod;
  return tod ? `${prefix} ${loc} - ${tod.toUpperCase()}` : `${prefix} ${loc}`;
}

export function locationTitleFor(
  sceneId: string,
  nodes: Record<string, GraphNode>,
  edges: Record<string, GraphEdge>,
): string | null {
  for (const id in edges) {
    const e = edges[id];
    if (e && e.type === "takes_place_at" && e.from === sceneId) return nodes[e.to]?.title ?? null;
  }
  return null;
}

/** Fragment body template with bracketed craft hints; slug is NOT included (locked line). */
export function skeletonBody(scene: GraphNode): string {
  const lines: string[] = [];
  if (scene.synopsis) lines.push(scene.synopsis, "");
  lines.push("[ACTION — what happens in this scene?]");
  lines.push("");
  lines.push("CHARACTER");
  lines.push("(optional parenthetical)");
  lines.push("Dialogue goes here…");
  return lines.join("\n");
}

/* ---------------------------------- parser -------------------------------- */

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

export type El = { text: string; forced?: boolean; notes?: string[] } & (
  | { type: "character"; dual?: true }
  | { type: Exclude<ElType, "character">; dual?: never }
);

const HEADING_RE = /^(INT|EXT|EST|INT\.?\/EXT|I\/E)(\.|\s)/i;

/** Private lines share one boundary rule across preview, highlighting and import. */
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

function extractNotes(text: string): { text: string; notes?: string[] } {
  const notes: string[] = [];
  const clean = text.replace(/\[\[(.+?)\]\]/g, (_, n: string) => {
    notes.push(n.trim());
    return "";
  });
  return notes.length > 0 ? { text: clean.replace(/ {2,}/g, " ").trim(), notes } : { text };
}

function pushEl(els: El[], el: El): void {
  const { text, notes } = extractNotes(el.text);
  els.push(notes ? { ...el, text, notes } : { ...el, text });
}

type LineToken =
  | { kind: "blank"; dialogue: false }
  | { kind: "line"; dialogue: boolean; element: El }
  | { kind: "paragraph"; type: "action" | "dialogue"; dialogue: boolean; forced?: true };

function line(element: El, dialogue = false): LineToken {
  return { kind: "line", element, dialogue };
}

function scanLine(
  at: (index: number) => string,
  blank: (index: number) => boolean,
  i: number,
  dialogue: boolean,
): LineToken {
  const raw = at(i);
  const text = raw.trim();
  if (!text) return { kind: "blank", dialogue: false };
  if (/^#{1,6}\s*\S/.test(raw))
    return line({ type: "section", text: raw.replace(/^#+\s*/, ""), forced: true }, dialogue);
  if (/^={3,}$/.test(text)) return line({ type: "page_break", text: "", forced: true }, dialogue);
  if (raw.startsWith("="))
    return line({ type: "synopsis", text: raw.replace(/^=+\s*/, ""), forced: true }, dialogue);
  if (raw.startsWith("~"))
    return line({ type: "lyric", text: raw.slice(1).trim(), forced: true }, dialogue);
  if (/^>.*<$/.test(text))
    return line({ type: "centered", text: text.slice(1, -1).trim(), forced: true }, dialogue);
  if (/^\.[A-Za-z0-9]/.test(raw))
    return line({ type: "scene_heading", text: raw.slice(1).trim(), forced: true });
  if (raw.startsWith("!"))
    return { kind: "paragraph", type: "action", dialogue: false, forced: true };
  if (raw.startsWith("@"))
    return line(
      {
        type: "character",
        text: raw
          .slice(1)
          .trim()
          .replace(/\^\s*$/, "")
          .trimEnd(),
        forced: true,
      },
      true,
    );
  if (raw.startsWith(">") && text.length > 1)
    return line({ type: "transition", text: raw.slice(1).trim(), forced: true });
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
    return line(
      /\^\s*$/.test(raw)
        ? { type: "character", text: raw.replace(/\^\s*$/, "").trimEnd(), dual: true }
        : { type: "character", text },
      true,
    );
  }
  if (dialogue && /^\(.+\)$/.test(text)) return line({ type: "parenthetical", text }, true);
  return { kind: "paragraph", type: dialogue ? "dialogue" : "action", dialogue };
}

export function parseFountain(src: string): { titlePage: Record<string, string[]>; els: El[] } {
  const raw = src.replace(/\r\n?/g, "\n").split("\n");
  const privateLines = boneyardLines(raw);
  const lines = raw.map((value, i) => (privateLines[i] ? "" : value));
  const at = (i: number) => lines[i] ?? "";
  const blank = (i: number) => at(i).trim() === "";

  let i = 0;
  const titlePage: Record<string, string[]> = {};
  let lastKey: string | null = null;
  for (; i < lines.length && !blank(i); i++) {
    const text = at(i);
    const entry = /^([^a-z][^:]{0,48}):\s*(.*)$/.exec(text);
    if (entry && !/^\s/.test(text)) {
      lastKey = (entry[1] ?? "").trim();
      const value = (entry[2] ?? "").trim();
      titlePage[lastKey] = value ? [value] : [];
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
export type LineSpan = { from: number; to: number; kind: LineKind };

export function classifySceneLines(text: string): LineSpan[] {
  const lines = text.split("\n");
  const privateLines = boneyardLines(lines);
  const at = (i: number) => (lines[i] ?? "").replace(/\r$/, "");
  const blank = (i: number) => privateLines[i] === true || at(i).trim() === "";
  let from = 0;
  let dialogue = false;
  return lines.map((raw, i): LineSpan => {
    const start = from;
    from += raw.length + 1;
    const to = from - 1;
    if (privateLines[i]) {
      dialogue = false;
      return { from: start, to, kind: "boneyard" };
    }
    const token = scanLine(at, blank, i, dialogue);
    dialogue = token.dialogue;
    return {
      from: start,
      to,
      kind:
        token.kind === "line"
          ? token.element.type
          : token.kind === "paragraph"
            ? token.type
            : "blank",
    };
  });
}

/** Same non-greedy `[[note]]` pattern as extractNotes, for an inline overlay
 *  decoration -- unlike extractNotes, this does not strip the note out. */
export function findNoteRanges(text: string): Array<{ from: number; to: number }> {
  const out: Array<{ from: number; to: number }> = [];
  for (const m of text.matchAll(/\[\[.+?\]\]/g)) {
    if (m.index === undefined) continue;
    out.push({ from: m.index, to: m.index + m[0].length });
  }
  return out;
}

/* --------------------------------- preview -------------------------------- */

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

/** Preview HTML per §0 degradation: sections/synopses hidden, boneyard excluded,
 *  dual dialogue stacked with badge, notes as inline chips. */
export function renderPreview(els: El[]): string {
  return els
    .map((el) => {
      const cls = CLASS[el.type];
      if (!cls || el.type === "page_break") {
        return el.type === "page_break" ? `<div class="tln-f-break"></div>` : "";
      }
      const noteChips = (el.notes ?? [])
        .map((n) => `<span class="tln-f-note">[[${esc(n)}]]</span>`)
        .join("");
      const dualBadge =
        el.type === "character" && el.dual ? `<span class="tln-f-dual">dual</span>` : "";
      return `<div class="${cls}${el.forced ? " tln-f-forced" : ""}">${noteChips}${dualBadge}${esc(el.text)}</div>`;
    })
    .join("\n");
}

/* ------------------------------ script order ------------------------------ */

export type SequenceItem = { container: GraphNode | null; scene: GraphNode };

/** Screenplay order (T6): container order arrays are authoritative; parentless
 *  flashbacks auto-insert immediately before their flashback_of target. */
export function scriptSequence(
  project: GraphNode,
  nodes: Record<string, GraphNode>,
  edges: Record<string, GraphEdge>,
): SequenceItem[] {
  const flashbackBefore = new Map<string, GraphNode[]>(); // targetSceneId → flashbacks
  const placedIds = new Set<string>();
  for (const id in edges) {
    const e = edges[id];
    if (!e || e.type !== "flashback_of") continue;
    const fb = nodes[e.from];
    const targetParent = fb?.parentId ? nodes[fb.parentId] : undefined;
    // Only auto-place flashbacks that don't live in an ordered container already.
    if (fb && !targetParent?.order?.includes(fb.id)) {
      let arr = flashbackBefore.get(e.to);
      if (!arr) {
        arr = [];
        flashbackBefore.set(e.to, arr);
      }
      arr.push(fb);
    }
  }

  const out: SequenceItem[] = [];
  const containers = (project.order ?? [])
    .map((id) => nodes[id])
    .filter((c): c is GraphNode => c !== undefined && c.type === "episode");

  // Pre-index scenes by parentId in one pass:
  const scenesByParent = new Map<string, GraphNode[]>();
  const allScenes: GraphNode[] = [];
  for (const id in nodes) {
    const n = nodes[id];
    if (n && n.type === "scene") {
      allScenes.push(n);
      if (n.parentId) {
        let list = scenesByParent.get(n.parentId);
        if (!list) {
          list = [];
          scenesByParent.set(n.parentId, list);
        }
        list.push(n);
      }
    }
  }

  const emitContainer = (container: GraphNode | null): void => {
    const ordered = container?.order ?? [];
    const orderedSet = new Set(ordered);
    const parentScenes = container ? (scenesByParent.get(container.id) ?? []) : [];
    const remaining: string[] = [];
    for (const n of parentScenes) {
      if (!orderedSet.has(n.id)) remaining.push(n.id);
    }

    const sceneOrder = [...ordered, ...remaining];
    for (const sid of sceneOrder) {
      const sc = nodes[sid];
      if (!sc || sc.type !== "scene" || placedIds.has(sc.id)) continue;
      const fbs = flashbackBefore.get(sid);
      if (fbs) {
        for (const fb of fbs) {
          if (!placedIds.has(fb.id)) {
            placedIds.add(fb.id);
            out.push({ container, scene: fb });
          }
        }
      }
      placedIds.add(sc.id);
      out.push({ container, scene: sc });
    }
  };

  emitContainer({
    ...project,
    order: (project.order ?? []).filter((id) => nodes[id]?.type === "scene"),
  });
  for (const container of containers) {
    emitContainer(container);
  }

  const containerIdSet = new Set([project.id]);
  for (const c of containers) {
    containerIdSet.add(c.id);
  }

  for (const scene of allScenes) {
    if (placedIds.has(scene.id)) continue;
    if (scene.parentId && containerIdSet.has(scene.parentId)) {
      placedIds.add(scene.id);
      out.push({ container: nodes[scene.parentId] ?? null, scene });
    }
  }

  // Any ordered-but-unplaced flashbacks trail their container's tail.
  for (const [, fbs] of flashbackBefore) {
    for (const fb of fbs) {
      if (!placedIds.has(fb.id)) {
        placedIds.add(fb.id);
        out.push({ container: null, scene: fb });
      }
    }
  }
  return out;
}

/* ---------------------------------- export -------------------------------- */

export function kebab(title: string): string {
  return (
    title
      .trim()
      .replace(/[^\p{L}\p{N}\p{M}]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .toLowerCase() || "untitled"
  );
}

function titlePageBlock(project: GraphNode): string {
  const kv: Array<[string, string[]]> = [
    ["Title:", [project.title]],
    ["Credit:", ["Written by"]],
    ["Author:", project.author ? [project.author] : []],
    ["Draft date:", [new Date().toLocaleDateString()]],
    ["Contact:", project.contact ? project.contact.split("\n") : []],
  ];
  return kv
    .filter(([, v]) => v.length > 0)
    .map(([k, v]) => `${k}\n${v.map((l) => `\t${l}`).join("\n")}`)
    .join("\n");
}

/** Whole-project export: title page + episode sections `# …` + synced-slug scenes. */
export function assembleExport(
  project: GraphNode,
  nodes: Record<string, GraphNode>,
  edges: Record<string, GraphEdge>,
): string {
  const parts: string[] = [titlePageBlock(project)];
  let currentContainerId: string | null | undefined;
  for (const item of scriptSequence(project, nodes, edges)) {
    const cid = item.container?.id ?? null;
    if (cid !== currentContainerId) {
      currentContainerId = cid;
      if (item.container && containersAreEpisodes(project, nodes)) {
        parts.push(`# ${item.container.title}`);
      }
    }
    const body = item.scene.fountain?.trim()
      ? item.scene.fountain.trim()
      : skeletonBody(item.scene);
    parts.push(`${slugFor(item.scene, locationTitleFor(item.scene.id, nodes, edges))}\n\n${body}`);
  }
  return `${parts.join("\n\n")}\n`;
}

function containersAreEpisodes(project: GraphNode, nodes: Record<string, GraphNode>): boolean {
  return (project.order ?? []).some((id) => nodes[id]?.type === "episode");
}

export function downloadFountain(
  project: GraphNode,
  nodes: Record<string, GraphNode>,
  edges: Record<string, GraphEdge>,
): void {
  const doc = assembleExport(project, nodes, edges);
  const url = URL.createObjectURL(new Blob([doc], { type: "text/fountain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${kebab(project.title)}.fountain`;
  a.click();
  URL.revokeObjectURL(url);
}

/* --------------------------------- import --------------------------------- */

export type SceneChunk = {
  /** Raw source text of the scene, heading line included. */
  body: string;
  intExt: "INT." | "EXT." | "EST." | "INT./EXT.";
  location: string;
  tod: Tod | null;
};

function canonicalTod(raw: string): Tod | null {
  const t = raw.trim().toUpperCase();
  for (const cand of TODS) {
    if (cand.toUpperCase() === t) return cand;
  }
  return null;
}

/**
 * Slice raw Fountain text into scene chunks at every scene heading (same
 * heading rule as parseFountain, incl. "heading on line 1" legality). Bodies
 * keep their exact original formatting so re-export round-trips cleanly.
 */
export function splitSceneChunks(src: string): SceneChunk[] {
  const parts = src.split(/(\r\n?|\n)/);
  const lines: string[] = [];
  const offsets: number[] = [];
  let offset = 0;
  for (let i = 0; i < parts.length; i += 2) {
    offsets.push(offset);
    lines.push(parts[i] ?? "");
    offset += (parts[i] ?? "").length + (parts[i + 1] ?? "").length;
  }
  const privateLines = boneyardLines(lines);
  const blank = (k: number): boolean => privateLines[k] === true || (lines[k] ?? "").trim() === "";
  // Identical rule to parseFountain's scene_heading branch: blank before
  // (or doc start) and blank after (or EOF).
  const isHeading = (k: number): boolean => {
    if (privateLines[k] || !HEADING_RE.test(lines[k] ?? "")) return false;
    return (k === 0 || blank(k - 1)) && (k + 1 >= lines.length || blank(k + 1));
  };

  const starts: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (isHeading(i)) starts.push(i);
  }

  const chunks: SceneChunk[] = [];
  for (const [si, start] of starts.entries()) {
    const end = si + 1 < starts.length ? (starts[si + 1] ?? 0) : lines.length;
    let body = src.slice(offsets[start] ?? 0, offsets[end] ?? src.length).replace(/[\r\n]+$/, "");
    const headingLine = lines[start] ?? "";
    // Strip the heading from the stored body — the slug line is locked and
    // regenerated at export time.
    body = body.slice(headingLine.length).replace(/^[\r\n]+/, "");
    const m = /^(I\/E|INT\.?\/EXT|INT|EXT|EST)\.?\s+(.*)$/i.exec(headingLine);
    const prefixRaw = (m?.[1] ?? "INT").toUpperCase();
    const intExt: "INT." | "EXT." | "EST." | "INT./EXT." =
      prefixRaw === "EXT"
        ? "EXT."
        : prefixRaw === "EST"
          ? "EST."
          : prefixRaw === "I/E" || prefixRaw.startsWith("INT./")
            ? "INT./EXT."
            : "INT.";
    const rest = m?.[2]?.trim() ?? "";
    const dash = rest.lastIndexOf(" - ");
    let location = rest;
    let tod: Tod | null = null;
    if (dash >= 0) {
      const canon = canonicalTod(rest.slice(dash + 3));
      if (canon) {
        tod = canon;
        location = rest.slice(0, dash);
      }
    }
    chunks.push({ body, intExt, location, tod });
  }
  return chunks;
}
