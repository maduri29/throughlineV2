import { ArrowDown, Clapperboard, X } from "lucide-react";
import { useState, type FocusEvent } from "react";
import { useGraphStore } from "../../store";
import { TODS, type GraphNode, type Tod } from "../../types";
import type { SequenceWorkspace } from "./useSequenceWorkspace";

const TEXTAREAS = [
  [
    "synopsis",
    "What happens?",
    "Outline",
    "The action, discovery or conflict that drives this scene.",
    5,
  ],
  [
    "turningPoint",
    "What changes?",
    "Turning point",
    "By the end of this scene…",
    3,
    "Give the scene a reason to be here.",
  ],
] as const;

type Props = {
  ws: SequenceWorkspace;
  mode: "screenplay" | "chronology";
  stops: { id: string; title: string; count: number }[];
  onJump: (id: string) => void;
  onClose: () => void;
  onScript: () => void;
};

export function SequenceSceneEditor({ ws, mode, stops, onJump, onClose, onScript }: Props) {
  const [saveState, setSaveState] = useState<"ready" | "saving" | "error">("ready");
  const store = useGraphStore.getState();
  const { selected, groups, project, selectedGroup, siblings, selectedIndex } = ws;

  const blurActive = () => {
    const el = document.activeElement;
    if (el instanceof HTMLElement && el.closest(".sb-editor")) el.blur();
  };

  if (!selected)
    return (
      <aside className="sb-editor sb-editor--empty" aria-label="Timeline index">
        <header>
          <div>
            <h3>{mode === "screenplay" ? "Jump to sequence" : "Jump to story day"}</h3>
          </div>
          <Clapperboard size={21} aria-hidden="true" />
        </header>
        <div className="sb-index">
          {stops.map((s) => (
            <button key={s.id} onClick={() => onJump(s.id)}>
              <strong>{s.title}</strong>
              <span>{s.count}</span>
              <ArrowDown size={13} aria-hidden="true" />
            </button>
          ))}
          <p>Select a scene to edit its outline, set its story day, or change its position.</p>
        </div>
      </aside>
    );

  const sceneNumber = ws.sceneNumbers.get(selected.id) ?? 0;
  const storyTime = selected.storyTime ?? { storyDay: null, tod: null, eraLabel: null };
  const patch = (p: Partial<GraphNode>) => store.patchNode(selected.id, p);
  const move = (beforeId?: string) => store.moveScene(selected.id, selectedGroup, beforeId);

  const onTitleBlur = (e: FocusEvent<HTMLInputElement>) => {
    const title = e.currentTarget.value.trim();
    e.currentTarget.value = title || selected.title;
    if (title && title !== selected.title) patch({ title });
  };
  const onDayBlur = ({ currentTarget: input }: FocusEvent<HTMLInputElement>) => {
    if (input.validity.badInput) {
      input.value = String(storyTime.storyDay ?? "");
      return;
    }
    const day = input.value === "" ? null : input.valueAsNumber;
    if ((day === null || Number.isFinite(day)) && day !== storyTime.storyDay)
      patch({ storyTime: { ...storyTime, storyDay: day } });
  };
  const onDelete = () => {
    if (!window.confirm(`Delete scene "${selected.title}"? This cannot be undone.`)) return;
    store.deleteNodes([selected.id]);
    onClose();
  };
  const onSave = async () => {
    blurActive();
    setSaveState("saving");
    try {
      await store.forceSave();
      if (useGraphStore.getState().status !== "error") onClose();
      else setSaveState("error");
    } catch {
      setSaveState("error");
    }
  };

  return (
    <aside
      className="sb-editor"
      aria-label="Scene editor"
      key={selected.id}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        if (e.target instanceof HTMLElement) e.target.blur();
        onClose();
      }}
    >
      <header>
        <div>
          <h3>{selected.title}</h3>
          <span className="sb-editor__scene-number">
            Scene {String(sceneNumber).padStart(2, "0")}
          </span>
        </div>
        <button
          className="sb-close"
          aria-label="Close scene editor"
          onClick={() => (blurActive(), onClose())}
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
            onBlur={onTitleBlur}
          />
        </label>
        {TEXTAREAS.map(([key, label, ariaPrefix, placeholder, rows, help]) => (
          <label key={key}>
            {label}
            {help && <span className="sb-field-help">{help}</span>}
            <textarea
              aria-label={`${ariaPrefix} for ${selected.title}`}
              key={selected[key] ?? ""}
              defaultValue={selected[key] ?? ""}
              placeholder={placeholder}
              rows={rows}
              onBlur={(e) =>
                e.target.value !== (selected[key] ?? "") && patch({ [key]: e.target.value })
              }
            />
          </label>
        ))}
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
                onBlur={onDayBlur}
              />
            </label>
            <label>
              Time of day
              <select
                value={storyTime.tod ?? ""}
                onChange={(e) =>
                  patch({
                    storyTime: { ...storyTime, tod: (e.target.value || null) as Tod | null },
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
              onChange={(e) => (
                store.moveScene(selected.id, e.target.value),
                ws.patchFilter({ group: "all" })
              )}
            >
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.id === project?.id ? "Ungrouped" : g.title}
                </option>
              ))}
            </select>
          </label>
          <div className="sb-move">
            <span>Position</span>
            <button
              disabled={selectedIndex <= 0}
              aria-label={`Move ${selected.title} earlier`}
              onClick={() => move(siblings[selectedIndex - 1]?.scene.id)}
            >
              ↑ Earlier
            </button>
            <button
              disabled={selectedIndex < 0 || selectedIndex === siblings.length - 1}
              aria-label={`Move ${selected.title} later`}
              onClick={() => move(siblings[selectedIndex + 2]?.scene.id)}
            >
              ↓ Later
            </button>
          </div>
        </div>
        <label className="sb-check">
          <input
            type="checkbox"
            checked={selected.needsWork ?? false}
            onChange={(e) => patch({ needsWork: e.target.checked })}
          />
          Mark for another pass
        </label>
      </div>
      <footer>
        {saveState === "error" && (
          <p role="alert">Couldn’t save on this device. Try again before leaving.</p>
        )}
        <button
          type="button"
          className="sb-quiet"
          style={{ color: "var(--danger)", marginRight: "auto" }}
          onClick={onDelete}
        >
          Delete scene
        </button>
        <button className="sb-quiet" disabled={saveState === "saving"} onClick={onSave}>
          {saveState === "saving" ? "Saving…" : "Save scene"}
        </button>
        <button className="sb-primary" onClick={() => (blurActive(), onScript())}>
          Open script ↗
        </button>
      </footer>
    </aside>
  );
}
