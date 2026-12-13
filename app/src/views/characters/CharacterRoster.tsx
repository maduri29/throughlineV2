import { ChevronRight, Search, X } from "lucide-react";
import { useState } from "react";
import type { AppearanceFilter } from "./castFilters";
import { CharacterPoster } from "./CharacterPoster";
import type { CharacterWorkspace } from "./useCharacterWorkspace";

const countLabel = (n = 0, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

export function CharacterRoster({
  ws,
  onChoose,
}: {
  ws: CharacterWorkspace;
  onChoose: (id: string) => void;
}) {
  const [order, setOrder] = useState("name");
  const { visibleCharacters, activeId, details, filter } = ws;
  const total = ws.characters.length;
  const draftActive = Boolean(ws.draft);
  const lockedTip = "Save or cancel this profile first";
  const weight = (id: string) =>
    (order === "scenes" ? details?.get(id)?.sceneIds.length : details?.get(id)?.relations.length) ??
    0;
  const cast =
    order === "name"
      ? visibleCharacters
      : [...visibleCharacters].sort((a, b) => weight(b.id) - weight(a.id));

  return (
    <aside className="characters-roster" aria-label="Character roster">
      <div className="characters-roster__heading">
        <div>
          <h3>Cast roster</h3>
          <span>
            {visibleCharacters.length} of {total} shown
          </span>
        </div>
        <button
          className="characters-roster__add"
          onClick={ws.create}
          disabled={draftActive}
          title={draftActive ? lockedTip : undefined}
        >
          + Add
        </button>
      </div>

      <div className="characters-roster__search">
        <label>
          <Search size={16} aria-hidden="true" />
          <input
            aria-label="Find a character"
            placeholder="Find a character…"
            value={filter.query}
            onChange={(e) => ws.patchFilter({ query: e.target.value })}
          />
        </label>
        {filter.query && (
          <button
            type="button"
            aria-label="Clear character search"
            onClick={() => ws.patchFilter({ query: "" })}
          >
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </div>

      {total > 0 && (
        <div className="cast-filters">
          <select
            aria-label="Filter cast by role"
            value={filter.role.kind === "role" ? "role:" + filter.role.role : filter.role.kind}
            onChange={(e) => {
              const v = e.target.value;
              ws.patchFilter({
                role:
                  v === "all" || v === "unset" ? { kind: v } : { kind: "role", role: v.slice(5) },
              });
            }}
          >
            <option value="all">All roles</option>
            <option value="unset">No role</option>
            {ws.roleOptions.map(([k, label]) => (
              <option key={k} value={"role:" + k}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter cast by appearance"
            value={filter.appearance}
            onChange={(e) => ws.patchFilter({ appearance: e.target.value as AppearanceFilter })}
          >
            <option value="all">All appearances</option>
            <option value="linked">Linked to scenes</option>
            <option value="unlinked">No linked scenes</option>
          </select>
          <select
            className="cast-order"
            aria-label="Sort cast"
            value={order}
            onChange={(e) => setOrder(e.target.value)}
          >
            <option value="name">Name (A–Z)</option>
            <option value="scenes">Most scenes</option>
            <option value="relations">Most connections</option>
          </select>
        </div>
      )}

      <div className="characters-roster__list">
        {cast.map((item) => {
          const selected = item.id === activeId;
          const locked = draftActive && !selected;
          const d = details?.get(item.id);
          return (
            <button
              key={item.id}
              className={`characters-roster__item${selected ? " is-selected" : ""}`}
              aria-current={selected ? "true" : undefined}
              disabled={locked}
              title={locked ? lockedTip : undefined}
              onClick={() => onChoose(item.id)}
            >
              <CharacterPoster id={item.id} title={item.title} src={item.posterImage} />
              <span className="characters-roster__copy">
                <strong>{item.title || "Untitled character"}</strong>
                <small>
                  {[item.role, item.age].filter(Boolean).join(" · ") || "Add character details"}
                </small>
                <span className="characters-roster__meta">
                  {countLabel(d?.sceneIds.length, "scene")} ·{" "}
                  {countLabel(d?.relations.length, "link")}
                </span>
                {item.synopsis && <span className="characters-roster__intro">{item.synopsis}</span>}
              </span>
              <ChevronRight size={16} aria-hidden="true" className="cast-row-chevron" />
            </button>
          );
        })}
        {total === 0 && <p className="characters-roster__empty">The cast starts here.</p>}
        {total > 0 && !visibleCharacters.length && (
          <div className="characters-roster__empty">
            <p role="status">No characters match your search or filters.</p>
            <button type="button" className="character-dossier__cancel" onClick={ws.clearFilters}>
              Clear cast filters
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
