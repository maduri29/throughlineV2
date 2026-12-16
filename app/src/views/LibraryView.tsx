import { prepareSound, soundEnabled, setSoundEnabled } from "../sounds";
import StudioCamera from "./StudioCamera";
import { useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  FilePenLine,
  LayoutGrid,
  List,
  Plus,
  Search,
  ShieldCheck,
  Upload,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { describeUsage } from "../data/durability";
import { selectStories, type StorySort } from "../data/library";
import { suggestedCopyTitle } from "../data/storyCopies";
import type { GraphNode } from "../types";
import {
  CreateStoryForm,
  DeleteStoryDialog,
  StoryTitleDialog,
  type StoryTitleAction,
} from "./library/LibraryDialogs";
import { coverForTitle, StoryCard } from "./library/StoryCard";
import { useStoryLibrary } from "./library/useStoryLibrary";

type LibraryModal =
  | { kind: "none" }
  | { kind: "create" }
  | { kind: "title"; action: StoryTitleAction; story: GraphNode }
  | { kind: "delete"; story: GraphNode };

export default function LibraryView({ onOpen }: { onOpen: (id: string, view?: "script") => void }) {
  const [sounds, setSounds] = useState(soundEnabled);
  const library = useStoryLibrary(onOpen);
  const [modal, setModal] = useState<LibraryModal>({ kind: "none" });
  const [notice, setNotice] = useState("");
  const titleActionTrigger = useRef<HTMLButtonElement>(null);
  const [query, setQuery] = useState("");
  const [layout, setLayout] = useState<"grid" | "list">("grid");
  const [sort, setSort] = useState<StorySort>("library");
  const importInput = useRef<HTMLInputElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const newStoryButton = useRef<HTMLButtonElement>(null);
  const empty = library.projects.length === 0;
  const [pick, setPick] = useState<string>();
  const recent =
    library.projects.find(({ id }) => id === pick) ??
    library.projects.find(({ id }) => id === library.projectId) ??
    library.projects[0];
  const index = recent ? library.projects.indexOf(recent) : 0;
  function browse(step: number) {
    const count = library.projects.length;
    setPick(library.projects[(index + step + count) % count]?.id);
  }
  const visible = useMemo(
    () => selectStories(library.projects, query, sort, library.stats),
    [library.projects, query, sort, library.stats],
  );
  const searching = Boolean(query.trim());

  function clearSearch() {
    setQuery("");
    searchInput.current?.focus();
  }

  function beginTitleAction(
    action: StoryTitleAction,
    story: GraphNode,
    trigger: HTMLButtonElement,
  ) {
    titleActionTrigger.current = trigger;
    setNotice("");
    library.clearError();
    setModal({ kind: "title", action, story });
  }

  function closeTitleAction() {
    setModal({ kind: "none" });
    requestAnimationFrame(() =>
      (titleActionTrigger.current?.isConnected
        ? titleActionTrigger.current
        : newStoryButton.current
      )?.focus(),
    );
  }

  async function confirmTitleAction(title: string) {
    if (modal.kind !== "title") return;
    const { action, story } = modal;
    if (action === "rename") {
      if (!(await library.rename(story.id, title))) return;
      setNotice(`Renamed “${story.title}” to “${title}”.`);
    } else {
      const result = await library.duplicate(story.id, title);
      if (!result) return;
      const m = result.missingFiles;
      setNotice(
        `Created “${title}”.${m ? ` ${m} attachment ${m === 1 ? "file was" : "files were"} not on this device; the copy retains ${m === 1 ? "its name" : "their names"} only.` : ""}`,
      );
    }
    setQuery("");
    closeTitleAction();
  }

  const usage = library.durability ? describeUsage(library.durability) : "";

  return (
    <main className="tln-library">
      <div className="tln-library__inner">
        {modal.kind === "title" && (
          <StoryTitleDialog
            action={modal.action}
            originalTitle={modal.story.title}
            suggestedTitle={
              modal.action === "duplicate"
                ? suggestedCopyTitle(modal.story.title, library.projects)
                : modal.story.title
            }
            pending={library.pending}
            error={library.error}
            onCancel={closeTitleAction}
            onConfirm={(title) => void confirmTitleAction(title)}
          />
        )}
        {modal.kind === "delete" && (
          <DeleteStoryDialog
            title={modal.story.title}
            pending={library.pending}
            onCancel={() => setModal({ kind: "none" })}
            onConfirm={async () => {
              if (await library.remove(modal.story.id)) setModal({ kind: "none" });
            }}
            error={library.error}
          />
        )}
        <header className="tln-library__head">
          <div>
            <h1 className="tln-library__title">Story library</h1>
          </div>
          <div className="tln-library__actions">
            <button
              className="tln-btn"
              type="button"
              aria-label="Sound effects"
              aria-pressed={sounds}
              onClick={() => setSounds(setSoundEnabled(!sounds))}
            >
              {sounds ? (
                <Volume2 size={15} aria-hidden="true" />
              ) : (
                <VolumeX size={15} aria-hidden="true" />
              )}
              Sound effects {sounds ? "on" : "off"}
            </button>
            {sounds && (
              <button
                type="button"
                className="tln-btn"
                onClick={() => prepareSound("foley-paper-slide")()}
              >
                Test sound
              </button>
            )}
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
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void library.importBackup(file);
              }}
            />
            <button
              ref={newStoryButton}
              className="tln-btn tln-btn--accent"
              disabled={library.pending}
              aria-expanded={modal.kind === "create"}
              onClick={() => setModal({ kind: "create" })}
            >
              <Plus size={16} aria-hidden="true" /> New story
            </button>
          </div>
        </header>
        {modal.kind === "create" && (
          <CreateStoryForm
            pending={library.pending}
            onCancel={() => {
              setModal({ kind: "none" });
              newStoryButton.current?.focus();
            }}
            onCreate={library.create}
          />
        )}
        {notice && (
          <p className="tln-library__action-notice" role="status">
            {notice}
          </p>
        )}
        {library.error && modal.kind !== "title" && (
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
          <section
            className="tln-library__welcome"
            data-cover={coverForTitle("High Water")}
            aria-labelledby="welcome-title"
          >
            <StudioCamera />
            <div className="tln-library__feature-copy">
              <p className="tln-library__feature-label">Take one</p>
              <h2 id="welcome-title">Start a screenplay</h2>
              <p>Write a screenplay, map your scenes, and build your cast in one workspace.</p>
              <button
                className="tln-library__sample"
                disabled={library.pending}
                onClick={() => void library.sample()}
              >
                Open the sample story <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
          </section>
        ) : (
          <>
            {recent && !searching && (
              <section
                className="tln-library__welcome tln-library__resume"
                data-cover={coverForTitle(recent.title)}
                aria-labelledby="resume-title"
              >
                <StudioCamera />
                <div className="tln-library__feature-copy">
                  <p className="tln-library__feature-label">
                    {recent.id === library.projectId ? "Last opened" : "On the shelf"} · {index + 1}{" "}
                    / {library.projects.length}
                  </p>
                  <h2 id="resume-title" aria-live="polite">
                    {recent.title}
                  </h2>
                  {recent.synopsis && <p>{recent.synopsis}</p>}
                  <div className="tln-library__resume-actions">
                    <button
                      className="tln-library__sample"
                      disabled={library.pending}
                      onClick={() => {
                        prepareSound("foley-paper-slide")();
                        void library.open(recent.id, "script");
                      }}
                    >
                      {recent.id === library.projectId ? "Continue writing" : "Open script"}{" "}
                      <FilePenLine size={16} aria-hidden="true" />
                    </button>
                    {library.projects.length > 1 && (
                      <div className="shelf-browse" role="group" aria-label="Browse stories">
                        <button
                          type="button"
                          aria-label="Previous story"
                          onClick={() => browse(-1)}
                        >
                          <ArrowLeft size={18} aria-hidden="true" />
                        </button>
                        <button type="button" aria-label="Next story" onClick={() => browse(1)}>
                          <ArrowRight size={18} aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}
            <div className="tln-library__toolbar">
              <div>
                <h2>
                  {searching ? "Search results" : "All stories"} <span>{visible.length}</span>
                </h2>
              </div>
              <div className="tln-library__filters">
                <div className="tln-library__search">
                  <Search size={16} aria-hidden="true" />
                  <input
                    ref={searchInput}
                    aria-label="Search stories"
                    placeholder="Find a story…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape" && query) {
                        e.stopPropagation();
                        clearSearch();
                      }
                    }}
                  />
                  {query && (
                    <button aria-label="Clear search" onClick={clearSearch}>
                      <X size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>
                <select
                  aria-label="Sort stories"
                  value={sort}
                  onChange={(e) => setSort(e.target.value as StorySort)}
                >
                  <option value="library">Library order</option>
                  <option value="title">Title A–Z</option>
                  <option value="scenes">Most scenes</option>
                </select>
                <div className="tln-library__layout" role="group" aria-label="Story layout">
                  <button
                    type="button"
                    title="Grid view"
                    aria-label="Grid view"
                    aria-pressed={layout === "grid"}
                    onClick={() => setLayout("grid")}
                  >
                    <LayoutGrid size={16} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    title="List view"
                    aria-label="List view"
                    aria-pressed={layout === "list"}
                    onClick={() => setLayout("list")}
                  >
                    <List size={17} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
            <p className="tln-sr-only" role="status">
              {visible.length} {visible.length === 1 ? "story" : "stories"} shown
            </p>
            {visible.length ? (
              <div className={`tln-library__grid tln-library__grid--${layout}`}>
                {visible.map((story) => (
                  <StoryCard
                    key={story.id}
                    story={story}
                    stats={library.stats[story.id]}
                    onDelete={() => setModal({ kind: "delete", story })}
                    onRename={(trigger) => beginTitleAction("rename", story, trigger)}
                    onDuplicate={(trigger) => beginTitleAction("duplicate", story, trigger)}
                    disabled={library.pending}
                    onOpen={() => void library.open(story.id)}
                  />
                ))}
              </div>
            ) : (
              <div className="tln-library__no-results">
                <Search size={24} aria-hidden="true" />
                <h3>No stories found</h3>
                <p>Try another title, author, or phrase.</p>
                <button className="tln-btn" onClick={clearSearch}>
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
                ? `Stored in this browser, protected from automatic cleanup${usage ? ` · ${usage}` : ""}`
                : "Stored in this browser. Keep a backup of your work."}
          </p>
        </footer>
      </div>
    </main>
  );
}
