import { useEffect, useMemo, useState } from "react";
import { Effect } from "effect";
import {
  checkAttachmentsPresenceEffect,
  describeSize,
  MAX_FILE_BYTES,
  putFile,
} from "../../data/files";
import { dbGetAll } from "../../data/idb";
import { scopedScenesByProjectEffect } from "../../data/library";
import { useGraphStore } from "../../store";
import type { Attachment, GraphEdge, GraphNode } from "../../types";

export type ResearchTypeFilter = "all" | "beats" | "notes" | "links" | "files";

const TYPE_MATCH: Record<ResearchTypeFilter, (r: GraphNode) => unknown> = {
  all: () => true,
  beats: (r) => r.beats,
  notes: (r) => !r.beats && !r.url,
  links: (r) => r.url,
  files: (r) => r.attachments?.length,
};

export const newRefId = (): string =>
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export function sourceUrl(note: string): string | null {
  if (!/^https?:\/\/\S+$/i.test(note)) return null;
  try {
    return new URL(note).href;
  } catch {
    return null;
  }
}

export function useResearchWorkspace() {
  const references = useGraphStore((s) => s.references);
  const projects = useGraphStore((s) => s.projects);
  const openProjectId = useGraphStore((s) => s.projectId);
  const [chosenScope, setScope] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<ResearchTypeFilter>("all");
  const [problem, setProblem] = useState<string | null>(null);
  const [present, setPresent] = useState<Record<string, boolean>>({});
  const [scenesByProject, setScenesByProject] = useState<Record<string, GraphNode[]>>({});

  const scope = chosenScope ?? openProjectId ?? "shared";
  const targetScope = scope === "all" || scope === "shared" ? null : scope;
  const scopeTitle =
    (targetScope ? projects.find((p) => p.id === targetScope)?.title : undefined) ?? "Shared";

  useEffect(() => {
    let live = true;
    void Promise.all([dbGetAll<GraphNode>("nodes"), dbGetAll<GraphEdge>("edges")])
      .then(([n, e]) => Effect.runPromise(scopedScenesByProjectEffect(projects, n, e)))
      .then((next) => live && setScenesByProject(next));
    return () => {
      live = false;
    };
  }, [projects]);

  useEffect(() => {
    let live = true;
    const ids = references.flatMap((r) => r.attachments?.map((a) => a.id) ?? []);
    if (!ids.length) {
      // oxlint-disable-next-line react/set-state-in-effect
      setPresent({});
      return;
    }
    void Effect.runPromise(checkAttachmentsPresenceEffect(ids)).then(
      (next) => live && setPresent(next),
    );
    return () => {
      live = false;
    };
  }, [references]);

  const inScope = useMemo(
    () =>
      references.filter((r) =>
        scope === "all" ? true : scope === "shared" ? !r.parentId : r.parentId === scope,
      ),
    [references, scope],
  );
  const counts = useMemo(
    () =>
      Object.fromEntries(
        (Object.keys(TYPE_MATCH) as ResearchTypeFilter[]).map((k) => [
          k,
          inScope.filter(TYPE_MATCH[k]).length,
        ]),
      ) as Record<ResearchTypeFilter, number>,
    [inScope],
  );
  const shown = useMemo(() => {
    const term = query.trim().toLowerCase();
    return inScope.filter(
      (r) =>
        TYPE_MATCH[typeFilter](r) &&
        (!term ||
          [r.title, r.synopsis, r.url, ...(r.beats?.flatMap((b) => [b.name, b.note]) ?? [])].some(
            (v) => v?.toLowerCase().includes(term),
          )),
    );
  }, [inScope, typeFilter, query]);

  const createRef = (
    title: string,
    extra: Partial<Pick<GraphNode, "synopsis" | "url" | "beats">>,
    onDone?: () => void,
  ) => {
    setProblem(null);
    useGraphStore
      .getState()
      .addReference(title, targetScope, extra)
      .then((id) => {
        onDone?.();
        setOpenId(id);
      })
      .catch((err: unknown) => setProblem(String(err)));
  };

  const attach = async (ref: GraphNode, file: File) => {
    if (file.size > MAX_FILE_BYTES) {
      setProblem(
        `${file.name} is ${describeSize(file.size)}; the limit is ${describeSize(MAX_FILE_BYTES)}.`,
      );
      return;
    }
    setProblem(null);
    const meta: Attachment = { id: newRefId(), name: file.name, mime: file.type, size: file.size };
    await putFile(meta.id, file);
    await useGraphStore
      .getState()
      .patchReference(ref.id, { attachments: [...(ref.attachments ?? []), meta] });
    setPresent((p) => ({ ...p, [meta.id]: true }));
  };

  const deleteReference = async (id: string) => {
    setProblem(null);
    try {
      await useGraphStore.getState().deleteReference(id);
    } catch {
      setProblem("Could not delete this research item. Try again.");
    }
  };

  return {
    references,
    projects,
    scope,
    setScope,
    scopeTitle,
    isScoped: targetScope !== null,
    openId,
    setOpenId,
    query,
    setQuery,
    typeFilter,
    setTypeFilter,
    problem,
    setProblem,
    present,
    scenesByProject,
    inScope,
    counts,
    shown,
    createRef,
    attach,
    deleteReference,
  };
}

export type ResearchWorkspace = ReturnType<typeof useResearchWorkspace>;
