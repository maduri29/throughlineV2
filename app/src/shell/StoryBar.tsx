import { motion, useReducedMotion } from "motion/react";
import { isLocalStudio } from "../data/account";
import Link from "next/link";
import { Activity, Cloud, CloudCheck, Laptop, Redo2, RefreshCw, Undo2 } from "lucide-react";
import ScriptDownloads from "../views/ScriptDownloads";
import { LENSES, type Lens } from "./navigation";

const SAVE_LABEL: Record<string, string> = {
  booting: "Loading…",
  saved: "Saved on this device",
  saving: "Saving…",
  dirty: "Unsaved edits",
  error: "Save failed. Use Ctrl+S or ⌘S to retry.",
};

interface StoryBarProps {
  projectTitle?: string;
  canUndo: boolean;
  canRedo: boolean;
  status: string;
  syncStatus: string;
  syncMessage: string | null;
  lens: Lens;
  onUndo: () => void;
  onRedo: () => void;
  onOpenDiagnostics: () => void;
  onSelectLens: (lens: Lens) => void;
}

export function StoryBar({
  projectTitle,
  canUndo,
  canRedo,
  status,
  syncStatus,
  syncMessage,
  lens,
  onUndo,
  onRedo,
  onOpenDiagnostics,
  onSelectLens,
}: StoryBarProps) {
  const reduced = useReducedMotion();
  const local = isLocalStudio();
  const saveLabel = SAVE_LABEL[status] ?? "Saved";

  return (
    <div className="tln-story-bar">
      <p className="tln-story-bar__title" title={projectTitle} aria-label="Current story">
        {projectTitle ?? "Opening story…"}
      </p>

      <div
        className="tln-lens-tabs"
        role="tablist"
        aria-label="Story lenses"
        onKeyDown={(event) => {
          const current = LENSES.findIndex((item) => item.id === lens);
          const last = LENSES.length - 1;
          const positions: Record<string, number> = {
            ArrowLeft: current === 0 ? last : current - 1,
            ArrowRight: current === last ? 0 : current + 1,
            Home: 0,
            End: last,
          };
          const next = LENSES[positions[event.key] ?? -1];
          if (!next) return;
          event.preventDefault();
          onSelectLens(next.id);
          event.currentTarget.querySelector<HTMLElement>(`#story-lens-${next.id}`)?.focus();
        }}
      >
        {LENSES.map((item) => (
          <button
            key={item.id}
            id={`story-lens-${item.id}`}
            role="tab"
            aria-selected={lens === item.id}
            aria-controls={lens === item.id ? "story-lens-panel" : undefined}
            tabIndex={lens === item.id ? 0 : -1}
            className={`tln-lens-tab${lens === item.id ? " tln-lens-tab--on" : ""}`}
            onClick={() => onSelectLens(item.id)}
          >
            {lens === item.id && (
              <motion.span
                aria-hidden="true"
                className="tln-lens-highlight"
                layoutId={reduced ? undefined : "active-story-lens"}
                transition={{ type: "spring", stiffness: 580, damping: 42 }}
              />
            )}
            {item.icon}
            <span className="tln-lens-tab__label">{item.label}</span>
          </button>
        ))}
      </div>

      <div className="tln-story-bar__actions">
        <span className="tln-tools">
          <button
            className="tln-tool"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z / ⌘Z)"
            aria-label="Undo"
          >
            <Undo2 size={16} aria-hidden="true" />
          </button>
          <button
            className="tln-tool"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Shift+Z / ⇧⌘Z)"
            aria-label="Redo"
          >
            <Redo2 size={16} aria-hidden="true" />
          </button>
        </span>

        <ScriptDownloads />

        <button
          className="tln-tool tln-tool--lone"
          onClick={onOpenDiagnostics}
          title="Story health diagnostics"
          aria-label="Story Health Diagnostics"
        >
          <Activity size={16} aria-hidden="true" />
        </button>

        <Link
          href={local ? "/profile" : "/profile#sync"}
          className="tln-status"
          title={
            local
              ? `${saveLabel} · Local studio`
              : (syncMessage ?? `${saveLabel} · Cloud: ${syncStatus}. View save and sync status.`)
          }
          aria-label={
            local
              ? `${saveLabel}, local studio`
              : (syncMessage ?? `${saveLabel}, cloud ${syncStatus}`)
          }
        >
          <span className={`tln-status__part tln-status__local--${status}`} aria-hidden="true">
            <i className="tln-status__dot" />
            <Laptop size={14} className="tln-status__device-icon" />
          </span>
          {local ? (
            <span className="tln-status__label">{saveLabel}</span>
          ) : (
            <span
              className={`tln-status__cloud tln-status__cloud--${syncStatus}`}
              aria-hidden="true"
            >
              {syncStatus === "syncing" ? (
                <RefreshCw size={13} className="tln-spin" />
              ) : syncStatus === "synced" ? (
                <CloudCheck size={14} />
              ) : (
                <Cloud size={14} />
              )}
            </span>
          )}
        </Link>
      </div>
    </div>
  );
}
