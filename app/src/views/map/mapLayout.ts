import type { CardFlowNode } from "../../GraphNode";
import type { GraphEdge, GraphNode } from "../../types";

export const CHIPS = ["scene", "character", "location", "theme", "flashback"] as const;
export type Chip = (typeof CHIPS)[number];
export type Filters = Record<Chip, boolean>;

/** Entity types the "+" menu can create from the Map. */
export const ADDABLE = ["character", "location", "theme", "seed", "episode"] as const;

export const ALL_ON: Filters = {
  scene: true,
  character: true,
  location: true,
  theme: true,
  flashback: true,
};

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

const RAIL_TYPES = new Set(["character", "location", "theme", "project", "seed"]);
export const EMPTY_ORDER: string[] = [];

/** Which filter chip governs a node's visibility; null = always visible. */
export function chipOf(n: GraphNode): Chip | null {
  if (n.type === "scene") return (n.storyTime?.storyDay ?? 0) < 0 ? "flashback" : "scene";
  if (n.type === "character" || n.type === "location" || n.type === "theme") return n.type;
  return null; // project/episode/seed always visible
}

export function episodes(nodes: GraphNode[]): GraphNode[] {
  return nodes.filter((n) => n.type === "episode");
}

export type PendingConnect = { source: string; target: string; x: number; y: number };
export type ToastItem = { key: number; label: string };

export function mapColumns(nodes: GraphNode[]): { parent: GraphNode; heading: boolean }[] {
  const all = episodes(nodes);
  const project = nodes.find((node) => node.type === "project");
  const order = new Map(project?.order?.map((id, index) => [id, index]));
  const sorted = all
    .slice()
    .sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));
  const result = sorted.map((parent) => ({ parent, heading: true }));
  const episodeIds = new Set(all.map((node) => node.id));
  if (
    project &&
    (!all.length ||
      nodes.some((node) => !episodeIds.has(node.parentId ?? "") && chipOf(node) === "scene"))
  )
    result.unshift({ parent: project, heading: false });
  return result;
}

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

export function mapLabel(node: GraphNode) {
  return MAP_LABELS[chipOf(node) ?? node.type];
}

export function matchesMapQuery(node: GraphNode, query: string, sequenceTitle?: string) {
  return [
    node.title,
    node.synopsis,
    node.turningPoint,
    node.role,
    sequenceTitle,
    mapLabel(node),
  ].some((value) => value?.toLowerCase().includes(query.trim().toLowerCase()));
}

export function incidentNodes(edges: GraphEdge[], id: string | undefined) {
  const result = new Set<string>();
  if (!id) return result;
  result.add(id);
  for (const edge of edges) {
    if (edge.from === id) result.add(edge.to);
    if (edge.to === id) result.add(edge.from);
  }
  return result;
}

/** Keep each scene in exactly one lane and keep positions stable when filtering. */
export function layout(nodes: GraphNode[], orderFor: (id: string) => string[]): CardFlowNode[] {
  const out: CardFlowNode[] = [];
  const byContainer = new Map<string, Map<string, GraphNode>>();
  const columns = mapColumns(nodes);
  const project = nodes.find((node) => node.type === "project");
  const episodeIds = new Set(episodes(nodes).map((node) => node.id));
  let fi = 0;
  let oi = 0;

  const card = (scene: GraphNode, x: number, y: number, flashback = false): CardFlowNode => ({
    id: scene.id,
    type: "card",
    position: { x, y },
    data: {
      kind: flashback ? "flashback" : "scene",
      title: scene.title,
      badge:
        [
          scene.storyTime?.storyDay == null ? null : `D${scene.storyTime.storyDay}`,
          scene.storyTime?.tod,
        ]
          .filter(Boolean)
          .join(" · ") || "Unscheduled",
      synopsis: scene.synopsis,
    },
    draggable: false,
    ariaLabel: scene.title,
  });

  for (const node of nodes) {
    if (node.type === "scene") {
      if (chipOf(node) === "flashback") {
        out.push(card(node, 60 + fi++ * COL_W, -80, true));
        continue;
      }
      const container =
        node.parentId && episodeIds.has(node.parentId) ? node.parentId : project?.id;
      if (!container) continue;
      const group = byContainer.get(container) ?? new Map<string, GraphNode>();
      group.set(node.id, node);
      byContainer.set(container, group);
    } else if (RAIL_TYPES.has(node.type)) {
      out.push({
        id: node.id,
        type: "card",
        position: { x: -280, y: 20 + oi++ * 56 },
        data: { kind: "pill", nodeType: node.type, title: node.title },
        draggable: false,
        ariaLabel: node.title,
      });
    }
  }

  for (const [index, { parent, heading }] of columns.entries()) {
    const x = index * COL_W;
    if (heading) {
      out.push({
        id: parent.id,
        type: "card",
        position: { x, y: BAND_TOP },
        data: { kind: "pill", nodeType: "episode", title: parent.title },
        draggable: false,
        ariaLabel: parent.title,
      });
    }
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
