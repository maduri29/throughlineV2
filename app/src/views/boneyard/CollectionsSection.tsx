import { useState, type FormEvent } from "react";
import type { Collection } from "../../data/boneyard/types";
import { RunBtn } from "./Draft";
import type { BoneyardController } from "./useBoneyard";

function CollectionEditor({
  c,
  by,
  onRemoved,
}: {
  c: Collection;
  by: BoneyardController;
  onRemoved: () => void;
}) {
  const [title, setTitle] = useState(c.title);
  const [description, setDescription] = useState(c.description);
  return (
    <details className="by-collection-editor">
      <summary>{c.title}</summary>
      <label>
        Name
        <input value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label>
        Description
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} />
      </label>
      <div className="by-actions">
        <RunBtn
          by={by}
          disabled={!title.trim()}
          run={() => by.editCollection(c.id, { title, description })}
        >
          Save collection
        </RunBtn>
        <RunBtn by={by} run={() => by.editCollection(c.id, { deleted: true })} after={onRemoved}>
          Remove collection, keep ideas
        </RunBtn>
      </div>
    </details>
  );
}

export function CollectionsSection({
  by,
  active,
  selectedId,
  onRemoved,
}: {
  by: BoneyardController;
  active: Collection[];
  selectedId: string;
  onRemoved: (id: string) => void;
}) {
  const [title, setTitle] = useState("");
  const deleted = by.snapshot.collections.filter((c) => c.deleted);
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void by.run(() => by.createCollection(title)).then((ok) => ok && setTitle(""));
  };
  return (
    <details className="by-collections">
      <summary>
        Collections <span>{active.length}</span>
      </summary>
      <form className="by-actions" onSubmit={onSubmit}>
        <input
          aria-label="New collection name"
          placeholder="A loose collection…"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <button className="tln-btn" disabled={!title.trim() || by.pending}>
          Create collection
        </button>
      </form>
      {active.map((c) => (
        <CollectionEditor
          key={c.id}
          c={c}
          by={by}
          onRemoved={() => selectedId === c.id && onRemoved(c.id)}
        />
      ))}
      {deleted.map((c) => (
        <p key={c.id}>
          {c.title}{" "}
          <RunBtn by={by} run={() => by.editCollection(c.id, { deleted: false })}>
            Restore collection
          </RunBtn>
        </p>
      ))}
    </details>
  );
}
