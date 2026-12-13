import { useRef, useState } from "react";
import {
  BookOpen,
  Clapperboard,
  Compass,
  ExternalLink,
  FolderOpen,
  Layers,
  Plus,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { BEAT_SHEETS, beatSheetRows } from "../data/beatsheets";
import { GUIDES } from "../data/guides";
import { ReferenceCard } from "./research/ReferenceCard";
import {
  ExtLink,
  ResearchShelf,
  SHELF_ITEMS,
  ScopeSelect,
  ShelfHead,
} from "./research/ResearchShelf";
import {
  newRefId,
  sourceUrl,
  useResearchWorkspace,
  type ResearchTypeFilter,
} from "./research/useResearchWorkspace";

const TYPE_FILTERS: ReadonlyArray<readonly [ResearchTypeFilter, string]> = [
  ["all", "All"],
  ["beats", "Beat Sheets"],
  ["notes", "Notes"],
  ["links", "Links"],
  ["files", "Files"],
];
const EMPTY_COMPOSE = { title: "", note: "", open: false };

export default function ResearchView() {
  const ws = useResearchWorkspace();
  const [section, setSection] = useState<"collection" | "telugu">("collection");
  const [guideId, setGuideId] = useState<string | null>(null);
  const [compose, setCompose] = useState(EMPTY_COMPOSE);
  const composerRef = useRef<HTMLInputElement>(null);
  const activeGuide = GUIDES.find((g) => g.id === guideId) ?? null;
  const composerOpen = compose.open || compose.title.trim().length > 0;

  const submitNote = () => {
    const title = compose.title.trim();
    if (!title) {
      setCompose((c) => ({ ...c, open: true }));
      composerRef.current?.focus();
      return;
    }
    const note = compose.note.trim();
    const url = sourceUrl(note);
    ws.createRef(title, url ? { url } : { synopsis: note || undefined }, () =>
      setCompose(EMPTY_COMPOSE),
    );
  };

  const applySheet = (sheetId: string) => {
    const sheet = BEAT_SHEETS.find((b) => b.id === sheetId);
    if (!sheet) return;
    try {
      ws.createRef(sheet.name, { beats: beatSheetRows(sheet, newRefId) });
    } catch (err) {
      ws.setProblem(String(err));
    }
  };

  return (
    <main className="tln-library rs-page">
      <div className="tln-library__inner">
        <header className="tln-library__head rs-head">
          <div className="rs-head__info">
            <p className="tln-library__eyebrow">
              <span /> THE STUDY
            </p>
            <h1 className="tln-library__title">Research</h1>
            <p className="tln-library__count">
              Collect references and study scripts, series, and craft books.
            </p>
          </div>
          <div className="tln-library__actions rs-head__actions">
            <ScopeSelect
              title="Filter research by story scope"
              ariaLabel="Which story"
              icon={<FolderOpen size={15} className="rs-scope-filter__icon" aria-hidden="true" />}
              value={ws.scope}
              onChange={ws.setScope}
            >
              <option value="all">All Stories</option>
              <option value="shared">Shared across stories</option>
              {ws.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </ScopeSelect>
          </div>
        </header>

        <div className="rs-tabs" role="tablist" aria-label="Research sections">
          {(
            [
              ["collection", "My research", ws.inScope.length, false],
              ["telugu", "Shelf", SHELF_ITEMS.length, true],
            ] as const
          ).map(([id, label, count, icon]) => (
            <button
              key={id}
              role="tab"
              aria-selected={section === id}
              className={`rs-filter-btn${section === id ? " rs-filter-btn--active" : ""}`}
              onClick={() => setSection(id)}
            >
              {icon && <Clapperboard size={13} aria-hidden="true" />}
              <span>{label}</span>
              <span className="rs-filter-count">{count}</span>
            </button>
          ))}
        </div>

        {section === "collection" ? (
          <>
            <div className="tln-sheets rs-blueprints">
              <ShelfHead hint="Prompts, not doctrine. Choose a structure to start scaffolding.">
                <Sparkles size={14} aria-hidden="true" /> Start from a beat sheet
              </ShelfHead>
              <div className="rs-blueprints__cards">
                {BEAT_SHEETS.map((b) => (
                  <button
                    key={b.id}
                    className="tln-btn rs-blueprint-card"
                    title={b.source}
                    onClick={() => applySheet(b.id)}
                  >
                    <Layers size={14} className="rs-blueprint-card__icon" aria-hidden="true" />
                    <span className="rs-blueprint-card__name">{b.name}</span>
                    <span className="rs-blueprint-card__count" aria-hidden="true">
                      {b.beats.length} beats
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="tln-sheets rs-guides">
              <ShelfHead hint="Open one to read, or save it as a note to keep beside the draft.">
                <BookOpen size={14} aria-hidden="true" /> Field guides
              </ShelfHead>
              <div className="rs-blueprints__cards">
                {GUIDES.map((g) => (
                  <button
                    key={g.id}
                    className={`tln-btn rs-blueprint-card${guideId === g.id ? " rs-blueprint-card--active" : ""}`}
                    title={g.blurb}
                    aria-expanded={guideId === g.id}
                    onClick={() => setGuideId(guideId === g.id ? null : g.id)}
                  >
                    <BookOpen size={14} className="rs-blueprint-card__icon" aria-hidden="true" />
                    <span className="rs-blueprint-card__name">{g.name}</span>
                  </button>
                ))}
              </div>
              {activeGuide && (
                <div className="rs-guide-panel">
                  <p className="rs-guide-panel__blurb">{activeGuide.blurb}</p>
                  <div className="rs-guide-panel__body">{activeGuide.body}</div>
                  <div className="rs-guide-panel__actions">
                    <button
                      className="tln-btn tln-btn--accent"
                      onClick={() =>
                        ws.createRef(activeGuide.name, { synopsis: activeGuide.body }, () =>
                          setGuideId(null),
                        )
                      }
                      title={`Save “${activeGuide.name}” as a note you can annotate`}
                    >
                      <Plus size={14} aria-hidden="true" /> Save as note
                    </button>
                    {(activeGuide.links ?? []).map((l) => (
                      <ExtLink key={l.url} href={l.url}>
                        <ExternalLink size={13} aria-hidden="true" /> {l.label}
                      </ExtLink>
                    ))}
                    <span className="rs-guide-panel__file-hint">
                      Filing to: <strong>{ws.scopeTitle}</strong>
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className={`tln-jot rs-capture${composerOpen ? " rs-capture--active" : ""}`}>
              <div className="rs-capture__top">
                <div className="rs-capture__input-wrap">
                  <span className="rs-capture__icon-wrap">
                    <Plus size={16} aria-hidden="true" />
                  </span>
                  <input
                    ref={composerRef}
                    className="tln-jot__input rs-capture__input"
                    placeholder={
                      ws.isScoped
                        ? `Title or topic for “${ws.scopeTitle}”…`
                        : "Title or topic to research (e.g. 1970s dial telephones, Detective interview)…"
                    }
                    aria-label="New research item"
                    value={compose.title}
                    onChange={(e) => setCompose((c) => ({ ...c, title: e.target.value }))}
                    onFocus={() => setCompose((c) => ({ ...c, open: true }))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        submitNote();
                      }
                    }}
                  />
                </div>
                <button
                  className="tln-btn tln-btn--accent rs-capture__btn"
                  onClick={submitNote}
                  title={
                    compose.title.trim()
                      ? "Add research note (Enter)"
                      : "Click to type and add note"
                  }
                >
                  <Plus size={15} aria-hidden="true" /> Add note
                </button>
              </div>
              {composerOpen && (
                <div className="rs-capture__expanded">
                  <textarea
                    className="rs-capture__textarea"
                    placeholder="Notes or a single source URL (optional)…"
                    aria-label="Notes or source URL"
                    rows={2}
                    value={compose.note}
                    onChange={(e) => setCompose((c) => ({ ...c, note: e.target.value }))}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                        e.preventDefault();
                        submitNote();
                      }
                    }}
                  />
                  <div className="rs-capture__meta-row">
                    <span className="rs-capture__scope-tag">
                      Filing to: <strong>{ws.scopeTitle}</strong>
                    </span>
                    <div className="rs-capture__hints">
                      <span className="rs-capture__hint">Press Enter to add</span>
                      <button
                        type="button"
                        className="tln-btn tln-btn--quiet rs-capture__cancel"
                        onClick={() => setCompose(EMPTY_COMPOSE)}
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {ws.references.length > 0 && (
              <div className="rs-toolbar">
                <div className="rs-search">
                  <Search size={14} className="rs-search__icon" aria-hidden="true" />
                  <input
                    className="rs-search__input"
                    placeholder="Search research, beats, notes…"
                    value={ws.query}
                    onChange={(e) => ws.setQuery(e.target.value)}
                    aria-label="Search research"
                  />
                  {ws.query && (
                    <button
                      className="rs-search__clear"
                      onClick={() => ws.setQuery("")}
                      aria-label="Clear search"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
                <div className="rs-filters">
                  {TYPE_FILTERS.map(([id, label]) => (
                    <button
                      key={id}
                      className={`rs-filter-btn${ws.typeFilter === id ? " rs-filter-btn--active" : ""}`}
                      onClick={() => ws.setTypeFilter(id)}
                    >
                      <span>{label}</span>
                      <span className="rs-filter-count">{ws.counts[id]}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {ws.problem && (
              <p className="tln-library__error" role="alert">
                {ws.problem}
              </p>
            )}

            {ws.references.length === 0 ? (
              <section
                className="tln-library__welcome rs-welcome"
                aria-labelledby="rs-welcome-title"
              >
                <div className="tln-library__welcome-copy">
                  <Compass size={32} strokeWidth={1.25} aria-hidden="true" />
                  <h2 id="rs-welcome-title">
                    Every story is built
                    <br />
                    on research.
                  </h2>
                  <p>
                    Collect field notes, interview quotes, articles, and photographs—or scaffold
                    your structure from proven screenplay beat sheets.
                  </p>
                  <div className="rs-welcome__actions">
                    <button
                      className="tln-btn tln-btn--accent"
                      onClick={() => applySheet("save-the-cat")}
                    >
                      <Sparkles size={14} aria-hidden="true" /> Start with Save the Cat
                    </button>
                  </div>
                </div>
              </section>
            ) : ws.shown.length === 0 ? (
              <div className="rs-empty">
                <h2>No research matching your filter</h2>
                <p>
                  {ws.query
                    ? `Nothing found matching “${ws.query}”. Try adjusting your search or clearing the filter.`
                    : "No items match the currently selected story or type filter."}
                </p>
                <button
                  className="tln-btn"
                  onClick={() => {
                    ws.setQuery("");
                    ws.setTypeFilter("all");
                    ws.setScope("all");
                  }}
                >
                  Reset all filters
                </button>
              </div>
            ) : (
              <ul className="tln-seeds rs-list">
                {ws.shown.map((r) => (
                  <ReferenceCard
                    key={r.id}
                    r={r}
                    open={ws.openId === r.id}
                    onToggle={() => ws.setOpenId(ws.openId === r.id ? null : r.id)}
                    ws={ws}
                  />
                ))}
              </ul>
            )}
          </>
        ) : (
          <ResearchShelf scopeTitle={ws.scopeTitle} onSave={ws.createRef} />
        )}
      </div>
    </main>
  );
}
