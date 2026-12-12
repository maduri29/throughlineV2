import type { GraphEdge, GraphNode } from "../types";
import { scriptSequence } from "./fountain";
import { scopeToProject } from "./scopes";
import { uuidv7 } from "./uuid";

export const MAX_STORY_TITLE = 180;

export type StoryCopyResult = {
  id: string;
  missingFiles: number;
};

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
  const existing = new Set(projects.map((project) => project.title.trim().toLocaleLowerCase()));
  const base = title.trim() || "Untitled story";
  function titled(suffix: string) {
    return base.slice(0, MAX_STORY_TITLE - suffix.length).trimEnd() + suffix;
  }
  let candidate = titled(" (copy)");
  let next = 2;
  while (existing.has(candidate.toLocaleLowerCase())) candidate = titled(` (copy ${next++})`);
  return candidate;
}

export function planStoryCopy(
  allNodes: GraphNode[],
  allEdges: GraphEdge[],
  projectId: string,
  requestedTitle: string,
  newId = uuidv7,
): StoryCopyPlan {
  const sourceMap = Object.fromEntries(allNodes.map((node) => [node.id, node]));
  const edges = Object.fromEntries(allEdges.map((edge) => [edge.id, edge]));
  const original = sourceMap[projectId];
  if (original?.type !== "project") throw new Error("This story is no longer on the shelf.");
  const title = cleanStoryTitle(requestedTitle);
  const scoped = scopeToProject(sourceMap, edges, projectId);
  const originals = Object.values(scoped.nodes).filter(
    (node) => node.type !== "project" || node.id === projectId,
  );
  const remap = new Map(originals.map((node) => [node.id, newId()]));
  const root = remap.get(projectId)!;
  const fileCopies: StoryCopyPlan["fileCopies"] = [];

  // Freeze the existing presented sequence in the copy. Legacy link-only
  // flashbacks get an owning sequence while retaining their on-screen position.
  const sceneParent = new Map<string, string>();
  const scenesByContainer = new Map<string, string[]>();
  for (const { scene, container } of scriptSequence(original, scoped.nodes, scoped.edges)) {
    const parent =
      container && remap.has(container.id) && container.type === "episode"
        ? container.id
        : projectId;
    sceneParent.set(scene.id, parent);
    const previous = scenesByContainer.get(parent);
    if (previous) previous.push(scene.id);
    else scenesByContainer.set(parent, [scene.id]);
  }

  const clonedSceneReparented = new Set(
    originals
      .filter(
        (node) =>
          node.type === "scene" &&
          node.parentId !== sceneParent.get(node.id) &&
          sceneParent.has(node.id),
      )
      .map((node) => remap.get(node.id)!),
  );
  const nodes = originals.map((node): GraphNode => {
    const copy = structuredClone(node);
    copy.id = remap.get(node.id)!;
    if (node.id === projectId) {
      copy.title = title;
      delete copy.parentId;
    } else {
      const parent = sceneParent.get(node.id) ?? node.parentId;
      copy.parentId = (parent ? remap.get(parent) : undefined) ?? root;
    }

    const sceneIds = scenesByContainer.get(node.id);
    if (sceneIds || node.order) {
      const nonScenes = (node.order ?? []).filter(
        (id) => !sceneIds || scoped.nodes[id]?.type !== "scene",
      );
      copy.order = [...nonScenes, ...(sceneIds ?? [])].flatMap((id) => {
        const mapped = remap.get(id);
        return mapped ? [mapped] : [];
      });
    }
    if (copy.beats) {
      copy.beats = copy.beats.map((beat) => {
        const next = { ...beat, id: newId() };
        const scene = beat.sceneId ? scoped.nodes[beat.sceneId] : undefined;
        if (scene?.type === "scene") next.sceneId = remap.get(scene.id);
        else delete next.sceneId;
        return next;
      });
    }
    if (copy.attachments) {
      copy.attachments = copy.attachments.map((file) => {
        const destination = newId();
        fileCopies.push({ source: file.id, destination });
        return { ...file, id: destination };
      });
    }
    // ideaSources are snapshots of external, shared Boneyard ideas, purposely
    // retaining their provenance keys (not graph node IDs or a sync identity).
    return copy;
  });

  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  const copiedEdges = Object.values(scoped.edges).flatMap((edge): GraphEdge[] => {
    const from = remap.get(edge.from);
    const to = remap.get(edge.to);
    if (!from || !to) return [];
    // A previously implicit flashback can now be structurally owned elsewhere.
    if (
      edge.type === "contains" &&
      sceneParent.has(edge.to) &&
      sceneParent.get(edge.to) !== edge.from
    )
      return [];
    return [{ ...edge, id: newId(), from, to }];
  });

  // A converted legacy scene now has explicit ownership. Add the matching
  // containment edge if the source only had a flashback link.
  const withContainment = new Set(
    copiedEdges.filter((edge) => edge.type === "contains").map((edge) => edge.to),
  );
  for (const scene of nodes) {
    if (clonedSceneReparented.has(scene.id) && scene.parentId && !withContainment.has(scene.id)) {
      const parent = nodesById.get(scene.parentId);
      if (parent?.type === "project" || parent?.type === "episode") {
        copiedEdges.push({ id: newId(), type: "contains", from: parent.id, to: scene.id });
      }
    }
  }

  return {
    project: nodes.find((node) => node.id === root)!,
    nodes,
    edges: copiedEdges,
    fileCopies,
  };
}
