import type { CardFlowNode } from "../../GraphNode";
import type { GraphEdge, GraphNode } from "../../types";

export const CHIPS = ["scene", "character", "location", "theme", "flashback"] as const;
export type Chip = (typeof CHIPS)[number];
export type Filters = Record<Chip, boolean>;
export const ADDABLE = ["character", "location", "theme", "seed", "episode"] as const;
export const ALL_ON = Object.fromEntries(CHIPS.map((c) => [c, true])) as Filters;

export const EDGE_STROKE: Record<string, string> = {
  precedes: "#7c8aa8",
  contains: "#c9d1e6",
  flashback_of: "#e8912d",
  sets_up: "#e5556f",
  parallels: "#00a3b5",
  appears_in: "#e0457b",
  takes_place_at: "#12a074",
  embodies: "#8b5cf6",
  relates_to: "#9aa3ba",
  foreshadows: "#d6336c",
  grew_into: "#0ea5b7",
  related_to: "#9aa3ba",
};

export const COL_W = 300;
export const LANE_Y_MAX = 40;
export const BAND_TOP = 40;
export const EMPTY_ORDER: string[] = [];
const RAIL_TYPES = new Set(["character", "location", "theme", "project", "seed"]);

export const MAP_LABELS = {
  scene: "Scene",
  character: "Character",
  location: "Location",
  theme: "Theme",
  flashback: "Flashback",
  episode: "Sequence",
  project: "Story",
  seed: "Idea",
  reference: "Reference",
} as const;

export type PendingConnect = { source: string; target: string; x: number; y: number };
export type ToastItem = { key: number; label: string };

export const chipOf = (n: GraphNode): Chip | null =>
  n.type === "scene"
    ? (n.storyTime?.storyDay ?? 0) < 0
      ? "flashback"
      : "scene"
    : n.type === "character" || n.type === "location" || n.type === "theme"
      ? n.type
      : null;

export const episodes = (nodes: GraphNode[]) => nodes.filter((n) => n.type === "episode");
export const mapLabel = (node: GraphNode) => MAP_LABELS[chipOf(node) ?? node.type];

export function matchesMapQuery(node: GraphNode, query: string, sequenceTitle?: string) {
  const q = query.trim().toLowerCase();
  return [
    node.title,
    node.synopsis,
    node.turningPoint,
    node.role,
    sequenceTitle,
    mapLabel(node),
  ].some((v) => v?.toLowerCase().includes(q));
}

export function mapColumns(nodes: GraphNode[]): { parent: GraphNode; heading: boolean }[] {
  const all = episodes(nodes);
  const project = nodes.find((n) => n.type === "project");
  const order = new Map(project?.order?.map((id, i) => [id, i]));
  const result = [...all]
    .sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity))
    .map((parent) => ({ parent, heading: true }));
  const epIds = new Set(all.map((n) => n.id));
  if (
    project &&
    (!all.length || nodes.some((n) => !epIds.has(n.parentId ?? "") && chipOf(n) === "scene"))
  )
    result.unshift({ parent: project, heading: false });
  return result;
}

export function incidentNodes(edges: GraphEdge[], id?: string) {
  const result = new Set<string>(id ? [id] : []);
  if (!id) return result;
  for (const e of edges) {
    if (e.from === id) result.add(e.to);
    if (e.to === id) result.add(e.from);
  }
  return result;
}

export function layout(nodes: GraphNode[], orderFor: (id: string) => string[]): CardFlowNode[] {
  const out: CardFlowNode[] = [];
  const byContainer = new Map<string, Map<string, GraphNode>>();
  const project = nodes.find((n) => n.type === "project");
  const epIds = new Set(episodes(nodes).map((n) => n.id));
  let fi = 0;
  let oi = 0;

  const make = (n: GraphNode, x: number, y: number, data: CardFlowNode["data"]): CardFlowNode => ({
    id: n.id,
    type: "card",
    position: { x, y },
    data,
    draggable: false,
    ariaLabel: n.title,
  });
  const card = (s: GraphNode, x: number, y: number, flashback = false) =>
    make(s, x, y, {
      kind: flashback ? "flashback" : "scene",
      title: s.title,
      badge:
        [s.storyTime?.storyDay == null ? null : `D${s.storyTime.storyDay}`, s.storyTime?.tod]
          .filter(Boolean)
          .join(" · ") || "Unscheduled",
      synopsis: s.synopsis,
    });

  for (const node of nodes) {
    if (node.type === "scene") {
      if (chipOf(node) === "flashback") {
        out.push(card(node, 60 + fi++ * COL_W, -80, true));
        continue;
      }
      const container = node.parentId && epIds.has(node.parentId) ? node.parentId : project?.id;
      if (!container) continue;
      let group = byContainer.get(container);
      if (!group) byContainer.set(container, (group = new Map()));
      group.set(node.id, node);
    } else if (RAIL_TYPES.has(node.type)) {
      out.push(
        make(node, -280, 20 + oi++ * 56, { kind: "pill", nodeType: node.type, title: node.title }),
      );
    }
  }

  for (const [i, { parent, heading }] of mapColumns(nodes).entries()) {
    const x = i * COL_W;
    if (heading)
      out.push(
        make(parent, x, BAND_TOP, { kind: "pill", nodeType: "episode", title: parent.title }),
      );
    const group = byContainer.get(parent.id);
    if (!group) continue;
    let row = 0;
    for (const id of new Set([...orderFor(parent.id), ...group.keys()])) {
      const scene = group.get(id);
      if (scene) out.push(card(scene, x, 100 + row++ * 120));
    }
  }
  return out;
}
