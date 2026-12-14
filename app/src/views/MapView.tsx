import {
  Background,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useReactFlow,
  type NodeTypes,
} from "@xyflow/react";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import GraphCard from "../GraphNode";
import { useGraphStore } from "../store";
import MapConnectPicker from "./map/MapConnectPicker";
import MapIndex from "./map/MapIndex";
import MapToastOverlay from "./map/MapToastOverlay";
import MapToolbar, { type MapMode } from "./map/MapToolbar";
import { chipOf, type Chip } from "./map/mapLayout";
import { useMapWorkspace } from "./map/useMapWorkspace";
import "./map/map.css";

const nodeTypes = { card: GraphCard } satisfies NodeTypes;
const compactQuery = "(max-width: 700px) or (pointer: coarse)";
const isCompact = () => typeof window !== "undefined" && window.matchMedia(compactQuery).matches;

type MapViewProps = { onDetails: () => void; onScript: () => void };

export default function MapView(props: MapViewProps) {
  return (
    <ReactFlowProvider>
      <MapInner {...props} />
    </ReactFlowProvider>
  );
}

function MapInner({ onDetails, onScript }: MapViewProps) {
  const [compact, setCompact] = useState(isCompact);
  const [mode, setMode] = useState<MapMode>(() => (isCompact() ? "index" : "canvas"));
  const ws = useMapWorkspace(mode === "index");
  const [query, setQuery] = useState("");
  const [centerId, setCenterId] = useState<string | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const flow = useReactFlow();

  const counts = useMemo(() => {
    const res: Partial<Record<Chip, number>> = {};
    for (const n of ws.graphNodes) {
      const k = chipOf(n);
      if (k) res[k] = (res[k] ?? 0) + 1;
    }
    return res;
  }, [ws.graphNodes]);

  useEffect(() => {
    const m = window.matchMedia(compactQuery);
    const update = () => setCompact(m.matches);
    m.addEventListener("change", update);
    return () => m.removeEventListener("change", update);
  }, []);

  const { rfNodes } = ws;
  useEffect(() => {
    if (mode !== "canvas" || !centerId || !rfNodes.some((n) => n.id === centerId)) return;
    const frame = requestAnimationFrame(() => {
      const node = flow.getInternalNode(centerId);
      const size = canvasRef.current?.getBoundingClientRect();
      if (!node || !size) return;
      void flow.setCenter(
        node.internals.positionAbsolute.x + (node.measured?.width ?? 228) / 2,
        node.internals.positionAbsolute.y + (node.measured?.height ?? 85) / 2,
        { zoom: Math.min(1.2, Math.max(0.75, size.width / 370)), duration: 0 },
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
  const focusCanvas = () => canvasRef.current?.focus({ preventScroll: true });
  const fitCanvas = () => {
    void flow.fitView({
      nodes: ws.focused ? ws.rfNodes.filter((n) => !n.className) : undefined,
      padding: 0.16,
      duration: 0,
      maxZoom: 1.15,
    });
  };
  const fit = () => {
    fitCanvas();
    focusCanvas();
  };
  const refit = useEffectEvent(fitCanvas);

  useEffect(() => {
    const element = canvasRef.current;
    if (!element || mode !== "canvas") return;
    // React Flow handles the initial fit, including jumps from the story index.
    let width = element.clientWidth;
    let height = element.clientHeight;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      if (width === element.clientWidth && height === element.clientHeight) return;
      width = element.clientWidth;
      height = element.clientHeight;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => refit());
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [mode]);

  return (
    <section className="tln-map" aria-label="Story Map">
      <header className="map-hero lens-masthead">
        <div>
          <h2>Map</h2>
        </div>
        <div className="lens-masthead__counts">
          <div>
            <strong>{ws.visibleNodes.length}</strong>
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
          ws={ws}
          counts={counts}
          mode={mode}
          query={query}
          onMode={setMode}
          onQuery={(v) => (setQuery(v), setMode("index"))}
          onAddNodeType={(type) => {
            const id = ws.create(type);
            if (!id) return;
            setQuery("");
            if (mode === "canvas") showOnCanvas(id);
            else onDetails();
            toolbarRef.current?.querySelector<HTMLElement>(".map-control--primary")?.focus();
          }}
          onFit={fit}
          onCenter={() => ws.selectedNode && showOnCanvas(ws.selectedNode.id)}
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
              onPaneClick={() => (useGraphStore.getState().select([]), ws.setLinkScope("all"))}
              onConnectEnd={ws.onConnectEnd}
            >
              <Background color="var(--line-strong)" gap={24} size={1} />
              <Controls showInteractive={false} showFitView={false} />
            </ReactFlow>
          </div>
        </div>

        {mode === "index" && (
          <MapIndex
            ws={ws}
            query={query}
            onShow={showOnCanvas}
            onDetails={onDetails}
            onScript={onScript}
            onReset={() => (setQuery(""), ws.resetFilters())}
          />
        )}
      </div>

      {ws.pending && <MapConnectPicker ws={ws} onDone={focusCanvas} />}
      <MapToastOverlay toasts={ws.toasts} onUndo={ws.handleUndo} />
    </section>
  );
}
