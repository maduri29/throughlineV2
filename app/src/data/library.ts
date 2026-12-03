import { Effect } from "effect";
import { CONTAINER_TYPES } from "./scopes";
import type { GraphEdge, GraphNode } from "../types";

export type StoryStats = { scenes: number; characters: number };
export type StorySort = "library" | "title" | "scenes";

/** Delete structural ownership only; shared research and linked entities survive. */
export function projectDeletionIds(nodes: GraphNode[], projectId: string): Set<string> {
  if (!nodes.some((node) => node.id === projectId && node.type === "project")) return new Set();
  const childrenMap = new Map<string, string[]>();
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (node?.parentId) {
      let list = childrenMap.get(node.parentId);
      if (!list) {
        list = [];
        childrenMap.set(node.parentId, list);
      }
      list.push(node.id);
    }
  }
  const ids = new Set([projectId]);
  const queue = [projectId];
  while (queue.length > 0) {
    const parentId = queue.pop()!;
    const children = childrenMap.get(parentId);
    if (children) {
      for (let i = 0; i < children.length; i++) {
        const childId = children[i]!;
        if (!ids.has(childId)) {
          ids.add(childId);
          queue.push(childId);
        }
      }
    }
  }
  return ids;
}

type StoryGraphIndex = {
  nodeMap: Record<string, GraphNode>;
  childrenByParent: Map<string, string[]>;
  ownerProject: Map<string, string>;
  edgesByNode: Map<string, GraphEdge[]>;
};

function indexStoryGraph(nodes: GraphNode[], edges: GraphEdge[]): StoryGraphIndex {
  const nodeMap: Record<string, GraphNode> = {};
  const childrenByParent = new Map<string, string[]>();

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (!node) continue;
    nodeMap[node.id] = node;
    if (node.parentId) {
      let list = childrenByParent.get(node.parentId);
      if (!list) {
        list = [];
        childrenByParent.set(node.parentId, list);
      }
      list.push(node.id);
    }
  }

  // Map each node to its structural root project in one pass
  const ownerProject = new Map<string, string>();
  for (let i = 0; i < nodes.length; i++) {
    const p = nodes[i];
    if (p?.type !== "project") continue;
    const stack = [p.id];
    ownerProject.set(p.id, p.id);
    while (stack.length > 0) {
      const cur = stack.pop()!;
      const kids = childrenByParent.get(cur);
      if (kids) {
        for (let k = 0; k < kids.length; k++) {
          const kid = kids[k]!;
          if (!ownerProject.has(kid)) {
            ownerProject.set(kid, p.id);
            stack.push(kid);
          }
        }
      }
    }
  }

  // Pre-index edges by both endpoints
  const edgesByNode = new Map<string, GraphEdge[]>();
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if (!e) continue;
    let fromList = edgesByNode.get(e.from);
    if (!fromList) {
      fromList = [];
      edgesByNode.set(e.from, fromList);
    }
    fromList.push(e);

    let toList = edgesByNode.get(e.to);
    if (!toList) {
      toList = [];
      edgesByNode.set(e.to, toList);
    }
    toList.push(e);
  }

  return { nodeMap, childrenByParent, ownerProject, edgesByNode };
}

/** Walk one project in breadth-first order, structural children before edge neighbors. */
function visitStory(
  { nodeMap, childrenByParent, ownerProject, edgesByNode }: StoryGraphIndex,
  projectId: string,
  visit: (node: GraphNode) => void,
): void {
  const seen = new Set<string>();
  const queue: string[] = [];
  const enqueue = (id: string) => {
    if (!seen.has(id)) {
      seen.add(id);
      queue.push(id);
    }
  };
  enqueue(projectId);

  for (let head = 0; head < queue.length; head++) {
    const curId = queue[head];
    if (!curId) continue;
    const node = nodeMap[curId];
    if (node) visit(node);

    for (const id of childrenByParent.get(curId) ?? []) enqueue(id);

    const incident = edgesByNode.get(curId);
    if (!node || !incident) continue;
    const isContainer = CONTAINER_TYPES.has(node.type);
    for (const edge of incident) {
      const id = edge.from === curId ? edge.to : edge.from;
      if (seen.has(id)) continue;
      const owner = ownerProject.get(id);
      if (owner !== undefined && owner !== projectId) continue;
      const candidate = nodeMap[id];
      if (!candidate) continue;
      if (
        (!CONTAINER_TYPES.has(candidate.type) && (node.type === "scene" || !isContainer)) ||
        (edge.type === "flashback_of" &&
          node.type === "scene" &&
          candidate.type === "scene" &&
          !candidate.parentId)
      ) {
        enqueue(id);
      }
    }
  }
}

function projectResultsEffect<T>(
  projects: GraphNode[],
  nodes: GraphNode[],
  edges: GraphEdge[],
  collect: (index: StoryGraphIndex, projectId: string) => T,
): Effect.Effect<Record<string, T>> {
  return Effect.sync(() => indexStoryGraph(nodes, edges)).pipe(
    Effect.flatMap((index) =>
      Effect.all(
        projects.map(({ id }) => Effect.sync(() => [id, collect(index, id)] as const)),
        { concurrency: "unbounded" },
      ),
    ),
    Effect.map((entries) => {
      const result: Record<string, T> = {};
      for (const [id, value] of entries) result[id] = value;
      return result;
    }),
  );
}

export function summarizeStoriesEffect(
  projects: GraphNode[],
  nodes: GraphNode[],
  edges: GraphEdge[],
): Effect.Effect<Record<string, StoryStats>> {
  return projectResultsEffect(projects, nodes, edges, (index, id) => {
    const stats = { scenes: 0, characters: 0 };
    visitStory(index, id, (node) => {
      if (node.type === "scene") stats.scenes++;
      else if (node.type === "character") stats.characters++;
    });
    return stats;
  });
}

export function scopedScenesByProjectEffect(
  projects: GraphNode[],
  nodes: GraphNode[],
  edges: GraphEdge[],
): Effect.Effect<Record<string, GraphNode[]>> {
  return projectResultsEffect(projects, nodes, edges, (index, id) => {
    const scenes: GraphNode[] = [];
    visitStory(index, id, (node) => {
      if (node.type === "scene") scenes.push(node);
    });
    return scenes;
  });
}

export function summarizeStories(
  projects: GraphNode[],
  nodes: GraphNode[],
  edges: GraphEdge[],
): Record<string, StoryStats> {
  return Effect.runSync(summarizeStoriesEffect(projects, nodes, edges));
}

export function selectStories(
  projects: GraphNode[],
  query: string,
  sort: StorySort,
  stats: Record<string, StoryStats>,
): GraphNode[] {
  const term = query.trim().toLocaleLowerCase();
  const matches = term
    ? projects.filter((project) =>
        [project.title, project.author, project.synopsis].some((value) =>
          value?.toLocaleLowerCase().includes(term),
        ),
      )
    : projects.slice();
  if (sort === "title") matches.sort((a, b) => a.title.localeCompare(b.title));
  if (sort === "scenes")
    matches.sort((a, b) => (stats[b.id]?.scenes ?? 0) - (stats[a.id]?.scenes ?? 0));
  return matches;
}
