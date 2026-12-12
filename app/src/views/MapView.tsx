import {
  Background,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useReactFlow,
} from "@xyflow/react";
import type { NodeTypes } from "@xyflow/react";
import { useEffect, useMemo, useRef, useState } from "react";
import GraphCard from "../GraphNode";
import MapConnectPicker from "./map/MapConnectPicker";
import MapIndex from "./map/MapIndex";
import MapToastOverlay from "./map/MapToastOverlay";
import MapToolbar, { type MapMode } from "./map/MapToolbar";
import { chipOf, type Chip } from "./map/mapLayout";
import { useMapWorkspace } from "./map/useMapWorkspace";
import "./map/map.css";

const nodeTypes = { card: GraphCard } satisfies NodeTypes;
const compactLayout = "(max-width: 700px) or (pointer: coarse)";
const isCompact = () => typeof window !== "undefined" && window.matchMedia(compactLayout).matches;

type MapViewProps = { onDetails: () => void; onScript: () => void };

export default function MapView(props: MapViewProps) {
  return (
    <ReactFlowProvider>
      <MapInner {...props} />
    </ReactFlowProvider>
  );
}

function MapInner({ onDetails, onScript }: MapViewProps) {
  const ws = useMapWorkspace();
  const [compact, setCompact] = useState(isCompact);
  const [mode, setMode] = useState<MapMode>(() => (isCompact() ? "index" : "canvas"));
  const [query, setQuery] = useState("");
  const [centerId, setCenterId] = useState<string | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const flow = useReactFlow();
  const counts = useMemo(() => {
    const result: Partial<Record<Chip, number>> = {};
    for (const node of ws.graphNodes) {
      const kind = chipOf(node);
      if (kind) result[kind] = (result[kind] ?? 0) + 1;
    }
    return result;
  }, [ws.graphNodes]);

  useEffect(() => {
    const media = window.matchMedia(compactLayout);
    const update = () => setCompact(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  const { rfNodes } = ws;
  useEffect(() => {
    if (mode !== "canvas" || !centerId || !rfNodes.some((node) => node.id === centerId)) return;
    const frame = requestAnimationFrame(() => {
      const node = flow.getInternalNode(centerId);
      if (!node) return;
      const size = canvasRef.current?.getBoundingClientRect();
      if (!size) return;
      const zoom = Math.min(1.2, Math.max(0.75, size.width / 370));
      void flow.setCenter(
        node.internals.positionAbsolute.x + (node.measured?.width ?? 228) / 2,
        node.internals.positionAbsolute.y + (node.measured?.height ?? 85) / 2,
        { zoom, duration: 0 },
      );
      canvasRef.current?.focus({ preventScroll: true });
      setCenterId(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [centerId, flow, mode, rfNodes]);

  const showOnCanvas = (id: string) => {
    ws.revealNode(id);
    setMode("canvas");
    setCenterId(id);
  };
  const fit = () => {
    void flow.fitView({
      nodes: ws.focused ? ws.rfNodes.filter((node) => !node.className) : undefined,
      padding: 0.16,
      duration: 0,
      maxZoom: 1.15,
    });
    canvasRef.current?.focus({ preventScroll: true });
  };
  const count = ws.visibleNodes.length;

  return (
    <section className="tln-map" aria-label="Story Map">
      <header className="map-hero">
        <div>
          <span className="map-kicker">
            <span aria-hidden="true" /> Story planning
          </span>
          <h2>Map</h2>
          <p>See what connects. Find what’s missing.</p>
        </div>
        <div className="map-metrics">
          <div>
            <strong>{count}</strong>
            <span>Elements</span>
          </div>
          <div>
            <strong>{ws.rfEdges.length}</strong>
            <span>Links</span>
          </div>
        </div>
      </header>
      <div ref={toolbarRef}>
        <MapToolbar
          filters={ws.filters}
          counts={counts}
          mode={mode}
          query={query}
          selectedTitle={ws.selectedNode?.title}
          focused={ws.focused}
          structure={ws.structure}
          onMode={setMode}
          onQuery={(value) => {
            setQuery(value);
            setMode("index");
          }}
          onReset={ws.resetFilters}
          onToggleFilter={ws.toggleFilter}
          onAddNodeType={(type) => {
            const id = ws.create(type);
            if (!id) return;
            setQuery("");
            if (mode === "canvas") showOnCanvas(id);
            else onDetails();
            toolbarRef.current?.querySelector<HTMLElement>(".map-control--primary")?.focus();
          }}
          onFit={fit}
          onCenter={() => {
            if (ws.selectedNode) showOnCanvas(ws.selectedNode.id);
          }}
          onFocus={() => ws.setLinkScope(ws.focused ? "all" : "selected")}
          onStructure={() => ws.setStructure((value) => !value)}
        />
      </div>

      <div className="map-stage">
        <div
          className={`map-canvas${mode !== "canvas" ? " is-hidden" : ""}`}
          aria-hidden={mode !== "canvas"}
          inert={mode !== "canvas"}
        >
          <div className="map-canvas__caption">
            <strong>
              {ws.focused ? `Links for ${ws.selectedNode?.title}` : "Connection canvas"}
            </strong>
            <span>
              {ws.focused
                ? `${ws.relatedCount} visible ${ws.relatedCount === 1 ? "link" : "links"}`
                : compact
                  ? "Drag to pan · Pinch to zoom"
                  : "Drag to select · Right-drag to pan"}
            </span>
          </div>
          <div
            ref={canvasRef}
            className="tln-flow"
            tabIndex={0}
            aria-label="Map canvas"
            onDoubleClick={ws.onDoubleClick}
            onKeyDown={ws.onCanvasKeyDown}
          >
            <ReactFlow
              nodes={ws.rfNodes}
              edges={ws.rfEdges}
              nodeTypes={nodeTypes}
              fitView
              fitViewOptions={{ padding: 0.16, maxZoom: 1.15 }}
              minZoom={0.1}
              maxZoom={2.5}
              selectionOnDrag={!compact}
              panOnDrag={compact || [1, 2]}
              zoomOnDoubleClick={false}
              deleteKeyCode={null}
              selectionMode={SelectionMode.Partial}
              proOptions={{ hideAttribution: true }}
              onNodesChange={ws.onSelectionChanges}
              onEdgesChange={ws.onSelectionChanges}
              onPaneClick={ws.onPaneClick}
              onConnectEnd={ws.onConnectEnd}
            >
              <Background color="var(--line-strong)" gap={24} size={1} />
              <Controls showInteractive={false} showFitView={false} />
            </ReactFlow>
          </div>
        </div>

        {mode === "index" && (
          <MapIndex
            query={query}
            nodes={ws.indexNodes}
            nodeMap={ws.nodeMap}
            selected={ws.selectedNode}
            onSelect={ws.revealNode}
            onShow={showOnCanvas}
            onDetails={(id) => {
              ws.revealNode(id);
              onDetails();
            }}
            onScript={(id) => {
              ws.revealNode(id);
              onScript();
            }}
            onReset={() => {
              setQuery("");
              ws.resetFilters();
            }}
          />
        )}
      </div>

      {ws.pending && (
        <MapConnectPicker
          pending={ws.pending}
          allowedTypes={ws.pendingTypes}
          onPick={(type, label) => {
            if (!ws.pickType(type, label)) return false;
            canvasRef.current?.focus({ preventScroll: true });
            return true;
          }}
          onCancel={() => {
            ws.cancelPending();
            canvasRef.current?.focus({ preventScroll: true });
          }}
        />
      )}
      <MapToastOverlay toasts={ws.toasts} onUndo={ws.handleUndo} />
    </section>
  );
}
