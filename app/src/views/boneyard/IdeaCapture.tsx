import { useEffect, useRef, useState } from "react";
import { Plus, Shuffle, X } from "lucide-react";
import { DraftWarning, useDraft } from "./Draft";

const PROMPTS = [
  "A stranger knows the ending of your protagonist’s story. What do they ask for in return?",
  "Two people arrive at the same place to say goodbye to different versions of the same person.",
  "The power goes out. Who keeps talking, and who finally tells the truth?",
  "Write a reunion where only one person remembers the last time they met.",
  "What would your character refuse to sell, even on the worst day of their life?",
  "Every morning the town wakes up one minute earlier. Who notices first?",
];

export function IdeaCapture({
  onCapture,
  pending,
}: {
  onCapture: (text: string, onError: (message: string) => void) => Promise<boolean>;
  pending: boolean;
}) {
  const [prompt, setPrompt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const draft = useDraft("throughline:boneyard:draft");

  function revealActions() {
    const vp = window.visualViewport;
    const el = composerRef.current;
    const act = actionsRef.current;
    const scroll = el?.closest<HTMLElement>(".by-page");
    if (
      !vp ||
      !scroll ||
      !act ||
      !el ||
      document.activeElement !== el ||
      !matchMedia("(max-width: 700px) and (pointer: coarse)").matches
    )
      return;
    const bounds = scroll.getBoundingClientRect();
    const top = Math.max(bounds.top, vp.offsetTop);
    const bottom = Math.min(bounds.bottom, vp.offsetTop + vp.height);
    const needed = act.getBoundingClientRect().bottom + 8 - bottom;
    if (needed > 0 && el.getBoundingClientRect().bottom - needed > top + 20)
      scroll.scrollTop += needed;
  }

  useEffect(() => {
    const vp = window.visualViewport;
    vp?.addEventListener("resize", revealActions);
    return () => vp?.removeEventListener("resize", revealActions);
  }, []);

  async function keep() {
    if (pending || !draft.text.trim()) return;
    const text = draft.text;
    setError(null);
    if (await onCapture(text, setError)) {
      draft.clearIfUnchanged(text);
      const cur = document.activeElement;
      if (cur === document.body || actionsRef.current?.contains(cur))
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
            setPrompt((c) =>
              c === null ? Math.floor(Math.random() * PROMPTS.length) : (c + 1) % PROMPTS.length,
            );
            composerRef.current?.focus();
          }}
        >
          <Shuffle size={14} /> {prompt === null ? "Give me a prompt" : "Another prompt"}
        </button>
        {prompt !== null && (
          <>
            <span aria-live="polite">{PROMPTS[prompt]}</span>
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
          onPointerDown={(e) =>
            document.activeElement === composerRef.current && e.preventDefault()
          }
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
