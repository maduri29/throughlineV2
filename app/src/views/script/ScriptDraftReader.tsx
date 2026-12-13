import { ArrowUpRight, BookOpen } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { parseFountain, renderPreview, slugFor } from "../../data/fountain";
import { sceneLocation, type SequenceItem } from "./scriptWorkspace";

type Props = {
  sequence: SequenceItem[];
  selectedId: string | null;
  locations: Map<string, string>;
  buffers: Record<string, string>;
  onEdit: (id: string) => void;
};

export default function ScriptDraftReader({
  sequence,
  selectedId,
  locations,
  buffers,
  onEdit,
}: Props) {
  const activeSection = useRef<HTMLElement>(null);
  const reader = useRef<HTMLElement>(null);
  const rows = useMemo(
    () =>
      sequence.map(({ scene, container }) => {
        const text = buffers[scene.id] ?? scene.fountain ?? "";
        return {
          scene,
          container,
          slug: slugFor(scene, sceneLocation(scene, locations)),
          html: text.trim() ? renderPreview(parseFountain(text).els) : "",
        };
      }),
    [sequence, locations, buffers],
  );
  const onJump = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const id = e.target.value;
    e.target.value = "";
    const item = id
      ? [...(reader.current?.querySelectorAll<HTMLElement>("[data-draft-scene]") ?? [])].find(
          (n) => n.dataset.draftScene === id,
        )
      : undefined;
    item?.scrollIntoView({ block: "start" });
    item?.focus({ preventScroll: true });
  };
  useEffect(() => {
    activeSection.current?.scrollIntoView({ block: "start" });
    reader.current?.focus({ preventScroll: true });
  }, []);

  return (
    <section className="script-reader" aria-label="Full draft" ref={reader} tabIndex={-1}>
      <header className="script-reader__bar">
        <div>
          <strong>
            <BookOpen size={15} aria-hidden="true" /> Read the full draft
          </strong>
          <span>In screenplay order. Outline-only scenes are marked.</span>
        </div>
        {rows.length > 0 && (
          <label>
            <span className="sr-only">Jump in full draft</span>
            <select aria-label="Jump in full draft" defaultValue="" onChange={onJump}>
              <option value="">Jump to scene</option>
              {rows.map(({ scene }, i) => (
                <option key={scene.id} value={scene.id}>{`${i + 1}. ${scene.title}`}</option>
              ))}
            </select>
          </label>
        )}
      </header>
      {rows.length ? (
        <article className="tln-script__paper script-reader__paper">
          {rows.map(({ scene, container, slug, html }, i) => {
            const ep = container?.type === "episode" ? ` · ${container.title}` : "";
            return (
              <section
                key={scene.id}
                className="script-reader__scene"
                data-draft-scene={scene.id}
                tabIndex={-1}
                ref={scene.id === selectedId ? activeSection : undefined}
              >
                <div className="script-reader__marker">
                  <span>{`${String(i + 1).padStart(2, "0")} · ${scene.title}${ep}`}</span>
                  <button
                    type="button"
                    onClick={() => onEdit(scene.id)}
                    aria-label={`Edit scene ${i + 1}: ${scene.title}`}
                  >
                    Edit <ArrowUpRight size={12} aria-hidden="true" />
                  </button>
                </div>
                <h2 className="tln-f-slug">{slug}</h2>
                {html ? (
                  <div dangerouslySetInnerHTML={{ __html: html }} />
                ) : (
                  <p className="script-reader__outline">Outline only · No screenplay text yet.</p>
                )}
              </section>
            );
          })}
        </article>
      ) : (
        <div className="script-reader__empty">
          <h3>No scenes yet</h3>
          <p>Go back to Write and add a scene to start the draft.</p>
        </div>
      )}
    </section>
  );
}
