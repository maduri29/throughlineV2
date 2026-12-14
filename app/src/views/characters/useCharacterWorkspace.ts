import { useMemo, useState } from "react";
import { characterDetails } from "../../data/characters";
import { scriptSequence } from "../../data/fountain";
import { useGraphStore } from "../../store";
import type { GraphNode } from "../../types";
import { characterRole, matchesCast, type AppearanceFilter, type RoleFilter } from "./castFilters";
import { processPosterImage } from "./posterImage";

const FIELDS = [
  "title",
  "age",
  "role",
  "synopsis",
  "traits",
  "motivation",
  "conflict",
  "appearance",
  "posterImage",
  "backstory",
  "relationships",
] as const;

export type CharacterField = (typeof FIELDS)[number];
export type CharacterDraft = {
  id: string;
  isNew?: boolean;
  values: Record<CharacterField, string>;
} | null;

const INIT_FILTER = {
  query: "",
  role: { kind: "all" } as RoleFilter,
  appearance: "all" as AppearanceFilter,
};
const toValues = (src?: GraphNode) =>
  Object.fromEntries(FIELDS.map((k) => [k, src?.[k] ?? ""])) as Record<CharacterField, string>;

export function useCharacterWorkspace() {
  const nodes = useGraphStore((s) => s.nodes);
  const edges = useGraphStore((s) => s.edges);
  const projectId = useGraphStore((s) => s.projectId);
  const selection = useGraphStore((s) => s.selection);
  const store = useGraphStore.getState();

  const [chosenId, setChosenId] = useState<string | null>(null);
  const [draft, setDraft] = useState<CharacterDraft>(null);
  const [image, setImage] = useState({ busy: false, error: "" });
  const [filter, setFilter] = useState(INIT_FILTER);

  const characters = useMemo(
    () =>
      Object.values(nodes)
        .filter((n) => n.type === "character")
        .sort((a, b) => a.title.localeCompare(b.title)),
    [nodes],
  );
  const fromGraph = selection.find((id) => nodes[id]?.type === "character");
  const activeId =
    draft?.id ??
    fromGraph ??
    (chosenId && nodes[chosenId]?.type === "character" ? chosenId : null) ??
    characters[0]?.id ??
    null;
  const character: GraphNode | undefined = draft?.isNew
    ? { id: draft.id, type: "character", title: "New character" }
    : activeId
      ? nodes[activeId]
      : undefined;
  const project = projectId ? nodes[projectId] : undefined;
  const details = useMemo(
    () => (project ? characterDetails(project, nodes, edges) : null),
    [project, nodes, edges],
  );
  const context = activeId ? details?.get(activeId) : undefined;
  const orderedScenes = useMemo(
    () =>
      project
        ? scriptSequence(project, nodes, edges).map(({ scene, container }, i) => ({
            id: scene.id,
            title: scene.title,
            sequence: container?.type === "episode" ? container.title : "",
            number: i + 1,
          }))
        : [],
    [project, nodes, edges],
  );
  const availableScenes = useMemo(() => {
    const linked = new Set(context?.sceneIds);
    return orderedScenes.filter((s) => !linked.has(s.id));
  }, [orderedScenes, context]);

  const roleOptions = useMemo(() => {
    const roleMap = new Map<string, string>();
    for (const c of characters) {
      const k = characterRole(c);
      if (k && !roleMap.has(k)) roleMap.set(k, c.role!.trim());
    }
    return [...roleMap].sort((a, b) => a[1].localeCompare(b[1]));
  }, [characters]);

  const visibleCharacters = useMemo(
    () =>
      characters.filter((c) =>
        matchesCast(c, filter.query, filter.role, filter.appearance, details?.get(c.id)),
      ),
    [characters, filter.query, filter.role, filter.appearance, details],
  );
  const castWithScenes = useMemo(
    () => characters.filter((c) => details?.get(c.id)?.sceneIds.length).length,
    [characters, details],
  );

  const setDraftClean = (next: CharacterDraft) => {
    setImage((s) => (s.error ? { ...s, error: "" } : s));
    setDraft(next);
  };

  const save = () => {
    if (image.busy || !draft || !draft.values.title.trim()) return;
    const values = { ...draft.values, title: draft.values.title.trim() };
    const id = draft.isNew ? store.addNodeOfType("character", values.title) : draft.id;
    const src = useGraphStore.getState().nodes[id];
    if (!id || !src) return;
    const patch = Object.fromEntries(
      FIELDS.filter((k) => (src[k] ?? "") !== values[k]).map((k) => [k, values[k]]),
    );
    if (Object.keys(patch).length) store.patchNode(id, patch);
    if (draft.isNew) {
      setFilter(INIT_FILTER);
      setChosenId(id);
      store.select([id]);
    }
    setDraft(null);
  };

  const uploadPoster = async (file?: File) => {
    if (!file || !draft) return;
    const draftId = draft.id;
    setImage({ busy: true, error: "" });
    try {
      const posterImage = await processPosterImage(file);
      setDraft((c) => (c?.id === draftId ? { ...c, values: { ...c.values, posterImage } } : c));
      setImage({ busy: false, error: "" });
    } catch (err) {
      setImage({
        busy: false,
        error: err instanceof Error ? err.message : "This image could not be opened.",
      });
    }
  };

  return {
    nodes,
    projectId,
    fromGraph,
    characters,
    castWithScenes,
    filter,
    roleOptions,
    availableScenes,
    visibleCharacters,
    activeId,
    character,
    context,
    details,
    draft,
    image,
    save,
    uploadPoster,
    clearFilters: () => setFilter(INIT_FILTER),
    patchFilter: (p: Partial<typeof INIT_FILTER>) => setFilter((f) => ({ ...f, ...p })),
    linkScene: (sceneId: string) =>
      Boolean(
        character &&
        !draft &&
        availableScenes.some((s) => s.id === sceneId) &&
        store.connect(character.id, sceneId, "appears_in"),
      ),
    edit: (id = character?.id) => {
      const src = id ? useGraphStore.getState().nodes[id] : undefined;
      if (id && src) setDraftClean({ id, values: toValues(src) });
    },
    cancel: () => setDraftClean(null),
    choose: (id: string) => {
      if (!draft) {
        setChosenId(id);
        store.select([id]);
      }
    },
    create: () =>
      !draft && setDraftClean({ id: "cast:new-profile", isNew: true, values: toValues() }),
    changeField: (k: CharacterField, v: string) =>
      setDraft((c) => (c ? { ...c, values: { ...c.values, [k]: v } } : c)),
    remove: (id = character?.id) => {
      if (!id) return;
      setDraft(null);
      setChosenId(characters.find((c) => c.id !== id)?.id ?? null);
      store.deleteNodes([id]);
    },
  };
}

export type CharacterWorkspace = ReturnType<typeof useCharacterWorkspace>;
