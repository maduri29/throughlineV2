import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { useGraphStore } from "../../store";
import { ideaLabel, revisionHeads } from "../../data/boneyard/repository";
import type { Idea, Revision, Thought } from "../../data/boneyard/types";
import type { BoneyardController } from "./useBoneyard";
import { DraftWarning, RunBtn, date, useDraft } from "./Draft";

const PROMPTS = [
  "What interests you here?",
  "What is missing?",
  "What changes if the opposite is true?",
];

function ThoughtEditor({ entry, by }: { entry: Thought; by: BoneyardController }) {
  const draft = useDraft(`throughline:thought:${entry.id}`, entry.body);
  const [editing, setEditing] = useState(false);
  const basis = useRef(revisionHeads(by.snapshot.revisions, entry.id).map((r) => r.id));
  useEffect(() => {
    if (!editing) basis.current = revisionHeads(by.snapshot.revisions, entry.id).map((r) => r.id);
  }, [editing, entry.id, by.snapshot.revisions]);
  const save = async () => {
    if (await by.run(() => by.editThought(entry.id, draft.text, false, basis.current))) {
      draft.markSaved();
      setEditing(false);
    }
  };
  return (
    <article className="by-thought">
      <p className="by-meta">
        {date(entry.createdAt)} {entry.updatedAt > entry.createdAt ? "· edited" : ""}{" "}
        {entry.deleted ? "· removed" : ""}
      </p>
      {editing ? (
        <>
          <textarea
            aria-label="Edit thought"
            value={draft.text}
            onChange={(e) => draft.setText(e.target.value)}
          />
          <DraftWarning show={draft.draftError} />
          <button
            className="tln-btn"
            disabled={by.pending || !draft.text.trim()}
            onClick={() => void save()}
          >
            Save thought
          </button>
        </>
      ) : (
        <p className="by-prose">{entry.body}</p>
      )}
      <div className="by-actions">
        {!entry.deleted && (
          <button className="tln-btn" onClick={() => setEditing(!editing)}>
            {editing ? "Cancel edit" : "Edit thought"}
          </button>
        )}
        <RunBtn by={by} run={() => by.editThought(entry.id, entry.body, !entry.deleted)}>
          {entry.deleted ? "Restore thought" : "Remove thought"}
        </RunBtn>
      </div>
    </article>
  );
}

