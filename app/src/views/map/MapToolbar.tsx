import { Crosshair, List, Network, Plus, Scan, Search, X } from "lucide-react";
import { useState } from "react";
import { ADDABLE, CHIPS, MAP_LABELS, type Chip } from "./mapLayout";
import type { MapWorkspace } from "./useMapWorkspace";

export type MapMode = "canvas" | "index";
type MapAddType = "scene" | (typeof ADDABLE)[number];

type Props = {
  ws: MapWorkspace;
  counts: Partial<Record<Chip, number>>;
  mode: MapMode;
  query: string;
  onMode: (mode: MapMode) => void;
  onQuery: (query: string) => void;
  onAddNodeType: (type: MapAddType) => void;
  onFit: () => void;
  onCenter: () => void;
};

export default function MapToolbar(p: Props) {
  const { ws, counts, mode, query, onMode, onQuery, onAddNodeType, onFit, onCenter } = p;
  const [addOpen, setAddOpen] = useState(false);
  const hasSelection = Boolean(ws.selectedNode?.title);

  return (
    <div className="map-toolbar" role="group" aria-label="Map toolbar">
      <div className="map-toolbar__row">
        <div className="map-toggle" role="group" aria-label="Map view">
          <button aria-pressed={mode === "canvas"} onClick={() => onMode("canvas")}>
            <Network size={15} aria-hidden="true" /> Canvas
          </button>
          <button aria-pressed={mode === "index"} onClick={() => onMode("index")}>
            <List size={15} aria-hidden="true" /> Story index
          </button>
        </div>
        <label className="map-search">
          <Search size={16} aria-hidden="true" />
          <input
            aria-label="Find on the map"
            placeholder="Find on the map…"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
          />
          {query && (
            <button aria-label="Clear map search" onClick={() => onQuery("")}>
              <X size={15} />
            </button>
          )}
        </label>
        <div
          className="tln-addmenu"
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            setAddOpen(false);
            e.currentTarget.querySelector("button")?.focus();
          }}
          onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setAddOpen(false)}
        >
          <button
            className="map-control map-control--primary"
            aria-expanded={addOpen}
            onClick={() => setAddOpen((v) => !v)}
          >
            <Plus size={16} aria-hidden="true" /> Add
          </button>
          {addOpen && (
            <div className="tln-addmenu__list">
              {(["scene", ...ADDABLE] as const).map((type) => (
                <button
                  key={type}
                  className="tln-addmenu__opt"
                  onClick={() => {
                    setAddOpen(false);
                    onAddNodeType(type);
                  }}
                >
                  {MAP_LABELS[type]}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="map-toolbar__row map-toolbar__row--filters">
        <div className="map-chips" role="group" aria-label="Map categories">
          {CHIPS.map((chip) => (
            <button
              key={chip}
              aria-pressed={ws.filters[chip]}
              onClick={() => ws.toggleFilter(chip)}
            >
              <span
                className="map-dot"
                style={{ backgroundColor: `var(--${chip})` }}
                aria-hidden="true"
              />
              {MAP_LABELS[chip]} <span className="map-chip-count">{counts[chip] ?? 0}</span>
            </button>
          ))}
          {CHIPS.some((c) => !ws.filters[c]) && <button onClick={ws.resetFilters}>Show all</button>}
        </div>
        {mode === "canvas" && (
          <div className="map-canvas-controls" role="group" aria-label="Canvas controls">
            <button className="map-control" onClick={onFit}>
              <Scan size={15} aria-hidden="true" /> Fit
            </button>
            <button className="map-control" disabled={!hasSelection} onClick={onCenter}>
              <Crosshair size={15} aria-hidden="true" /> Center
            </button>
            <button
              className="map-control"
              aria-pressed={ws.focused}
              disabled={!hasSelection}
              onClick={() => ws.setLinkScope(ws.focused ? "all" : "selected")}
            >
              Selected links
            </button>
            <button
              className="map-control"
              aria-pressed={ws.structure}
              onClick={() => ws.setStructure((v) => !v)}
            >
              Structure links
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
