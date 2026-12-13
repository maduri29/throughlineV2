import { useRef, useState, type ReactNode } from "react";
import { accountStorageKey } from "../../data/account";
import type { BoneyardController } from "./useBoneyard";

export const date = (ts: number | null) =>
  ts
    ? new Date(ts).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "Earlier idea";

export function useDraft(key: string, fallback = "") {
  const storageKey = accountStorageKey(key);
  const [text, updateText] = useState(() => {
    try {
      return localStorage.getItem(storageKey) ?? fallback;
    } catch {
      return fallback;
    }
  });
  const [draftError, setDraftError] = useState(false);
  const latest = useRef(text);

  function setText(value: string) {
    latest.current = value;
    updateText(value);
    try {
      if (value) localStorage.setItem(storageKey, value);
      else localStorage.removeItem(storageKey);
      setDraftError(false);
    } catch {
      setDraftError(true);
    }
  }
  function markSaved() {
    try {
      localStorage.removeItem(storageKey);
    } catch {
      /* Persisted content is already safe in IndexedDB. */
    }
  }
  function clearIfUnchanged(saved: string) {
    if (latest.current === saved) setText("");
  }
  return { text, setText, draftError, markSaved, clearIfUnchanged };
}

export const DraftWarning = ({ show }: { show: boolean }) =>
  show ? (
    <p role="alert" className="by-warning">
      Draft recovery is unavailable. Keep this page open until you save.
    </p>
  ) : null;

export const RunBtn = (p: {
  by: BoneyardController;
  run: () => Promise<unknown>;
  after?: () => void;
  disabled?: boolean;
  accent?: boolean;
  children: ReactNode;
}) => (
  <button
    className={`tln-btn${p.accent ? " tln-btn--accent" : ""}`}
    disabled={p.by.pending || p.disabled}
    onClick={() => void p.by.run(p.run).then((ok) => ok && p.after?.())}
  >
    {p.children}
  </button>
);
