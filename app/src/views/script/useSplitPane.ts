import { useCallback, useRef, useState } from "react";

const MIN = 15;
const MAX = 85;
const KEYS: Record<string, (v: number) => number> = {
  ArrowLeft: (v) => Math.max(MIN, v - 5),
  ArrowRight: (v) => Math.min(MAX, v + 5),
  Home: () => MIN,
  End: () => MAX,
};

export function useSplitPane(initiallyCollapsed: boolean) {
  const [splitPct, setSplitPct] = useState(50);
  const [collapsed, setCollapsed] = useState(initiallyCollapsed);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const onDividerKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    const op = KEYS[e.key];
    if (!op) return;
    setSplitPct(op);
    e.preventDefault();
  }, []);
  const onDividerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect?.width) return;
    e.preventDefault();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) =>
      setSplitPct(Math.min(MAX, Math.max(MIN, ((ev.clientX - rect.left) / rect.width) * 100)));
    const up = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
      target.removeEventListener("pointercancel", up);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
    target.addEventListener("pointercancel", up);
  }, []);
  return { splitPct, collapsed, setCollapsed, wrapRef, onDividerDown, onDividerKeyDown };
}
