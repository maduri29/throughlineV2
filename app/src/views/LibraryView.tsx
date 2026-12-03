import { useMemo, useRef, useState } from "react";
import { ArrowRight, Plus, Search, ShieldCheck, Upload, X } from "lucide-react";
import { describeUsage } from "../data/durability";
import { selectStories, type StorySort } from "../data/library";
import { useStoryLibrary } from "./library/useStoryLibrary";
import { StoryCard } from "./library/StoryCard";
import { CreateStoryForm } from "./library/CreateStoryForm";
import { DeleteStoryDialog } from "./library/DeleteStoryDialog";
import type { GraphNode } from "../types";
import { useGraphStore } from "../store";

export default function LibraryView({ onOpen }: { onOpen: (id: string) => void }) {
  const library = useStoryLibrary(onOpen);
  const projectId = useGraphStore((state) => state.projectId);
  const [naming, setNaming] = useState(false);
  const [deleting, setDeleting] = useState<GraphNode | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<StorySort>("library");
  const importInput = useRef<HTMLInputElement>(null);
  const newStoryButton = useRef<HTMLButtonElement>(null);
  const empty = library.projects.length === 0;
  const visible = useMemo(
    () => selectStories(library.projects, query, sort, library.stats),
    [library.projects, query, sort, library.stats],
  );
  const featured =
    !query.trim() && sort === "library"
      ? visible.find((story) => story.id === projectId)
      : undefined;
  const catalog = featured ? visible.filter((story) => story.id !== featured.id) : visible;

  function cancelCreate() {
    setNaming(false);
    newStoryButton.current?.focus();
  }

  return (
    <main id="workspace-main" tabIndex={-1} className="tln-library tln-library--stories">
      <div className="tln-library__inner">
        {deleting && (
          <DeleteStoryDialog
            title={deleting.title}
            pending={library.pending}
            onCancel={() => setDeleting(null)}
            onConfirm={async () => {
              if (await library.remove(deleting.id)) setDeleting(null);
            }}
            error={library.error}
          />
        )}
        <header className="tln-library__head">
          <div>
            <p className="tln-library__eyebrow">
              <span /> Project library
            </p>
            <h1 className="tln-library__title">Your stories</h1>
            <p className="tln-library__count">
              Open a project, start a new one, or import a backup.
            </p>
          </div>
          <div className="tln-library__actions">
            <button
              className="tln-btn"
              disabled={library.pending}
              onClick={() => importInput.current?.click()}
            >
              <Upload size={15} aria-hidden="true" /> Import backup…
            </button>
            <input
              ref={importInput}
              type="file"
              accept=".json,application/json"
              hidden
              aria-label="Import backup file"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void library.importBackup(file);
              }}
            />
            <button
              ref={newStoryButton}
              className="tln-btn tln-btn--accent"
              disabled={library.pending}
              aria-expanded={naming}
              onClick={() => setNaming(true)}
            >
              <Plus size={16} aria-hidden="true" /> New story
            </button>
          </div>
        </header>
        {naming && (
          <CreateStoryForm
            pending={library.pending}
            onCancel={cancelCreate}
            onCreate={library.create}
          />
        )}
        {library.error && (
          <p className="tln-library__error" role="alert">
            {library.error}
          </p>
        )}
        {library.statsError && (
          <p className="tln-library__note" role="status">
            {library.statsError}
          </p>
        )}
        {empty ? (
          <section className="tln-library__welcome" aria-labelledby="welcome-title">
            <div className="tln-library__welcome-copy">
              <p className="tln-library__kicker">New workspace</p>
              <h2 id="welcome-title">Start with a story.</h2>
              <p>
                Create your own project or open High Water to see how scenes, characters, and
                screenplay pages fit together.
              </p>
              <button
                className="tln-library__sample"
                disabled={library.pending}
                onClick={() => void library.sample()}
              >
                Open the sample story <ArrowRight size={17} aria-hidden="true" />
              </button>
            </div>
            <div className="tln-library__sample-title" aria-hidden="true">
              <span>Story Lane / Sample project</span>
              <strong>
                High
                <br />
                Water
              </strong>
              <span>Map / Sequence / Screenplay</span>
            </div>
          </section>
        ) : (
          <>
            {featured && (
              <section className="tln-library__resume" aria-label="Current project">
                <StoryCard
                  story={featured}
                  stats={library.stats[featured.id]}
                  featured
                  onDelete={() => setDeleting(featured)}
                  disabled={library.pending}
                  onOpen={() => void library.open(featured.id)}
                />
              </section>
            )}
            <div className="tln-library__toolbar">
              <h2>
                {featured ? "Other stories" : "All stories"} <span>{catalog.length}</span>
              </h2>
              <div className="tln-library__filters">
                <div className="tln-library__search">
                  <Search size={16} aria-hidden="true" />
                  <input
                    aria-label="Search stories"
                    placeholder="Find a story…"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                  {query && (
                    <button aria-label="Clear search" onClick={() => setQuery("")}>
                      <X size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>
                <select
                  aria-label="Sort stories"
                  value={sort}
                  onChange={(event) => setSort(event.target.value as StorySort)}
                >
                  <option value="library">Library order</option>
                  <option value="title">Title A–Z</option>
                  <option value="scenes">Most scenes</option>
                </select>
              </div>
            </div>
            <p className="tln-sr-only" role="status">
              {visible.length} stories shown
            </p>
            {catalog.length ? (
              <div className="tln-library__grid">
                {catalog.map((story, index) => (
                  <StoryCard
                    key={story.id}
                    story={story}
                    index={index + 1}
                    stats={library.stats[story.id]}
                    onDelete={() => setDeleting(story)}
                    disabled={library.pending}
                    onOpen={() => void library.open(story.id)}
                  />
                ))}
              </div>
            ) : featured ? (
              <p className="tln-library__catalog-note">No other projects yet.</p>
            ) : (
              <div className="tln-library__no-results">
                <Search size={24} aria-hidden="true" />
                <h3>No stories found</h3>
                <p>Try another title, author, or phrase.</p>
                <button className="tln-btn" onClick={() => setQuery("")}>
                  Clear search
                </button>
              </div>
            )}
          </>
        )}
        <footer className="tln-library__footer">
          <p className="tln-library__storage">
            <ShieldCheck size={15} aria-hidden="true" />
            {library.durability === null
              ? "Checking local storage…"
              : library.durability.persisted
                ? `Stored in this browser, protected from automatic cleanup${describeUsage(library.durability) ? ` · ${describeUsage(library.durability)}` : ""}`
                : "Stored in this browser. Keep a backup of your work."}
          </p>
        </footer>
      </div>
    </main>
  );
}
