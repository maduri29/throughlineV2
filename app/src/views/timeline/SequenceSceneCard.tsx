import { ChevronRight, GripVertical } from "lucide-react";
import type { PointerEvent } from "react";
import type { GraphNode } from "../../types";
import { draftStatus } from "./timelineModel";

const STATUS_LABEL = { review: "Needs work", drafted: "Drafted", outline: "Outline" };

type Props = {
  scene: GraphNode;
  number: number;
  isSelected: boolean;
  isDragging?: boolean;
  isDropTarget?: boolean;
  metadata: (string | null | undefined)[];
  onSelect: () => void;
  onStartDrag?: (event: PointerEvent<HTMLElement>) => void;
};

export function SequenceSceneCard(p: Props) {
  const { scene, number, isSelected, isDragging, isDropTarget, onSelect, onStartDrag } = p;
  const status = draftStatus(scene);
  const meta = p.metadata.filter(Boolean).join(" · ");
  const cls = `sequence-board__card${isSelected ? " is-selected" : ""}${isDragging ? " is-dragging" : ""}${isDropTarget ? " is-drop-target" : ""}`;

  return (
    <li className={cls} data-scene-id={scene.id}>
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
        {meta && <span className="sequence-board__location">{meta}</span>}
        <span className={`sequence-board__synopsis${scene.synopsis ? "" : " is-empty"}`}>
          {scene.synopsis || "No outline yet"}
        </span>
        {scene.turningPoint && <span className="sequence-board__turn">↳ {scene.turningPoint}</span>}
      </button>
      <ChevronRight className="sb-chevron" aria-hidden="true" size={16} />
    </li>
  );
}
