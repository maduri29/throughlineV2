import { useEffect, useState, type PointerEvent, type RefObject } from "react";
import { useGraphStore } from "../../store";

type DropTarget = { containerId: string; beforeId?: string };
type Gesture = { id: string; pointerId: number; x: number; y: number };

export function useSequenceDragAndDrop(enabled: boolean, board: RefObject<HTMLElement | null>) {
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const [target, setTarget] = useState<DropTarget | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || !gesture) return;
    let moved = false;
    const ac = new AbortController();
    const on = <K extends keyof WindowEventMap>(t: K, fn: (e: WindowEventMap[K]) => void) =>
      window.addEventListener(t, fn, { signal: ac.signal });
    const hit = (e: globalThis.PointerEvent): DropTarget | null => {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const lane =
        el && board.current?.contains(el) ? el.closest<HTMLElement>("[data-sequence-id]") : null;
      if (!lane?.dataset.sequenceId) return null;
      const card = el!.closest<HTMLElement>("[data-scene-id]");
      if (card?.dataset.sceneId === gesture.id) return null;
      return { containerId: lane.dataset.sequenceId, beforeId: card?.dataset.sceneId };
    };
    const cancel = () => {
      setGesture(null);
      setDragging(null);
      setTarget(null);
    };
    on("pointermove", (e) => {
      if (e.pointerId !== gesture.pointerId) return;
      if (!moved) {
        if (Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) < 5) return;
        moved = true;
        setDragging(gesture.id);
      }
      const next = hit(e);
      setTarget((prev) =>
        prev?.containerId === next?.containerId && prev?.beforeId === next?.beforeId ? prev : next,
      );
    });
    on("pointerup", (e) => {
      if (e.pointerId !== gesture.pointerId) return;
      const drop = moved ? hit(e) : null;
      if (drop) useGraphStore.getState().moveScene(gesture.id, drop.containerId, drop.beforeId);
      cancel();
    });
    on("pointercancel", (e) => e.pointerId === gesture.pointerId && cancel());
    on("keydown", (e) => e.key === "Escape" && cancel());
    on("blur", cancel);
    return () => ac.abort();
  }, [board, enabled, gesture]);

  return {
    dragging: enabled ? dragging : null,
    target: enabled ? target : null,
    start: (id: string, e: PointerEvent<HTMLElement>) => {
      if (!enabled || !e.isPrimary || e.button !== 0) return;
      e.preventDefault();
      setTarget(null);
      setDragging(null);
      setGesture({ id, pointerId: e.pointerId, x: e.clientX, y: e.clientY });
    },
  };
}

export type SequenceDragAndDrop = ReturnType<typeof useSequenceDragAndDrop>;
