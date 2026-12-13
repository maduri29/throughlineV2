import { useCallback, useEffect, useRef, useState } from "react";
import { useGraphStore } from "../../store";

function commit(id: string, buffers: Record<string, string>) {
  const buf = buffers[id];
  const { nodes, patchNode } = useGraphStore.getState();
  if (buf !== undefined && nodes[id] && nodes[id].fountain !== buf)
    patchNode(id, { fountain: buf });
}

export function useScriptBuffers(sceneId: string | null) {
  const [buffers, setBuffers] = useState<Record<string, string>>({});
  const bufRef = useRef(buffers);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    bufRef.current = buffers;
  }, [buffers]);
  const flushScene = useCallback((id: string) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    if (bufRef.current[id] === undefined) return;
    commit(id, bufRef.current);
    setBuffers((b) => {
      if (!(id in b)) return b;
      const next = { ...b };
      delete next[id];
      return next;
    });
  }, []);
  const scheduleScene = useCallback(
    (id: string, text: string) => {
      bufRef.current = { ...bufRef.current, [id]: text };
      setBuffers((b) => ({ ...b, [id]: text }));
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
    window.addEventListener("throughline:flush-script", flushAll);
    return () => window.removeEventListener("throughline:flush-script", flushAll);
  }, [flushScene]);
  useEffect(
    () => () => {
      if (sceneId) flushScene(sceneId);
    },
    [sceneId, flushScene],
  );
  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach((t, id) => {
        clearTimeout(t);
        commit(id, bufRef.current);
      });
      pending.clear();
    };
  }, []);
  return { buffers, scheduleScene, flushScene };
}
