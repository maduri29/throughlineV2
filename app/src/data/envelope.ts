// Portable project envelope (ADR-0001): `{schemaVersion, project, nodes[], edges[]}`.
//
// This is the ONLY lossless way data leaves the browser. `.fountain` export
// carries the screenplay but not the graph -- characters, typed edges, story
// time and themes are exactly what makes this not a word processor, and none of
// them survive that format. Without this file the user's structural work exists
// in precisely one place: an IndexedDB the browser is entitled to evict.
//
// Import validates rather than trusts. A hand-edited or half-written file that
// merges silently would corrupt the graph in ways undo cannot reach, so every
// record is checked and anything unrecognised is rejected with a reason.
import {
  EDGE_TYPES,
  NODE_TYPES,
  TODS,
  type Attachment,
  type Beat,
  type EdgeType,
  type GraphEdge,
  type GraphNode,
  type NodeType,
  type StoryTime,
  type Tod,
} from "../types";

/** Bumped only for shape changes that need a migration. */
const ENVELOPE_VERSION = 1;

export type Envelope = {
  schemaVersion: number;
  exportedAt: string;
  project: GraphNode;
  nodes: GraphNode[];
  edges: GraphEdge[];
};

export type ImportResult = { ok: true; envelope: Envelope } | { ok: false; error: string };

/* --------------------------------- export --------------------------------- */

/**
 * Everything reachable from the project, by the same rule the app itself uses
 * to decide what belongs to a project — so an export contains exactly what the
 * workspace shows, no more.
 */
export function buildEnvelope(
  project: GraphNode,
  nodes: Record<string, GraphNode>,
  edges: Record<string, GraphEdge>,
): Envelope {
  return {
    schemaVersion: ENVELOPE_VERSION,
    exportedAt: new Date().toISOString(),
    project,
    nodes: Object.values(nodes).filter((n) => n.id !== project.id),
    edges: Object.values(edges),
  };
}

export function envelopeToJson(env: Envelope): string {
  return `${JSON.stringify(env, null, 2)}\n`;
}

/* --------------------------------- import --------------------------------- */

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function readStoryTime(v: unknown): StoryTime | undefined {
  if (!isRecord(v)) return undefined;
  const day = v["storyDay"];
  const tod = v["tod"];
  const era = v["eraLabel"];
  return {
    storyDay: typeof day === "number" ? day : null,
    tod: typeof tod === "string" && (TODS as readonly string[]).includes(tod) ? (tod as Tod) : null,
    eraLabel: typeof era === "string" ? era : null,
  };
}

function readNode(v: unknown, where: string): GraphNode | string {
  if (!isRecord(v)) return `${where}: not an object`;
  const id = v["id"];
  const type = v["type"];
  const title = v["title"];
  if (typeof id !== "string" || id === "") return `${where}: missing id`;
  if (typeof type !== "string" || !(NODE_TYPES as readonly string[]).includes(type)) {
    return `${where}: unknown node type ${String(type)}`;
  }
  if (typeof title !== "string") return `${where}: missing title`;

  const node: GraphNode = { id, type: type as NodeType, title };
  const str = (k: string): void => {
    const raw = v[k];
    if (typeof raw === "string") Object.assign(node, { [k]: raw });
  };
  for (const k of [
    "synopsis",
    "turningPoint",
    "parentId",
    "fountain",
    "intExt",
    "author",
    "contact",
    "role",
    "backstory",
    "age",
    "traits",
    "motivation",
    "conflict",
    "appearance",
    "posterImage",
    "relationships",
    "url",
    "sparkType",
  ]) {
    str(k);
  }
  if (typeof v["needsWork"] === "boolean") node.needsWork = v["needsWork"];
  const order = v["order"];
  if (Array.isArray(order) && order.every((x) => typeof x === "string")) node.order = order;
  const pos = v["pos"];
  if (isRecord(pos) && typeof pos["x"] === "number" && typeof pos["y"] === "number") {
    node.pos = { x: pos["x"], y: pos["y"] };
  }
  const st = readStoryTime(v["storyTime"]);
  if (st) {
    const day = st.storyDay;
    // Preserve finite legacy fractions and flashback days. Some valid JSON
    // numbers overflow JavaScript's range (for example, 1e309).
    if (day !== null && (!Number.isFinite(day) || Math.abs(day) > Number.MAX_SAFE_INTEGER)) {
      return `${where}.storyTime.storyDay: outside the supported numeric range`;
    }
    node.storyTime = st;
  }

  // Attachment METADATA only — the bytes live in the IndexedDB `files` store and
  // deliberately do not travel (data/files.ts). Importing keeps the record so the
  // reader can see a file was collected, and the UI marks it as elsewhere.
  const rawBeats = v["beats"];
  if (Array.isArray(rawBeats)) {
    const kept: Beat[] = [];
    for (const b of rawBeats) {
      if (!isRecord(b)) continue;
      const { id, name, done, note, sceneId } = b;
      if (typeof id !== "string" || typeof name !== "string") continue;
      kept.push({
        id,
        name,
        done: done === true,
        ...(typeof note === "string" && note ? { note } : {}),
        ...(typeof sceneId === "string" && sceneId ? { sceneId } : {}),
      });
    }
    if (kept.length > 0) node.beats = kept;
  }

  const atts = v["attachments"];
  if (Array.isArray(atts)) {
    const kept: Attachment[] = [];
    for (const a of atts) {
      if (!isRecord(a)) continue;
      const { id, name, mime, size } = a;
      if (typeof id !== "string" || typeof name !== "string") continue;
      kept.push({
        id,
        name,
        mime: typeof mime === "string" ? mime : "",
        size: typeof size === "number" ? size : 0,
      });
    }
    if (kept.length > 0) node.attachments = kept;
  }
  const sources = v["ideaSources"];
  if (sources !== undefined) {
    if (
      !Array.isArray(sources) ||
      sources.some(
        (source) =>
          !isRecord(source) ||
          typeof source.id !== "string" ||
          typeof source.title !== "string" ||
          typeof source.body !== "string",
      )
    )
      return `${where}: invalid idea sources`;
    node.ideaSources = sources.map((source) => ({
      id: source.id,
      title: source.title,
      body: source.body,
    }));
  }
  return node;
}

