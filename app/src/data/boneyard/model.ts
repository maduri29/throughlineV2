import type { BoneyardSnapshot, Kind, Revision } from "./types";

const BUCKETS: Record<Kind, keyof Omit<BoneyardSnapshot, "conflicts" | "revisions">> = {
  idea: "ideas",
  thought: "thoughts",
  collection: "collections",
  membership: "memberships",
  connection: "connections",
  evolution: "evolutions",
};

export function revisionHeads(revisions: Revision[], entityId: string): Revision[] {
  const versions = revisions.filter((r) => r.entityId === entityId);
  const ancestors = new Set(versions.flatMap((r) => r.parents));
  return versions
    .filter((r) => !ancestors.has(r.id))
    .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
}

export function materialize(revisions: Revision[]): BoneyardSnapshot {
  const result: BoneyardSnapshot = {
    ideas: [],
    thoughts: [],
    collections: [],
    memberships: [],
    connections: [],
    evolutions: [],
    conflicts: [],
    revisions,
  };
  const groups = new Map<string, Revision[]>();
  for (const r of revisions) {
    const group = groups.get(r.entityId);
    if (group) group.push(r);
    else groups.set(r.entityId, [r]);
  }
  for (const [entityId, versions] of groups) {
    const heads = revisionHeads(versions, entityId);
    const latest = heads.at(-1);
    if (!latest) continue;
    if (heads.length > 1) result.conflicts.push({ entityId, kind: latest.kind, versions: heads });
    (result[BUCKETS[latest.kind]] as unknown[]).push(latest.value);
  }
  const activity = new Map(result.ideas.map((idea) => [idea.id, idea.updatedAt]));
  for (const t of result.thoughts) {
    if (!t.deleted) activity.set(t.ideaId, Math.max(activity.get(t.ideaId) ?? 0, t.updatedAt));
  }
  result.ideas.sort(
    (a, b) =>
      Number(b.pinned) - Number(a.pinned) || (activity.get(b.id) ?? 0) - (activity.get(a.id) ?? 0),
  );
  result.thoughts.sort((a, b) => a.createdAt - b.createdAt);
  return result;
}
