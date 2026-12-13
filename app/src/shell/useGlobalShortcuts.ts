import { useEffect } from "react";

export function useGlobalShortcuts({
  onSave,
  onTogglePalette,
  onUndo,
  onRedo,
}: {
  onSave: () => void | Promise<void>;
  onTogglePalette: () => void;
  onUndo: () => void;
  onRedo: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === "s") {
        e.preventDefault();
        void onSave();
      } else if (k === "k") {
        e.preventDefault();
        onTogglePalette();
      } else if (
        e.defaultPrevented ||
        (e.target instanceof HTMLElement &&
          e.target.closest('input, textarea, select, [contenteditable="true"], [role="textbox"]'))
      ) {
        return;
      } else if (k === "z" && !e.shiftKey) {
        e.preventDefault();
        onUndo();
      } else if ((k === "z" && e.shiftKey) || k === "y") {
        e.preventDefault();
        onRedo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onSave, onTogglePalette, onUndo, onRedo]);
}
