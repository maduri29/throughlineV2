// Character-lens derivations: narrative-ordered scenes, relations, themes, locations.
import type { GraphEdge, GraphNode } from "../types";
import { scriptSequence } from "./fountain";

type Relation = { otherId: string; label: string | null };

export type CharacterDetail = {
  sceneIds: string[];
  relations: Relation[];
  themeIds: string[];
  locationIds: string[];
  firstSceneId: string | null;
  lastSceneId: string | null;
};

function pushTo<T>(map: Map<string, T[]>, key: string, value: T, unique = false): void {
  const list = map.get(key) ?? [];
  if (!map.has(key)) map.set(key, list);
  if (!unique || !list.includes(value)) list.push(value);
}

export function characterDetails(
  project: GraphNode,
  nodes: Record<string, GraphNode>,
  edges: Record<string, GraphEdge>,
): Map<string, CharacterDetail> {
  const rank = new Map<string, number>();
  for (const { scene } of scriptSequence(project, nodes, edges)) {
    if (!rank.has(scene.id)) rank.set(scene.id, rank.size);
  }

  const rawScenes = new Map<string, string[]>();
  const sceneLocations = new Map<string, string[]>();
  const embodiesByChar = new Map<string, string[]>();
  const pairLabel = new Map<string, { a: string; b: string; label: string | null }>();

  for (const e of Object.values(edges)) {
    if (e.type === "appears_in") pushTo(rawScenes, e.from, e.to);
    else if (e.type === "takes_place_at") pushTo(sceneLocations, e.from, e.to, true);
    else if (e.type === "embodies") pushTo(embodiesByChar, e.from, e.to, true);
    else if (
      (e.type === "relates_to" || e.type === "related_to") &&
      nodes[e.from]?.type === "character" &&
      nodes[e.to]?.type === "character"
    ) {
      const [a, b] = e.from < e.to ? [e.from, e.to] : [e.to, e.from];
      const key = `${a}|${b}`;
      pairLabel.set(key, { a, b, label: pairLabel.get(key)?.label ?? (e.label || null) });
    }
  }

  const charRelations = new Map<string, Relation[]>();
  for (const { a, b, label } of pairLabel.values()) {
    pushTo(charRelations, a, { otherId: b, label });
    pushTo(charRelations, b, { otherId: a, label });
  }

  const details = new Map<string, CharacterDetail>();
  for (const n of Object.values(nodes)) {
    if (n.type !== "character") continue;
    const uniqueScenes = [...new Set(rawScenes.get(n.id))];
    const ranked = uniqueScenes
      .filter((sid) => rank.has(sid))
      .sort((a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0));
    const sceneIds = [...ranked, ...uniqueScenes.filter((sid) => !rank.has(sid))];
    details.set(n.id, {
      sceneIds,
      relations: charRelations.get(n.id) ?? [],
      themeIds: embodiesByChar.get(n.id) ?? [],
      locationIds: [...new Set(sceneIds.flatMap((sid) => sceneLocations.get(sid) ?? []))],
      firstSceneId: ranked[0] ?? null,
      lastSceneId: ranked.at(-1) ?? null,
    });
  }
  return details;
}
