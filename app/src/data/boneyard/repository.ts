import { dbGetAll, dbTransaction, type StoreName } from "../idb";
import { uuidv7 } from "../uuid";
import { useGraphStore } from "../../store";
import type { GraphEdge, GraphNode } from "../../types";
import { materialize, revisionHeads } from "./model";
import { parseRevisions, validateHistory } from "./validation";
import type { BoneyardSnapshot, EntityMap, EvolutionInput, Idea, Kind, Revision } from "./types";

export const CHANGE_EVENT = "throughline:boneyard-changed";
const notify = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGE_EVENT));
};

export const ideaLabel = (idea: Idea): string =>
  idea.title.trim() ||
  idea.body
    .split(/\r?\n/)
    .find((l) => l.trim())
    ?.trim()
    .slice(0, 100) ||
  "Untitled idea";

function seedNode(idea: Idea): GraphNode {
  const legacy = idea.body.startsWith(`${idea.title}\n\n`)
    ? idea.body.slice(idea.title.length + 2)
    : undefined;
  const synopsis = idea.updatedAt === 0 ? legacy || undefined : idea.body;
  return {
    id: idea.id,
    type: "seed",
    title: ideaLabel(idea),
    ...(synopsis !== undefined ? { synopsis } : {}),
  };
}

const makeRev = <K extends Kind>(
  kind: K,
  value: EntityMap[K],
  parents: string[] = [],
  id = uuidv7(),
  at = Date.now(),
): Revision => ({ id, entityId: value.id, kind, parents, at, value }) as Revision;

const onReq = <T>(req: IDBRequest<T>, tx: IDBTransaction, fn: (result: T) => void) => {
  req.onsuccess = () => {
    try {
      fn(req.result);
    } catch {
      tx.abort();
    }
  };
};

const withBoneyard = (
  stores: StoreName[],
  fn: (tx: IDBTransaction, existing: Revision[]) => void,
) =>
  dbTransaction(stores, (tx) =>
    onReq(tx.objectStore("boneyard").getAll(), tx, (res) => fn(tx, parseRevisions(res))),
  );

/** An append-only revision store preserves concurrent branches instead of replacing text. */
export async function mergeRevisions(input: Revision[]): Promise<BoneyardSnapshot> {
  const incoming = parseRevisions(input);
  let snapshot: BoneyardSnapshot | undefined;
  await withBoneyard(["boneyard", "nodes"], (tx, existing) => {
    const all = new Map(existing.map((r) => [r.id, r]));
    for (const r of incoming) {
      const prior = all.get(r.id);
      if (prior && JSON.stringify(prior) !== JSON.stringify(r))
        throw new Error("A revision ID was reused with different content.");
      all.set(r.id, r);
    }
    const combined = [...all.values()];
    validateHistory(combined);
    const store = tx.objectStore("boneyard");
    const existingIds = new Set(existing.map((r) => r.id));
    for (const r of incoming) if (!existingIds.has(r.id)) store.add(r);
    snapshot = materialize(combined);
    for (const idea of snapshot.ideas) tx.objectStore("nodes").put(seedNode(idea));
  });
  const result = snapshot ?? materialize([]);
  useGraphStore.setState({
    seeds: result.ideas.filter((i) => i.disposition !== "trash").map(seedNode),
  });
  notify();
  return result;
}

