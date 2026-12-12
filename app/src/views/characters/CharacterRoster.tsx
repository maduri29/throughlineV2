import { ChevronRight, Search, X } from "lucide-react";
import { useState } from "react";
import type { AppearanceFilter, RoleFilter } from "./castFilters";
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
  roleFilter: RoleFilter;
  onRoleFilterChange: (role: RoleFilter) => void;
  roleOptions: [string, string][];
  appearanceFilter: AppearanceFilter;
  onAppearanceFilterChange: (filter: AppearanceFilter) => void;
  onReset: () => void;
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
  roleFilter,
  onRoleFilterChange,
  roleOptions,
  appearanceFilter,
  onAppearanceFilterChange,
  onReset,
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
          <h3>Cast roster</h3>
          <span>
            {visibleCharacters.length} of {charactersCount} shown
          </span>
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
          <Search size={16} aria-hidden="true" />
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
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </div>

      {charactersCount > 0 && (
        <div className="cast-filters">
          <select
            aria-label="Filter cast by role"
            value={roleFilter.kind === "role" ? "role:" + roleFilter.role : roleFilter.kind}
            onChange={(event) => {
              const option = event.target.value;
              onRoleFilterChange(
                option === "all" || option === "unset"
                  ? { kind: option }
                  : { kind: "role", role: option.slice(5) },
              );
            }}
          >
            <option value="all">All roles</option>
            <option value="unset">No role</option>
            {roleOptions.map(([key, label]) => (
              <option key={key} value={"role:" + key}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter cast by appearance"
            value={appearanceFilter}
            onChange={(event) => onAppearanceFilterChange(event.target.value as AppearanceFilter)}
          >
            <option value="all">All appearances</option>
            <option value="linked">Linked to scenes</option>
            <option value="unlinked">No linked scenes</option>
          </select>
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
        </div>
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
            <ChevronRight size={16} aria-hidden="true" className="cast-row-chevron" />
          </button>
        ))}

        {charactersCount === 0 && <p className="characters-roster__empty">The cast starts here.</p>}
        {charactersCount > 0 && visibleCharacters.length === 0 && (
          <div className="characters-roster__empty">
            <p role="status">No characters match your search or filters.</p>
            <button type="button" className="character-dossier__cancel" onClick={onReset}>
              Clear cast filters
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
