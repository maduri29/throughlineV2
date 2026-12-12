import { ArrowUpRight, Crosshair, Network, ScrollText } from "lucide-react";
import { useMemo } from "react";
import type { GraphNode } from "../../types";
import { mapLabel, matchesMapQuery } from "./mapLayout";

type Props = {
  query: string;
  nodes: GraphNode[];
  nodeMap: Record<string, GraphNode>;
  selected?: GraphNode;
  onSelect: (id: string) => void;
  onShow: (id: string) => void;
  onDetails: (id: string) => void;
  onScript: (id: string) => void;
  onReset: () => void;
};

export default function MapIndex({
  query,
  nodes,
  nodeMap,
  selected,
  onSelect,
  onShow,
  onDetails,
  onScript,
  onReset,
}: Props) {
  const groups = useMemo(() => {
    const result = new Map<string, GraphNode[]>();
    for (const node of nodes) {
      if (!matchesMapQuery(node, query, nodeMap[node.parentId ?? ""]?.title)) continue;
      const label = mapLabel(node);
      const group = result.get(label);
      if (group) group.push(node);
      else result.set(label, [node]);
    }
    return [
      "Scene",
      "Flashback",
      "Character",
      "Location",
      "Theme",
      "Sequence",
      "Idea",
      "Story",
    ].flatMap((label) => (result.has(label) ? [{ label, items: result.get(label)! }] : []));
  }, [nodes, nodeMap, query]);
  const count = groups.reduce((sum, group) => sum + group.items.length, 0);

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
      {groups.length === 0 ? (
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
                return (
                  <li key={node.id} className={active ? "is-active" : undefined}>
                    <button
                      className="map-index__item"
                      onClick={() => onSelect(node.id)}
                      aria-expanded={active}
                      aria-label={node.title}
                    >
                      <span>
                        <strong>{node.title}</strong>
                        <span>
                          {[node.role, parent?.type === "episode" ? parent.title : null]
                            .filter(Boolean)
                            .join(" · ") || label}
                        </span>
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
                          <button className="map-control" onClick={() => onDetails(node.id)}>
                            Edit details
                          </button>
                          {node.type === "scene" && (
                            <button className="map-control" onClick={() => onScript(node.id)}>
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