export function IdeaDetail({
  idea,
  by,
  onClose,
  onOpen,
  onEvolve,
  onGrown,
}: {
  idea: Idea;
  by: BoneyardController;
  onClose: () => void;
  onOpen: (id: string) => void;
  onEvolve: () => void;
  onGrown: (id: string) => void;
}) {
  const body = useDraft(`throughline:idea:${idea.id}:body`, idea.body);
  const thought = useDraft(`throughline:idea:${idea.id}:thought`);
  const [title, setTitle] = useState(idea.title);
  const [tags, setTags] = useState(idea.tags.join(", "));
  const [conn, setConn] = useState({ id: "", note: "" });
  const [showDeleted, setShowDeleted] = useState(false);
  const initialBody = useRef(idea.body);
  const basis = useRef(revisionHeads(by.snapshot.revisions, idea.id).map((r) => r.id));
  useEffect(() => {
    if (idea.body === initialBody.current)
      basis.current = revisionHeads(by.snapshot.revisions, idea.id).map((r) => r.id);
  }, [idea.body, idea.id, by.snapshot.revisions]);

  const projects = useGraphStore((s) => s.projects);
  const snap = by.snapshot;
  const thoughts = snap.thoughts.filter((t) => t.ideaId === idea.id && (showDeleted || !t.deleted));
  const connections = snap.connections.filter(
    (c) => !c.deleted && (c.from === idea.id || c.to === idea.id),
  );
  const history = snap.revisions
    .filter((r) => r.entityId === idea.id && r.kind === "idea")
    .sort((a, b) => b.at - a.at);
  const conflicts = snap.conflicts.filter(
    (c) =>
      c.entityId === idea.id ||
      snap.thoughts.some((t) => t.id === c.entityId && t.ideaId === idea.id),
  );
  const activeCollections = snap.collections.filter((c) => !c.deleted);

  const applyVersion = async (v: Revision, restore: boolean) => {
    if (
      !(await by.run(() => (restore ? by.restoreRevision(v) : by.resolve(v)))) ||
      v.kind !== "idea"
    )
      return;
    basis.current = await by.currentParents(idea.id);
    initialBody.current = v.value.body;
    body.setText(v.value.body);
    body.markSaved();
    setTitle(v.value.title);
    setTags(v.value.tags.join(", "));
  };

  const saveIdea = async () => {
    const list = tags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    if (
      !(await by.run(() =>
        by.editIdea(idea.id, { title, body: body.text, tags: [...new Set(list)] }, basis.current),
      ))
    )
      return;
    basis.current = await by.currentParents(idea.id);
    initialBody.current = body.text;
    body.markSaved();
  };

  return (
    <section className="by-detail" aria-label="Idea details">
      <div className="by-detail__head">
        <button className="tln-btn by-back" onClick={onClose}>
          <ArrowLeft size={16} /> Back to ideas
        </button>
        <span className="by-meta">{date(idea.createdAt)}</span>
      </div>
      <h2 className="by-detail__title">{ideaLabel(idea)}</h2>
      {conflicts.map((conflict) => (
        <section key={conflict.entityId} className="by-conflict" role="alert">
          <h3>Two versions need your choice</h3>
          <p>Both versions are preserved. Choose one to continue, or copy text from both first.</p>
          {conflict.versions.map((v) => (
            <div key={v.id}>
              <pre>{"body" in v.value ? v.value.body : JSON.stringify(v.value)}</pre>
              <button
                className="tln-btn"
                disabled={by.pending}
                onClick={() => void applyVersion(v, false)}
              >
                Keep this version
              </button>
            </div>
          ))}
        </section>
      ))}
      <label>
        Optional title
        <input
          aria-label="Idea title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Name it when you’re ready"
        />
      </label>
      <label>
        The idea
        <textarea
          aria-label="Idea body"
          rows={7}
          value={body.text}
          onChange={(e) => body.setText(e.target.value)}
        />
      </label>
      <DraftWarning show={body.draftError} />
      <label>
        Optional tags
        <input
          aria-label="Idea tags"
          value={tags}
          onChange={(e) => setTags(e.target.value)}
          placeholder="Separate tags with commas"
        />
      </label>
      <div className="by-actions">
        <button
          className="tln-btn tln-btn--accent"
          disabled={by.pending || !body.text.trim()}
          onClick={() => void saveIdea()}
        >
          Save idea
        </button>
        <button className="tln-btn" disabled={by.pending} onClick={onEvolve}>
          Evolve idea
        </button>
      </div>
      <details className="by-revisions">
        <summary>Original capture & saved versions</summary>
        <h3>Original capture</h3>
        <p className="by-prose">{idea.original}</p>
        {history.slice(0, 20).map((v) => (
          <div key={v.id}>
            <span className="by-meta">{date(v.at)}</span>
            <p className="by-prose">{v.kind === "idea" ? v.value.body : ""}</p>
            <button
              className="tln-btn"
              disabled={by.pending}
              onClick={() => void applyVersion(v, true)}
            >
              Restore this version
            </button>
          </div>
        ))}
      </details>
      <section className="by-thoughts">
        <h3>Let the thought continue</h3>
        <textarea
          aria-label="Add a thought"
          placeholder="A new angle, a question, something you noticed…"
          value={thought.text}
          onChange={(e) => thought.setText(e.target.value)}
          rows={3}
        />
        <DraftWarning show={thought.draftError} />
        <RunBtn
          by={by}
          disabled={!thought.text.trim()}
          run={() => by.addThought(idea.id, thought.text)}
          after={() => thought.setText("")}
        >
          Add thought
        </RunBtn>
        {thoughts.map((entry) => (
          <ThoughtEditor key={entry.id} entry={entry} by={by} />
        ))}
        <label className="by-select">
          <input
            type="checkbox"
            checked={showDeleted}
            onChange={(e) => setShowDeleted(e.target.checked)}
          />{" "}
          Show removed thoughts
        </label>
      </section>
      <details>
        <summary>Explore this idea</summary>
        <ul>
          {PROMPTS.map((q) => (
            <li key={q}>{q}</li>
          ))}
        </ul>
      </details>
      <section>
        <h3>Collections</h3>
        {activeCollections.map((c) => (
          <label className="by-select" key={c.id}>
            <input
              type="checkbox"
              disabled={by.pending}
              checked={snap.memberships.some(
                (m) => !m.deleted && m.ideaId === idea.id && m.collectionId === c.id,
              )}
              onChange={(e) => void by.run(() => by.setMembership(idea.id, c.id, e.target.checked))}
            />{" "}
            {c.title}
          </label>
        ))}
        {!activeCollections.length && (
          <p className="by-meta">Create a collection above to gather related fragments.</p>
        )}
      </section>
      <section>
        <h3>Connected ideas</h3>
        {connections.map((c) => {
          const other = snap.ideas.find((i) => i.id === (c.from === idea.id ? c.to : c.from));
          return (
            <div key={c.id} className="by-connection">
              <button className="by-text-button" onClick={() => onOpen(other?.id ?? "")}>
                {other ? ideaLabel(other) : "Unavailable idea"}
              </button>
              <p>{c.note}</p>
              <RunBtn by={by} run={() => by.disconnect(c.id)}>
                Remove connection
              </RunBtn>
            </div>
          );
        })}
        <select
          aria-label="Connect another idea"
          value={conn.id}
          onChange={(e) => setConn((c) => ({ ...c, id: e.target.value }))}
        >
          <option value="">Choose an idea…</option>
          {snap.ideas
            .filter((i) => i.id !== idea.id && i.disposition !== "trash")
            .map((i) => (
              <option key={i.id} value={i.id}>
                {ideaLabel(i)}
              </option>
            ))}
        </select>
        <input
          aria-label="Connection reason"
          placeholder="What connects them? (optional)"
          value={conn.note}
          onChange={(e) => setConn((c) => ({ ...c, note: e.target.value }))}
        />
        <RunBtn
          by={by}
          disabled={!conn.id}
          run={() => by.connect(idea.id, conn.id, conn.note)}
          after={() => setConn({ id: "", note: "" })}
        >
          Connect ideas
        </RunBtn>
      </section>
      <section>
        <h3>Stories this idea inspired</h3>
        {snap.evolutions
          .filter((e) => e.sourceIds.includes(idea.id))
          .map((e) => (
            <div className="by-connection" key={e.id}>
              <span>{e.destinationTitle}</span>
              {projects.some((p) => p.id === e.destinationId) ? (
                <button className="tln-btn" onClick={() => onGrown(e.destinationId)}>
                  Open story <ArrowUpRight size={14} />
                </button>
              ) : (
                <p className="by-meta">
                  Destination is not on this device. Its source history is preserved.
                </p>
              )}
            </div>
          ))}
      </section>
      <div className="by-actions by-lifecycle">
        <RunBtn
          by={by}
          run={() =>
            by.editIdea(idea.id, {
              disposition: idea.disposition === "active" ? "aside" : "active",
            })
          }
        >
          {idea.disposition === "active" ? "Set aside" : "Restore to ideas"}
        </RunBtn>
        <RunBtn
          by={by}
          run={() => by.editIdea(idea.id, { snoozedUntil: Date.now() + 7 * 86400000 })}
        >
          Snooze revisit for a week
        </RunBtn>
        {idea.disposition !== "trash" && (
          <RunBtn by={by} run={() => by.editIdea(idea.id, { disposition: "trash" })}>
            Move to trash
          </RunBtn>
        )}
      </div>
    </section>
  );
}
