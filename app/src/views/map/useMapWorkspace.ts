import { useEffect, useMemo, useRef, useState } from "react";
import {
  useReactFlow,
  type Edge,
  type EdgeChange,
  type NodeChange,
  type OnConnectEnd,
} from "@xyflow/react";
import { availableConnectionTypes } from "../../data/connections";
import { scriptSequence } from "../../data/fountain";
import { metaGet, metaSet } from "../../data/idb";
import { useGraphStore } from "../../store";
import type { EdgeType, GraphNode } from "../../types";
import * as M from "./mapLayout";
import type { Chip, Filters, PendingConnect, ToastItem } from "./mapLayout";

export function useMapWorkspace(includeIndex = true) {
  const nodeMap = useGraphStore((s) => s.nodes);
  const edgeMap = useGraphStore((s) => s.edges);
  const projectId = useGraphStore((s) => s.projectId);
  const selection = useGraphStore((s) => s.selection);
  const store = useGraphStore.getState();
  const screenToFlow = useReactFlow().screenToFlowPosition;

  const [linkScope, setLinkScope] = useState<"all" | "selected">("all");
  const [structure, setStructure] = useState(false);
  const [filters, setFilters] = useState<Filters>(M.ALL_ON);
  const [loadedProject, setLoadedProject] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingConnect | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeq = useRef(1);

  useEffect(() => {
    if (!projectId) return;
    let alive = true;
    void metaGet<string>(`filters.${projectId}`).then((raw) => {
      if (!alive) return;
      try {
        setFilters({ ...M.ALL_ON, ...(JSON.parse(raw ?? "{}") as Partial<Filters>) });
      } catch {
        setFilters(M.ALL_ON);
      }
      setLoadedProject(projectId);
    });
    return () => {
      alive = false;
    };
  }, [projectId]);

  useEffect(() => {
    if (projectId && loadedProject === projectId)
      void metaSet(`filters.${projectId}`, JSON.stringify(filters));
  }, [filters, projectId, loadedProject]);

  const graphNodes = useMemo(() => Object.values(nodeMap), [nodeMap]);
  const baseNodes = useMemo(
    () => M.layout(graphNodes, (id) => nodeMap[id]?.order ?? M.EMPTY_ORDER),
    [graphNodes, nodeMap],
  );

  const view = useMemo(() => {
    const represented = new Set(baseNodes.map((n) => n.id));
    const visibleNodes = graphNodes.filter((n) => {
      const k = M.chipOf(n);
      return represented.has(n.id) && (k === null || filters[k]);
    });
    const visibleIds = new Set(visibleNodes.map((n) => n.id));
    const selSet = new Set(selection);
    const selectedId = selection.find((id) => visibleIds.has(id));
    const naturalEdges = Object.values(edgeMap).filter(
      (e) => visibleIds.has(e.from) && visibleIds.has(e.to) && (structure || e.type !== "contains"),
    );
    const selectedLinks = selectedId
      ? naturalEdges.filter((e) => e.from === selectedId || e.to === selectedId)
      : [];
    const focused = linkScope === "selected" && Boolean(selectedId);
    const neighbors = M.incidentNodes(selectedLinks, selectedId);
    const rfNodes = baseNodes
      .filter((n) => visibleIds.has(n.id))
      .map((n) => ({
        ...n,
        selected: selSet.has(n.id),
        className: focused && !neighbors.has(n.id) ? "tln-map-node--context" : undefined,
      }));
    const rfEdges: Edge[] = (focused ? selectedLinks : naturalEdges).map((e) => ({
      id: e.id,
      source: e.from,
      target: e.to,
      selected: selSet.has(e.id),
      label: e.label,
      style: {
        stroke: M.EDGE_STROKE[e.type] ?? "#9aa3ba",
        strokeWidth: focused ? 2.5 : 1.5,
        ...(e.type === "flashback_of" || e.type === "sets_up" ? { strokeDasharray: "5 4" } : {}),
      },
    }));
    return {
      visibleNodes,
      visibleIds,
      selectedNode: selectedId ? nodeMap[selectedId] : undefined,
      focused,
      relatedCount: selectedLinks.length,
      rfNodes,
      rfEdges,
    };
  }, [baseNodes, graphNodes, filters, selection, nodeMap, edgeMap, structure, linkScope]);

  const indexNodes = useMemo(() => {
    if (!includeIndex) return view.visibleNodes;
    const project = projectId ? nodeMap[projectId] : undefined;
    if (!project) return view.visibleNodes;
    const sp = new Map(
      scriptSequence(project, nodeMap, edgeMap).map(({ scene }, i) => [scene.id, i]),
    );
    const seq = new Map(M.mapColumns(graphNodes).map(({ parent }, i) => [parent.id, i]));
    const rank = (n: GraphNode) =>
      (n.type === "scene" ? sp.get(n.id) : n.type === "episode" ? seq.get(n.id) : undefined) ??
      Infinity;
    return [...view.visibleNodes].sort((a, b) =>
      rank(a) === rank(b) ? a.title.localeCompare(b.title) : rank(a) - rank(b),
    );
  }, [includeIndex, projectId, nodeMap, edgeMap, graphNodes, view.visibleNodes]);

  const revealNode = (id: string) => {
    const s = useGraphStore.getState();
    const kind = s.nodes[id] ? M.chipOf(s.nodes[id]) : null;
    if (kind) setFilters((f) => ({ ...f, [kind]: true }));
    s.select([id]);
  };

  const create = (type: "scene" | (typeof M.ADDABLE)[number]) => {
    const project = projectId ? nodeMap[projectId] : undefined;
    if (!project) return "";
    const sel = view.selectedNode;
    const container =
      sel?.type === "episode"
        ? sel.id
        : sel?.type === "scene" && sel.parentId && nodeMap[sel.parentId]?.type === "episode"
          ? sel.parentId
          : project.id;
    const id = type === "scene" ? store.addScene(container) : store.addNodeOfType(type);
    if (id) revealNode(id);
    return id;
  };

  const onSelectionChanges = (changes: (NodeChange | EdgeChange)[]) => {
    const sel = changes.filter((c) => c.type === "select");
    if (!sel.length) return;
    const s = useGraphStore.getState();
    const next = new Set(s.selection);
    for (const c of sel) {
      if (c.selected) next.add(c.id);
      else next.delete(c.id);
    }
    if (s.selection.length !== next.size || !s.selection.every((id) => next.has(id)))
      s.select([...next]);
  };

  const onCanvasKeyDown = (event: React.KeyboardEvent) => {
    if ((event.target as HTMLElement).closest("input, textarea, select, button, [contenteditable]"))
      return;
    if (event.key === "Delete") {
      const ids = useGraphStore
        .getState()
        .selection.filter(
          (id) =>
            view.visibleIds.has(id) &&
            nodeMap[id]?.type !== "project" &&
            nodeMap[id]?.type !== "episode",
        );
      if (!ids.length) return;
      event.preventDefault();
      store.select(ids);
      store.deleteSelection();
      const key = toastSeq.current++;
      setToasts((t) => [
        ...t,
        { key, label: ids.length > 1 ? `${ids.length} items deleted` : "Deleted" },
      ]);
      setTimeout(() => setToasts((t) => t.filter((x) => x.key !== key)), 5000);
    } else if (event.key === "Escape") {
      setPending(null);
      store.select([]);
    }
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    if (!(e.target instanceof Element) || !e.target.classList.contains("react-flow__pane")) return;
    const p = screenToFlow({ x: e.clientX, y: e.clientY });
    const s = useGraphStore.getState();
    let id = "";
    if (p.y < M.LANE_Y_MAX) {
      if (s.projectId) id = s.addScene(s.projectId, { flashback: true });
    } else if (p.y >= M.BAND_TOP) {
      const col = M.mapColumns(graphNodes)[Math.round(p.x / M.COL_W)];
      if (col) id = s.addScene(col.parent.id);
    }
    if (id) revealNode(id);
  };

  const onConnectEnd: OnConnectEnd = (event, state) => {
    const [from, to] = [state.fromNode?.id, state.toNode?.id];
    const ev = "clientX" in event ? event : event.changedTouches[0];
    if (from && to && from !== to && ev)
      setPending({ source: from, target: to, x: ev.clientX, y: ev.clientY });
  };

  return {
    ...view,
    filters,
    toggleFilter: (chip: Chip) => setFilters((f) => ({ ...f, [chip]: !f[chip] })),
    resetFilters: () => setFilters(M.ALL_ON),
    create,
    graphNodes,
    nodeMap,
    indexNodes,
    revealNode,
    structure,
    setStructure,
    setLinkScope,
    pending,
    setPending,
    pendingTypes: pending
      ? availableConnectionTypes(nodeMap, edgeMap, pending.source, pending.target)
      : ([] as EdgeType[]),
    toasts,
    onSelectionChanges,
    onCanvasKeyDown,
    onConnectEnd,
    onDoubleClick,
    pickType: (type: EdgeType, label: string) => {
      if (!pending || !store.connect(pending.source, pending.target, type, label)) return false;
      if (type === "contains") setStructure(true);
      setLinkScope("all");
      setPending(null);
      return true;
    },
    handleUndo: (key: number) => {
      store.undo();
      setToasts((all) => all.filter((x) => x.key !== key));
    },
  };
}

export type MapWorkspace = ReturnType<typeof useMapWorkspace>;
