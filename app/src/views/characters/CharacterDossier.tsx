import { useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, Clapperboard, Pencil, UsersRound } from "lucide-react";
import { CHAR_ROLE_SUGGESTIONS } from "../../types";
import { CharacterPoster } from "./CharacterPoster";
import type { CharacterDraft, CharacterField, CharacterWorkspace } from "./useCharacterWorkspace";

export type { CharacterDraft, CharacterField };

type FieldDef = [CharacterField, string, string, number?, string?];
const FIELDS: FieldDef[] = [
  ["title", "Name", "Character name"],
  ["age", "Age", "e.g. late 30s, unknown"],
  ["role", "Story role", "Protagonist, foil…", 0, "character-role-suggestions"],
  ["synopsis", "Short summary", "Who are they in this story?", 2, "wide"],
  ["traits", "Traits & voice", "How do they think, speak, or behave?", 2, "02"],
  ["motivation", "Motivation", "What do they want?", 2, "02"],
  ["conflict", "Inner conflict or flaw", "What gets in their way?", 2, "02"],
  ["appearance", "Appearance & style", "Distinctive details, movement, clothing…", 3, "03"],
  ["backstory", "Backstory", "The history that matters to this story…", 4, "04"],
  ["relationships", "Relationship notes", "Tensions, loyalties, secrets…", 3, "05"],
];
const GROUPS = [
  ["02", "Personality & motives", "What drives them"],
  ["03", "Appearance & style", "How they present"],
  ["04", "Backstory", "What shaped them"],
  ["05", "Relationship notes", "Private notes on connections"],
] as const;

type Props = {
  ws: CharacterWorkspace;
  onBack: () => void;
  onChoose: (id: string) => void;
  onOpenNode: (id: string) => void;
};

