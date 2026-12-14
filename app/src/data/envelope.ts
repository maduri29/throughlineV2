import { kebab } from "./fountain";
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

const ENVELOPE_VERSION = 1;
const NODE_STRING_FIELDS =
  "synopsis turningPoint parentId fountain intExt author contact role backstory age traits motivation conflict appearance posterImage relationships url sparkType".split(
    " ",
  );

type Envelope = {
  schemaVersion: number;
  exportedAt: string;
  project: GraphNode;
  nodes: GraphNode[];
  edges: GraphEdge[];
};
type ImportResult = { ok: true; envelope: Envelope } | { ok: false; error: string };

export const buildEnvelope = (
  project: GraphNode,
  nodes: Record<string, GraphNode>,
  edges: Record<string, GraphEdge>,
): Envelope => ({
  schemaVersion: ENVELOPE_VERSION,
  exportedAt: new Date().toISOString(),
  project,
  nodes: Object.values(nodes).filter((n) => n.id !== project.id),
  edges: Object.values(edges),
});

export const envelopeToJson = (env: Envelope): string => `${JSON.stringify(env, null, 2)}\n`;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
  typeof v === "string" && (list as readonly string[]).includes(v);
function fail(msg: string): never {
  throw new Error(msg);
}

const readNamed = <T>(
  raw: unknown,
  build: (r: Record<string, unknown>, id: string, name: string) => T,
): T[] | undefined => {
  if (!Array.isArray(raw)) return undefined;
  const items = raw.flatMap((x) =>
    isRecord(x) && typeof x.id === "string" && typeof x.name === "string"
      ? [build(x, x.id, x.name)]
      : [],
  );
  return items.length ? items : undefined;
};

function readStoryTime(v: unknown): StoryTime | undefined {
  if (!isRecord(v)) return undefined;
  return {
    storyDay: typeof v.storyDay === "number" ? v.storyDay : null,
    tod: isOneOf(TODS, v.tod) ? (v.tod as Tod) : null,
    eraLabel: typeof v.eraLabel === "string" ? v.eraLabel : null,
  };
}

function readNode(v: unknown, where: string): GraphNode {
  if (!isRecord(v)) fail(`${where}: not an object`);
  const { id, type, title } = v;
  if (typeof id !== "string" || !id) fail(`${where}: missing id`);
  if (!isOneOf(NODE_TYPES, type)) fail(`${where}: unknown node type ${String(type)}`);
  if (typeof title !== "string") fail(`${where}: missing title`);

  const node: GraphNode = { id, type: type as NodeType, title };
  for (const k of NODE_STRING_FIELDS)
    if (typeof v[k] === "string") Object.assign(node, { [k]: v[k] });
  if (node.type === "project" && v.format === "movie") node.format = "movie";
  if (typeof v.needsWork === "boolean") node.needsWork = v.needsWork;
  if (Array.isArray(v.order) && v.order.every((x) => typeof x === "string")) node.order = v.order;
  if (isRecord(v.pos) && typeof v.pos.x === "number" && typeof v.pos.y === "number")
    node.pos = { x: v.pos.x, y: v.pos.y };
  const st = readStoryTime(v.storyTime);
  if (st) node.storyTime = st;

  const beats = readNamed(v.beats, (b, bid, name): Beat => ({
    id: bid,
    name,
    done: b.done === true,
    ...(typeof b.note === "string" && b.note ? { note: b.note } : {}),
    ...(typeof b.sceneId === "string" && b.sceneId ? { sceneId: b.sceneId } : {}),
  }));
  if (beats) node.beats = beats;

  const attachments = readNamed(v.attachments, (a, aid, name): Attachment => ({
    id: aid,
    name,
    mime: typeof a.mime === "string" ? a.mime : "",
    size: typeof a.size === "number" ? a.size : 0,
  }));
  if (attachments) node.attachments = attachments;

  if (v.ideaSources !== undefined) {
    if (
      !Array.isArray(v.ideaSources) ||
      v.ideaSources.some(
        (s) =>
          !isRecord(s) ||
          typeof s.id !== "string" ||
          typeof s.title !== "string" ||
          typeof s.body !== "string",
      )
    )
      fail(`${where}: invalid idea sources`);
    node.ideaSources = v.ideaSources.map((s) => ({ id: s.id, title: s.title, body: s.body }));
  }
  return node;
}

function readEdge(v: unknown, where: string): GraphEdge {
  if (!isRecord(v)) fail(`${where}: not an object`);
  const { id, type, from, to, label } = v;
  if (typeof id !== "string" || !id) fail(`${where}: missing id`);
  if (!isOneOf(EDGE_TYPES, type)) fail(`${where}: unknown edge type ${String(type)}`);
  if (typeof from !== "string" || typeof to !== "string") fail(`${where}: missing endpoint`);
  return { id, type: type as EdgeType, from, to, ...(typeof label === "string" ? { label } : {}) };
}

/** Parse and validate; dangling edges are dropped instead of imported. */
export function parseEnvelope(text: string): ImportResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "Not valid JSON." };
  }
  try {
    if (!isRecord(raw)) fail("Top level is not an object.");
    if (typeof raw.schemaVersion !== "number") fail("Missing schemaVersion.");
    if (raw.schemaVersion > ENVELOPE_VERSION)
      fail(
        `File is schemaVersion ${raw.schemaVersion}; this build understands up to ${ENVELOPE_VERSION}.`,
      );
    const project = readNode(raw.project, "project");
    if (project.type !== "project") fail("project is not a project node.");
    if (!Array.isArray(raw.nodes)) fail("nodes is not an array.");
    if (!Array.isArray(raw.edges)) fail("edges is not an array.");

    const nodes = raw.nodes.map((n, i) => readNode(n, `nodes[${i}]`));
    const known = new Set([project.id, ...nodes.map((n) => n.id)]);
    const edges = raw.edges
      .map((e, i) => readEdge(e, `edges[${i}]`))
      .filter((e) => known.has(e.from) && known.has(e.to));

    return {
      ok: true,
      envelope: {
        schemaVersion: raw.schemaVersion,
        exportedAt: typeof raw.exportedAt === "string" ? raw.exportedAt : new Date().toISOString(),
        project,
        nodes,
        edges,
      },
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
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
