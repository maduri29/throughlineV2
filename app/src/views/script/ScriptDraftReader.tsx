import { ArrowUpRight, BookOpen } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { parseFountain, renderPreview, slugFor } from "../../data/fountain";
import type { GraphNode } from "../../types";
import { sceneLocation } from "./scriptWorkspace";

type Props = {
  sequence: { container: GraphNode | null; scene: GraphNode }[];
  selectedId: string | null;
  locations: Map<string, string>;
  buffers: Record<string, string>;
  onEdit: (id: string) => void;
};

/** Shows the same scene order as export without bringing editor scaffolding into the draft. */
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

  const position = (id: string) => {
    const item = [
      ...(reader.current?.querySelectorAll<HTMLElement>("[data-draft-scene]") ?? []),
    ].find((node) => node.dataset.draftScene === id);
    if (item) {
      item.scrollIntoView({ block: "start" });
      item.focus({ preventScroll: true });
    }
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
            <select
              aria-label="Jump in full draft"
              defaultValue=""
              onChange={(event) => {
                if (event.target.value) position(event.target.value);
                event.target.value = "";
              }}
            >
              <option value="">Jump to scene</option>
              {rows.map(({ scene }, index) => (
                <option key={scene.id} value={scene.id}>
                  {index + 1}. {scene.title}
                </option>
              ))}
            </select>
          </label>
        )}
      </header>

      {rows.length ? (
        <article className="tln-script__paper script-reader__paper">
          {rows.map(({ scene, container, slug, html }, index) => (
            <section
              className="script-reader__scene"
              key={scene.id}
              data-draft-scene={scene.id}
              tabIndex={-1}
              ref={scene.id === selectedId ? activeSection : undefined}
            >
              <div className="script-reader__marker">
                <span>
                  {String(index + 1).padStart(2, "0")} · {scene.title}
                  {container?.type === "episode" ? ` · ${container.title}` : ""}
                </span>
                <button
                  type="button"
                  onClick={() => onEdit(scene.id)}
                  aria-label={`Edit scene ${index + 1}: ${scene.title}`}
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
          ))}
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
