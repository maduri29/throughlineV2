import { useEffect, useRef, useState } from "react";
import { useGraphStore } from "../../store";
import { dbGetAll } from "../../data/idb";
import { summarizeStories, type StoryStats } from "../../data/library";
import type { StoryCopyResult } from "../../data/storyCopies";
import type { GraphEdge, GraphNode } from "../../types";

export function useStoryLibrary(onOpen: (id: string, view?: "script") => void) {
  const projects = useGraphStore((s) => s.projects);
  const projectId = useGraphStore((s) => s.projectId);
  const durability = useGraphStore((s) => s.durability);
  const [stats, setStats] = useState<Record<string, StoryStats>>({});
  const [statsError, setStatsError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [nodes, edges] = await Promise.all([
          dbGetAll<GraphNode>("nodes"),
          dbGetAll<GraphEdge>("edges"),
        ]);
        if (cancelled) return;
        const nextStats = summarizeStories(projects, nodes, edges);
        if (!cancelled) {
          setStats(nextStats);
          setStatsError(null);
        }
      } catch {
        if (!cancelled)
          setStatsError("Story counts are unavailable. You can still open your stories.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projects]);

  async function run<T>(label: string, op: () => Promise<T>): Promise<T | null> {
    if (busy.current) return null;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      return await op();
    } catch (cause) {
      setError(`${label}: ${cause instanceof Error ? cause.message : String(cause)}`);
      return null;
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const runOk = async (label: string, op: () => Promise<void>) =>
    (await run(label, async () => {
      await op();
      return true;
    })) === true;

  return {
    projects,
    projectId,
    durability,
    stats,
    statsError,
    error,
    pending,
    clearError: () => setError(null),
    rename: (id: string, title: string) =>
      runOk("Could not rename story", () => useGraphStore.getState().renameProject(id, title)),
    duplicate: (id: string, title: string): Promise<StoryCopyResult | null> =>
      run("Could not duplicate story", () => useGraphStore.getState().duplicateProject(id, title)),
    remove: (id: string) =>
      runOk("Could not delete project", () => useGraphStore.getState().deleteProject(id)),
    create: (title: string, movie?: { author: string }) =>
      runOk("Could not create story", async () =>
        onOpen(await useGraphStore.getState().createProject(title.trim(), movie)),
      ),
    open: (id: string, view?: "script") =>
      runOk("Could not open story", async () => {
        await useGraphStore.getState().switchProject(id);
        onOpen(id, view);
      }),
    sample: () =>
      runOk("Could not open sample", async () => {
        const id = await useGraphStore.getState().openSample();
        if (id) onOpen(id);
      }),
    importBackup: (file: File) =>
      runOk("Could not import backup", async () => {
        const issue = await useGraphStore.getState().importProject(await file.text());
        if (issue) throw new Error(issue);
      }),
  };
}
