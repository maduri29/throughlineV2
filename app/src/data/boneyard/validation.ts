import type { Kind, Revision } from "./types";

const isObj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string" && v.length <= 500_000;
const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 250;
const isIds = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 10000 && v.every(isId);
const isTime = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0;
const isBool = (v: unknown) => typeof v === "boolean";
const DISPOSITIONS = new Set(["active", "aside", "trash"]);

const VALIDATORS: Record<Kind, (v: Record<string, unknown>) => boolean> = {
  idea: (v) =>
    isStr(v.title) &&
    isStr(v.body) &&
    isStr(v.original) &&
    isIds(v.tags) &&
    isBool(v.pinned) &&
    DISPOSITIONS.has(String(v.disposition)) &&
    (v.createdAt === null || isTime(v.createdAt)) &&
    isTime(v.updatedAt) &&
    (v.snoozedUntil === undefined || isTime(v.snoozedUntil)) &&
    (v.lastShownAt === undefined || isTime(v.lastShownAt)),
  thought: (v) =>
    isId(v.ideaId) &&
    isStr(v.body) &&
    isTime(v.createdAt) &&
    isTime(v.updatedAt) &&
    isBool(v.deleted),
  collection: (v) => isStr(v.title) && isStr(v.description) && isBool(v.deleted),
  membership: (v) => isId(v.ideaId) && isId(v.collectionId) && isBool(v.deleted),
  connection: (v) =>
    isId(v.from) && isId(v.to) && v.from !== v.to && isStr(v.note) && isBool(v.deleted),
  evolution: (v) =>
    isIds(v.sourceIds) &&
    v.sourceIds.length > 0 &&
    isId(v.destinationId) &&
    isStr(v.destinationTitle) &&
    isStr(v.summary) &&
    isTime(v.createdAt) &&
    (v.referenceId === undefined || isId(v.referenceId)),
};

/** Validate at both the backup and network boundaries, before any write. */
export function parseRevisions(input: unknown): Revision[] {
  if (!Array.isArray(input) || input.length > 100_000) throw new Error("Invalid Boneyard records.");
  const seen = new Map<string, string>();
  for (const r of input) {
    const check =
      isObj(r) && typeof r.kind === "string" && Object.hasOwn(VALIDATORS, r.kind)
        ? VALIDATORS[r.kind as Kind]
        : undefined;
    if (
      !isObj(r) ||
      !isId(r.id) ||
      !isId(r.entityId) ||
      !check ||
      !isIds(r.parents) ||
      !isTime(r.at) ||
      !isObj(r.value) ||
      r.value.id !== r.entityId
    ) {
      throw new Error("Invalid idea revision.");
    }
    if (r.parents.includes(r.id)) throw new Error("A revision cannot be its own parent.");
    if (!check(r.value)) throw new Error(`Invalid ${String(r.kind)} content.`);
    const encoded = JSON.stringify(r);
    if (seen.has(r.id) && seen.get(r.id) !== encoded)
      throw new Error("Conflicting immutable revision IDs.");
    seen.set(r.id, encoded);
  }
  return input as Revision[];
}

export function validateHistory(records: Revision[]): void {
  const byId = new Map(records.map((r) => [r.id, r]));
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const entityKinds = new Map<string, Kind>();

  const visit = (r: Revision): void => {
    if (visited.has(r.id)) return;
    if (visiting.has(r.id)) throw new Error("Invalid cyclic revision history.");
    visiting.add(r.id);
    for (const parentId of r.parents) {
      const parent = byId.get(parentId);
      if (!parent || parent.entityId !== r.entityId || parent.kind !== r.kind) {
        throw new Error("Incomplete or invalid revision history.");
      }
      visit(parent);
    }
    visiting.delete(r.id);
    visited.add(r.id);
  };

  for (const r of records) {
    const prev = entityKinds.get(r.entityId);
    if (prev && prev !== r.kind) throw new Error("An entity cannot change its record type.");
    entityKinds.set(r.entityId, r.kind);
    visit(r);
  }
}
