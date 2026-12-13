import { ArrowUpRight, Crosshair, Network, ScrollText } from "lucide-react";
import { useMemo } from "react";
import type { GraphNode } from "../../types";
import { mapLabel, matchesMapQuery } from "./mapLayout";
import type { MapWorkspace } from "./useMapWorkspace";

const GROUP_ORDER = "Scene Flashback Character Location Theme Sequence Idea Story".split(" ");

type Props = {
  ws: MapWorkspace;
  query: string;
  onShow: (id: string) => void;
  onDetails: () => void;
  onScript: () => void;
  onReset: () => void;
};

export default function MapIndex(p: Props) {
  const { ws, query, onShow, onDetails, onScript, onReset } = p;
  const { indexNodes: nodes, nodeMap, selectedNode: selected } = ws;
  const groups = useMemo(() => {
    const map = new Map<string, GraphNode[]>();
    for (const n of nodes) {
      if (!matchesMapQuery(n, query, nodeMap[n.parentId ?? ""]?.title)) continue;
      const label = mapLabel(n);
      const list = map.get(label);
      if (list) list.push(n);
      else map.set(label, [n]);
    }
    return GROUP_ORDER.flatMap((label) =>
      map.has(label) ? [{ label, items: map.get(label)! }] : [],
    );
  }, [nodes, nodeMap, query]);
  const count = groups.reduce((sum, g) => sum + g.items.length, 0);

  return (
    <div className="map-index" aria-label="Story index" role="region">
      <header className="map-index__top">
        <div>
          <h3>Story index</h3>
          <p>Find a story element without panning around the canvas.</p>
        </div>
        <span role="status">
          {count} {count === 1 ? "result" : "results"}
        </span>
      </header>
      {!groups.length ? (
        <div className="map-index__empty">
          <Network size={26} aria-hidden="true" />
          <h3>No matching elements</h3>
          <p>Try a different search or reset the category filters.</p>
          <button className="map-control" onClick={onReset}>
            Reset map search and filters
          </button>
        </div>
      ) : (
        groups.map(({ label, items }) => (
          <section key={label} className="map-index__group" aria-label={`${label} results`}>
            <h4>
              {label} <span>{items.length}</span>
            </h4>
            <ul>
              {items.map((node) => {
                const active = selected?.id === node.id;
                const parent = node.parentId ? nodeMap[node.parentId] : undefined;
                const sub = [node.role, parent?.type === "episode" ? parent.title : null]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <li key={node.id} className={active ? "is-active" : undefined}>
                    <button
                      className="map-index__item"
                      onClick={() => ws.revealNode(node.id)}
                      aria-expanded={active}
                      aria-label={node.title}
                    >
                      <span>
                        <strong>{node.title}</strong>
                        <span>{sub || label}</span>
                      </span>
                      <ArrowUpRight size={15} aria-hidden="true" />
                    </button>
                    {active && (
                      <div className="map-index__selected">
                        {node.synopsis && <p>{node.synopsis}</p>}
                        <div>
                          <button className="map-control" onClick={() => onShow(node.id)}>
                            <Crosshair size={15} aria-hidden="true" /> Show on canvas
                          </button>
                          <button
                            className="map-control"
                            onClick={() => (ws.revealNode(node.id), onDetails())}
                          >
                            Edit details
                          </button>
                          {node.type === "scene" && (
                            <button
                              className="map-control"
                              onClick={() => (ws.revealNode(node.id), onScript())}
                            >
                              <ScrollText size={15} aria-hidden="true" /> Open script
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
