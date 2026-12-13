import { useEffect, useRef, useState, type FormEvent } from "react";
import { connectionTypeLabel } from "../../data/connections";
import type { EdgeType } from "../../types";
import type { MapWorkspace } from "./useMapWorkspace";

export default function MapConnectPicker({ ws, onDone }: { ws: MapWorkspace; onDone: () => void }) {
  const pending = ws.pending!;
  const allowedTypes = ws.pendingTypes;
  const box = useRef<HTMLDialogElement>(null);
  const [pick, setPick] = useState<EdgeType | null>(null);
  const [label, setLabel] = useState("");
  const [error, setError] = useState(false);
  const type = pick && allowedTypes.includes(pick) ? pick : allowedTypes[0];

  useEffect(() => {
    const d = box.current;
    if (!d) return;
    d.showModal();
    d.style.left = `${Math.max(8, Math.min(pending.x, window.innerWidth - d.offsetWidth - 8))}px`;
    d.style.top = `${Math.max(8, Math.min(pending.y, window.innerHeight - d.offsetHeight - 8))}px`;
    (d.querySelector("select") ?? d.querySelector("button"))?.focus();
    return () => d.close();
  }, [pending]);

  const cancel = () => (box.current?.close(), ws.setPending(null), onDone());
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!type) return;
    box.current?.close();
    if (ws.pickType(type, label)) onDone();
    else {
      box.current?.showModal();
      setError(true);
    }
  };

  return (
    <dialog
      ref={box}
      className="tln-picker"
      aria-label="Connect story elements"
      onCancel={(e) => (e.preventDefault(), cancel())}
      onClick={(e) => e.target === e.currentTarget && cancel()}
    >
      <form className="tln-conn-form" onSubmit={onSubmit}>
        {type ? (
          <>
            <label>
              Connection type
              <select
                value={type}
                onChange={(e) => (setPick(e.target.value as EdgeType), setError(false))}
              >
                {allowedTypes.map((opt) => (
                  <option key={opt} value={opt}>
                    {connectionTypeLabel(opt)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Relationship label (optional)
              <input value={label} onChange={(e) => setLabel(e.target.value)} />
            </label>
          </>
        ) : (
          <p>No unused legal connection for this pair.</p>
        )}
        {error && <p role="alert">This connection is no longer available.</p>}
        <div className="tln-conncadd__row">
          {type && <button className="tln-conncadd__btn tln-conncadd__btn--primary">Link</button>}
          <button type="button" className="tln-conncadd__btn" onClick={cancel}>
            Cancel
          </button>
        </div>
      </form>
    </dialog>
  );
}
