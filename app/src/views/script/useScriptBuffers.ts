import { useCallback, useEffect, useRef, useState } from "react";
import { useGraphStore } from "../../store";

const flushers = new Set<() => void>();
export const flushPendingScripts = () => flushers.forEach((fn) => fn());

function commit(id: string, buffers: Record<string, string>) {
  const buf = buffers[id];
  const { nodes, patchNode } = useGraphStore.getState();
  if (buf !== undefined && nodes[id] && nodes[id].fountain !== buf)
    patchNode(id, { fountain: buf });
}

export function useScriptBuffers(sceneId: string | null) {
  const [buffers, setBuffers] = useState<Record<string, string>>({});
  const bufRef = useRef<Record<string, string>>({});
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const flushScene = useCallback((id: string) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    if (bufRef.current[id] === undefined) return;
    commit(id, bufRef.current);
    const next = { ...bufRef.current };
    delete next[id];
    bufRef.current = next;
    setBuffers(next);
  }, []);

  const scheduleScene = useCallback(
    (id: string, text: string) => {
      const next = { ...bufRef.current, [id]: text };
      bufRef.current = next;
      setBuffers(next);
      clearTimeout(timers.current.get(id));
      timers.current.set(
        id,
        setTimeout(() => flushScene(id), 600),
      );
    },
    [flushScene],
  );

  useEffect(() => {
    const flushAll = () => Object.keys(bufRef.current).forEach(flushScene);
    const pending = timers.current;
    flushers.add(flushAll);
    return () => {
      flushers.delete(flushAll);
      pending.forEach((t, id) => {
        clearTimeout(t);
        commit(id, bufRef.current);
      });
      pending.clear();
    };
  }, [flushScene]);

  useEffect(
    () => () => {
      if (sceneId) flushScene(sceneId);
    },
    [sceneId, flushScene],
  );

  return { buffers, scheduleScene, flushScene };
}
