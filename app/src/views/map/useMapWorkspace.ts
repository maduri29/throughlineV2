import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Edge, EdgeChange, NodeChange, OnConnectEnd } from "@xyflow/react";
import { useReactFlow } from "@xyflow/react";
import { metaGet, metaSet } from "../../data/idb";
import { scriptSequence } from "../../data/fountain";
import { availableConnectionTypes } from "../../data/connections";
import { useGraphStore } from "../../store";
import type { EdgeType, GraphNode } from "../../types";
import {
  ADDABLE,
  ALL_ON,
  BAND_TOP,
  COL_W,
  EDGE_STROKE,
  EMPTY_ORDER,
  LANE_Y_MAX,
  chipOf,
  mapColumns,
  incidentNodes,
  layout,
  type Chip,
  type Filters,
  type PendingConnect,
  type ToastItem,
} from "./mapLayout";

export function useMapWorkspace() {
  const nodeMap = useGraphStore((s) => s.nodes);
  const edgeMap = useGraphStore((s) => s.edges);
  const projectId = useGraphStore((s) => s.projectId);
  const addScene = useGraphStore((s) => s.addScene);
  const addNodeOfType = useGraphStore((s) => s.addNodeOfType);
  const connect = useGraphStore((s) => s.connect);
  const deleteSelection = useGraphStore((s) => s.deleteSelection);
  const select = useGraphStore((s) => s.select);
  const selection = useGraphStore((s) => s.selection);
  const undo = useGraphStore((s) => s.undo);
  const screenToFlow = useReactFlow().screenToFlowPosition;

  const [linkScope, setLinkScope] = useState<"all" | "selected">("all");
  const [structure, setStructure] = useState(false);
  const [filters, setFilters] = useState<Filters>(ALL_ON);
  const [loadedProject, setLoadedProject] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingConnect | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeq = useRef(1);

  /* Filter chips persist locally per project (T5 §6). */
  useEffect(() => {
    if (!projectId) return;
    let alive = true;
    void metaGet<string>(`filters.${projectId}`).then((raw) => {
      if (!alive) return;
      try {
        setFilters({ ...ALL_ON, ...(JSON.parse(raw ?? "{}") as Partial<Filters>) });
      } catch {
        setFilters(ALL_ON);
      }
      setLoadedProject(projectId);
    });
    return () => {
      alive = false;
    };
  }, [projectId]);

  useEffect(() => {
    if (!projectId || loadedProject !== projectId) return;
    void metaSet(`filters.${projectId}`, JSON.stringify(filters));
  }, [filters, projectId, loadedProject]);

  const toggleFilter = useCallback((chip: Chip) => {
    setFilters((f) => ({ ...f, [chip]: !f[chip] }));
  }, []);

  const graphNodes = useMemo(() => Object.values(nodeMap), [nodeMap]);
  const orderFor = useMemo(() => (id: string) => nodeMap[id]?.order ?? EMPTY_ORDER, [nodeMap]);
  const baseNodes = useMemo(() => layout(graphNodes, orderFor), [graphNodes, orderFor]);
  const representedIds = useMemo(() => new Set(baseNodes.map((n) => n.id)), [baseNodes]);
  const visibleNodes = useMemo(
    () =>
      graphNodes.filter((node) => {
        if (!representedIds.has(node.id)) return false;
        const kind = chipOf(node);
        return kind === null || filters[kind];
      }),
    [graphNodes, filters, representedIds],
  );
  const indexNodes = useMemo(() => {
    const project = projectId ? nodeMap[projectId] : undefined;
    if (!project) return visibleNodes;
    const screenplay = new Map(
      scriptSequence(project, nodeMap, edgeMap).map(({ scene }, i) => [scene.id, i]),
    );
    const sequenceOrder = new Map(mapColumns(graphNodes).map(({ parent }, i) => [parent.id, i]));
    const rank = (node: GraphNode) =>
      node.type === "scene"
        ? (screenplay.get(node.id) ?? Infinity)
        : node.type === "episode"
          ? (sequenceOrder.get(node.id) ?? Infinity)
          : Infinity;
    return visibleNodes
      .slice()
      .sort((a, b) => (rank(a) === rank(b) ? a.title.localeCompare(b.title) : rank(a) - rank(b)));
  }, [projectId, nodeMap, edgeMap, graphNodes, visibleNodes]);
  const visibleIds = useMemo(() => new Set(visibleNodes.map((n) => n.id)), [visibleNodes]);
  const selectionSet = useMemo(() => new Set(selection), [selection]);
  const selectedId = selection.find((id) => visibleIds.has(id));
  const selectedNode = selectedId ? nodeMap[selectedId] : undefined;
  const naturalEdges = useMemo(
    () =>
      Object.values(edgeMap).filter(
        (edge) =>
          visibleIds.has(edge.from) &&
          visibleIds.has(edge.to) &&
          (structure || edge.type !== "contains"),
      ),
    [edgeMap, structure, visibleIds],
  );
  const selectedLinks = useMemo(
    () =>
      selectedId
        ? naturalEdges.filter((edge) => edge.from === selectedId || edge.to === selectedId)
        : [],
    [naturalEdges, selectedId],
  );
  const focused = linkScope === "selected" && Boolean(selectedId);
  const neighbors = useMemo(
    () => incidentNodes(selectedLinks, selectedId),
    [selectedLinks, selectedId],
  );
  const rfNodes = useMemo(
    () =>
      baseNodes
        .filter((node) => visibleIds.has(node.id))
        .map((node) => ({
          ...node,
          selected: selectionSet.has(node.id),
          className: focused && !neighbors.has(node.id) ? "tln-map-node--context" : undefined,
        })),
    [baseNodes, focused, neighbors, selectionSet, visibleIds],
  );
  const displayEdges = focused ? selectedLinks : naturalEdges;
  const rfEdges = useMemo<Edge[]>(
    () =>
      displayEdges.map((e) => ({
        id: e.id,
        source: e.from,
        target: e.to,
        selected: selectionSet.has(e.id),
        label: e.label,
        style: {
          stroke: EDGE_STROKE[e.type] ?? "#9aa3ba",
          strokeWidth: focused ? 2.5 : 1.5,
          ...(e.type === "flashback_of" || e.type === "sets_up" ? { strokeDasharray: "5 4" } : {}),
        },
      })),
    [displayEdges, focused, selectionSet],
  );

  const revealNode = useCallback(
    (id: string) => {
      const node = useGraphStore.getState().nodes[id];
      const kind = node ? chipOf(node) : null;
      if (kind) setFilters((f) => ({ ...f, [kind]: true }));
      select([id]);
    },
    [select],
  );

  const create = (type: "scene" | (typeof ADDABLE)[number]) => {
    const project = projectId ? nodeMap[projectId] : undefined;
    if (!project) return "";
    const containerId =
      selectedNode?.type === "episode"
        ? selectedNode.id
        : selectedNode?.type === "scene" &&
            selectedNode.parentId &&
            nodeMap[selectedNode.parentId]?.type === "episode"
          ? selectedNode.parentId
          : project.id;
    const id = type === "scene" ? addScene(containerId) : addNodeOfType(type);
    if (id) revealNode(id);
    return id;
  };

  const onSelectionChanges = useCallback(
    (changes: (NodeChange | EdgeChange)[]) => {
      const selectionChanges = changes.filter((change) => change.type === "select");
      if (!selectionChanges.length) return;
      const current = useGraphStore.getState().selection;
      const next = new Set(current);
      for (const change of selectionChanges) {
        if (change.selected) next.add(change.id);
        else next.delete(change.id);
      }
      if (current.length !== next.size || !current.every((id) => next.has(id))) select([...next]);
    },
    [select],
  );

  const pushToast = useCallback((label: string) => {
    const key = toastSeq.current++;
    setToasts((t) => [...t, { key, label }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.key !== key)), 5000);
  }, []);

  const handleUndo = useCallback(
    (key: number) => {
      undo();
      setToasts((all) => all.filter((x) => x.key !== key));
    },
    [undo],
  );

  // Scope shortcuts to the canvas. Tab must reach the toolbar and inspector normally.
  const onCanvasKeyDown = (event: React.KeyboardEvent) => {
    const target = event.target as HTMLElement;
    if (target.closest("input, textarea, select, button, [contenteditable]")) return;
    if (event.key === "Delete") {
      const ids = useGraphStore
        .getState()
        .selection.filter(
          (id) =>
            visibleIds.has(id) &&
            nodeMap[id]?.type !== "project" &&
            nodeMap[id]?.type !== "episode",
        );
      if (!ids.length) return;
      event.preventDefault();
      select(ids);
      deleteSelection();
      pushToast(ids.length > 1 ? `${ids.length} items deleted` : "Deleted");
    } else if (event.key === "Escape") {
      setPending(null);
      select([]);
    }
  };

  /* Context-aware double-click add (T5 §7). */
  const onDoubleClick = useCallback(
    (e: React.MouseEvent) => {
      if (!(e.target instanceof Element) || !e.target.classList.contains("react-flow__pane"))
        return;
      const p = screenToFlow({ x: e.clientX, y: e.clientY });
      const s = useGraphStore.getState();
      if (p.y < LANE_Y_MAX) {
        const project = s.projectId ? s.nodes[s.projectId] : undefined;
        if (project) {
          const id = addScene(project.id, { flashback: true });
          if (id) revealNode(id);
        }
        return;
      }
      const col = mapColumns(graphNodes)[Math.round(p.x / COL_W)];
      if (col && p.y >= BAND_TOP) {
        const id = addScene(col.parent.id);
        if (id) revealNode(id);
      }
    },
    [screenToFlow, graphNodes, addScene, revealNode],
  );

  /* Drag-connect opens the legality picker (T5 §4); Esc or backdrop cancels. */
  const onConnectEnd: OnConnectEnd = useCallback((event, state) => {
    const from = state.fromNode?.id;
    const to = state.toNode?.id;
    if (!from || !to || from === to) return;
    const ev = "clientX" in event ? event : event.changedTouches[0];
    if (!ev) return;
    setPending({ source: from, target: to, x: ev.clientX, y: ev.clientY });
  }, []);

  const pendingTypes: EdgeType[] = useMemo(() => {
    if (!pending) return [];
    return availableConnectionTypes(nodeMap, edgeMap, pending.source, pending.target);
  }, [pending, nodeMap, edgeMap]);

  const pickType = useCallback(
    (type: EdgeType, label: string): boolean => {
      if (!pending || !connect(pending.source, pending.target, type, label)) return false;
      if (type === "contains") setStructure(true);
      setLinkScope("all");
      setPending(null);
      return true;
    },
    [pending, connect],
  );

  return {
    filters,
    toggleFilter,
    resetFilters: () => setFilters(ALL_ON),
    create,
    graphNodes,
    nodeMap,
    visibleNodes,
    indexNodes,
    selectedNode,
    revealNode,
    structure,
    setStructure,
    focused,
    setLinkScope,
    relatedCount: selectedLinks.length,
    rfNodes,
    rfEdges,
    pending,
    pendingTypes,
    toasts,
    onSelectionChanges,
    onCanvasKeyDown,
    onPaneClick: () => {
      select([]);
      setLinkScope("all");
    },
    onConnectEnd,
    onDoubleClick,
    pickType,
    cancelPending: () => setPending(null),
    handleUndo,
  };
}
