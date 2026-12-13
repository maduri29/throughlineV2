import type { GraphEdge, GraphNode } from "../types";
import { scriptSequence } from "./fountain";
import { scopeToProject } from "./scopes";
import { uuidv7 } from "./uuid";

export const MAX_STORY_TITLE = 180;
export type StoryCopyResult = { id: string; missingFiles: number };
export type StoryCopyPlan = {
  project: GraphNode;
  nodes: GraphNode[];
  edges: GraphEdge[];
  fileCopies: { source: string; destination: string }[];
};

export function cleanStoryTitle(value: string): string {
  const title = value.trim();
  if (!title) throw new Error("Enter a story title.");
  if (title.length > MAX_STORY_TITLE)
    throw new Error(`Use ${MAX_STORY_TITLE} characters or fewer.`);
  return title;
}

export function suggestedCopyTitle(title: string, projects: GraphNode[]): string {
  const existing = new Set(projects.map((p) => p.title.trim().toLocaleLowerCase()));
  const base = title.trim() || "Untitled story";
  const titled = (s: string) => base.slice(0, MAX_STORY_TITLE - s.length).trimEnd() + s;
  let candidate = titled(" (copy)");
  for (let n = 2; existing.has(candidate.toLocaleLowerCase()); n++)
    candidate = titled(` (copy ${n})`);
  return candidate;
}

export function planStoryCopy(
  allNodes: GraphNode[],
  allEdges: GraphEdge[],
  projectId: string,
  requestedTitle: string,
  newId = uuidv7,
): StoryCopyPlan {
  const sourceMap = Object.fromEntries(allNodes.map((n) => [n.id, n]));
  const original = sourceMap[projectId];
  if (original?.type !== "project") throw new Error("This story is no longer on the shelf.");
  const title = cleanStoryTitle(requestedTitle);
  const scoped = scopeToProject(
    sourceMap,
    Object.fromEntries(allEdges.map((e) => [e.id, e])),
    projectId,
  );
  const originals = Object.values(scoped.nodes).filter(
    (n) => n.type !== "project" || n.id === projectId,
  );
  const remap = new Map(originals.map((n) => [n.id, newId()]));
  const root = remap.get(projectId)!;
  const fileCopies: StoryCopyPlan["fileCopies"] = [];

  // Freeze presented screenplay order; legacy link-only flashbacks gain explicit ownership.
  const sceneParent = new Map<string, string>();
  const scenesByContainer = new Map<string, string[]>();
  const reparented = new Set<string>();
  for (const { scene, container } of scriptSequence(original, scoped.nodes, scoped.edges)) {
    const parent =
      container?.type === "episode" && remap.has(container.id) ? container.id : projectId;
    sceneParent.set(scene.id, parent);
    if (scene.parentId !== parent) reparented.add(remap.get(scene.id)!);
    void (
      scenesByContainer.get(parent)?.push(scene.id) ?? scenesByContainer.set(parent, [scene.id])
    );
  }

  const nodes = originals.map((node): GraphNode => {
    const copy = structuredClone(node);
    copy.id = remap.get(node.id)!;
    if (node.id === projectId) {
      copy.title = title;
      delete copy.parentId;
    } else copy.parentId = remap.get(sceneParent.get(node.id) ?? node.parentId ?? "") ?? root;

    const sceneIds = scenesByContainer.get(node.id);
    if (sceneIds || node.order) {
      const keep = (node.order ?? []).filter(
        (id) => !sceneIds || scoped.nodes[id]?.type !== "scene",
      );
      copy.order = [...keep, ...(sceneIds ?? [])]
        .map((id) => remap.get(id))
        .filter((id): id is string => Boolean(id));
    }
    copy.beats &&= copy.beats.map(({ sceneId, ...beat }) => ({
      ...beat,
      id: newId(),
      ...(sceneId && scoped.nodes[sceneId]?.type === "scene"
        ? { sceneId: remap.get(sceneId) }
        : {}),
    }));
    copy.attachments &&= copy.attachments.map((file) => {
      const id = newId();
      fileCopies.push({ source: file.id, destination: id });
      return { ...file, id };
    });
    return copy;
  });

  const nodesById = new Map(nodes.map((n) => [n.id, n]));
  const copiedEdges = Object.values(scoped.edges).flatMap((edge): GraphEdge[] => {
    const from = remap.get(edge.from);
    const to = remap.get(edge.to);
    const stale =
      edge.type === "contains" &&
      sceneParent.has(edge.to) &&
      sceneParent.get(edge.to) !== edge.from;
    return !from || !to || stale ? [] : [{ ...edge, id: newId(), from, to }];
  });

  const contained = new Set(copiedEdges.filter((e) => e.type === "contains").map((e) => e.to));
  for (const s of nodes) {
    const p = s.parentId ? nodesById.get(s.parentId) : undefined;
    if (
      reparented.has(s.id) &&
      !contained.has(s.id) &&
      (p?.type === "project" || p?.type === "episode")
    ) {
      copiedEdges.push({ id: newId(), type: "contains", from: p.id, to: s.id });
    }
  }

  return { project: nodesById.get(root)!, nodes, edges: copiedEdges, fileCopies };
}
