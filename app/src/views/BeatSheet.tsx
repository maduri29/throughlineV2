import { useState } from "react";
import { beatProgress, mergeBeats, parseBeats, serializeBeats } from "../data/beats";
import type { Beat, GraphNode } from "../types";

export default function BeatSheet({
  beats,
  scenes,
  onChange,
}: {
  beats: Beat[];
  scenes: GraphNode[];
  onChange: (next: Beat[]) => void;
}) {
  const [raw, setRaw] = useState<string | null>(null);
  const { done, total } = beatProgress(beats);
  const set = (id: string, patch: Partial<Beat>) =>
    onChange(beats.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  const toggleRaw = () => {
    if (raw === null) setRaw(serializeBeats(beats));
    else {
      onChange(mergeBeats(beats, parseBeats(raw), () => crypto.randomUUID()));
      setRaw(null);
    }
  };
  const noScenes = scenes.length === 0;

  return (
    <div className="tln-beats rs-beats">
      <div className="tln-beats__bar rs-beats__bar">
        <span className="tln-beats__progress rs-beats__track">
          <span
            className="tln-beats__fill rs-beats__fill"
            style={{ transform: `scaleX(${total ? done / total : 0})` }}
          />
        </span>
        <span className="tln-beats__count rs-beats__pill">
          {done} of {total}
        </span>
        <button className="tln-btn" onClick={toggleRaw}>
          {raw === null ? "Edit as text" : "Done editing"}
        </button>
      </div>
      {raw !== null ? (
        <>
          <textarea
            className="tln-beats__raw rs-field-textarea"
            rows={Math.max(8, beats.length + 2)}
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            spellCheck={false}
          />
          <p className="tln-ref__hint">
            One beat per line as <code>- [ ] Name</code>; indent below a line to add a note. Links
            to scenes follow the beat&rsquo;s name, so renaming a beat drops its link rather than
            guessing.
          </p>
        </>
      ) : (
        <ul className="tln-beatlist">
          {beats.map((b) => (
            <li
              key={b.id}
              className={`tln-beat rs-beat-row${b.done ? " tln-beat--done rs-beat-row--done" : ""}`}
            >
              <label className="tln-beat__check">
                <input
                  type="checkbox"
                  checked={b.done}
                  onChange={(e) => set(b.id, { done: e.target.checked })}
                  aria-label={b.name}
                />
              </label>
              <div className="tln-beat__body rs-beat-row__body">
                <input
                  className="tln-beat__name rs-beat-row__name"
                  value={b.name}
                  onChange={(e) => set(b.id, { name: e.target.value })}
                  aria-label="Beat name"
                />
                <input
                  className="tln-beat__note rs-beat-row__note"
                  placeholder="What happens here?"
                  value={b.note ?? ""}
                  onChange={(e) => set(b.id, { note: e.target.value })}
                  aria-label={`Note for ${b.name}`}
                />
              </div>
              <select
                className="tln-beat__scene rs-beat-row__scene"
                value={b.sceneId ?? ""}
                onChange={(e) => set(b.id, { sceneId: e.target.value || undefined })}
                aria-label={`Scene for ${b.name}`}
                disabled={noScenes}
                title={
                  noScenes
                    ? "Attach this sheet to a story to link its scenes"
                    : "The scene that fulfils this beat"
                }
              >
                <option value="">{noScenes ? "—" : "Not covered"}</option>
                {scenes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
              <button
                className="tln-btn tln-btn--quiet rs-delete-btn"
                onClick={() => onChange(beats.filter((x) => x.id !== b.id))}
                title="Remove this beat"
              >
                ✕
              </button>
            </li>
          ))}
          <li className="tln-beats__foot">
            <button
              className="tln-btn"
              onClick={() =>
                onChange([...beats, { id: crypto.randomUUID(), name: "New beat", done: false }])
              }
            >
              Add a beat
            </button>
            {noScenes && (
              <span className="tln-ref__hint">
                Set this sheet to a story above and each beat can point at the scene that covers it.
              </span>
            )}
          </li>
        </ul>
      )}
    </div>
  );
}
