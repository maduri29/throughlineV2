import { CalendarDays, ListOrdered, Plus, Search, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useGraphStore } from "../store";
import type { SequenceItem } from "../data/fountain";
import { SequenceGroupLane } from "./timeline/SequenceGroupLane";
import { SequenceSceneCard } from "./timeline/SequenceSceneCard";
import { SequenceSceneEditor } from "./timeline/SequenceSceneEditor";
import {
  chronologyBuckets,
  storyDayLabel,
  sceneCountLabel,
  type DraftFilter,
} from "./timeline/timelineModel";
import { useSequenceDragAndDrop } from "./timeline/useSequenceDragAndDrop";
import { useSequenceWorkspace } from "./timeline/useSequenceWorkspace";
import "./sequence-board.css";

type TimelineMode = "screenplay" | "chronology";

export default function TimelineView({ onScript }: { onScript: () => void }) {
  const ws = useSequenceWorkspace();
  const [mode, setMode] = useState<TimelineMode>("screenplay");
  const listRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const state = useGraphStore.getState();
  const filtered = Boolean(ws.lowerQuery || ws.status !== "all" || ws.filter !== "all");
  const canDrag = mode === "screenplay" && !filtered;
  const dnd = useSequenceDragAndDrop(canDrag, boardRef);
  const days = useMemo(() => chronologyBuckets(ws.matching), [ws.matching]);
  const { matching, groupFor } = ws;
  const groups = useMemo(() => {
    const grouped = new Map<string, SequenceItem[]>();
    for (const item of matching) {
      const id = groupFor(item.container);
      const current = grouped.get(id);
      if (current) current.push(item);
      else grouped.set(id, [item]);
    }
    return grouped;
  }, [matching, groupFor]);

  if (!ws.project) return null;
  const project = ws.project;
  const scheduled = ws.sequence.filter(({ scene }) => scene.storyTime?.storyDay != null).length;
  const stops =
    mode === "screenplay"
      ? ws.visibleGroups
          .filter(
            (group) =>
              (ws.filter === "all" || ws.filter === group.id) &&
              (!(ws.lowerQuery || ws.status !== "all") || groups.has(group.id)),
          )
          .map((group) => ({
            id: group.id,
            title:
              group.id === project.id
                ? ws.groups.length === 1
                  ? "Your scenes"
                  : "Ungrouped"
                : group.title,
            count: groups.get(group.id)?.length ?? 0,
          }))
      : days.map(([day, items]) => ({
          id: String(day),
          title: storyDayLabel(day),
          count: items.length,
        }));
  const jumpTo = (id: string) => {
    const selector = mode === "screenplay" ? "[data-sequence-id]" : "[data-story-day]";
    const destination = [...(listRef.current?.querySelectorAll<HTMLElement>(selector) ?? [])].find(
      (el) => (el.dataset.sequenceId ?? el.dataset.storyDay) === id,
    );
    destination?.focus({ preventScroll: true });
    destination?.scrollIntoView({ block: "start" });
  };
  const switchMode = (next: TimelineMode) => {
    setMode(next);
    listRef.current?.scrollTo(0, 0);
  };
  const focusEditor = (title = false) => {
    requestAnimationFrame(() => {
      boardRef.current
        ?.querySelector<HTMLElement>(title ? "#tln-inspector-title" : ".sb-close")
        ?.focus({ preventScroll: true });
    });
  };
  const selectScene = (id: string) => {
    returnFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    state.select([id]);
    focusEditor();
  };
  const addScene = (groupId: string) => {
    returnFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (ws.add(groupId)) focusEditor(true);
  };
  const closeEditor = () => {
    state.select([]);
    requestAnimationFrame(() => {
      const trigger = returnFocus.current;
      if (trigger?.isConnected && trigger.getClientRects().length)
        trigger.focus({ preventScroll: true });
      else boardRef.current?.querySelector<HTMLElement>(".sb-mode [aria-pressed='true']")?.focus();
    });
  };

  return (
    <section
      ref={boardRef}
      className={`sequence-board${ws.selected ? " has-editor" : ""}`}
      aria-label="Sequence board"
    >
      <header className="sequence-board__header">
        <div className="sb-hero-copy">
          <span className="sequence-board__eyebrow">
            <span aria-hidden="true" /> Story planning
          </span>
          <h2>Timeline</h2>
          <p>Plan the cut. Check when it happens.</p>
        </div>
        <div className="sb-hero-right">
          <div className="sb-metrics">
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
          <button
            className="sb-primary"
            onClick={() =>
              addScene(
                ws.filter !== "all"
                  ? ws.filter
                  : ws.selected
                    ? ws.selectedGroup
                    : (ws.visibleGroups.find((g) => g.id !== project.id)?.id ?? project.id),
              )
            }
          >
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
              value={ws.query}
              onChange={(event) => ws.setQuery(event.target.value)}
            />
            {ws.query && (
              <button aria-label="Clear scene search" onClick={() => ws.setQuery("")}>
                <X size={15} />
              </button>
            )}
          </label>
          <select
            className="sb-filter-select"
            aria-label="Filter by sequence"
            value={ws.filter}
            onChange={(event) => ws.setFilter(event.target.value)}
          >
            <option value="all">All sequences</option>
            {ws.visibleGroups
              .filter((group) => group.id !== project.id || ws.groups.length > 1)
              .map((group) => (
                <option key={group.id} value={group.id}>
                  {group.id === project.id ? "Ungrouped" : group.title}
                </option>
              ))}
          </select>
          <select
            className="sb-filter-select"
            aria-label="Filter by draft status"
            value={ws.status}
            onChange={(event) => ws.setStatus(event.target.value as DraftFilter)}
          >
            <option value="all">Any status</option>
            <option value="outline">Needs a draft</option>
            <option value="drafted">Drafted</option>
            <option value="review">Needs work</option>
          </select>
          {mode === "screenplay" && (
            <button
              className="sb-quiet sb-new-trigger"
              onClick={() => ws.setAddingGroup(!ws.addingGroup)}
              aria-expanded={ws.addingGroup}
            >
              + New sequence
            </button>
          )}
        </div>
      </div>

      {mode === "screenplay" && ws.addingGroup && (
        <form
          className="sequence-board__new"
          onSubmit={(event) => {
            event.preventDefault();
            ws.createGroup();
          }}
        >
          <input
            autoFocus
            aria-label="New sequence name"
            placeholder="Name the sequence"
            value={ws.groupName}
            onChange={(event) => ws.setGroupName(event.target.value)}
            required
            maxLength={100}
          />
          <button className="sb-primary" disabled={!ws.groupName.trim()}>
            Add sequence
          </button>
          <button type="button" className="sb-quiet" onClick={() => ws.setAddingGroup(false)}>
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
                ? `${ws.matching.length} of ${sceneCountLabel(ws.sequence.length)}`
                : sceneCountLabel(ws.matching.length)}
            </span>
          </div>

          {filtered && !ws.matching.length ? (
            <div className="sb-empty">
              <h3>No matching scenes</h3>
              <p>Try a different search or reset the filters.</p>
              <button className="sb-quiet" onClick={ws.resetFilters}>
                Show all scenes
              </button>
            </div>
          ) : mode === "screenplay" ? (
            <div className="sequence-board__groups">
              {ws.visibleGroups
                .filter((g) => ws.filter === "all" || ws.filter === g.id)
                .map((group) => {
                  const items = groups.get(group.id) ?? [];
                  if ((ws.lowerQuery || ws.status !== "all") && !items.length) return null;
                  const isShut = ws.collapsed.includes(group.id) && !filtered;
                  const index = ws.groups.indexOf(group);
                  return (
                    <SequenceGroupLane
                      key={group.id}
                      group={group}
                      groupIndex={index}
                      isShut={isShut}
                      isUngrouped={group.id === project.id}
                      isSingleGroup={ws.groups.length === 1}
                      canMoveEarlier={index > 1}
                      canMoveLater={index < ws.groups.length - 1}
                      items={items}
                      total={ws.sequenceCounts.get(group.id) ?? 0}
                      numbers={ws.sceneNumbers}
                      locations={ws.locations}
                      selectedId={ws.selected?.id}
                      draggingId={dnd.dragging}
                      dropTargetId={dnd.target?.beforeId}
                      isDropLane={dnd.target?.containerId === group.id && !dnd.target.beforeId}
                      canDrag={canDrag}
                      onToggleCollapse={() => {
                        if (filtered) return;
                        ws.setCollapsed((v) =>
                          isShut ? v.filter((id) => id !== group.id) : [...v, group.id],
                        );
                      }}
                      collapseDisabled={filtered}
                      onMoveGroup={(dir) => ws.moveGroup(group.id, dir)}
                      onRenameGroup={(title) => state.patchNode(group.id, { title })}
                      onSelectScene={selectScene}
                      onStartDrag={dnd.start}
                      onAddScene={() => addScene(group.id)}
                      onDeleteGroup={(id) => {
                        state.deleteNodes([id]);
                        ws.setFilter("all");
                      }}
                    />
                  );
                })}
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
                        ].filter((part): part is string => Boolean(part))}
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
          )}
        </div>
        <SequenceSceneEditor
          key={ws.selected?.id ?? "empty"}
          selected={ws.selected}
          sceneNumber={ws.selected ? (ws.sceneNumbers.get(ws.selected.id) ?? 0) : 0}
          groups={ws.groups}
          projectId={project.id}
          selectedGroup={ws.selectedGroup}
          siblings={ws.siblings}
          selectedIndex={ws.selectedIndex}
          onClose={closeEditor}
          onScript={onScript}
          onPatch={(id, patch) => state.patchNode(id, patch)}
          onMoveScene={(sceneId, containerId, beforeId) =>
            state.moveScene(sceneId, containerId, beforeId)
          }
          onForceSave={async () => {
            await state.forceSave();
            return useGraphStore.getState().status !== "error";
          }}
          stops={stops}
          onJump={jumpTo}
          mode={mode}
          onFilterChange={ws.setFilter}
          onDeleteScene={(id) => state.deleteNodes([id])}
        />
      </div>
    </section>
  );
}
