import type { FocusEvent } from "react";
import { useGraphStore } from "../../store";
import type { GraphNode } from "../../types";
import { sceneCountLabel, storyDayLabel } from "./timelineModel";
import { SequenceSceneCard } from "./SequenceSceneCard";
import type { SequenceDragAndDrop } from "./useSequenceDragAndDrop";
import type { SequenceWorkspace } from "./useSequenceWorkspace";

type Props = {
  ws: SequenceWorkspace;
  dnd: SequenceDragAndDrop;
  group: GraphNode;
  canDrag: boolean;
  filtered: boolean;
  onSelectScene: (id: string) => void;
  onAddScene: () => void;
};

export function SequenceGroupLane(p: Props) {
  const { ws, dnd, group, canDrag, filtered, onSelectScene, onAddScene } = p;
  const store = useGraphStore.getState();
  const groupIndex = ws.groups.indexOf(group);
  const items = ws.grouped.get(group.id) ?? [];
  const isShut = ws.collapsed.includes(group.id) && !filtered;
  const isUngrouped = group.id === ws.project?.id;
  const total = ws.sequenceCounts.get(group.id) ?? 0;
  const isDropLane = dnd.target?.containerId === group.id && !dnd.target.beforeId;

  const onToggle = () =>
    !filtered &&
    ws.setCollapsed((v) => (isShut ? v.filter((id) => id !== group.id) : [...v, group.id]));
  const onRenameBlur = ({ currentTarget: input }: FocusEvent<HTMLInputElement>) => {
    const title = input.value.trim();
    input.value = title || group.title;
    if (title && title !== group.title) store.patchNode(group.id, { title });
  };
  const onDelete = () => {
    if (!window.confirm(`Delete the empty sequence "${group.title}"?`)) return;
    store.deleteNodes([group.id]);
    ws.patchFilter({ group: "all" });
  };

  return (
    <section
      className={`sequence-board__group${isDropLane ? " is-drop-lane" : ""}`}
      data-sequence-id={group.id}
      tabIndex={-1}
      aria-label={isUngrouped ? "Ungrouped scenes" : group.title}
    >
      <header>
        <button
          className="sb-collapse"
          aria-label={`${isShut ? "Expand" : "Collapse"} ${group.title}`}
          aria-expanded={!isShut}
          disabled={filtered}
          onClick={onToggle}
        >
          {isShut ? "▸" : "▾"}
        </button>
        <span className="sb-group-index" aria-hidden="true">
          {isUngrouped ? "—" : String(groupIndex).padStart(2, "0")}
        </span>
        {isUngrouped ? (
          <h3>{ws.groups.length === 1 ? "Your scenes" : "Ungrouped"}</h3>
        ) : (
          <input
            aria-label={`Sequence name: ${group.title}`}
            key={group.title}
            defaultValue={group.title}
            onBlur={onRenameBlur}
            onKeyDown={(e) => {
              if (e.key === "Escape") e.currentTarget.value = group.title;
              if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
            }}
          />
        )}
        <span className="sb-group-count">
          {items.length !== total ? `${items.length}/` : ""}
          {sceneCountLabel(total)}
        </span>
        {!isUngrouped && (
          <details className="sb-sequence-menu">
            <summary aria-label={`Options for ${group.title}`}>···</summary>
            <div>
              <button disabled={groupIndex <= 1} onClick={() => ws.moveGroup(group.id, -1)}>
                Move sequence earlier
              </button>
              <button
                disabled={groupIndex >= ws.groups.length - 1}
                onClick={() => ws.moveGroup(group.id, 1)}
              >
                Move sequence later
              </button>
              <button disabled={total > 0} style={{ color: "var(--danger)" }} onClick={onDelete}>
                {total ? "Move scenes out to delete" : "Delete sequence"}
              </button>
            </div>
          </details>
        )}
      </header>

      {!isShut && (
        <>
          <ol>
            {items.map(({ scene }) => (
              <SequenceSceneCard
                key={scene.id}
                scene={scene}
                number={ws.sceneNumbers.get(scene.id) ?? 0}
                isSelected={ws.selected?.id === scene.id}
                isDragging={dnd.dragging === scene.id}
                isDropTarget={dnd.target?.beforeId === scene.id && dnd.dragging !== scene.id}
                metadata={[
                  scene.storyTime?.storyDay == null
                    ? null
                    : storyDayLabel(scene.storyTime.storyDay),
                  scene.storyTime?.tod,
                  ws.locations.get(scene.id),
                ]}
                onSelect={() => onSelectScene(scene.id)}
                onStartDrag={canDrag ? (e) => dnd.start(scene.id, e) : undefined}
              />
            ))}
          </ol>
          <button className="sequence-board__add" onClick={onAddScene}>
            + Add scene
          </button>
          {total === 0 && <p className="sb-empty-sequence">No scenes in this sequence yet.</p>}
        </>
      )}
    </section>
  );
}
