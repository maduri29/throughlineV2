import { useEffect, useRef } from "react";
import type { EdgeType } from "../../types";
import type { PendingConnect } from "./mapLayout";

type Props = {
  pending: PendingConnect;
  allowedTypes: EdgeType[];
  onPick: (type: EdgeType) => void;
  onCancel: () => void;
};

export default function MapConnectPicker({ pending, allowedTypes, onPick, onCancel }: Props) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    el.style.left = `${Math.max(8, Math.min(pending.x, window.innerWidth - width - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(pending.y, window.innerHeight - height - 8))}px`;
    el.querySelector("button")?.focus();
  }, [pending]);

  return (
    <>
      <div className="tln-picker-backdrop" aria-hidden="true" onClick={onCancel} />
      <div
        ref={box}
        className="tln-picker"
        role="dialog"
        aria-label="Connection type"
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.stopPropagation();
          onCancel();
        }}
      >
        <div className="tln-picker__title">Connection type</div>
        {!allowedTypes.length && (
          <div className="tln-picker__none">No legal connection for this pair.</div>
        )}
        {allowedTypes.map((type) => (
          <button key={type} className="tln-picker__opt" onClick={() => onPick(type)}>
            {type.replaceAll("_", " ")}
          </button>
        ))}
        <button className="tln-picker__opt" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </>
  );
}
