import { useCallback, useMemo, useState } from "react";
import { useGraphStore } from "../../store";
import { scriptSequence } from "../../data/fountain";
import { matchesDraft, timelineLocations, type DraftFilter } from "./timelineModel";
import type { GraphNode } from "../../types";

export function useSequenceWorkspace() {
  const nodes = useGraphStore((s) => s.nodes);
  const edges = useGraphStore((s) => s.edges);
  const projectId = useGraphStore((s) => s.projectId);
  const selection = useGraphStore((s) => s.selection);
  const state = useGraphStore.getState();

  const [groupName, setGroupName] = useState("");
  const [addingGroup, setAddingGroup] = useState(false);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<DraftFilter>("all");
  const [filter, setFilter] = useState("all");
  const [collapsed, setCollapsed] = useState<string[]>([]);

  const project = projectId ? nodes[projectId] : undefined;

  const sequence = useMemo(
    () => (project ? scriptSequence(project, nodes, edges) : []),
    [project, nodes, edges],
  );

  const groups = useMemo(
    () =>
      project
        ? [
            project,
            ...(project.order ?? [])
              .map((id) => nodes[id])
              .filter((n): n is GraphNode => n?.type === "episode"),
          ]
        : [],
    [project, nodes],
  );

  const groupFor = useCallback(
    (container: GraphNode | null) =>
      container?.type === "episode" ? container.id : (project?.id ?? ""),
    [project?.id],
  );

  const visibleGroups = useMemo(
    () =>
      groups.filter(
        (g) =>
          g.id !== project?.id ||
          groups.length === 1 ||
          sequence.some((item) => groupFor(item.container) === project?.id),
      ),
    [groups, project?.id, sequence, groupFor],
  );

  const locations = useMemo(() => timelineLocations(nodes, edges), [nodes, edges]);
  const sceneNumbers = useMemo(
    () => new Map(sequence.map(({ scene }, index) => [scene.id, index + 1])),
    [sequence],
  );
  const sequenceCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of sequence) {
      const id = groupFor(item.container);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return counts;
  }, [sequence, groupFor]);

  const drafted = useMemo(() => {
    let count = 0;
    for (const item of sequence) {
      if (item.scene.fountain?.trim()) count++;
    }
    return count;
  }, [sequence]);

  const moveGroup = (id: string, direction: number) => {
    if (!project) return;
    const ordered = groups.slice(1);
    const index = ordered.findIndex((g) => g.id === id);
    if (index < 0) return;
    const other = ordered[index + direction];
    if (!other) return;
    const order = [...(project.order ?? [])];
    const a = order.indexOf(id);
    const b = order.indexOf(other.id);
    [order[a], order[b]] = [order[b]!, order[a]!];
    state.setOrder(project.id, order);
  };

  const selectionSet = useMemo(() => new Set(selection), [selection]);
  const chosen = useMemo(
    () => sequence.find((item) => selectionSet.has(item.scene.id)),
    [sequence, selectionSet],
  );
  const selected = chosen?.scene;
  const selectedGroup = chosen ? groupFor(chosen.container) : (project?.id ?? "");

  const siblings = useMemo(
    () => sequence.filter((item) => groupFor(item.container) === selectedGroup),
    [sequence, groupFor, selectedGroup],
  );

  const selectedIndex = selected ? siblings.findIndex((item) => item.scene.id === selected.id) : -1;
  const lowerQuery = useMemo(() => query.trim().toLowerCase(), [query]);

  const activeGroup = visibleGroups.some((group) => group.id === filter) ? filter : "all";
  const matching = useMemo(() => {
    return sequence.filter((item) => {
      if (!matchesDraft(item.scene, status)) return false;
      if (activeGroup !== "all" && groupFor(item.container) !== activeGroup) return false;
      if (!lowerQuery) return true;
      const sc = item.scene;
      return [
        sc.title,
        sc.synopsis,
        sc.turningPoint,
        item.container?.title,
        locations.get(sc.id),
        sc.storyTime?.tod,
        sc.storyTime?.eraLabel,
      ].some((value) => value?.toLowerCase().includes(lowerQuery));
    });
  }, [sequence, activeGroup, groupFor, lowerQuery, status, locations]);

  const resetFilters = () => {
    setQuery("");
    setFilter("all");
    setStatus("all");
  };

  const add = (groupId: string) => {
    resetFilters();
    setCollapsed((v) => v.filter((id) => id !== groupId));
    return state.addScene(groupId);
  };

  const createGroup = () => {
    if (!groupName.trim()) return;
    state.addNodeOfType("episode", groupName.trim());
    setGroupName("");
    setAddingGroup(false);
    resetFilters();
  };

  return {
    locations,
    sceneNumbers,
    sequenceCounts,
    project,
    projectId,
    sequence,
    groups,
    groupFor,
    visibleGroups,
    drafted,
    selected,
    selectedGroup,
    siblings,
    selectedIndex,
    matching,
    status,
    setStatus,
    resetFilters,
    lowerQuery,
    query,
    setQuery,
    filter: activeGroup,
    setFilter,
    collapsed,
    setCollapsed,
    addingGroup,
    setAddingGroup,
    groupName,
    setGroupName,
    moveGroup,
    add,
    createGroup,
  };
}
