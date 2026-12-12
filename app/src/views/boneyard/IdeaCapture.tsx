import { useState } from "react";
import type { RefObject } from "react";
import { Plus, Shuffle, X } from "lucide-react";
import { DraftWarning } from "./Draft";

const prompts = [
  "A stranger knows the ending of your protagonist’s story. What do they ask for in return?",
  "Two people arrive at the same place to say goodbye to different versions of the same person.",
  "The power goes out. Who keeps talking, and who finally tells the truth?",
  "Write a reunion where only one person remembers the last time they met.",
  "What would your character refuse to sell, even on the worst day of their life?",
  "Every morning the town wakes up one minute earlier. Who notices first?",
];

export interface IdeaCaptureProps {
  composerRef: RefObject<HTMLTextAreaElement | null>;
  text: string;
  onTextChange: (text: string) => void;
  onCapture: () => void;
  pending: boolean;
  draftError: boolean;
}

export function IdeaCapture({
  composerRef,
  text,
  onTextChange,
  onCapture,
  pending,
  draftError,
}: IdeaCaptureProps) {
  const [prompt, setPrompt] = useState<number | null>(null);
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
        value={text}
        onChange={(e) => onTextChange(e.target.value)}
        rows={3}
        disabled={pending}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (text.trim()) void onCapture();
          }
        }}
      />
      <div className="by-capture__actions">
        <span>No title or category needed. Ctrl / ⌘ + Enter to keep.</span>
        <button
          className="tln-btn tln-btn--accent"
          disabled={!text.trim() || pending}
          onClick={() => void onCapture()}
        >
          <Plus size={16} /> {pending ? "Saving…" : "Keep idea"}
        </button>
      </div>
      <DraftWarning show={draftError} />
    </section>
  );
}
