import { useMemo, useState } from "react";
import { scriptSequence, type SequenceItem } from "../../data/fountain";
import { useGraphStore } from "../../store";
import type { GraphNode } from "../../types";
import { matchesDraft, timelineLocations, type DraftFilter } from "./timelineModel";

const INIT_FILTER = { query: "", status: "all" as DraftFilter, group: "all" };

export function useSequenceWorkspace() {
  const nodes = useGraphStore((s) => s.nodes);
  const edges = useGraphStore((s) => s.edges);
  const projectId = useGraphStore((s) => s.projectId);
  const selection = useGraphStore((s) => s.selection);
  const store = useGraphStore.getState();

  const [filters, setFilters] = useState(INIT_FILTER);
  const [collapsed, setCollapsed] = useState<string[]>([]);

  const project = projectId ? nodes[projectId] : undefined;
  const groupFor = (c: GraphNode | null) => (c?.type === "episode" ? c.id : (project?.id ?? ""));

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
  const visibleGroups = groups.filter(
    (g) =>
      g.id !== project?.id ||
      groups.length === 1 ||
      sequence.some((item) => groupFor(item.container) === project?.id),
  );
  const locations = useMemo(() => timelineLocations(nodes, edges), [nodes, edges]);

  const sceneNumbers = new Map<string, number>();
  const sequenceCounts = new Map<string, number>();
  let drafted = 0;
  sequence.forEach((item, i) => {
    sceneNumbers.set(item.scene.id, i + 1);
    const id = groupFor(item.container);
    sequenceCounts.set(id, (sequenceCounts.get(id) ?? 0) + 1);
    if (item.scene.fountain?.trim()) drafted++;
  });

  const chosen = sequence.find((item) => selection.includes(item.scene.id));
  const selected = chosen?.scene;
  const selectedGroup = chosen ? groupFor(chosen.container) : (project?.id ?? "");
  const siblings = sequence.filter((item) => groupFor(item.container) === selectedGroup);
  const selectedIndex = selected ? siblings.findIndex((item) => item.scene.id === selected.id) : -1;

  const lowerQuery = filters.query.trim().toLowerCase();
  const activeGroup = visibleGroups.some((g) => g.id === filters.group) ? filters.group : "all";
  const matching: SequenceItem[] = [];
  const grouped = new Map<string, SequenceItem[]>();
  for (const item of sequence) {
    const sc = item.scene;
    const gid = groupFor(item.container);
    if (!matchesDraft(sc, filters.status)) continue;
    if (activeGroup !== "all" && gid !== activeGroup) continue;
    if (
      lowerQuery &&
      ![
        sc.title,
        sc.synopsis,
        sc.turningPoint,
        item.container?.title,
        locations.get(sc.id),
        sc.storyTime?.tod,
        sc.storyTime?.eraLabel,
      ].some((v) => v?.toLowerCase().includes(lowerQuery))
    )
      continue;
    matching.push(item);
    const list = grouped.get(gid);
    if (list) list.push(item);
    else grouped.set(gid, [item]);
  }

  const moveGroup = (id: string, dir: number) => {
    if (!project) return;
    const ordered = groups.slice(1);
    const i = ordered.findIndex((g) => g.id === id);
    const other = i >= 0 ? ordered[i + dir] : undefined;
    if (!other) return;
    const order = [...(project.order ?? [])];
    const [a, b] = [order.indexOf(id), order.indexOf(other.id)];
    [order[a], order[b]] = [order[b]!, order[a]!];
    store.setOrder(project.id, order);
  };

  const resetFilters = () => setFilters(INIT_FILTER);
  const add = (groupId: string) => {
    resetFilters();
    setCollapsed((v) => v.filter((id) => id !== groupId));
    return store.addScene(groupId);
  };

  return {
    project,
    sequence,
    groups,
    visibleGroups,
    locations,
    sceneNumbers,
    sequenceCounts,
    drafted,
    selected,
    selectedGroup,
    siblings,
    selectedIndex,
    matching,
    grouped,
    lowerQuery,
    filters: { ...filters, group: activeGroup },
    patchFilter: (p: Partial<typeof INIT_FILTER>) => setFilters((f) => ({ ...f, ...p })),
    resetFilters,
    collapsed,
    setCollapsed,
    moveGroup,
    add,
  };
}

export type SequenceWorkspace = ReturnType<typeof useSequenceWorkspace>;
