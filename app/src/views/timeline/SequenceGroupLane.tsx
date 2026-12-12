import type React from "react";
import type { SequenceItem } from "../../data/fountain";
import type { GraphNode } from "../../types";
import { sceneCountLabel, storyDayLabel } from "./timelineModel";
import { SequenceSceneCard } from "./SequenceSceneCard";

interface SequenceGroupLaneProps {
  group: GraphNode;
  groupIndex: number;
  isShut: boolean;
  isUngrouped: boolean;
  isSingleGroup: boolean;
  canMoveEarlier: boolean;
  canMoveLater: boolean;
  items: SequenceItem[];
  total: number;
  numbers: Map<string, number>;
  locations: Map<string, string>;
  selectedId?: string;
  draggingId?: string | null;
  dropTargetId?: string | null;
  isDropLane: boolean;
  canDrag: boolean;
  collapseDisabled: boolean;
  onToggleCollapse: () => void;
  onMoveGroup: (direction: number) => void;
  onRenameGroup: (title: string) => void;
  onSelectScene: (id: string) => void;
  onStartDrag: (id: string, event: React.PointerEvent<HTMLElement>) => void;
  onAddScene: () => void;
  onDeleteGroup?: (id: string) => void;
}

export function SequenceGroupLane({
  group,
  groupIndex,
  isShut,
  isUngrouped,
  isSingleGroup,
  canMoveEarlier,
  canMoveLater,
  items,
  total,
  numbers,
  locations,
  selectedId,
  draggingId,
  dropTargetId,
  isDropLane,
  canDrag,
  collapseDisabled,
  onToggleCollapse,
  onMoveGroup,
  onRenameGroup,
  onSelectScene,
  onStartDrag,
  onAddScene,
  onDeleteGroup,
}: SequenceGroupLaneProps) {
  const tag = isUngrouped ? "—" : String(groupIndex).padStart(2, "0");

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
          disabled={collapseDisabled}
          onClick={onToggleCollapse}
        >
          {isShut ? "▸" : "▾"}
        </button>
        <span className="sb-group-index" aria-hidden="true">
          {tag}
        </span>
        {isUngrouped ? (
          <h3>{isSingleGroup ? "Your scenes" : "Ungrouped"}</h3>
        ) : (
          <input
            aria-label={`Sequence name: ${group.title}`}
            key={group.title}
            defaultValue={group.title}
            onBlur={({ currentTarget: input }) => {
              const title = input.value.trim();
              input.value = title || group.title;
              if (title && title !== group.title) onRenameGroup(title);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
              if (event.key === "Escape") {
                event.currentTarget.value = group.title;
                event.currentTarget.blur();
              }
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
              <button disabled={!canMoveEarlier} onClick={() => onMoveGroup(-1)}>
                Move sequence earlier
              </button>
              <button disabled={!canMoveLater} onClick={() => onMoveGroup(1)}>
                Move sequence later
              </button>
              {!isUngrouped && onDeleteGroup && (
                <button
                  disabled={total > 0}
                  style={{ color: "var(--danger)" }}
                  onClick={() => {
                    if (window.confirm(`Delete the empty sequence "${group.title}"?`)) {
                      onDeleteGroup(group.id);
                    }
                  }}
                >
                  {total ? "Move scenes out to delete" : "Delete sequence"}
                </button>
              )}
            </div>
          </details>
        )}
      </header>

      {!isShut && (
        <>
          <ol>
            {items.map(({ scene }) => {
              const metadata = [
                scene.storyTime?.storyDay == null ? null : storyDayLabel(scene.storyTime.storyDay),
                scene.storyTime?.tod,
                locations.get(scene.id),
              ].filter((part): part is string => Boolean(part));

              return (
                <SequenceSceneCard
                  key={scene.id}
                  scene={scene}
                  number={numbers.get(scene.id) ?? 0}
                  isSelected={selectedId === scene.id}
                  isDragging={draggingId === scene.id}
                  isDropTarget={dropTargetId === scene.id && draggingId !== scene.id}
                  metadata={metadata}
                  onSelect={() => onSelectScene(scene.id)}
                  onStartDrag={canDrag ? (event) => onStartDrag(scene.id, event) : undefined}
                />
              );
            })}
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
