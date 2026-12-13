import { CalendarDays, ListOrdered, Plus, Search, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useGraphStore } from "../store";
import { SequenceGroupLane } from "./timeline/SequenceGroupLane";
import { SequenceSceneCard } from "./timeline/SequenceSceneCard";
import { SequenceSceneEditor } from "./timeline/SequenceSceneEditor";
import {
  chronologyBuckets,
  sceneCountLabel,
  storyDayLabel,
  type DraftFilter,
} from "./timeline/timelineModel";
import { useSequenceDragAndDrop } from "./timeline/useSequenceDragAndDrop";
import { useSequenceWorkspace } from "./timeline/useSequenceWorkspace";
import "./sequence-board.css";

export default function TimelineView({ onScript }: { onScript: () => void }) {
  const ws = useSequenceWorkspace();
  const [mode, setMode] = useState<"screenplay" | "chronology">("screenplay");
  const [newSeq, setNewSeq] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  const { filters, matching, grouped } = ws;
  const filtered = Boolean(ws.lowerQuery || filters.status !== "all" || filters.group !== "all");
  const canDrag = mode === "screenplay" && !filtered;
  const dnd = useSequenceDragAndDrop(canDrag, boardRef);
  const days = useMemo(() => chronologyBuckets(matching), [matching]);

  const project = ws.project;
  if (!project) return null;

  const scheduled = ws.sequence.filter(({ scene }) => scene.storyTime?.storyDay != null).length;
  const hasSearchOrStatus = Boolean(ws.lowerQuery || filters.status !== "all");
  const shownGroups = ws.visibleGroups.filter(
    (g) =>
      (filters.group === "all" || filters.group === g.id) &&
      (!hasSearchOrStatus || grouped.has(g.id)),
  );
  const stops =
    mode === "screenplay"
      ? shownGroups.map((g) => ({
          id: g.id,
          title:
            g.id === project.id ? (ws.groups.length === 1 ? "Your scenes" : "Ungrouped") : g.title,
          count: grouped.get(g.id)?.length ?? 0,
        }))
      : days.map(([day, items]) => ({
          id: String(day),
          title: storyDayLabel(day),
          count: items.length,
        }));

  const jumpTo = (id: string) => {
    const sel = mode === "screenplay" ? "[data-sequence-id]" : "[data-story-day]";
    const el = [...(listRef.current?.querySelectorAll<HTMLElement>(sel) ?? [])].find(
      (n) => (n.dataset.sequenceId ?? n.dataset.storyDay) === id,
    );
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: "start" });
  };
  const openEditor = (title: boolean) => {
    returnFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    requestAnimationFrame(() =>
      boardRef.current
        ?.querySelector<HTMLElement>(title ? "#tln-inspector-title" : ".sb-close")
        ?.focus({ preventScroll: true }),
    );
  };
  const selectScene = (id: string) => (useGraphStore.getState().select([id]), openEditor(false));
  const addScene = (groupId: string) => ws.add(groupId) && openEditor(true);
  const closeEditor = () => {
    useGraphStore.getState().select([]);
    requestAnimationFrame(() => {
      const t = returnFocus.current;
      if (t?.isConnected && t.getClientRects().length) t.focus({ preventScroll: true });
      else boardRef.current?.querySelector<HTMLElement>(".sb-mode [aria-pressed='true']")?.focus();
    });
  };
  const switchMode = (next: "screenplay" | "chronology") => (
    setMode(next),
    listRef.current?.scrollTo(0, 0)
  );
  const targetGroupId =
    filters.group !== "all"
      ? filters.group
      : ws.selected
        ? ws.selectedGroup
        : (ws.visibleGroups.find((g) => g.id !== project.id)?.id ?? project.id);

  const boardBody =
    filtered && !matching.length ? (
      <div className="sb-empty">
        <h3>No matching scenes</h3>
        <p>Try a different search or reset the filters.</p>
        <button className="sb-quiet" onClick={ws.resetFilters}>
          Show all scenes
        </button>
      </div>
    ) : mode === "screenplay" ? (
      <div className="sequence-board__groups">
        {shownGroups.map((group) => (
          <SequenceGroupLane
            key={group.id}
            ws={ws}
            dnd={dnd}
            group={group}
            canDrag={canDrag}
            filtered={filtered}
            onSelectScene={selectScene}
            onAddScene={() => addScene(group.id)}
          />
        ))}
      </div>
    ) : days.length ? (
      <div className="sb-chronology">
        {days.map(([day, items]) => (
          <section
            key={String(day)}
            className="sb-day"
            aria-label={storyDayLabel(day)}
            data-story-day={String(day)}
            tabIndex={-1}
          >
            <header>
              <h3>{storyDayLabel(day)}</h3>
              <span>{sceneCountLabel(items.length)}</span>
            </header>
            <ol>
              {items.map(({ scene, container }) => (
                <SequenceSceneCard
                  key={scene.id}
                  scene={scene}
                  number={ws.sceneNumbers.get(scene.id) ?? 0}
                  isSelected={ws.selected?.id === scene.id}
                  onSelect={() => selectScene(scene.id)}
                  metadata={[
                    scene.storyTime?.tod,
                    scene.storyTime?.eraLabel,
                    ws.locations.get(scene.id),
                    container?.type === "episode" ? container.title : null,
                  ]}
                />
              ))}
            </ol>
          </section>
        ))}
      </div>
    ) : (
      <div className="sb-empty">
        <h3>No scenes to schedule yet</h3>
        <p>Add a scene, then give it a story day in the editor.</p>
      </div>
    );

  return (
    <section
      ref={boardRef}
      className={`sequence-board${ws.selected ? " has-editor" : ""}`}
      aria-label="Sequence board"
    >
      <header className="sequence-board__header lens-masthead">
        <div className="sb-hero-copy">
          <h2>Timeline</h2>
          <p>Plan the cut. Check when it happens.</p>
        </div>
        <div className="sb-hero-right">
          <div className="lens-masthead__counts">
            <div>
              <strong>{ws.sequence.length}</strong>
              <span>Scenes</span>
            </div>
            <div>
              <strong>{ws.drafted}</strong>
              <span>Drafted</span>
            </div>
            <div>
              <strong>{scheduled}</strong>
              <span>Scheduled</span>
            </div>
          </div>
          <button className="sb-primary" onClick={() => addScene(targetGroupId)}>
            <Plus size={16} aria-hidden="true" /> Add scene
          </button>
        </div>
      </header>

      <div className="sb-toolbar">
        <div className="sb-mode" role="group" aria-label="Timeline view">
          <button aria-pressed={mode === "screenplay"} onClick={() => switchMode("screenplay")}>
            <ListOrdered size={16} aria-hidden="true" /> Screenplay order
          </button>
          <button aria-pressed={mode === "chronology"} onClick={() => switchMode("chronology")}>
            <CalendarDays size={16} aria-hidden="true" /> Story chronology
          </button>
        </div>
        <div className="sb-tools">
          <label className="sb-search">
            <Search size={16} aria-hidden="true" />
            <input
              aria-label="Find a scene"
              placeholder="Find a scene…"
              value={filters.query}
              onChange={(e) => ws.patchFilter({ query: e.target.value })}
            />
            {filters.query && (
              <button aria-label="Clear scene search" onClick={() => ws.patchFilter({ query: "" })}>
                <X size={15} />
              </button>
            )}
          </label>
          <select
            className="sb-filter-select"
            aria-label="Filter by sequence"
            value={filters.group}
            onChange={(e) => ws.patchFilter({ group: e.target.value })}
          >
            <option value="all">All sequences</option>
            {ws.visibleGroups
              .filter((g) => g.id !== project.id || ws.groups.length > 1)
              .map((g) => (
                <option key={g.id} value={g.id}>
                  {g.id === project.id ? "Ungrouped" : g.title}
                </option>
              ))}
          </select>
          <select
            className="sb-filter-select"
            aria-label="Filter by draft status"
            value={filters.status}
            onChange={(e) => ws.patchFilter({ status: e.target.value as DraftFilter })}
          >
            <option value="all">Any status</option>
            <option value="outline">Needs a draft</option>
            <option value="drafted">Drafted</option>
            <option value="review">Needs work</option>
          </select>
          {mode === "screenplay" && (
            <button
              className="sb-quiet sb-new-trigger"
              onClick={() => setNewSeq(newSeq === null ? "" : null)}
              aria-expanded={newSeq !== null}
            >
              + New sequence
            </button>
          )}
        </div>
      </div>

      {mode === "screenplay" && newSeq !== null && (
        <form
          className="sequence-board__new"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newSeq.trim()) return;
            useGraphStore.getState().addNodeOfType("episode", newSeq.trim());
            setNewSeq(null);
            ws.resetFilters();
          }}
        >
          <input
            autoFocus
            aria-label="New sequence name"
            placeholder="Name the sequence"
            value={newSeq}
            onChange={(e) => setNewSeq(e.target.value)}
            required
            maxLength={100}
          />
          <button className="sb-primary" disabled={!newSeq.trim()}>
            Add sequence
          </button>
          <button type="button" className="sb-quiet" onClick={() => setNewSeq(null)}>
            Cancel
          </button>
        </form>
      )}

      <div className="sb-workspace">
        <div className="sb-list" ref={listRef}>
          <div className="sb-list-caption">
            <div>
              <strong>{mode === "screenplay" ? "Sequence board" : "By story day"}</strong>
              <span>
                {mode === "screenplay"
                  ? filtered
                    ? "Clear filters to drag scenes."
                    : "Drag a scene number or use the editor to move it."
                  : "Earlier days first. Scene numbers still show screenplay order."}
              </span>
            </div>
            <span className="sb-result-count" role="status">
              {filtered
                ? `${matching.length} of ${sceneCountLabel(ws.sequence.length)}`
                : sceneCountLabel(matching.length)}
            </span>
          </div>
          {boardBody}
        </div>
        <SequenceSceneEditor
          key={ws.selected?.id ?? "empty"}
          ws={ws}
          mode={mode}
          stops={stops}
          onJump={jumpTo}
          onClose={closeEditor}
          onScript={onScript}
        />
      </div>
    </section>
  );
}
