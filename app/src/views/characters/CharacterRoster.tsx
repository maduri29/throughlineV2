import { useState } from "react";
import type { CharacterDetail } from "../../data/characters";
import type { GraphNode } from "../../types";
import { CharacterPoster } from "./CharacterPoster";

function countLabel(count: number = 0, noun: string) {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

interface CharacterRosterProps {
  charactersCount: number;
  visibleCharacters: GraphNode[];
  activeId: string | null;
  draftActive: boolean;
  castQuery: string;
  onCastQueryChange: (q: string) => void;
  onCreate: () => void;
  onChoose: (id: string) => void;
  details: Map<string, CharacterDetail> | null | undefined;
}

export function CharacterRoster({
  charactersCount,
  visibleCharacters,
  activeId,
  draftActive,
  castQuery,
  onCastQueryChange,
  onCreate,
  onChoose,
  details,
}: CharacterRosterProps) {
  const [order, setOrder] = useState("name");
  function weight(id: string) {
    const detail = details?.get(id);
    return (order === "scenes" ? detail?.sceneIds.length : detail?.relations.length) ?? 0;
  }
  const cast =
    order === "name"
      ? visibleCharacters
      : [...visibleCharacters].sort((a, b) => weight(b.id) - weight(a.id));
  return (
    <aside className="characters-roster" aria-label="Character roster">
      <div className="characters-roster__heading">
        <div>
          <span className="characters-roster__eyebrow">Your cast</span>
          <h2>
            Characters <small>{charactersCount}</small>
          </h2>
        </div>
        <button
          className="characters-roster__add"
          onClick={onCreate}
          disabled={draftActive}
          title={draftActive ? "Save or cancel this profile first" : undefined}
        >
          + Add
        </button>
      </div>

      <div className="characters-roster__search">
        <label>
          <span aria-hidden="true">⌕</span>
          <input
            aria-label="Find a character"
            placeholder="Find a character…"
            value={castQuery}
            onChange={(event) => onCastQueryChange(event.target.value)}
          />
        </label>
        {castQuery && (
          <button
            type="button"
            aria-label="Clear character search"
            onClick={() => onCastQueryChange("")}
          >
            ×
          </button>
        )}
      </div>

      {charactersCount > 1 && (
        <select
          className="cast-order"
          aria-label="Sort cast"
          value={order}
          onChange={(event) => setOrder(event.target.value)}
        >
          <option value="name">Name (A–Z)</option>
          <option value="scenes">Most scenes</option>
          <option value="relations">Most connections</option>
        </select>
      )}
      <div className="characters-roster__list">
        {cast.map((item) => (
          <button
            key={item.id}
            className={`characters-roster__item${item.id === activeId ? " is-selected" : ""}`}
            aria-current={item.id === activeId ? "true" : undefined}
            disabled={draftActive && item.id !== activeId}
            title={
              draftActive && item.id !== activeId ? "Save or cancel this profile first" : undefined
            }
            onClick={() => onChoose(item.id)}
          >
            <CharacterPoster id={item.id} title={item.title} src={item.posterImage} />
            {item.id === activeId && (
              <span className="characters-roster__selected" aria-hidden="true">
                Viewing
              </span>
            )}
            <span className="characters-roster__copy">
              <strong>{item.title || "Untitled character"}</strong>
              <small>
                {[item.role, item.age].filter(Boolean).join(" · ") || "Add character details"}
              </small>
              <span className="characters-roster__meta">
                {countLabel(details?.get(item.id)?.sceneIds.length, "scene")} ·{" "}
                {countLabel(details?.get(item.id)?.relations.length, "link")}
              </span>
              {item.synopsis && <span className="characters-roster__intro">{item.synopsis}</span>}
            </span>
          </button>
        ))}

        {charactersCount === 0 && <p className="characters-roster__empty">The cast starts here.</p>}
        {charactersCount > 0 && visibleCharacters.length === 0 && (
          <p className="characters-roster__empty" role="status">
            No characters match “{castQuery}”. Try a name, role or trait.
          </p>
        )}
      </div>
    </aside>
  );
}
