import { useMemo, useState } from "react";
import { characterDetails } from "../../data/characters";
import { scriptSequence } from "../../data/fountain";
import type { GraphNode } from "../../types";
import { characterRole, matchesCast, type AppearanceFilter, type RoleFilter } from "./castFilters";
import { useGraphStore } from "../../store";
import { processPosterImage } from "./posterImage";
import type { CharacterDraft, CharacterField } from "./CharacterDossier";

const FIELDS: CharacterField[] = [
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
];

export function useCharacterWorkspace() {
  const nodes = useGraphStore((s) => s.nodes);
  const edges = useGraphStore((s) => s.edges);
  const projectId = useGraphStore((s) => s.projectId);
  const selection = useGraphStore((s) => s.selection);
  const select = useGraphStore((s) => s.select);
  const addNodeOfType = useGraphStore((s) => s.addNodeOfType);
  const connect = useGraphStore((s) => s.connect);
  const patchNode = useGraphStore((s) => s.patchNode);

  const [chosenId, setChosenId] = useState<string | null>(null);
  const [draft, setDraft] = useState<CharacterDraft>(null);
  const [imageError, setImageError] = useState("");
  const [imageBusy, setImageBusy] = useState(false);
  const [castQuery, setCastQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>({ kind: "all" });
  const [appearanceFilter, setAppearanceFilter] = useState<AppearanceFilter>("all");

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

  const sceneOptions = useMemo(
    () =>
      project
        ? scriptSequence(project, nodes, edges).map(({ scene, container }, index) => ({
            id: scene.id,
            title: scene.title,
            sequence: container?.type === "episode" ? container.title : "",
            number: index + 1,
          }))
        : [],
    [project, nodes, edges],
  );
  const availableScenes = useMemo(() => {
    const linked = new Set(context?.sceneIds);
    return sceneOptions.filter((scene) => !linked.has(scene.id));
  }, [context, sceneOptions]);

  const roleOptions = useMemo(() => {
    const roles = new Map<string, string>();
    for (const item of characters) {
      const value = characterRole(item);
      if (value && !roles.has(value)) roles.set(value, item.role!.trim());
    }
    return [...roles].sort((a, b) => a[1].localeCompare(b[1]));
  }, [characters]);

  const [visibleCharacters, castWithScenes] = useMemo(() => {
    const visible: GraphNode[] = [];
    let linkedCount = 0;
    for (const item of characters) {
      const detail = details?.get(item.id);
      if (detail?.sceneIds.length) linkedCount++;
      if (matchesCast(item, castQuery, roleFilter, appearanceFilter, detail)) visible.push(item);
    }
    return [visible, linkedCount] as const;
  }, [characters, castQuery, roleFilter, appearanceFilter, details]);

  function clearFilters() {
    setCastQuery("");
    setRoleFilter({ kind: "all" });
    setAppearanceFilter("all");
  }

  function linkScene(sceneId: string) {
    if (!character || draft || !availableScenes.some((scene) => scene.id === sceneId)) return false;
    return connect(character.id, sceneId, "appears_in");
  }

  function edit(id = character?.id) {
    setImageError("");
    const source = id ? useGraphStore.getState().nodes[id] : undefined;
    if (!id || !source) return;
    const values = Object.fromEntries(FIELDS.map((key) => [key, source[key] ?? ""])) as Record<
      CharacterField,
      string
    >;
    setDraft({ id, values });
  }

  function save() {
    if (imageBusy || !draft || !draft.values.title.trim()) return;
    const values = { ...draft.values, title: draft.values.title.trim() };
    const id = draft.isNew ? addNodeOfType("character", values.title) : draft.id;
    const source = useGraphStore.getState().nodes[id];
    if (!id || !source) return;
    const patch = Object.fromEntries(
      FIELDS.filter((key) => (source[key] ?? "") !== values[key]).map((key) => [key, values[key]]),
    );
    if (Object.keys(patch).length) patchNode(id, patch);
    if (draft.isNew) {
      clearFilters();
      setChosenId(id);
      select([id]);
    }
    setDraft(null);
  }

  function cancel() {
    setImageError("");
    setDraft(null);
  }

  function choose(id: string) {
    if (draft) return;
    setChosenId(id);
    select([id]);
  }

  function create() {
    if (draft) return;
    setImageError("");
    const values = Object.fromEntries(FIELDS.map((key) => [key, ""])) as Record<
      CharacterField,
      string
    >;
    setDraft({ id: "cast:new-profile", isNew: true, values });
  }

  function changeField(key: CharacterField, next: string) {
    setDraft((current) =>
      current ? { ...current, values: { ...current.values, [key]: next } } : current,
    );
  }

  async function uploadPoster(file?: File) {
    if (!file || !draft) return;
    const draftId = draft.id;
    setImageError("");
    setImageBusy(true);
    try {
      const dataUrl = await processPosterImage(file);
      setDraft((current) =>
        current?.id === draftId
          ? { ...current, values: { ...current.values, posterImage: dataUrl } }
          : current,
      );
    } catch (err) {
      setImageError(err instanceof Error ? err.message : "This image could not be opened.");
    } finally {
      setImageBusy(false);
    }
  }

  function remove(id = character?.id) {
    if (!id) return;
    setDraft(null);
    const remaining = characters.filter((c) => c.id !== id);
    setChosenId(remaining[0]?.id ?? null);
    useGraphStore.getState().deleteNodes([id]);
  }

  return {
    nodes,
    projectId,
    fromGraph,
    characters,
    castWithScenes,
    roleFilter,
    setRoleFilter,
    roleOptions,
    appearanceFilter,
    setAppearanceFilter,
    clearFilters,
    availableScenes,
    linkScene,
    visibleCharacters,
    activeId,
    character,
    context,
    details,
    draft,
    cancel,
    imageBusy,
    imageError,
    castQuery,
    setCastQuery,
    edit,
    save,
    remove,
    choose,
    create,
    changeField,
    uploadPoster,
    select,
  };
}
