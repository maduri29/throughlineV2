import { useEffect, useRef, type MouseEventHandler, type RefObject } from "react";
import type { SequenceItem } from "../../data/fountain";
import type { GraphNode } from "../../types";

export type { SequenceItem };
export const bem = (base: string, on?: boolean, mod = "--active") =>
  on ? `${base} ${base}${mod}` : base;
export const btn = (
  className: string,
  onClick?: MouseEventHandler<HTMLButtonElement>,
  label?: string,
  disabled?: boolean,
) => ({ type: "button" as const, className, onClick, title: label, "aria-label": label, disabled });

export function sceneLocation(scene: GraphNode, locations: Map<string, string>): string | null {
  const title = scene.title.trim();
  const lower = title.toLowerCase();
  return (
    locations.get(scene.id) ??
    (title && !lower.startsWith("new scene") && lower !== "untitled scene" ? title : null)
  );
}

export function groupSequence<T>(
  sequence: SequenceItem[],
  fallback: string,
  build: (item: SequenceItem, i: number, epI: number, id: string, title: string) => T | null,
) {
  const groups = new Map<string, { id: string; title: string; items: T[] }>();
  const counts = new Map<string, number>();
  sequence.forEach((item, i) => {
    const id = item.container?.id ?? "standalone";
    const title = item.container?.title ?? fallback;
    const epI = counts.get(id) ?? 0;
    counts.set(id, epI + 1);
    const entry = build(item, i, epI, id, title);
    if (!entry) return;
    const grp = groups.get(id) ?? { id, title, items: [] };
    grp.items.push(entry);
    groups.set(id, grp);
  });
  return [...groups.values()];
}

export function useOutsideClose(
  active: boolean,
  ref: RefObject<HTMLElement | null>,
  onClose: () => void,
  withEscape = true,
  event: "mousedown" | "pointerdown" = "mousedown",
) {
  const cb = useRef(onClose);
  useEffect(() => {
    cb.current = onClose;
  });
  useEffect(() => {
    if (!active) return;
    const down = (e: Event) => {
      if (ref.current && !ref.current.contains(e.target as Node)) cb.current();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") cb.current();
    };
    window.addEventListener(event, down);
    if (withEscape) window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener(event, down);
      if (withEscape) window.removeEventListener("keydown", key);
    };
  }, [active, ref, withEscape, event]);
}
