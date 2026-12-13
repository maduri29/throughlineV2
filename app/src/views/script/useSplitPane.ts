import { useCallback, useRef, useState } from "react";

const MIN = 15;
const MAX = 85;
const KEYS: Record<string, (v: number) => number> = {
  ArrowLeft: (v) => Math.max(MIN, v - 5),
  ArrowRight: (v) => Math.min(MAX, v + 5),
  Home: () => MIN,
  End: () => MAX,
};

export function useSplitPane(initialPct = 50) {
  const [splitPct, setSplitPct] = useState(initialPct);
  const [collapsed, setCollapsed] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const onDividerKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    const op = KEYS[e.key];
    if (!op) return;
    setSplitPct(op);
    e.preventDefault();
  }, []);
  const onDividerDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    const move = (ev: MouseEvent) => {
      const r = wrapRef.current?.getBoundingClientRect();
      if (r?.width)
        setSplitPct(Math.min(MAX, Math.max(MIN, ((ev.clientX - r.left) / r.width) * 100)));
    };
    const up = () => {
      removeEventListener("mousemove", move);
      removeEventListener("mouseup", up);
    };
    addEventListener("mousemove", move);
    addEventListener("mouseup", up);
  }, []);
  return { splitPct, collapsed, setCollapsed, wrapRef, onDividerDown, onDividerKeyDown };
}
