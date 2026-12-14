import { Copy, Pencil, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MAX_STORY_TITLE } from "../../data/storyCopies";

export type StoryTitleAction = "rename" | "duplicate";

export function CreateStoryForm({
  pending,
  onCreate,
  onCancel,
}: {
  pending: boolean;
  onCreate: (title: string, movie?: { author: string }) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState("");
  const [movie, setMovie] = useState(false);
  const [author, setAuthor] = useState("");
  return (
    <form
      className="tln-library__new"
      aria-label="Create a story"
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim() && !pending) void onCreate(title, movie ? { author } : undefined);
      }}
    >
      <div className="story-format" role="group" aria-label="Story format">
        <button
          type="button"
          disabled={pending}
          aria-pressed={!movie}
          onClick={() => setMovie(false)}
        >
          Blank story
        </button>
        <button
          type="button"
          disabled={pending}
          aria-pressed={movie}
          onClick={() => setMovie(true)}
        >
          Movie screenplay
        </button>
      </div>
      <label htmlFor="story-title">
        {movie
          ? "Start with one scene. Write in Fountain and export as a screenplay."
          : "Give your story a working title"}
      </label>
      <div className="tln-library__new-fields">
        <input
          id="story-title"
          className="tln-library__new-input"
          autoFocus
          placeholder={movie ? "Movie title" : "Untitled, for now…"}
          aria-label="New story title"
          value={title}
          disabled={pending}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && !pending) onCancel();
          }}
        />
        {movie && (
          <input
            className="tln-library__new-input"
            aria-label="Written by"
            placeholder="Written by (optional)"
            disabled={pending}
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
          />
        )}
        <button
          className="tln-btn tln-btn--accent"
          disabled={!title.trim() || pending}
          type="submit"
        >
          {pending ? "Creating…" : movie ? "Start writing" : "Create"}
        </button>
        <button className="tln-btn" disabled={pending} onClick={onCancel} type="button">
          Cancel
        </button>
      </div>
    </form>
  );
}

export function DeleteStoryDialog({
  title,
  pending,
  error,
  onCancel,
  onConfirm,
}: {
  title: string;
  pending: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="tln-delete-project"
      aria-labelledby="delete-project-title"
      aria-describedby="delete-project-description"
      onCancel={(e) => {
        e.preventDefault();
        if (!pending) onCancel();
      }}
      onClick={(e) => {
        if (e.target === dialog.current && !pending) onCancel();
      }}
    >
      <span className="tln-delete-project__icon">
        <Trash2 size={24} aria-hidden="true" />
      </span>
      <h2 id="delete-project-title">Delete “{title}”?</h2>
      <p id="delete-project-description">
        This removes the project and its owned scenes, characters and notes. Shared research and
        Boneyard ideas stay in your workspace. The deletion will sync to your other devices.
      </p>
      <p className="tln-delete-project__warning">
        This cannot be undone here. Download a story backup first if you want to keep a copy.
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="tln-delete-project__actions">
        <button className="tln-btn" autoFocus disabled={pending} onClick={onCancel}>
          Cancel
        </button>
        <button
          className="tln-btn tln-btn--danger"
          disabled={pending}
          onClick={() => void onConfirm()}
        >
          {pending ? "Deleting…" : "Delete project"}
        </button>
      </div>
    </dialog>
  );
}

export function StoryTitleDialog({
  action,
  originalTitle,
  suggestedTitle,
  pending,
  error,
  onCancel,
  onConfirm,
}: {
  action: StoryTitleAction;
  originalTitle: string;
  suggestedTitle: string;
  pending: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: (title: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState(suggestedTitle);
  const duplicate = action === "duplicate";
  const trimmed = title.trim();

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
    input.current?.select();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="tln-delete-project tln-story-title-dialog"
      aria-labelledby="story-title-action-heading"
      aria-describedby="story-title-action-description"
      onCancel={(e) => {
        e.preventDefault();
        if (!pending) onCancel();
      }}
    >
      <span className="tln-story-title-dialog__icon" aria-hidden="true">
        {duplicate ? <Copy size={23} /> : <Pencil size={23} />}
      </span>
      <h2 id="story-title-action-heading">{duplicate ? "Duplicate story" : "Rename story"}</h2>
      <p id="story-title-action-description">
        {duplicate
          ? `Make a separate copy of “${originalTitle}”. Scenes, cast, and story research are copied, including attachments stored on this device. Edit history is not copied.`
          : "Change the title shown on the shelf and screenplay title page. This does not change the story’s address."}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (trimmed && !pending) onConfirm(trimmed);
        }}
      >
        <label htmlFor="shelf-story-title">{duplicate ? "Title of the copy" : "Story title"}</label>
        <input
          ref={input}
          id="shelf-story-title"
          autoFocus
          maxLength={Math.max(suggestedTitle.length, MAX_STORY_TITLE)}
          value={title}
          readOnly={pending}
          onChange={(e) => setTitle(e.target.value)}
        />
        {error && <p role="alert">{error}</p>}
        <div className="tln-delete-project__actions">
          <button className="tln-btn" type="button" disabled={pending} onClick={onCancel}>
            Cancel
          </button>
          <button
            className="tln-btn tln-btn--accent"
            type="submit"
            disabled={
              pending ||
              !trimmed ||
              trimmed.length > MAX_STORY_TITLE ||
              (!duplicate && trimmed === originalTitle)
            }
          >
            {pending
              ? duplicate
                ? "Duplicating…"
                : "Saving…"
              : duplicate
                ? "Duplicate"
                : "Rename"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