async function sha256Hex(value: unknown): Promise<string> {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(value)),
  );
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function loadBoneyard() {
  const [records, nodes, edges] = await Promise.all([
    dbGetAll<Revision>("boneyard"),
    dbGetAll<GraphNode>("nodes"),
    dbGetAll<GraphEdge>("edges"),
  ]);
  const knownOf = (kind: Kind) =>
    new Set(records.filter((r) => r.kind === kind).map((r) => r.entityId));
  const knownIdeas = knownOf("idea");
  const knownEvolutions = knownOf("evolution");
  const projects = new Map(nodes.filter((n) => n.type === "project").map((n) => [n.id, n]));
  const migration: Revision[] = [];

  for (const seed of nodes) {
    if (seed.type !== "seed" || seed.parentId || knownIdeas.has(seed.id)) continue;
    const body = seed.synopsis ? `${seed.title}\n\n${seed.synopsis}` : seed.title;
    const value: Idea = {
      id: seed.id,
      title: seed.title,
      body,
      original: body,
      tags: seed.sparkType ? [seed.sparkType] : [],
      pinned: false,
      disposition: "active",
      createdAt: null,
      updatedAt: 0,
    };
    migration.push(makeRev("idea", value, [], `legacy:${seed.id}:${await sha256Hex(value)}`, 0));
  }

  for (const edge of edges) {
    if (edge.type !== "grew_into") continue;
    const entityId = `legacy-evolution:${edge.id}`;
    const project = projects.get(edge.to);
    if (
      !project ||
      knownEvolutions.has(entityId) ||
      records.some(
        (r) =>
          r.kind === "evolution" &&
          r.value.destinationId === project.id &&
          r.value.sourceIds.includes(edge.from),
      )
    )
      continue;
    migration.push(
      makeRev(
        "evolution",
        {
          id: entityId,
          sourceIds: [edge.from],
          destinationId: project.id,
          destinationTitle: project.title,
          summary: "",
          createdAt: 0,
        },
        [],
        entityId,
        0,
      ),
    );
  }

  if (migration.length) await mergeRevisions(migration);
  return materialize(migration.length ? await dbGetAll<Revision>("boneyard") : records);
}

export const saveEntity = <K extends Kind>(kind: K, value: EntityMap[K], parents: string[]) =>
  mergeRevisions([makeRev(kind, value, parents)]);

export async function evolveIdeas(input: EvolutionInput): Promise<string> {
  let destinationId = "";
  await withBoneyard(["boneyard", "nodes", "edges"], (tx, existing) => {
    const snapshot = materialize(existing);
    const prior = snapshot.evolutions.find((e) => e.id === input.operationId);
    if (prior) {
      destinationId = prior.destinationId;
      return;
    }
    const sourceIds = [...new Set(input.sourceIds)];
    const active = new Map(
      snapshot.ideas.filter((i) => i.disposition !== "trash").map((i) => [i.id, i]),
    );
    if (!sourceIds.length || sourceIds.some((id) => !active.has(id)))
      throw new Error("Choose available source ideas.");
    const title = input.title.trim();
    if (!title) throw new Error("Give the destination a title.");
    destinationId = input.destinationId ?? uuidv7();

    const write = () => {
      const referenceId = input.destinationId ? uuidv7() : undefined;
      tx.objectStore("nodes").put({
        id: referenceId ?? destinationId,
        type: referenceId ? "reference" : "project",
        ...(referenceId ? { parentId: destinationId } : {}),
        title,
        synopsis: input.summary,
        ideaSources: sourceIds.map((id) => ({
          id,
          title: ideaLabel(active.get(id)!),
          body: active.get(id)!.body,
        })),
      } satisfies GraphNode);
      for (const from of sourceIds)
        tx.objectStore("edges").put({
          id: uuidv7(),
          type: "grew_into",
          from,
          to: destinationId,
        } satisfies GraphEdge);
      tx.objectStore("boneyard").add(
        makeRev("evolution", {
          id: input.operationId,
          sourceIds,
          destinationId,
          destinationTitle: title,
          summary: input.summary,
          createdAt: Date.now(),
          ...(referenceId ? { referenceId } : {}),
        }),
      );
    };

    if (input.destinationId)
      onReq(tx.objectStore("nodes").get(input.destinationId), tx, (t) =>
        t?.type === "project" ? write() : tx.abort(),
      );
    else write();
  });

  const nodes = await dbGetAll<GraphNode>("nodes");
  useGraphStore.setState({
    projects: nodes.filter((n) => n.type === "project"),
    references: nodes.filter((n) => n.type === "reference"),
  });
  notify();
  return destinationId;
}

export async function exportBoneyard(): Promise<string> {
  const { revisions } = await loadBoneyard();
  return JSON.stringify(
    { format: "throughline-boneyard", version: 1, exportedAt: Date.now(), revisions },
    null,
    2,
  );
}

export async function importBoneyard(text: string): Promise<void> {
  if (text.length > 20_000_000) throw new Error("This backup is too large (20 MB maximum).");
  const data = JSON.parse(text) as Record<string, unknown> | null;
  if (
    !data ||
    typeof data !== "object" ||
    data.format !== "throughline-boneyard" ||
    data.version !== 1 ||
    !("revisions" in data)
  )
    throw new Error("Choose a Story Lane Boneyard backup. Story backups belong in Stories.");
  await mergeRevisions(parseRevisions(data.revisions));
}

export { revisionHeads };
