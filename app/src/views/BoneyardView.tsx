import { prepareSound } from "../sounds";
import { useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Download, Pin, Search, Upload } from "lucide-react";
import Loader from "./Loader";
import { ideaLabel } from "../data/boneyard/repository";
import type { Revision, Thought } from "../data/boneyard/types";
import { RunBtn, date } from "./boneyard/Draft";
import { useBoneyard, type BoneyardController } from "./boneyard/useBoneyard";
import { EvolutionPreview } from "./boneyard/EvolutionPreview";
import { IdeaDetail } from "./boneyard/IdeaDetail";
import { IdeaCapture } from "./boneyard/IdeaCapture";
import { CollectionsSection } from "./boneyard/CollectionsSection";

const PAGE_SIZE = 50;
const FILTER_OPTIONS = [
  ["active", "All ideas"],
  ["pinned", "Pinned"],
  ["aside", "Set aside"],
  ["trash", "Trash"],
] as const;
const CONFLICT_KIND: Record<string, string> = { idea: "Idea", thought: "Follow-up thought" };
const conflictText = (v: Revision["value"]) =>
  "body" in v ? v.body : "title" in v ? v.title : "note" in v ? v.note : "Collection membership";

function ConflictReview({ by, onOpen }: { by: BoneyardController; onOpen: (id: string) => void }) {
  const { conflicts } = by.snapshot;
  if (!conflicts.length) return null;
  return (
    <details className="by-conflict">
      <summary>
        {conflicts.length} concurrent edit{conflicts.length === 1 ? "" : "s"} preserved for review
      </summary>
      <p>Nothing was discarded. Choosing a version keeps the others in saved history.</p>
      {conflicts.map((conflict) => (
        <section key={conflict.entityId}>
          <h3>{CONFLICT_KIND[conflict.kind] ?? "Organization change"}</h3>
          {conflict.versions.map((v) => (
            <div key={v.id}>
              <p className="by-prose">{conflictText(v.value)}</p>
              {"deleted" in v.value && <p>{v.value.deleted ? "Removed" : "Kept"}</p>}
              <RunBtn by={by} run={() => by.resolve(v)}>
                Keep this version
              </RunBtn>
            </div>
          ))}
          {conflict.kind === "idea" && (
            <button className="tln-btn" onClick={() => onOpen(conflict.entityId)}>
              Open affected idea
            </button>
          )}
        </section>
      ))}
    </details>
  );
}

