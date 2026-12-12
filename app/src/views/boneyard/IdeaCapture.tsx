import { useEffect, useRef, useState } from "react";
import { Plus, Shuffle, X } from "lucide-react";
import { DraftWarning, useDraft } from "./Draft";

const prompts = [
  "A stranger knows the ending of your protagonist’s story. What do they ask for in return?",
  "Two people arrive at the same place to say goodbye to different versions of the same person.",
  "The power goes out. Who keeps talking, and who finally tells the truth?",
  "Write a reunion where only one person remembers the last time they met.",
  "What would your character refuse to sell, even on the worst day of their life?",
  "Every morning the town wakes up one minute earlier. Who notices first?",
];

export interface IdeaCaptureProps {
  onCapture: (text: string, onError: (message: string) => void) => Promise<boolean>;
  pending: boolean;
}

export function IdeaCapture({ onCapture, pending }: IdeaCaptureProps) {
  const [prompt, setPrompt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const draft = useDraft("throughline:boneyard:draft");

  // The phone keyboard can shrink only the visual viewport, leaving the app's
  // nested scroll container larger than the actual visible screen.
  function revealActions() {
    const viewport = window.visualViewport;
    const composer = composerRef.current;
    const actions = actionsRef.current;
    const scroll = composer?.closest<HTMLElement>(".by-page");
    if (
      !viewport ||
      !scroll ||
      !actions ||
      !composer ||
      document.activeElement !== composer ||
      !matchMedia("(max-width: 700px) and (pointer: coarse)").matches
    )
      return;

    const dock = actions.getBoundingClientRect();
    const editor = composer.getBoundingClientRect();
    const bounds = scroll.getBoundingClientRect();
    const top = Math.max(bounds.top, viewport.offsetTop);
    const bottom = Math.min(bounds.bottom, viewport.offsetTop + viewport.height);
    const needed = dock.bottom + 8 - bottom;
    if (needed > 0 && editor.bottom - needed > top + 20) {
      scroll.scrollTop += needed;
    }
  }

  useEffect(() => {
    const viewport = window.visualViewport;
    viewport?.addEventListener("resize", revealActions);
    return () => viewport?.removeEventListener("resize", revealActions);
  }, []);

  async function keep() {
    if (pending || !draft.text.trim()) return;
    const text = draft.text;
    setError(null);
    if (await onCapture(text, setError)) {
      draft.clearIfUnchanged(text);
      const current = document.activeElement;
      if (current === document.body || actionsRef.current?.contains(current))
        composerRef.current?.focus({ preventScroll: true });
    }
  }

  return (
    <section className="by-capture" aria-label="Capture an idea">
      <div className="by-inspire">
        <button
          className="tln-btn"
          type="button"
          onClick={() => {
            setPrompt((current) =>
              current === null
                ? Math.floor(Math.random() * prompts.length)
                : (current + 1) % prompts.length,
            );
            composerRef.current?.focus();
          }}
        >
          <Shuffle size={14} /> {prompt === null ? "Give me a prompt" : "Another prompt"}
        </button>
        {prompt !== null && (
          <>
            <span aria-live="polite">{prompts[prompt]}</span>
            <button
              className="tln-btn"
              type="button"
              aria-label="Dismiss prompt"
              onClick={() => setPrompt(null)}
            >
              <X size={15} />
            </button>
          </>
        )}
      </div>
      <textarea
        ref={composerRef}
        aria-label="New idea"
        placeholder="Leave a thought here. A line, a question, a whole possibility…"
        value={draft.text}
        onChange={(e) => draft.setText(e.target.value)}
        onFocus={() => requestAnimationFrame(revealActions)}
        rows={3}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void keep();
          }
        }}
      />
      <div className="by-capture__actions" ref={actionsRef}>
        <span>
          No title needed. <span className="by-capture__shortcut">Ctrl / ⌘ + Enter to keep.</span>
        </span>
        <button
          className="tln-btn tln-btn--accent"
          disabled={!draft.text.trim() || pending}
          onPointerDown={(event) => {
            // A tap on Keep should not dismiss an already-open keyboard.
            if (document.activeElement === composerRef.current) event.preventDefault();
          }}
          onClick={() => void keep()}
        >
          <Plus size={16} /> {pending ? "Saving…" : "Keep idea"}
        </button>
      </div>
      {error && (
        <p className="by-error" role="alert">
          Could not keep the idea. Your draft is still here. Try again.
        </p>
      )}
      <DraftWarning show={draft.draftError} />
    </section>
  );
}
