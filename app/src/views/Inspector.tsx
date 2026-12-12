// Inspector dock (T5 §1): Enter focuses it; edits commit on blur via patchNode
// so each field blur is one undo entry (ADR-0003).
import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { availableConnectionTypes, connectionTypeLabel } from "../data/connections";
import { CHAR_ROLE_SUGGESTIONS, TODS } from "../types";
import type { EdgeType, GraphEdge, GraphNode, Tod } from "../types";
import { useGraphStore } from "../store";
import "./inspector.css";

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

  // Reset stale edits when the inspected node changes — React's
  // derive-during-render pattern (no effect cascade).
  const [prevNodeId, setPrevNodeId] = useState(nodeId);
  if (prevNodeId !== nodeId) {
    setPrevNodeId(nodeId);
    setDraft({});
  }

  /* T5 keyboard contract: Enter jumps into the Inspector's title field. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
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
    if (selectedEdge) {
      return (
        <aside className="tln-inspector">
          <h3 className="tln-inspector__type">Connection</h3>
          <ConnectionRow key={selectedEdge.id} edge={selectedEdge} nodes={nodes} edges={edges} />
        </aside>
      );
    }
    return (
      <aside className="tln-inspector tln-inspector--empty">
        <div className="tln-inspector__hint">Select a card to inspect it</div>
      </aside>
    );
  }

  const val = <K extends keyof GraphNode>(k: K): GraphNode[K] =>
    k in draft ? (draft[k] as GraphNode[K]) : node[k];

  const edit = (patch: Partial<GraphNode>): void => setDraft((d) => ({ ...d, ...patch }));

  const save = (): void => {
    if (Object.keys(draft).length > 0) patchNode(nodeId, draft);
    setDraft({});
  };

  const st = val("storyTime") ?? { storyDay: null, tod: null, eraLabel: null };
  const touching = Object.values(edges).filter((e) => e.from === nodeId || e.to === nodeId);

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
      <label className="tln-inspector__field">
        Synopsis
        <textarea
          value={val("synopsis") ?? ""}
          rows={3}
          onChange={(e) => edit({ synopsis: e.target.value })}
          onBlur={save}
        />
      </label>

      {node.type === "scene" ? (
        <>
          <label className="tln-inspector__field">
            What changes by the end?
            <textarea
              value={val("turningPoint") ?? ""}
              rows={2}
              onChange={(e) => edit({ turningPoint: e.target.value })}
              onBlur={save}
            />
          </label>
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
                <option value="">INT.</option>
                <option value="INT.">INT.</option>
                <option value="EXT.">EXT.</option>
                <option value="EST.">EST.</option>
                <option value="INT./EXT.">I/E</option>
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
                  const tod = (e.target.value || null) as Tod | null;
                  const nextStoryTime = { ...st, tod };
                  edit({ storyTime: nextStoryTime });
                  patchNode(nodeId, { storyTime: nextStoryTime });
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
      ) : null}

      {node.type === "project" ? (
        <>
          <label className="tln-inspector__field">
            Author
            <input
              value={val("author") ?? ""}
              onChange={(e) => edit({ author: e.target.value })}
              onBlur={save}
            />
          </label>
          <label className="tln-inspector__field">
            Contact
            <textarea
              value={val("contact") ?? ""}
              rows={2}
              onChange={(e) => edit({ contact: e.target.value })}
              onBlur={save}
            />
          </label>
        </>
      ) : null}

      {node.type === "character" ? (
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
          <label className="tln-inspector__field">
            Backstory
            <textarea
              value={val("backstory") ?? ""}
              rows={4}
              onChange={(e) => edit({ backstory: e.target.value })}
              onBlur={save}
            />
          </label>
          <datalist id="tln-role-suggestions">
            {CHAR_ROLE_SUGGESTIONS.map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
        </>
      ) : null}

      <div className="tln-inspector__field">
        Connections ({touching.length})
        <div className="tln-inspector__edges">
          {touching.map((edge) => (
            <ConnectionRow key={edge.id} edge={edge} nodes={nodes} edges={edges} />
          ))}
          {touching.length === 0 ? <span className="tln-inspector__none">None yet</span> : null}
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
    if (editing) {
      const field = selectRef.current?.disabled ? labelRef.current : selectRef.current;
      field?.focus();
    }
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
              aria-label={"Edit connection from " + from + " to " + to}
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
              aria-label={"Remove connection from " + from + " to " + to}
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
          onSubmit={(event) => {
            event.preventDefault();
            if (editConnection(edge.id, type, label)) close();
            else setError(true);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.stopPropagation();
            close();
          }}
        >
          <label>
            Connection type
            <select
              ref={selectRef}
              value={type}
              disabled={options.length === 0 || (options.length === 1 && options[0] === type)}
              onChange={(event) => {
                setType(event.target.value as EdgeType);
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
            <input
              ref={labelRef}
              value={label}
              onChange={(event) => setLabel(event.target.value)}
            />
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