export default function BoneyardView({ onGrown }: { onGrown: (id: string) => void }) {
  const by = useBoneyard();
  const router = useRouter();
  const selectedId = useSearchParams().get("idea");
  const { ideas, thoughts, memberships, collections } = by.snapshot;
  const selected = ideas.find((i) => i.id === selectedId);
  const [chosen, setChosen] = useState<string[]>([]);
  const [evolving, setEvolving] = useState<string[] | null>(null);
  const [notice, setNotice] = useState("");
  const [search, setSearchState] = useState({
    query: "",
    filter: "active",
    collectionId: "",
    limit: PAGE_SIZE,
  });
  const input = useRef<HTMLInputElement>(null);

  const setSearch = (patch: Partial<typeof search>) =>
    setSearchState((s) => ({ ...s, ...patch, limit: PAGE_SIZE }));
  const term = search.query.trim().toLocaleLowerCase();

  const thoughtsByIdea = useMemo(() => {
    const map = new Map<string, Thought[]>();
    for (const t of thoughts) {
      if (t.deleted) continue;
      const list = map.get(t.ideaId) ?? [];
      list.push(t);
      map.set(t.ideaId, list);
    }
    return map;
  }, [thoughts]);

  const matches = useMemo(() => {
    const inCol = search.collectionId
      ? new Set(
          memberships
            .filter((m) => !m.deleted && m.collectionId === search.collectionId)
            .map((m) => m.ideaId),
        )
      : null;
    return ideas.filter((i) => {
      const okDisp =
        search.filter === "pinned"
          ? i.pinned && i.disposition === "active"
          : i.disposition === search.filter;
      if (!okDisp || (inCol && !inCol.has(i.id))) return false;
      if (!term) return true;
      return [i.title, i.body, ...i.tags, ...(thoughtsByIdea.get(i.id) ?? []).map((t) => t.body)]
        .join("\n")
        .toLocaleLowerCase()
        .includes(term);
    });
  }, [ideas, search.filter, search.collectionId, memberships, term, thoughtsByIdea]);

  const activeCollections = useMemo(() => collections.filter((c) => !c.deleted), [collections]);
  const open = (id: string) => router.push(`/boneyard?idea=${encodeURIComponent(id)}`);
  const close = () => router.push("/boneyard");
  const toggleChoose = (id: string, checked: boolean) =>
    setChosen((ids) => (checked ? [...ids, id] : ids.filter((x) => x !== id)));

  async function capture(text: string, onError: (message: string) => void) {
    const confirmCapture = prepareSound("click-clip-soft");
    const kept = await by.run(() => by.capture(text), onError);
    if (kept) confirmCapture();
    if (kept) setNotice("Idea kept. Leave another whenever it arrives.");
    return kept;
  }

  const revisit = () =>
    void by.run(async () => {
      const id = await by.revisit();
      if (id) open(id);
      setNotice(
        id
          ? "An idea to revisit. Skip it freely; it won’t be suggested again today."
          : "Nothing to revisit right now. Recently shown and snoozed ideas are resting.",
      );
    });

  return (
    <main className={`tln-library by-page${selectedId ? " by-page--selected" : ""}`}>
      <header className="by-header">
        <div>
          <p className="by-eyebrow">IDEA NOTEBOOK</p>
          <h1 className="by-title">Boneyard</h1>
          <p className="by-subtitle">Save a fragment, connect ideas, or grow them into a story.</p>
        </div>
        <div className="by-actions">
          <RunBtn by={by} run={by.exportBackup}>
            <Download size={15} /> Back up ideas
          </RunBtn>
          <button className="tln-btn" disabled={by.pending} onClick={() => input.current?.click()}>
            <Upload size={15} /> Import ideas
          </button>
          <input
            ref={input}
            hidden
            type="file"
            accept=".json"
            aria-label="Import ideas backup"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void by.run(() => by.importBackup(file));
            }}
          />
        </div>
      </header>
      <ConflictReview by={by} onOpen={open} />
      {by.error && (
        <p className="by-error" role="alert">
          {by.error}
        </p>
      )}
      {notice && (
        <p role="status" className="by-notice">
          {notice}
        </p>
      )}
      <IdeaCapture onCapture={capture} pending={by.pending} />
      <div className="by-controls">
        <div className="by-search">
          <Search size={16} />
          <input
            aria-label="Search ideas"
            placeholder="Find a thought, phrase, or tag…"
            value={search.query}
            onChange={(e) => setSearch({ query: e.target.value })}
          />
        </div>
        <div className="by-filters">
          {FILTER_OPTIONS.map(([value, label]) => (
            <button
              key={value}
              className={`by-filter${search.filter === value ? " by-filter--on" : ""}`}
              aria-pressed={search.filter === value}
              onClick={() => setSearch({ filter: value })}
            >
              {label}
            </button>
          ))}
        </div>
        <select
          aria-label="Filter by collection"
          value={search.collectionId}
          onChange={(e) => setSearch({ collectionId: e.target.value })}
        >
          <option value="">Every collection</option>
          {activeCollections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>
        <button className="tln-btn" disabled={by.pending} onClick={revisit}>
          Revisit an idea
        </button>
      </div>
      <CollectionsSection
        by={by}
        active={activeCollections}
        selectedId={search.collectionId}
        onRemoved={(id) => search.collectionId === id && setSearch({ collectionId: "" })}
      />
      {chosen.length > 0 && (
        <div className="by-selection">
          <span>{chosen.length} selected</span>
          <button className="tln-btn tln-btn--accent" onClick={() => setEvolving(chosen)}>
            Evolve selected ideas
          </button>
          <button className="tln-btn" onClick={() => setChosen([])}>
            Clear selection
          </button>
        </div>
      )}
      <div className={`by-workspace${selectedId ? " by-workspace--detail" : ""}`}>
        <section className="by-list" aria-label="Ideas">
          {by.loading ? (
            <div className="by-meta">
              <Loader inline label="Opening ideas" />
            </div>
          ) : (
            <p className="by-meta" role="status">
              {`${matches.length} idea${matches.length === 1 ? "" : "s"}`}
            </p>
          )}
          {!by.loading && !matches.length && (
            <div className="by-empty">
              <h2>{ideas.length ? "No ideas here yet" : "It doesn’t have to be a story yet."}</h2>
              <p>
                {term
                  ? "Try another phrase. Search includes your follow-up thoughts."
                  : "Keep the fragment. You can figure out what it means later."}
              </p>
            </div>
          )}
          {matches.slice(0, search.limit).map((idea) => {
            const label = ideaLabel(idea);
            const list = thoughtsByIdea.get(idea.id) ?? [];
            const matched = term
              ? list.find((t) => t.body.toLocaleLowerCase().includes(term))
              : undefined;
            return (
              <article
                key={idea.id}
                className={`by-card${selectedId === idea.id ? " by-card--on" : ""}`}
              >
                <div className="by-card__head">
                  <button className="by-card__title" onClick={() => open(idea.id)}>
                    {label}
                  </button>
                  <button
                    className="by-icon-button"
                    aria-label={idea.pinned ? "Unpin idea" : "Pin idea"}
                    aria-pressed={idea.pinned}
                    disabled={by.pending}
                    onClick={() =>
                      void by.run(() => by.editIdea(idea.id, { pinned: !idea.pinned }))
                    }
                  >
                    <Pin size={16} />
                  </button>
                </div>
                <p className="by-card__summary">{idea.body}</p>
                {matched && <p className="by-match">In a thought: {matched.body.slice(0, 180)}</p>}
                <div className="by-meta">
                  <span>{date(idea.createdAt)}</span>
                  <span>{list.length} thoughts</span>
                  {idea.tags.map((tag) => (
                    <span key={tag} className="by-tag">
                      {tag}
                    </span>
                  ))}
                </div>
                <div className="by-actions">
                  <button className="tln-btn" onClick={() => open(idea.id)}>
                    Explore idea
                  </button>
                  {idea.disposition !== "trash" && (
                    <label className="by-select">
                      <input
                        type="checkbox"
                        aria-label={`Select ${label} for evolution`}
                        checked={chosen.includes(idea.id)}
                        onChange={(e) => toggleChoose(idea.id, e.target.checked)}
                      />{" "}
                      Select
                    </label>
                  )}
                </div>
              </article>
            );
          })}
          {matches.length > search.limit && (
            <button
              className="tln-btn"
              onClick={() => setSearchState((s) => ({ ...s, limit: s.limit + PAGE_SIZE }))}
            >
              Show more ideas ({matches.length - search.limit} remaining)
            </button>
          )}
        </section>
        {selected && (
          <IdeaDetail
            key={selected.id}
            idea={selected}
            by={by}
            onClose={close}
            onOpen={open}
            onEvolve={() => setEvolving([selected.id])}
            onGrown={onGrown}
          />
        )}
        {selectedId && !selected && !by.loading && (
          <section className="by-detail">
            <button className="tln-btn" onClick={close}>
              <ArrowLeft size={15} /> Back to ideas
            </button>
            <p>
              This idea isn’t available on this device. Import its Boneyard backup or sync to
              recover it.
            </p>
          </section>
        )}
      </div>
      {evolving && (
        <EvolutionPreview
          sourceIds={evolving}
          by={by}
          onClose={() => setEvolving(null)}
          onGrown={onGrown}
        />
      )}
    </main>
  );
}
