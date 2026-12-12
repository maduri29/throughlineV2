// The Inspector exposes a keyboard and touch alternative to drawing a link.
import { useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { connectionTargets, connectionTypeLabel } from "../data/connections";
import { useGraphStore } from "../store";
import type { EdgeType } from "../types";

export default function ConnectionAdd() {
  const nodeId = useGraphStore((s) => s.selection.find((id) => Boolean(s.nodes[id])));
  if (!nodeId) return null;
  return <ConnectionForm key={nodeId} nodeId={nodeId} />;
}

function ConnectionForm({ nodeId }: { nodeId: string }) {
  const { nodes, edges, connect } = useGraphStore(
    useShallow((s) => ({ nodes: s.nodes, edges: s.edges, connect: s.connect })),
  );
  const candidates = useMemo(() => connectionTargets(nodes, edges, nodeId), [nodes, edges, nodeId]);
  const [open, setOpen] = useState(false);
  const [targetId, setTargetId] = useState("");
  const [pickedType, setPickedType] = useState<EdgeType | null>(null);
  const [label, setLabel] = useState("");
  const [error, setError] = useState(false);
  const openButton = useRef<HTMLButtonElement>(null);
  const targetField = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    if (open) targetField.current?.focus();
  }, [open]);
  const close = () => {
    setOpen(false);
    requestAnimationFrame(() => openButton.current?.focus());
  };
  const candidate = candidates.find((c) => c.targetId === targetId);
  const type =
    pickedType && candidate?.types.includes(pickedType) ? pickedType : candidate?.types[0];

  if (!open) {
    return (
      <div className="tln-conncadd">
        <button
          ref={openButton}
          className="tln-conncadd__btn"
          disabled={!candidates.length}
          onClick={() => {
            setTargetId(candidates[0]?.targetId ?? "");
            setPickedType(null);
            setLabel("");
            setError(false);
            setOpen(true);
          }}
        >
          + Add connection
        </button>
      </div>
    );
  }

  return (
    <form
      className="tln-conncadd tln-conn-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!candidate || !type || !connect(nodeId, candidate.targetId, type, label))
          setError(true);
        else close();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        close();
      }}
    >
      <label>
        Target node
        <select
          ref={targetField}
          value={candidate?.targetId ?? ""}
          onChange={(event) => {
            setTargetId(event.target.value);
            setPickedType(null);
            setError(false);
          }}
        >
          {!candidate && (
            <option value="" disabled>
              Choose a target
            </option>
          )}
          {candidates.map((c) => (
            <option key={c.targetId} value={c.targetId}>
              {nodes[c.targetId]?.title ?? c.targetId} ({nodes[c.targetId]?.type})
            </option>
          ))}
        </select>
      </label>
      <label>
        Connection type
        <select
          value={type ?? ""}
          onChange={(event) => {
            setPickedType(event.target.value as EdgeType);
            setError(false);
          }}
          disabled={!candidate}
        >
          {(candidate?.types ?? []).map((option) => (
            <option key={option} value={option}>
              {connectionTypeLabel(option)}
            </option>
          ))}
        </select>
      </label>
      <label>
        Relationship label (optional)
        <input value={label} onChange={(event) => setLabel(event.target.value)} />
      </label>
      {error && <p role="alert">This connection is no longer available.</p>}
      <div className="tln-conncadd__row">
        <button className="tln-conncadd__btn tln-conncadd__btn--primary" disabled={!type}>
          Link
        </button>
        <button type="button" className="tln-conncadd__btn" onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  );
}
