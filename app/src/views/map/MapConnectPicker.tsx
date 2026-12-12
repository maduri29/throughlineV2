import { useEffect, useRef, useState } from "react";
import { connectionTypeLabel } from "../../data/connections";
import type { EdgeType } from "../../types";
import type { PendingConnect } from "./mapLayout";

type Props = {
  pending: PendingConnect;
  allowedTypes: EdgeType[];
  onPick: (type: EdgeType, label: string) => boolean;
  onCancel: () => void;
};

export default function MapConnectPicker({ pending, allowedTypes, onPick, onCancel }: Props) {
  const box = useRef<HTMLDialogElement>(null);
  const [pick, setPick] = useState<EdgeType | null>(null);
  const [label, setLabel] = useState("");
  const [error, setError] = useState(false);
  const type = pick && allowedTypes.includes(pick) ? pick : allowedTypes[0];

  useEffect(() => {
    const dialog = box.current;
    if (!dialog) return;
    dialog.showModal();
    const { offsetWidth, offsetHeight } = dialog;
    dialog.style.left =
      Math.max(8, Math.min(pending.x, window.innerWidth - offsetWidth - 8)) + "px";
    dialog.style.top =
      Math.max(8, Math.min(pending.y, window.innerHeight - offsetHeight - 8)) + "px";
    (dialog.querySelector("select") ?? dialog.querySelector("button"))?.focus();
    return () => dialog.close();
  }, [pending]);

  const cancel = () => {
    box.current?.close();
    onCancel();
  };

  return (
    <dialog
      ref={box}
      className="tln-picker"
      aria-label="Connect story elements"
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) cancel();
      }}
    >
      <form
        className="tln-conn-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!type) return;
          const dialog = box.current;
          // Close before Map restores canvas focus. Reopen if validation fails.
          dialog?.close();
          if (!onPick(type, label)) {
            dialog?.showModal();
            setError(true);
          }
        }}
      >
        {type ? (
          <>
            <label>
              Connection type
              <select
                value={type}
                onChange={(event) => {
                  setPick(event.target.value as EdgeType);
                  setError(false);
                }}
              >
                {allowedTypes.map((option) => (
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
