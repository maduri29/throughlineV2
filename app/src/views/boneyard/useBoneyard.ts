import { useCallback, useEffect, useRef, useState } from "react";
import { useGraphStore } from "../../store";
import { uuidv7 } from "../../data/uuid";
import { materialize } from "../../data/boneyard/model";
import {
  CHANGE_EVENT,
  evolveIdeas,
  exportBoneyard,
  importBoneyard,
  loadBoneyard,
  revisionHeads,
  saveEntity,
} from "../../data/boneyard/repository";
import type {
  BoneyardSnapshot,
  Collection,
  EntityMap,
  EvolutionInput,
  Idea,
  Kind,
  Revision,
} from "../../data/boneyard/types";

const EMPTY: BoneyardSnapshot = {
  ideas: [],
  thoughts: [],
  collections: [],
  memberships: [],
  connections: [],
  evolutions: [],
  conflicts: [],
  revisions: [],
};

const requireById = <T extends { id: string }>(list: T[], id: string, name: string): T => {
  const item = list.find((x) => x.id === id);
  if (!item) throw new Error(`${name} not found.`);
  return item;
};

export function useBoneyard() {
  const [snapshot, setSnapshot] = useState(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const graphSeeds = useGraphStore((s) => s.seeds);

  useEffect(() => {
    let active = true;
    let gen = 0;
    const handle = () => {
      if (busy.current) return;
      const cur = ++gen;
      void loadBoneyard()
        .then((next) => active && cur === gen && setSnapshot(next))
        .catch((cause) => active && setError(String(cause)))
        .finally(() => active && setLoading(false));
    };
    const events = [CHANGE_EVENT, "focus"] as const;
    handle();
    for (const ev of events) window.addEventListener(ev, handle);
    return () => {
      active = false;
      for (const ev of events) window.removeEventListener(ev, handle);
    };
  }, [graphSeeds]);

  const isSnapshot = (v: unknown): v is BoneyardSnapshot =>
    typeof v === "object" && v !== null && "revisions" in v && "ideas" in v;

  const run = useCallback(
    async (action: () => Promise<unknown>, onActionError?: (message: string) => void) => {
      if (busy.current) return false;
      busy.current = true;
      setPending(true);
      setError(null);
      try {
        let result: unknown;
        try {
          result = await action();
        } catch (cause) {
          (onActionError ?? setError)(cause instanceof Error ? cause.message : String(cause));
          return false;
        }
        if (isSnapshot(result)) {
          setSnapshot(result);
        } else {
          try {
            setSnapshot(await loadBoneyard());
          } catch {
            setError(
              "Saved on this device, but the list could not refresh. Reopen Boneyard to reload it.",
            );
          }
        }
        return true;
      } finally {
        busy.current = false;
        setPending(false);
      }
    },
    [],
  );

  const parents = (id: string) => revisionHeads(snapshot.revisions, id).map((r) => r.id);
  const idea = (id: string) => requireById(snapshot.ideas, id, "Idea");
  const save = async <K extends Kind>(kind: K, value: EntityMap[K], basis?: string[]) => {
    const prev = snapshot;
    const revParents = basis ?? parents(value.id);
    const optimistic = {
      id: `opt:${uuidv7()}`,
      entityId: value.id,
      kind,
      parents: revParents,
      at: Date.now(),
      value,
    } as Revision;
    setSnapshot(materialize([...prev.revisions, optimistic]));
    try {
      return await saveEntity(kind, value, revParents);
    } catch (cause) {
      setSnapshot(prev);
      throw cause;
    }
  };

  return {
    snapshot,
    loading,
    error,
    pending,
    run,
    currentParents: async (id: string) =>
      revisionHeads((await loadBoneyard()).revisions, id).map((r) => r.id),
    capture: async (body: string) => {
      if (!body.trim()) throw new Error("Write a thought first.");
      const id = uuidv7();
      const now = Date.now();
      await save(
        "idea",
        {
          id,
          title: "",
          body,
          original: body,
          tags: [],
          pinned: false,
          disposition: "active",
          createdAt: now,
          updatedAt: now,
        },
        [],
      );
      return id;
    },
    editIdea: async (id: string, patch: Partial<Idea>, basis?: string[]) => {
      const cur = idea(id);
      await save(
        "idea",
        {
          ...cur,
          ...patch,
          id,
          original: cur.original,
          createdAt: cur.createdAt,
          updatedAt: Date.now(),
        },
        basis,
      );
    },
    addThought: async (ideaId: string, body: string) => {
      idea(ideaId);
      if (!body.trim()) throw new Error("Write a thought first.");
      const now = Date.now();
      await save(
        "thought",
        { id: uuidv7(), ideaId, body, createdAt: now, updatedAt: now, deleted: false },
        [],
      );
    },
    editThought: async (id: string, body: string, deleted = false, basis?: string[]) => {
      const entry = requireById(snapshot.thoughts, id, "Thought");
      await save("thought", { ...entry, body, deleted, updatedAt: Date.now() }, basis);
    },
    createCollection: async (title: string) => {
      if (!title.trim()) throw new Error("Name the collection.");
      await save(
        "collection",
        { id: uuidv7(), title: title.trim(), description: "", deleted: false },
        [],
      );
    },
    editCollection: async (id: string, patch: Partial<Collection>) => {
      const cur = requireById(snapshot.collections, id, "Collection");
      await save("collection", { ...cur, ...patch, id });
    },
    setMembership: async (ideaId: string, collectionId: string, present: boolean) => {
      idea(ideaId);
      await save("membership", {
        id: `member:${collectionId}:${ideaId}`,
        ideaId,
        collectionId,
        deleted: !present,
      });
    },
    connect: async (from: string, to: string, note: string) => {
      idea(from);
      idea(to);
      if (from === to) throw new Error("Choose another idea.");
      const [a, b] = [from, to].sort();
      await save("connection", { id: `link:${a}:${b}`, from: a!, to: b!, note, deleted: false });
    },
    disconnect: async (id: string) => {
      const cur = snapshot.connections.find((c) => c.id === id);
      if (cur) await save("connection", { ...cur, deleted: true });
    },
    evolve: (input: EvolutionInput) => evolveIdeas(input),
    resolve: (v: Revision) => saveEntity(v.kind, v.value, parents(v.entityId)),
    restoreRevision: (v: Revision) =>
      saveEntity(
        v.kind,
        v.kind === "idea" ? { ...v.value, updatedAt: Date.now() } : v.value,
        parents(v.entityId),
      ),
    exportBackup: async () => {
      const url = URL.createObjectURL(
        new Blob([await exportBoneyard()], { type: "application/json" }),
      );
      Object.assign(document.createElement("a"), {
        href: url,
        download: `story-lane-boneyard-${new Date().toISOString().slice(0, 10)}.json`,
      }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    importBackup: async (file: File) => {
      if (file.size > 20_000_000) throw new Error("Backup exceeds 20 MB.");
      await importBoneyard(await file.text());
    },
    revisit: async () => {
      const now = Date.now();
      const pick = snapshot.ideas
        .filter(
          (i) =>
            i.disposition === "active" &&
            (i.snoozedUntil ?? 0) <= now &&
            (!i.lastShownAt || now - i.lastShownAt > 86400000),
        )
        .sort((a, b) => (a.lastShownAt ?? a.updatedAt) - (b.lastShownAt ?? b.updatedAt))[0];
      if (!pick) return null;
      await save("idea", { ...pick, lastShownAt: now });
      return pick.id;
    },
  };
}

export type BoneyardController = ReturnType<typeof useBoneyard>;
