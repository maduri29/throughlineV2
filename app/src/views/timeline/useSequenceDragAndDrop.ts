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
    const hit = (event: globalThis.PointerEvent): DropTarget | null => {
      const el = document.elementFromPoint(event.clientX, event.clientY);
      if (!el || !board.current?.contains(el)) return null;
      const lane = el.closest<HTMLElement>("[data-sequence-id]");
      if (!lane?.dataset.sequenceId) return null;
      const card = el.closest<HTMLElement>("[data-scene-id]");
      if (card?.dataset.sceneId === gesture.id) return null;
      return { containerId: lane.dataset.sequenceId, beforeId: card?.dataset.sceneId };
    };
    const cancel = () => {
      setGesture(null);
      setDragging(null);
      setTarget(null);
    };
    const move = (event: globalThis.PointerEvent) => {
      if (event.pointerId !== gesture.pointerId) return;
      moved ||= Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) >= 5;
      if (!moved) return;
      setDragging(gesture.id);
      setTarget(hit(event));
    };
    const finish = (event: globalThis.PointerEvent) => {
      if (event.pointerId !== gesture.pointerId) return;
      const drop = moved ? hit(event) : null;
      if (drop) useGraphStore.getState().moveScene(gesture.id, drop.containerId, drop.beforeId);
      cancel();
    };
    const onCancel = (event: globalThis.PointerEvent) => {
      if (event.pointerId === gesture.pointerId) cancel();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancel();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", key);
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", key);
      window.removeEventListener("blur", cancel);
    };
  }, [board, enabled, gesture]);

  return {
    dragging: enabled ? dragging : null,
    target: enabled ? target : null,
    start: (id: string, event: PointerEvent<HTMLElement>) => {
      if (!enabled || !event.isPrimary || event.button !== 0) return;
      event.preventDefault();
      setTarget(null);
      setDragging(null);
      setGesture({ id, pointerId: event.pointerId, x: event.clientX, y: event.clientY });
    },
  };
}
