import type { ToastItem } from "./mapLayout";

export default function MapToastOverlay(p: { toasts: ToastItem[]; onUndo: (key: number) => void }) {
  if (!p.toasts.length) return null;
  return (
    <div className="tln-toast-wrap">
      {p.toasts.map((t) => (
        <div key={t.key} className="tln-toast">
          <span>{t.label}</span>
          <button onClick={() => p.onUndo(t.key)}>Undo</button>
        </div>
      ))}
    </div>
  );
}
