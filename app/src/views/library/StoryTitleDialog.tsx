import { Copy, Pencil } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MAX_STORY_TITLE } from "../../data/storyCopies";

export type StoryTitleAction = "rename" | "duplicate";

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
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onCancel();
      }}
    >
      <span className="tln-story-title-dialog__icon" aria-hidden="true">
        {duplicate ? <Copy size={23} /> : <Pencil size={23} />}
      </span>
      <h2 id="story-title-action-heading">{duplicate ? "Duplicate story" : "Rename story"}</h2>
      <p id="story-title-action-description">
        {duplicate ? (
          <>
            Make a separate copy of “{originalTitle}”. Scenes, cast, and story research are copied,
            including attachments stored on this device. Edit history is not copied.
          </>
        ) : (
          <>
            Change the title shown on the shelf and screenplay title page. This does not change the
            story’s address.
          </>
        )}
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (title.trim() && !pending) onConfirm(title.trim());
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
          onChange={(event) => setTitle(event.target.value)}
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
              !title.trim() ||
              title.trim().length > MAX_STORY_TITLE ||
              (!duplicate && title.trim() === originalTitle)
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