export function CharacterDossier({ ws, onBack, onChoose, onOpenNode }: Props) {
  const [section, setSection] = useState<"profile" | "story">("profile");
  const [link, setLink] = useState({ open: false, pick: "", feedback: "" });
  const { character: ch, draft, context: ctx, nodes, availableScenes } = ws;

  if (!ch)
    return (
      <main className="character-dossier" aria-label="Character dossier">
        <div className="character-dossier__start">
          <UsersRound size={32} aria-hidden="true" />
          <h2>Meet your cast</h2>
          <p>Add a character to start building their story.</p>
          <button onClick={ws.create}>+ New character</button>
        </div>
      </main>
    );

  const isEditing = draft?.id === ch.id;
  const val = (k: CharacterField) => (isEditing ? draft.values[k] : (ch[k] ?? ""));
  const sceneCount = ctx?.sceneIds.length ?? 0;
  const relCount = ctx?.relations.length ?? 0;
  const groupFields = (num: string) => FIELDS.filter((f) => f[4] === num);

  const renderField = ([key, label, placeholder, rows = 0, extra]: FieldDef) => {
    const fp = {
      "aria-label": label,
      value: val(key),
      placeholder,
      onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        ws.changeField(key, e.target.value),
    };
    const list = extra === "character-role-suggestions" ? extra : undefined;
    const el = (
      <label className="character-dossier__field" key={key}>
        <span>{label}</span>
        {rows ? <textarea {...fp} rows={rows} /> : <input {...fp} list={list} />}
      </label>
    );
    return extra === "wide" ? (
      <div className="character-dossier__wide" key={key}>
        {el}
      </div>
    ) : (
      el
    );
  };

  const renderLinks = (ids: string[] | undefined, empty: string) =>
    ids?.length ? (
      ids.map((id) => (
        <button key={id} className="character-dossier__link" onClick={() => onOpenNode(id)}>
          {nodes[id]?.title ?? id}
        </button>
      ))
    ) : (
      <span className="character-dossier__muted">{empty}</span>
    );

  const row = (heading: ReactNode, body: ReactNode) => (
    <div className="character-dossier__context-row">
      <strong>{heading}</strong>
      <div>{body}</div>
    </div>
  );

  const onDelete = () =>
    window.confirm(`Delete character "${ch.title || "Untitled"}"? This cannot be undone.`) &&
    ws.remove();

  const onLinkSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!link.pick) return;
    const title = availableScenes.find((s) => s.id === link.pick)?.title;
    if (ws.linkScene(link.pick))
      setLink({
        open: false,
        pick: "",
        feedback: title ? `Linked ${title}.` : "Appearance linked.",
      });
  };

  const onPoster = (e: ChangeEvent<HTMLInputElement>) => {
    void ws.uploadPoster(e.target.files?.[0]);
    e.target.value = "";
  };

  const profileBody = (
    <>
      <p
        className={`character-dossier__summary${ch.synopsis ? "" : " character-dossier__summary--empty"}`}
      >
        {ch.synopsis || "Add an introduction to bring this character into focus."}
      </p>
      <section className="cast-story-preview" aria-label="Story appearances">
        <div className="cast-story-preview__heading">
          <div>
            <span className="character-dossier__eyebrow">On the page</span>
            <h3>Story appearances</h3>
          </div>
          <button type="button" onClick={() => setSection("story")}>
            All story links <span aria-hidden="true">→</span>
          </button>
        </div>
        {ctx?.sceneIds.length ? (
          <div className="cast-story-preview__scenes">
            {ctx.sceneIds.slice(0, 3).map((id, i) => (
              <button key={id} type="button" onClick={() => onOpenNode(id)}>
                <span>{String(i + 1).padStart(2, "0")}</span>
                <strong>{nodes[id]?.title ?? "Untitled scene"}</strong>
                <span aria-hidden="true">↗</span>
              </button>
            ))}
            {ctx.sceneIds.length > 3 && <small>+ {ctx.sceneIds.length - 3} more appearances</small>}
          </div>
        ) : (
          <div className="cast-story-preview__empty">
            <p>No scenes connected yet. Link an appearance to see this character in context.</p>
            <button type="button" onClick={() => setSection("story")}>
              Link a scene
            </button>
          </div>
        )}
      </section>
      {FIELDS.slice(4).some(([k]) => ch[k]?.trim()) && (
        <section className="character-dossier__read" aria-label="Character details">
          {GROUPS.map(([num, title]) => {
            const items = groupFields(num).filter(([k]) => ch[k]?.trim());
            return items.length ? (
              <div className="character-dossier__read-group" key={title}>
                <h3>{title}</h3>
                {items.map(([k, label]) => (
                  <div className="character-dossier__read-item" key={k}>
                    <strong>{k === "appearance" ? "Appearance" : label}</strong>
                    <p>{ch[k]}</p>
                  </div>
                ))}
              </div>
            ) : null;
          })}
        </section>
      )}
    </>
  );

  const storyBody = (
    <section className="character-dossier__context" aria-label="Story context">
      <div className="character-dossier__section-heading">
        <Clapperboard size={18} aria-hidden="true" />
        <h3>In the story</h3>
      </div>
      {row(
        <>
          Scenes <em>{sceneCount}</em>
        </>,
        <>
          {renderLinks(ctx?.sceneIds, "No scenes linked yet")}
          {availableScenes.length > 0 && (
            <button
              type="button"
              className="character-dossier__link cast-link-add"
              aria-expanded={link.open}
              onClick={() => setLink({ open: !link.open, pick: "", feedback: "" })}
            >
              + Link appearance
            </button>
          )}
        </>,
      )}
      {link.open && availableScenes.length > 0 && (
        <form className="cast-link-form" onSubmit={onLinkSubmit}>
          <label htmlFor="cast-appearance-scene">Scene appearance</label>
          <select
            id="cast-appearance-scene"
            value={link.pick}
            onChange={(e) => setLink((l) => ({ ...l, pick: e.target.value }))}
          >
            <option value="">Choose a scene</option>
            {availableScenes.map((s) => (
              <option key={s.id} value={s.id}>
                {`${s.number}. ${s.title}${s.sequence ? " · " + s.sequence : ""}`}
              </option>
            ))}
          </select>
          <button className="character-dossier__edit" type="submit" disabled={!link.pick}>
            Link scene
          </button>
        </form>
      )}
      {link.feedback && (
        <p className="cast-link-feedback" role="status">
          {link.feedback}
        </p>
      )}
      {ctx?.firstSceneId && (
        <p className="character-dossier__first-last">
          First: {nodes[ctx.firstSceneId]?.title}
          {ctx.lastSceneId && ctx.lastSceneId !== ctx.firstSceneId
            ? ` · Last: ${nodes[ctx.lastSceneId]?.title}`
            : ""}
        </p>
      )}
      {row(
        "Relations",
        ctx?.relations.length ? (
          ctx.relations.map((r) => (
            <button
              key={r.otherId}
              className="character-dossier__link"
              onClick={() => onChoose(r.otherId)}
            >
              {nodes[r.otherId]?.title ?? r.otherId}
              {r.label ? <em> · {r.label}</em> : null}
            </button>
          ))
        ) : (
          <span className="character-dossier__muted">No relations linked yet</span>
        ),
      )}
      {row("Themes", renderLinks(ctx?.themeIds, "None linked"))}
      {row("Locations", renderLinks(ctx?.locationIds, "None linked"))}
    </section>
  );

  const editBody = (
    <>
      <section className="character-dossier__section" aria-label="Essentials">
        <div className="character-dossier__section-heading">
          <span>01</span>
          <h3>Essentials</h3>
        </div>
        <div className="character-dossier__grid">{FIELDS.slice(0, 4).map(renderField)}</div>
      </section>
      {GROUPS.map(([num, title, subtitle]) => {
        const fs = groupFields(num);
        return (
          <details
            key={num}
            className="character-dossier__fold"
            open={fs.some(([k]) => Boolean(ch[k]))}
          >
            <summary>
              <span>{num}</span>
              <strong>{title}</strong>
              <small>{subtitle}</small>
            </summary>
            <div className="character-dossier__fold-body">{fs.map(renderField)}</div>
          </details>
        );
      })}
    </>
  );

  return (
    <main className="character-dossier" aria-label="Character dossier">
      <div className="character-dossier__inner" key={ch.id}>
        <header className="character-dossier__header">
          {!isEditing && (
            <button type="button" className="cast-back character-dossier__cancel" onClick={onBack}>
              <ArrowLeft size={16} aria-hidden="true" /> Back to cast
            </button>
          )}
          <div className="cast-profile-title">
            <span className="character-dossier__eyebrow">Character dossier</span>
            <h2>{ch.title || "Untitled character"}</h2>
          </div>
          <div className="character-dossier__actions">
            {isEditing ? (
              <>
                <button type="button" className="character-dossier__cancel" onClick={ws.cancel}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="character-dossier__edit"
                  disabled={ws.image.busy || !draft.values.title.trim()}
                  onClick={ws.save}
                >
                  Save changes
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="character-dossier__cancel character-dossier__cancel--danger"
                  onClick={onDelete}
                >
                  Delete
                </button>
                <button type="button" className="character-dossier__edit" onClick={() => ws.edit()}>
                  <Pencil size={13} aria-hidden="true" /> Edit profile
                </button>
              </>
            )}
          </div>
        </header>

        <div className="character-identity">
          <CharacterPoster id={ch.id} title={ch.title} src={val("posterImage")} />
          <div>
            <span className="character-dossier__eyebrow">At a glance</span>
            <p>{[ch.role, ch.age].filter(Boolean).join(" · ") || "Character profile"}</p>
            <div className="cast-identity__facts">
              <span className="character-identity__scenes">
                <strong>{sceneCount}</strong> linked {sceneCount === 1 ? "scene" : "scenes"}
              </span>
              <span className="character-identity__scenes">
                <strong>{relCount}</strong> character {relCount === 1 ? "link" : "links"}
              </span>
            </div>
            {isEditing && (
              <div className="character-poster__controls">
                <label className="character-poster__upload">
                  {ws.image.busy ? "Preparing image…" : "Upload poster"}
                  <input
                    aria-label="Upload character poster"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={ws.image.busy}
                    onChange={onPoster}
                  />
                </label>
                {val("posterImage") && (
                  <button type="button" onClick={() => ws.changeField("posterImage", "")}>
                    Remove image
                  </button>
                )}
                <small>JPG, PNG or WebP · cropped to portrait</small>
                {ws.image.error && <span role="alert">{ws.image.error}</span>}
              </div>
            )}
          </div>
        </div>

        {!isEditing && (
          <div className="cast-dossier-nav" aria-label="Dossier view" role="group">
            <button
              type="button"
              aria-pressed={section === "profile"}
              onClick={() => setSection("profile")}
            >
              Profile
            </button>
            <button
              type="button"
              aria-pressed={section === "story"}
              onClick={() => setSection("story")}
            >
              Story links
            </button>
          </div>
        )}

        {isEditing ? editBody : section === "profile" ? profileBody : storyBody}

        <datalist id="character-role-suggestions">
          {CHAR_ROLE_SUGGESTIONS.map((role) => (
            <option key={role} value={role} />
          ))}
        </datalist>
      </div>
    </main>
  );
}
