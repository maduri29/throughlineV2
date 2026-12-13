import { Effect } from "effect";
import { CONTAINER_TYPES } from "./scopes";
import type { GraphEdge, GraphNode } from "../types";

export type StoryStats = { scenes: number; characters: number };
export type StorySort = "library" | "title" | "scenes";

const push = <K, V>(map: Map<K, V[]>, key: K, val: V) => {
  const list = map.get(key);
  if (list) list.push(val);
  else map.set(key, [val]);
};

function buildChildrenMap(nodes: GraphNode[]): Map<string, string[]> {
  const children = new Map<string, string[]>();
  for (const n of nodes) if (n.parentId) push(children, n.parentId, n.id);
  return children;
}

function collectDescendants(rootId: string, childrenMap: Map<string, string[]>): Set<string> {
  const ids = new Set([rootId]);
  const stack = [rootId];
  while (stack.length) {
    for (const childId of childrenMap.get(stack.pop()!) ?? []) {
      if (!ids.has(childId)) {
        ids.add(childId);
        stack.push(childId);
      }
    }
  }
  return ids;
}

/** Delete structural ownership only; shared research and linked entities survive. */
export const projectDeletionIds = (nodes: GraphNode[], projectId: string): Set<string> =>
  nodes.some((n) => n.id === projectId && n.type === "project")
    ? collectDescendants(projectId, buildChildrenMap(nodes))
    : new Set();

function indexStoryGraph(nodes: GraphNode[], edges: GraphEdge[]) {
  const nodeMap: Record<string, GraphNode> = {};
  const childrenByParent = buildChildrenMap(nodes);
  const ownerProject = new Map<string, string>();
  for (const n of nodes) {
    nodeMap[n.id] = n;
    if (n.type === "project")
      for (const id of collectDescendants(n.id, childrenByParent)) ownerProject.set(id, n.id);
  }
  const edgesByNode = new Map<string, GraphEdge[]>();
  for (const e of edges) {
    push(edgesByNode, e.from, e);
    push(edgesByNode, e.to, e);
  }
  return { nodeMap, childrenByParent, ownerProject, edgesByNode };
}

function collectProjectScope(
  projectId: string,
  { nodeMap, childrenByParent, ownerProject, edgesByNode }: ReturnType<typeof indexStoryGraph>,
): GraphNode[] {
  const scoped: GraphNode[] = [];
  const keep = new Set([projectId]);
  const queue = [projectId];
  const enqueue = (id: string) => {
    if (!keep.has(id)) {
      keep.add(id);
      queue.push(id);
    }
  };
  for (let head = 0; head < queue.length; head++) {
    const curId = queue[head]!;
    const node = nodeMap[curId];
    if (node) scoped.push(node);
    for (const kid of childrenByParent.get(curId) ?? []) enqueue(kid);
    if (!node) continue;
    for (const e of edgesByNode.get(curId) ?? []) {
      const candId = e.from === curId ? e.to : e.from;
      const candOwner = ownerProject.get(candId);
      const cand = nodeMap[candId];
      if (!cand || keep.has(candId) || (candOwner !== undefined && candOwner !== projectId))
        continue;
      if (
        (!CONTAINER_TYPES.has(cand.type) &&
          (node.type === "scene" || !CONTAINER_TYPES.has(node.type))) ||
        (e.type === "flashback_of" &&
          node.type === "scene" &&
          cand.type === "scene" &&
          !cand.parentId)
      )
        enqueue(candId);
    }
  }
  return scoped;
}

const mapProjectsEffect = <T>(
  projects: GraphNode[],
  nodes: GraphNode[],
  edges: GraphEdge[],
  collect: (scoped: GraphNode[]) => T,
): Effect.Effect<Record<string, T>> =>
  Effect.sync(() => {
    const index = indexStoryGraph(nodes, edges);
    return Object.fromEntries(
      projects.map((p) => [p.id, collect(collectProjectScope(p.id, index))]),
    );
  });

export const summarizeStoriesEffect = (
  projects: GraphNode[],
  nodes: GraphNode[],
  edges: GraphEdge[],
): Effect.Effect<Record<string, StoryStats>> =>
  mapProjectsEffect(projects, nodes, edges, (scoped) => ({
    scenes: scoped.filter((n) => n.type === "scene").length,
    characters: scoped.filter((n) => n.type === "character").length,
  }));

export const scopedScenesByProjectEffect = (
  projects: GraphNode[],
  nodes: GraphNode[],
  edges: GraphEdge[],
): Effect.Effect<Record<string, GraphNode[]>> =>
  mapProjectsEffect(projects, nodes, edges, (scoped) => scoped.filter((n) => n.type === "scene"));

export function selectStories(
  projects: GraphNode[],
  query: string,
  sort: StorySort,
  stats: Record<string, StoryStats>,
): GraphNode[] {
  const term = query.trim().toLocaleLowerCase();
  const matches = term
    ? projects.filter((p) =>
        [p.title, p.author, p.synopsis].some((v) => v?.toLocaleLowerCase().includes(term)),
      )
    : projects.slice();
  if (sort === "title") matches.sort((a, b) => a.title.localeCompare(b.title));
  if (sort === "scenes")
    matches.sort((a, b) => (stats[b.id]?.scenes ?? 0) - (stats[a.id]?.scenes ?? 0));
  return matches;
}
