import { ChevronRight, GripVertical } from "lucide-react";
import type { PointerEvent } from "react";
import type { GraphNode } from "../../types";
import { draftStatus } from "./timelineModel";

const STATUS_LABEL = { review: "Needs work", drafted: "Drafted", outline: "Outline" };

interface SequenceSceneCardProps {
  scene: GraphNode;
  number: number;
  isSelected: boolean;
  isDragging?: boolean;
  isDropTarget?: boolean;
  metadata: string[];
  onSelect: () => void;
  onStartDrag?: (event: PointerEvent<HTMLElement>) => void;
}

export function SequenceSceneCard({
  scene,
  number,
  isSelected,
  isDragging,
  isDropTarget,
  metadata,
  onSelect,
  onStartDrag,
}: SequenceSceneCardProps) {
  const status = draftStatus(scene);
  return (
    <li
      className={`sequence-board__card${isSelected ? " is-selected" : ""}${isDragging ? " is-dragging" : ""}${isDropTarget ? " is-drop-target" : ""}`}
      data-scene-id={scene.id}
    >
      <span
        className="sequence-board__number"
        data-draggable={Boolean(onStartDrag)}
        title={onStartDrag ? "Drag to move scene" : "Screenplay scene number"}
        onPointerDown={onStartDrag}
      >
        {onStartDrag && <GripVertical aria-hidden="true" size={14} />}
        {String(number).padStart(2, "0")}
      </span>
      <button
        className="sb-scene"
        aria-label={scene.title}
        aria-pressed={isSelected}
        onClick={onSelect}
      >
        <span className="sb-scene-top">
          <strong className="sequence-board__title">{scene.title}</strong>
          <span className={`sb-status ${status}`}>{STATUS_LABEL[status]}</span>
        </span>
        {metadata.length > 0 && (
          <span className="sequence-board__location">{metadata.join(" · ")}</span>
        )}
        <span className={`sequence-board__synopsis${scene.synopsis ? "" : " is-empty"}`}>
          {scene.synopsis || "No outline yet"}
        </span>
        {scene.turningPoint && <span className="sequence-board__turn">↳ {scene.turningPoint}</span>}
      </button>
      <ChevronRight className="sb-chevron" aria-hidden="true" size={16} />
    </li>
  );
}
