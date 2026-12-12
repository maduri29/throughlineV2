import { useRef, useState } from "react";
import { accountStorageKey } from "../../data/account";
export const date = (timestamp: number | null) =>
  timestamp
    ? new Date(timestamp).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "Earlier idea";
function readDraft(key: string, fallback: string) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}
export function useDraft(key: string, fallback = "") {
  const storageKey = accountStorageKey(key);
  const [text, updateText] = useState(() => readDraft(storageKey, fallback));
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
export function DraftWarning({ show }: { show: boolean }) {
  return show ? (
    <p role="alert" className="by-warning">
      Draft recovery is unavailable. Keep this page open until you save.
    </p>
  ) : null;
}
