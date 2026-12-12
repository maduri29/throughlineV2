import { Crosshair, List, Network, Plus, Scan, Search, X } from "lucide-react";
import { useState } from "react";
import { ADDABLE, CHIPS, MAP_LABELS, type Chip, type Filters } from "./mapLayout";

export type MapMode = "canvas" | "index";
export type MapAddType = "scene" | (typeof ADDABLE)[number];

type MapToolbarProps = {
  filters: Filters;
  counts: Partial<Record<Chip, number>>;
  mode: MapMode;
  query: string;
  selectedTitle?: string;
  focused: boolean;
  structure: boolean;
  onMode: (mode: MapMode) => void;
  onQuery: (query: string) => void;
  onReset: () => void;
  onToggleFilter: (chip: Chip) => void;
  onAddNodeType: (type: MapAddType) => void;
  onFit: () => void;
  onCenter: () => void;
  onFocus: () => void;
  onStructure: () => void;
};

export default function MapToolbar({
  filters,
  counts,
  mode,
  query,
  selectedTitle,
  focused,
  structure,
  onMode,
  onQuery,
  onReset,
  onToggleFilter,
  onAddNodeType,
  onFit,
  onCenter,
  onFocus,
  onStructure,
}: MapToolbarProps) {
  const [addOpen, setAddOpen] = useState(false);

  return (
    <div className="map-toolbar">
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
            onChange={(event) => onQuery(event.target.value)}
          />
          {query && (
            <button aria-label="Clear map search" onClick={() => onQuery("")}>
              <X size={15} />
            </button>
          )}
        </label>
        <div
          className="tln-addmenu"
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            setAddOpen(false);
            event.currentTarget.querySelector("button")?.focus();
          }}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setAddOpen(false);
          }}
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
            <button key={chip} aria-pressed={filters[chip]} onClick={() => onToggleFilter(chip)}>
              <span
                className="map-dot"
                style={{ backgroundColor: `var(--${chip})` }}
                aria-hidden="true"
              />
              {MAP_LABELS[chip]} <span className="map-chip-count">{counts[chip] ?? 0}</span>
            </button>
          ))}
          {CHIPS.some((chip) => !filters[chip]) && <button onClick={onReset}>Show all</button>}
        </div>
        {mode === "canvas" && (
          <div className="map-canvas-controls" role="group" aria-label="Canvas controls">
            <button className="map-control" onClick={onFit}>
              <Scan size={15} aria-hidden="true" /> Fit
            </button>
            <button className="map-control" disabled={!selectedTitle} onClick={onCenter}>
              <Crosshair size={15} aria-hidden="true" /> Center
            </button>
            <button
              className="map-control"
              aria-pressed={focused}
              disabled={!selectedTitle}
              onClick={onFocus}
            >
              Selected links
            </button>
            <button className="map-control" aria-pressed={structure} onClick={onStructure}>
              Structure links
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
