import { ChevronDown, ExternalLink, FileText, Link2, ListChecks, Paperclip } from "lucide-react";
import { beatProgress } from "../../data/beats";
import { describeSize, openAttachment } from "../../data/files";
import { useGraphStore } from "../../store";
import type { Beat, GraphNode } from "../../types";
import BeatSheet from "../BeatSheet";
import { ExtLink } from "./ResearchShelf";
import type { ResearchWorkspace } from "./useResearchWorkspace";

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "link";
  }
};

export function ReferenceCard({
  r,
  open,
  onToggle,
  ws,
}: {
  r: GraphNode;
  open: boolean;
  onToggle: () => void;
  ws: ResearchWorkspace;
}) {
  const isBeat = Boolean(r.beats);
  const files = r.attachments ?? [];
  const hasFiles = files.length > 0;
  const { done, total } = isBeat ? beatProgress(r.beats!) : { done: 0, total: 0 };
  const BadgeIcon = isBeat ? ListChecks : r.url ? Link2 : hasFiles ? Paperclip : FileText;
  const badgeTitle = isBeat
    ? "Beat Sheet"
    : hasFiles
      ? "Document with Files"
      : r.url
        ? "Web Reference"
        : "Research Note";
  const patch = (p: Partial<GraphNode>) => void useGraphStore.getState().patchReference(r.id, p);

  const fileChips = hasFiles && (
    <div className="tln-ref__files">
      {files.map((a) => {
        const here = ws.present[a.id];
        return (
          <button
            key={a.id}
            className={`tln-ref__file${here ? "" : " tln-ref__file--absent"}`}
            disabled={!here}
            onClick={() => void openAttachment(a)}
            title={
              here
                ? `Open ${a.name}`
                : "Recorded on another device — the file itself is not on this one"
            }
          >
            {a.name} · {describeSize(a.size)}
            {here ? "" : " · elsewhere"}
          </button>
        );
      })}
    </div>
  );

  return (
    <li className={`tln-seed rs-card${open ? " tln-seed--open rs-card--open" : ""}`}>
      <div className="tln-seed__row rs-card__header">
        <span className="rs-card__type-badge" title={badgeTitle}>
          <BadgeIcon size={15} aria-hidden="true" />
        </span>
        <div className="rs-card__title-wrap">
          <button className="tln-seed__title rs-card__title" onClick={onToggle}>
            {r.title}
          </button>
          <div className="rs-card__meta-chips">
            {isBeat && (
              <span
                className={`rs-chip${done > 0 && done === total ? " rs-chip--done" : ""}`}
                title={`${done} of ${total} beats completed`}
              >
                {done}/{total} beats
              </span>
            )}
            {hasFiles && (
              <span className="rs-chip" title={`${files.length} attachment(s)`}>
                <Paperclip size={11} aria-hidden="true" />
                {files.length}
              </span>
            )}
            {r.url && (
              <span className="rs-chip" title={r.url}>
                <Link2 size={11} aria-hidden="true" />
                {hostOf(r.url)}
              </span>
            )}
          </div>
        </div>
        <div className="rs-card__controls">
          <select
            className="tln-ref__scope rs-card__scope-select"
            aria-label={`Which story ${r.title} belongs to`}
            value={r.parentId ?? ""}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => patch({ parentId: e.target.value || undefined })}
          >
            <option value="">Shared</option>
            {ws.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="tln-btn tln-btn--quiet rs-delete-btn"
            aria-label={`Delete “${r.title}”`}
            onClick={() =>
              window.confirm(
                `Delete “${r.title}” and any attached files? This cannot be undone.`,
              ) && void ws.deleteReference(r.id)
            }
          >
            <span aria-hidden="true">✕</span>
          </button>
          <button
            type="button"
            className="rs-card__toggle-icon"
            aria-expanded={open}
            aria-label={open ? `Collapse “${r.title}”` : `Expand “${r.title}”`}
            onClick={onToggle}
          >
            <ChevronDown size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
      {!open && fileChips}
      {open && (
        <div className="rs-card__body">
          {r.beats && (
            <BeatSheet
              beats={r.beats}
              scenes={r.parentId ? (ws.scenesByProject[r.parentId] ?? []) : []}
              onChange={(beats: Beat[]) => patch({ beats })}
            />
          )}
          <div className="rs-field">
            <div className="rs-field__header">
              <span className="rs-field__label">
                <Link2 size={13} aria-hidden="true" /> Source Link
              </span>
              {r.url && (
                <ExtLink href={r.url} className="tln-btn rs-open-link-btn">
                  <ExternalLink size={13} aria-hidden="true" /> Open link
                </ExtLink>
              )}
            </div>
            <input
              className="tln-ref__url rs-field-input"
              placeholder="https://… (optional)"
              aria-label="Source link"
              value={r.url ?? ""}
              onChange={(e) => patch({ url: e.target.value })}
            />
          </div>
          <div className="rs-field">
            <div className="rs-field__header">
              <span className="rs-field__label">
                <FileText size={13} aria-hidden="true" />{" "}
                {isBeat ? "Overall Notes & Thoughts" : "Research Notes & Synthesis"}
              </span>
            </div>
            <textarea
              className="tln-seed__note rs-field-textarea"
              rows={isBeat ? 3 : 7}
              placeholder={
                isBeat
                  ? "Anything about this sheet as a whole…"
                  : "Notes, quotes, takeaways, observations…"
              }
              value={r.synopsis ?? ""}
              onChange={(e) => patch({ synopsis: e.target.value })}
            />
          </div>
          {fileChips}
          <div className="tln-ref__row rs-card__footer">
            <div className="rs-card__footer-actions">
              <label className="tln-btn rs-attach-btn">
                <Paperclip size={14} aria-hidden="true" /> Attach a file…
                <input
                  type="file"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) void ws.attach(r, f);
                  }}
                />
              </label>
            </div>
            <span className="tln-ref__hint">
              Files stay on this device. Notes and links follow the story everywhere.
            </span>
          </div>
        </div>
      )}
    </li>
  );
}
