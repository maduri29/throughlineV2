// Character-lens derivations (pure, unit-tested): per-character scenes in
// narrative order, labeled relations, embodied themes, locations reached via
// the character's scenes, and first/last appearance against scriptSequence.
import type { GraphEdge, GraphNode } from "../types";
import { scriptSequence } from "./fountain";

type Relation = { otherId: string; label: string | null };

export type CharacterDetail = {
  /** appears_in scene ids — narrative-ranked scenes first, unranked after. */
  sceneIds: string[];
  /** Character↔character bonds (relates_to, or related_to fallback); pair-deduped. */
  relations: Relation[];
  /** Themes this character embodies. */
  themeIds: string[];
  /** Locations of the character's scenes (takes_place_at), deduped. */
  locationIds: string[];
  /** First/last appearance by narrative order; null when no ranked scene. */
  firstSceneId: string | null;
  lastSceneId: string | null;
};

export function characterDetails(
  project: GraphNode,
  nodes: Record<string, GraphNode>,
  edges: Record<string, GraphEdge>,
): Map<string, CharacterDetail> {
  // Presentation rank per scene; parentless flashbacks auto-place via flashback_of.
  const rank = new Map<string, number>();
  let next = 0;
  for (const item of scriptSequence(project, nodes, edges)) {
    if (!rank.has(item.scene.id)) rank.set(item.scene.id, next++);
  }

  const details = new Map<string, CharacterDetail>();
  const rawScenes = new Map<string, Set<string>>();
  const sceneLocations = new Map<string, Set<string>>();
  const embodiesByChar = new Map<string, Set<string>>();
  const pairLabel = new Map<string, { a: string; b: string; label: string | null }>();

  const remember = (targets: Map<string, Set<string>>, from: string, to: string) => {
    const prior = targets.get(from);
    if (prior) prior.add(to);
    else targets.set(from, new Set([to]));
  };
  for (const id in edges) {
    const e = edges[id];
    if (!e) continue;
    if (e.type === "appears_in") {
      remember(rawScenes, e.from, e.to);
    } else if (e.type === "takes_place_at") {
      remember(sceneLocations, e.from, e.to);
    } else if (e.type === "relates_to" || e.type === "related_to") {
      if (nodes[e.from]?.type !== "character" || nodes[e.to]?.type !== "character") continue;
      const [a, b] = e.from < e.to ? [e.from, e.to] : [e.to, e.from];
      const key = `${a}|${b}`;
      const cur = pairLabel.get(key);
      // A labeled edge wins over an unlabeled one either way round.
      pairLabel.set(key, { a, b, label: cur?.label ?? (e.label || null) });
    } else if (e.type === "embodies") {
      remember(embodiesByChar, e.from, e.to);
    }
  }

  // Pre-index relations by character:
  const charRelations = new Map<string, Relation[]>();
  for (const rel of pairLabel.values()) {
    let aList = charRelations.get(rel.a);
    if (!aList) {
      aList = [];
      charRelations.set(rel.a, aList);
    }
    aList.push({ otherId: rel.b, label: rel.label });

    let bList = charRelations.get(rel.b);
    if (!bList) {
      bList = [];
      charRelations.set(rel.b, bList);
    }
    bList.push({ otherId: rel.a, label: rel.label });
  }

  for (const nid in nodes) {
    const n = nodes[nid];
    if (!n || n.type !== "character") continue;
    const ranked: Array<{ id: string; r: number }> = [];
    const loose: string[] = [];
    for (const sid of rawScenes.get(n.id) ?? []) {
      const r = rank.get(sid);
      if (r === undefined) loose.push(sid);
      else ranked.push({ id: sid, r });
    }
    ranked.sort((x, y) => x.r - y.r);
    const sceneIds = [...ranked.map((x) => x.id), ...loose];

    const locations = new Set<string>();
    for (const sid of sceneIds) {
      for (const lid of sceneLocations.get(sid) ?? []) locations.add(lid);
    }
    details.set(n.id, {
      sceneIds,
      firstSceneId: ranked[0]?.id ?? null,
      lastSceneId: ranked.at(-1)?.id ?? null,
      locationIds: [...locations],
      relations: charRelations.get(n.id) ?? [],
      themeIds: [...(embodiesByChar.get(n.id) ?? [])],
    });
  }

  return details;
}
