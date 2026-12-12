import { ArrowDown, Clapperboard, X } from "lucide-react";
import { useState } from "react";
import { TODS, type Tod } from "../../types";
import type { GraphNode } from "../../types";

interface SequenceSceneEditorProps {
  selected: GraphNode | undefined;
  sceneNumber: number;
  groups: GraphNode[];
  projectId: string;
  selectedGroup: string;
  siblings: Array<{ scene: GraphNode; container: GraphNode | null }>;
  selectedIndex: number;
  onClose: () => void;
  onScript: () => void;
  onPatch: (id: string, patch: Partial<GraphNode>) => void;
  onMoveScene: (sceneId: string, containerId: string, beforeId?: string) => void;
  onForceSave: () => Promise<boolean>;
  stops: Array<{ id: string; title: string; count: number }>;
  onJump: (id: string) => void;
  mode: "screenplay" | "chronology";
  onFilterChange: (f: string) => void;
  onDeleteScene?: (id: string) => void;
}

export function SequenceSceneEditor({
  selected,
  sceneNumber,
  groups,
  projectId,
  selectedGroup,
  siblings,
  selectedIndex,
  onClose,
  onScript,
  onPatch,
  onMoveScene,
  onForceSave,
  stops,
  onJump,
  mode,
  onFilterChange,
  onDeleteScene,
}: SequenceSceneEditorProps) {
  const [saveState, setSaveState] = useState<"ready" | "saving" | "error">("ready");
  const commitFocusedField = () => {
    const field = document.activeElement;
    if (field instanceof HTMLElement && field.closest(".sb-editor")) field.blur();
  };
  if (!selected) {
    return (
      <aside className="sb-editor sb-editor--empty" aria-label="Timeline index">
        <header>
          <div>
            <span className="sequence-board__eyebrow">Jump to</span>
            <h3>{mode === "screenplay" ? "Sequences" : "Story days"}</h3>
          </div>
          <Clapperboard size={21} aria-hidden="true" />
        </header>
        <div className="sb-index">
          {stops.map((stop) => (
            <button key={stop.id} onClick={() => onJump(stop.id)}>
              <strong>{stop.title}</strong>
              <span>{stop.count}</span>
              <ArrowDown size={13} aria-hidden="true" />
            </button>
          ))}
          <p>Select a scene to edit its outline, set its story day, or change its position.</p>
        </div>
      </aside>
    );
  }

  const storyTime = selected.storyTime ?? { storyDay: null, tod: null, eraLabel: null };

  return (
    <aside
      className="sb-editor"
      aria-label="Scene editor"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          if (event.target instanceof HTMLElement) event.target.blur();
          onClose();
        }
      }}
      key={selected.id}
    >
      <header>
        <div>
          <span className="sequence-board__eyebrow">
            Scene {String(sceneNumber).padStart(2, "0")}
          </span>
          <h3>{selected.title}</h3>
        </div>
        <button
          className="sb-close"
          aria-label="Close scene editor"
          onClick={() => {
            commitFocusedField();
            onClose();
          }}
        >
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      <div className="sb-editor-body">
        <label>
          Scene title
          <input
            id="tln-inspector-title"
            key={selected.title}
            defaultValue={selected.title}
            onBlur={(event) => {
              const title = event.currentTarget.value.trim();
              event.currentTarget.value = title || selected.title;
              if (title && title !== selected.title) onPatch(selected.id, { title });
            }}
          />
        </label>
        <label>
          What happens?
          <textarea
            aria-label={`Outline for ${selected.title}`}
            key={selected.synopsis ?? ""}
            defaultValue={selected.synopsis ?? ""}
            placeholder="The action, discovery or conflict that drives this scene."
            rows={5}
            onBlur={(event) => {
              if (event.target.value !== (selected.synopsis ?? "")) {
                onPatch(selected.id, { synopsis: event.target.value });
              }
            }}
          />
        </label>
        <label>
          What changes?
          <span className="sb-field-help">Give the scene a reason to be here.</span>
          <textarea
            aria-label={`Turning point for ${selected.title}`}
            key={selected.turningPoint ?? ""}
            defaultValue={selected.turningPoint ?? ""}
            placeholder="By the end of this scene…"
            rows={3}
            onBlur={(event) => {
              if (event.target.value !== (selected.turningPoint ?? "")) {
                onPatch(selected.id, { turningPoint: event.target.value });
              }
            }}
          />
        </label>
        <fieldset className="sb-time">
          <legend>Story time</legend>
          <div>
            <label>
              Story day
              <input
                type="number"
                inputMode="decimal"
                step="any"
                placeholder="Not set"
                key={storyTime.storyDay ?? ""}
                defaultValue={storyTime.storyDay ?? ""}
                onBlur={({ currentTarget: input }) => {
                  if (input.validity.badInput) {
                    input.value = String(storyTime.storyDay ?? "");
                    return;
                  }
                  const day = input.value === "" ? null : input.valueAsNumber;
                  if ((day === null || Number.isFinite(day)) && day !== storyTime.storyDay) {
                    onPatch(selected.id, { storyTime: { ...storyTime, storyDay: day } });
                  }
                }}
              />
            </label>
            <label>
              Time of day
              <select
                value={storyTime.tod ?? ""}
                onChange={(event) =>
                  onPatch(selected.id, {
                    storyTime: { ...storyTime, tod: (event.target.value || null) as Tod | null },
                  })
                }
              >
                <option value="">Not set</option>
                {TODS.map((tod) => (
                  <option key={tod}>{tod}</option>
                ))}
              </select>
            </label>
          </div>
          <p>Blank days stay unscheduled. Use negative days for events before Day 0.</p>
        </fieldset>
        <div className="sb-placement">
          <label>
            Sequence
            <select
              aria-label={`Sequence for ${selected.title}`}
              value={selectedGroup}
              onChange={(event) => {
                onMoveScene(selected.id, event.target.value);
                onFilterChange("all");
              }}
            >
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.id === projectId ? "Ungrouped" : g.title}
                </option>
              ))}
            </select>
          </label>
          <div className="sb-move">
            <span>Position</span>
            <button
              disabled={selectedIndex <= 0}
              aria-label={`Move ${selected.title} earlier`}
              onClick={() =>
                onMoveScene(selected.id, selectedGroup, siblings[selectedIndex - 1]?.scene.id)
              }
            >
              ↑ Earlier
            </button>
            <button
              disabled={selectedIndex < 0 || selectedIndex === siblings.length - 1}
              aria-label={`Move ${selected.title} later`}
              onClick={() =>
                onMoveScene(selected.id, selectedGroup, siblings[selectedIndex + 2]?.scene.id)
              }
            >
              ↓ Later
            </button>
          </div>
        </div>
        <label className="sb-check">
          <input
            type="checkbox"
            checked={selected.needsWork ?? false}
            onChange={(event) => onPatch(selected.id, { needsWork: event.target.checked })}
          />
          Mark for another pass
        </label>
      </div>
      <footer>
        {saveState === "error" && (
          <p role="alert">Couldn’t save on this device. Try again before leaving.</p>
        )}
        {onDeleteScene && (
          <button
            type="button"
            className="sb-quiet"
            style={{ color: "var(--danger)", marginRight: "auto" }}
            onClick={() => {
              if (window.confirm(`Delete scene "${selected.title}"? This cannot be undone.`)) {
                onDeleteScene(selected.id);
                onClose();
              }
            }}
          >
            Delete scene
          </button>
        )}
        <button
          className="sb-quiet"
          disabled={saveState === "saving"}
          onClick={async () => {
            commitFocusedField();
            setSaveState("saving");
            try {
              if (await onForceSave()) onClose();
              else setSaveState("error");
            } catch {
              setSaveState("error");
            }
          }}
        >
          {saveState === "saving" ? "Saving…" : "Save scene"}
        </button>
        <button
          className="sb-primary"
          onClick={() => {
            commitFocusedField();
            onScript();
          }}
        >
          Open script ↗
        </button>
      </footer>
    </aside>
  );
}