function readEdge(v: unknown, where: string): GraphEdge | string {
  if (!isRecord(v)) return `${where}: not an object`;
  const { id, type, from, to } = v as Record<string, unknown>;
  if (typeof id !== "string" || id === "") return `${where}: missing id`;
  if (typeof type !== "string" || !(EDGE_TYPES as readonly string[]).includes(type)) {
    return `${where}: unknown edge type ${String(type)}`;
  }
  if (typeof from !== "string" || typeof to !== "string") return `${where}: missing endpoint`;
  const edge: GraphEdge = { id, type: type as EdgeType, from, to };
  if (typeof v["label"] === "string") edge.label = v["label"] as string;
  return edge;
}

const invalid = (error: string): ImportResult => ({ ok: false, error });

/** Parse a single-project backup. Historically missing edge endpoints are
 * ignored; external parent IDs are kept for the importer to reattach. */
export function parseEnvelope(text: string): ImportResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return invalid("Not valid JSON.");
  }
  if (!isRecord(raw)) return invalid("Top level is not an object.");

  const version = raw["schemaVersion"];
  if (typeof version !== "number") return invalid("Missing schemaVersion.");
  if (version > ENVELOPE_VERSION) {
    return invalid(
      `File is schemaVersion ${version}; this build understands up to ${ENVELOPE_VERSION}.`,
    );
  }

  const project = readNode(raw["project"], "project");
  if (typeof project === "string") return invalid(project);
  if (project.type !== "project") return invalid("project is not a project node.");
  if (project.parentId) return invalid("project must be a top-level node with no parent.");

  const nodesRaw = raw["nodes"];
  const edgesRaw = raw["edges"];
  if (!Array.isArray(nodesRaw)) return invalid("nodes is not an array.");
  if (!Array.isArray(edgesRaw)) return invalid("edges is not an array.");

  const nodes: GraphNode[] = [];
  const known = new Set([project.id]);
  const parents = new Map<string, string>();
  for (const [i, value] of nodesRaw.entries()) {
    const where = `nodes[${i}]`;
    const node = readNode(value, where);
    if (typeof node === "string") return invalid(node);
    if (known.has(node.id)) return invalid(`${where}: duplicate node id "${node.id}".`);
    if (node.type === "project")
      return invalid(`${where}: found another project in a story backup.`);
    known.add(node.id);
    if (node.parentId) parents.set(node.id, node.parentId);
    nodes.push(node);
  }

  // Consume each parent pointer once. Reaching a node from this walk means
  // a cycle; reaching a prior completed walk or an absent parent is safe.
  for (const start of parents.keys()) {
    const path = new Set<string>();
    let current = start;
    for (let parent = parents.get(current); parent; parent = parents.get(current)) {
      path.add(current);
      parents.delete(current);
      current = parent;
    }
    if (path.has(current)) return invalid(`nodes: parent cycle involving node "${current}".`);
  }

  const edges: GraphEdge[] = [];
  const edgeIds = new Set<string>();
  for (const [i, value] of edgesRaw.entries()) {
    const where = `edges[${i}]`;
    const edge = readEdge(value, where);
    if (typeof edge === "string") return invalid(edge);
    if (edgeIds.has(edge.id)) return invalid(`${where}: duplicate edge id "${edge.id}".`);
    edgeIds.add(edge.id);
    if (known.has(edge.from) && known.has(edge.to)) edges.push(edge);
  }

  const exportedAt = raw["exportedAt"];
  return {
    ok: true,
    envelope: {
      schemaVersion: version,
      exportedAt: typeof exportedAt === "string" ? exportedAt : new Date().toISOString(),
      project,
      nodes,
      edges,
    },
  };
}

/* -------------------------------- download -------------------------------- */

export function kebab(title: string): string {
  return (
    title
      .trim()
      .replace(/[^\p{L}\p{N}\p{M}]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .toLowerCase() || "untitled"
  );
}

export function downloadEnvelope(env: Envelope): void {
  const url = URL.createObjectURL(
    new Blob([envelopeToJson(env)], { type: "application/json;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `${kebab(env.project.title)}.story-lane.json`;
  a.click();
  URL.revokeObjectURL(url);
}
