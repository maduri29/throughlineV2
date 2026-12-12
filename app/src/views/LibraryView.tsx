import { motion, useMotionValue, useSpring, useReducedMotion } from "motion/react";
import { useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  LayoutGrid,
  List,
  Plus,
  Search,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import { describeUsage } from "../data/durability";
import { selectStories, type StorySort } from "../data/library";
import { useStoryLibrary } from "./library/useStoryLibrary";
import { StoryCard } from "./library/StoryCard";
import { CreateStoryForm } from "./library/CreateStoryForm";
import { DeleteStoryDialog } from "./library/DeleteStoryDialog";
import { StoryTitleDialog, type StoryTitleAction } from "./library/StoryTitleDialog";
import { suggestedCopyTitle } from "../data/storyCopies";
import type { GraphNode } from "../types";

export default function LibraryView({ onOpen }: { onOpen: (id: string) => void }) {
  const library = useStoryLibrary(onOpen);
  const [naming, setNaming] = useState(false);
  const [titleAction, setTitleAction] = useState<{
    action: StoryTitleAction;
    story: GraphNode;
  } | null>(null);
  const [notice, setNotice] = useState("");
  const titleActionTrigger = useRef<HTMLButtonElement>(null);
  const [deleting, setDeleting] = useState<GraphNode | null>(null);
  const [query, setQuery] = useState("");
  const [layout, setLayout] = useState<"grid" | "list">("grid");
  const [sort, setSort] = useState<StorySort>("library");
  const importInput = useRef<HTMLInputElement>(null);
  const newStoryButton = useRef<HTMLButtonElement>(null);
  const empty = library.projects.length === 0;
  const recent = library.projects.find(({ id }) => id === library.projectId);
  const visible = useMemo(
    () => selectStories(library.projects, query, sort, library.stats),
    [library.projects, query, sort, library.stats],
  );
  function cancelCreate() {
    setNaming(false);
    newStoryButton.current?.focus();
  }

  function beginTitleAction(
    action: StoryTitleAction,
    story: GraphNode,
    trigger: HTMLButtonElement,
  ) {
    titleActionTrigger.current = trigger;
    setNotice("");
    library.clearError();
    setTitleAction({ action, story });
  }

  function closeTitleAction() {
    setTitleAction(null);
    requestAnimationFrame(() => {
      const trigger = titleActionTrigger.current;
      (trigger?.isConnected ? trigger : newStoryButton.current)?.focus();
    });
  }

  async function confirmTitleAction(title: string) {
    if (!titleAction) return;
    const { action, story } = titleAction;
    if (action === "rename") {
      if (!(await library.rename(story.id, title))) return;
      setNotice(`Renamed “${story.title}” to “${title}”.`);
    } else {
      const result = await library.duplicate(story.id, title);
      if (!result) return;
      const missing = result.missingFiles;
      setNotice(
        `Created “${title}”.${missing ? ` ${missing} attachment ${missing === 1 ? "file was" : "files were"} not on this device; the copy retains ${missing === 1 ? "its name" : "their names"} only.` : ""}`,
      );
    }
    // A filter matching the former title may hide the changed or new card.
    setQuery("");
    closeTitleAction();
  }

  return (
    <main className="tln-library">
      <div className="tln-library__inner">
        {titleAction && (
          <StoryTitleDialog
            action={titleAction.action}
            originalTitle={titleAction.story.title}
            suggestedTitle={
              titleAction.action === "duplicate"
                ? suggestedCopyTitle(titleAction.story.title, library.projects)
                : titleAction.story.title
            }
            pending={library.pending}
            error={library.error}
            onCancel={closeTitleAction}
            onConfirm={(title) => void confirmTitleAction(title)}
          />
        )}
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
            <h1 className="tln-library__title">Story library</h1>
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
        {notice && (
          <p className="tln-library__action-notice" role="status">
            {notice}
          </p>
        )}
        {library.error && !titleAction && (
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
            <DraftSheets />
            <div className="tln-library__feature-copy">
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
            {recent && !query.trim() && (
              <section
                className="tln-library__welcome tln-library__resume"
                aria-labelledby="resume-title"
              >
                <DraftSheets story={recent} />
                <div className="tln-library__feature-copy">
                  <p className="tln-library__feature-label">Last opened</p>
                  <h2 id="resume-title">{recent.title}</h2>
                  {recent.synopsis && <p>{recent.synopsis}</p>}
                  <button
                    className="tln-library__sample"
                    disabled={library.pending}
                    onClick={() => void library.open(recent.id)}
                  >
                    Resume story <ArrowUpRight size={16} aria-hidden="true" />
                  </button>
                </div>
              </section>
            )}
            <div className="tln-library__toolbar">
              <div>
                <h2>
                  All stories <span>{library.projects.length}</span>
                </h2>
              </div>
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
                    onDelete={() => setDeleting(story)}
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

// React Bits SpotlightCard interaction, adapted for a single paper stack.
function DraftSheets({ story }: { story?: GraphNode }) {
  const reduced = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const spring = { stiffness: 240, damping: 28 };
  const lightX = useSpring(x, spring);
  const lightY = useSpring(y, spring);

  return (
    <div
      className="draft-sheets"
      aria-hidden="true"
      onPointerMove={
        reduced
          ? undefined
          : (event) => {
              if (event.pointerType !== "mouse") return;
              const bounds = event.currentTarget.getBoundingClientRect();
              x.set(event.clientX - bounds.left);
              y.set(event.clientY - bounds.top);
            }
      }
    >
      {!reduced && <motion.div className="draft-sheets__light" style={{ x: lightX, y: lightY }} />}
      <div className="draft-sheets__page">
        {story ? (
          <div className="draft-title">
            <strong>{story.title}</strong>
            {story.author && (
              <span>
                Written by
                <br />
                {story.author}
              </span>
            )}
          </div>
        ) : (
          <>
            <strong>INT. WRITING ROOM — NIGHT</strong>
            <i />
            <i />
            <i />
            <div className="draft-sheets__dialogue">
              <i />
              <i />
              <i />
            </div>
            <i />
            <i />
          </>
        )}
      </div>
    </div>
  );
}
