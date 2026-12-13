import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { availableConnectionTypes, connectionTypeLabel } from "../data/connections";
import { CHAR_ROLE_SUGGESTIONS, TODS } from "../types";
import type { EdgeType, GraphEdge, GraphNode, Tod } from "../types";
import { useGraphStore } from "../store";
import "./inspector.css";

const INT_EXTS = [
  ["", "INT."],
  ["INT.", "INT."],
  ["EXT.", "EXT."],
  ["EST.", "EST."],
  ["INT./EXT.", "I/E"],
] as const;

export default function Inspector() {
  const { nodeId, node, selectedEdge, edges, nodes, patchNode } = useGraphStore(
    useShallow((s) => {
      const id = s.selection.find((selId) => Boolean(s.nodes[selId])) ?? null;
      return {
        nodeId: id,
        node: id ? s.nodes[id] : undefined,
        selectedEdge: id ? undefined : s.edges[s.selection.find((selId) => s.edges[selId]) ?? ""],
        edges: s.edges,
        nodes: s.nodes,
        patchNode: s.patchNode,
      };
    }),
  );

  const [draft, setDraft] = useState<Partial<GraphNode>>({});
  const titleRef = useRef<HTMLInputElement | null>(null);
  const [prevNodeId, setPrevNodeId] = useState(nodeId);
  if (prevNodeId !== nodeId) {
    setPrevNodeId(nodeId);
    setDraft({});
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== "Enter" || e.defaultPrevented || !node) return;
      if (
        t instanceof Element &&
        t.closest("input, textarea, select, button, a, dialog, [contenteditable]")
      )
        return;
      e.preventDefault();
      titleRef.current?.focus();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [node]);

  if (!node || !nodeId) {
    return selectedEdge ? (
      <aside className="tln-inspector">
        <h3 className="tln-inspector__type">Connection</h3>
        <ConnectionRow key={selectedEdge.id} edge={selectedEdge} nodes={nodes} edges={edges} />
      </aside>
    ) : (
      <aside className="tln-inspector tln-inspector--empty">
        <div className="tln-inspector__hint">Select a card to inspect it</div>
      </aside>
    );
  }

  const val = <K extends keyof GraphNode>(k: K): GraphNode[K] =>
    k in draft ? (draft[k] as GraphNode[K]) : node[k];
  const edit = (patch: Partial<GraphNode>) => setDraft((d) => ({ ...d, ...patch }));
  const save = () => {
    if (Object.keys(draft).length > 0) patchNode(nodeId, draft);
    setDraft({});
  };
  const st = val("storyTime") ?? { storyDay: null, tod: null, eraLabel: null };
  const touching = Object.values(edges).filter((e) => e.from === nodeId || e.to === nodeId);

  const textArea = (
    label: string,
    key: "synopsis" | "turningPoint" | "contact" | "backstory",
    rows: number,
  ) => (
    <label className="tln-inspector__field">
      {label}
      <textarea
        value={val(key) ?? ""}
        rows={rows}
        onChange={(e) => edit({ [key]: e.target.value })}
        onBlur={save}
      />
    </label>
  );

  return (
    <aside className="tln-inspector">
      <div className="tln-inspector__type">{node.type}</div>
      <input
        ref={titleRef}
        id="tln-inspector-title"
        className="tln-inspector__title"
        value={val("title") ?? ""}
        onChange={(e) => edit({ title: e.target.value })}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
      />
      {textArea("Synopsis", "synopsis", 3)}
      {node.type === "scene" && (
        <>
          {textArea("What changes by the end?", "turningPoint", 2)}
          <label className="tln-inspector__field">
            <span>Needs work</span>
            <input
              type="checkbox"
              checked={node.needsWork ?? false}
              onChange={(e) => patchNode(nodeId, { needsWork: e.target.checked })}
            />
          </label>
          <div className="tln-inspector__row3">
            <label className="tln-inspector__field">
              INT/EXT
              <select
                value={val("intExt") ?? ""}
                onChange={(e) => {
                  const intExt = (e.target.value || undefined) as GraphNode["intExt"];
                  edit({ intExt });
                  patchNode(nodeId, { intExt });
                }}
              >
                {INT_EXTS.map(([v, text]) => (
                  <option key={v || "default"} value={v}>
                    {text}
                  </option>
                ))}
              </select>
            </label>
            <label className="tln-inspector__field">
              Day
              <input
                type="number"
                value={st.storyDay ?? ""}
                onChange={(e) =>
                  edit({
                    storyTime: {
                      ...st,
                      storyDay: e.target.value === "" ? null : Number(e.target.value),
                    },
                  })
                }
                onBlur={save}
              />
            </label>
            <label className="tln-inspector__field">
              Time
              <select
                value={st.tod ?? ""}
                onChange={(e) => {
                  const storyTime = { ...st, tod: (e.target.value || null) as Tod | null };
                  edit({ storyTime });
                  patchNode(nodeId, { storyTime });
                }}
              >
                <option value="">—</option>
                {TODS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </>
      )}
      {node.type === "project" && (
        <>
          <label className="tln-inspector__field">
            Author
            <input
              value={val("author") ?? ""}
              onChange={(e) => edit({ author: e.target.value })}
              onBlur={save}
            />
          </label>
          {textArea("Contact", "contact", 2)}
        </>
      )}
      {node.type === "character" && (
        <>
          <label className="tln-inspector__field">
            Role
            <input
              list="tln-role-suggestions"
              placeholder="Protagonist…"
              value={val("role") ?? ""}
              onChange={(e) => edit({ role: e.target.value })}
              onBlur={save}
            />
          </label>
          {textArea("Backstory", "backstory", 4)}
          <datalist id="tln-role-suggestions">
            {CHAR_ROLE_SUGGESTIONS.map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
        </>
      )}
      <div className="tln-inspector__field">
        Connections ({touching.length})
        <div className="tln-inspector__edges">
          {touching.map((edge) => (
            <ConnectionRow key={edge.id} edge={edge} nodes={nodes} edges={edges} />
          ))}
          {!touching.length && <span className="tln-inspector__none">None yet</span>}
        </div>
      </div>
    </aside>
  );
}

function ConnectionRow({
  edge,
  nodes,
  edges,
}: {
  edge: GraphEdge;
  nodes: Record<string, GraphNode>;
  edges: Record<string, GraphEdge>;
}) {
  const editConnection = useGraphStore((s) => s.editConnection);
  const deleteEdge = useGraphStore((s) => s.deleteEdge);
  const [editing, setEditing] = useState(false);
  const [type, setType] = useState(edge.type);
  const [label, setLabel] = useState(edge.label ?? "");
  const [error, setError] = useState(false);
  const selectRef = useRef<HTMLSelectElement>(null);
  const labelRef = useRef<HTMLInputElement>(null);
  const editRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (editing) (selectRef.current?.disabled ? labelRef.current : selectRef.current)?.focus();
  }, [editing]);

  const close = () => {
    setEditing(false);
    requestAnimationFrame(() => editRef.current?.focus());
  };
  const from = nodes[edge.from]?.title ?? "Unknown element";
  const to = nodes[edge.to]?.title ?? "Unknown element";
  const options = editing ? availableConnectionTypes(nodes, edges, edge.from, edge.to, edge) : [];
  const changed = type !== edge.type || label.trim() !== (edge.label ?? "");

  return (
    <div className="tln-inspector__connection">
      <div className="tln-inspector__edge">
        <span className="tln-inspector__etype">{connectionTypeLabel(edge.type)}</span>
        {!editing && (
          <div className="tln-conncadd__row">
            <button
              ref={editRef}
              type="button"
              className="tln-conncadd__btn"
              aria-label={`Edit connection from ${from} to ${to}`}
              onClick={() => {
                setType(edge.type);
                setLabel(edge.label ?? "");
                setError(false);
                setEditing(true);
              }}
            >
              Edit
            </button>
            <button
              type="button"
              className="tln-inspector__edel"
              title="Remove connection"
              aria-label={`Remove connection from ${from} to ${to}`}
              onClick={() => deleteEdge(edge.id)}
            >
              ✕
            </button>
          </div>
        )}
      </div>
      <span className="tln-inspector__eother">
        {from} → {to}
      </span>
      {edge.label && !editing && <span className="tln-inspector__elabel">{edge.label}</span>}
      {editing && (
        <form
          className="tln-conn-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (editConnection(edge.id, type, label)) close();
            else setError(true);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.stopPropagation();
            close();
          }}
        >
          <label>
            Connection type
            <select
              ref={selectRef}
              value={type}
              disabled={!options.length || (options.length === 1 && options[0] === type)}
              onChange={(e) => {
                setType(e.target.value as EdgeType);
                setError(false);
              }}
            >
              {!options.includes(type) && (
                <option value={type} disabled>
                  {connectionTypeLabel(type)} (unavailable)
                </option>
              )}
              {options.map((option) => (
                <option key={option} value={option}>
                  {connectionTypeLabel(option)}
                </option>
              ))}
            </select>
          </label>
          {edge.type === "contains" && (
            <p>To change where this element belongs, move it instead.</p>
          )}
          <label>
            Relationship label (optional)
            <input ref={labelRef} value={label} onChange={(e) => setLabel(e.target.value)} />
          </label>
          {error && <p role="alert">This change is no longer available.</p>}
          <div className="tln-conncadd__row">
            <button
              className="tln-conncadd__btn tln-conncadd__btn--primary"
              disabled={!changed || !options.includes(type)}
            >
              Save connection
            </button>
            <button type="button" className="tln-conncadd__btn" onClick={close}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
