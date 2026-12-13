import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Info,
  X,
} from "lucide-react";
import { useGraphStore } from "../store";
import { analyzeStoryHealth, type DiagnosticSeverity } from "../data/diagnostics/storyDiagnostics";
import "./diagnostics.css";

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const ICONS = { error: AlertCircle, warning: AlertTriangle, info: Info } as const;

export default function StoryDiagnosticsModal({
  onClose,
  onNavigateToNode,
}: {
  onClose: () => void;
  onNavigateToNode?: (nodeId: string, nodeType: string) => void;
}) {
  const nodes = useGraphStore((s) => s.nodes);
  const edges = useGraphStore((s) => s.edges);
  const select = useGraphStore((s) => s.select);
  const [filter, setFilter] = useState<"all" | DiagnosticSeverity>("all");
  const report = useMemo(() => analyzeStoryHealth(nodes, edges), [nodes, edges]);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prevFocus = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onClose();
      if (e.key !== "Tab" || !dialogRef.current) return;
      const els = dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE);
      if (!els.length) return;
      if (e.shiftKey && document.activeElement === els[0]) {
        e.preventDefault();
        els[els.length - 1]?.focus();
      } else if (!e.shiftKey && document.activeElement === els[els.length - 1]) {
        e.preventDefault();
        els[0]?.focus();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("keydown", handleKey);
      prevFocus?.focus?.();
    };
  }, [onClose]);

  const counts = useMemo(() => {
    const c = { error: 0, warning: 0, info: 0 };
    for (const issue of report.issues) c[issue.severity]++;
    return c;
  }, [report.issues]);

  const filteredIssues = useMemo(
    () => (filter === "all" ? report.issues : report.issues.filter((i) => i.severity === filter)),
    [report.issues, filter],
  );

  const metrics = [
    [`${report.metrics.connectedScenes} / ${report.metrics.totalScenes}`, "Connected Scenes"],
    [`${report.metrics.activeCharacters} / ${report.metrics.totalCharacters}`, "Active Characters"],
    ...(report.metrics.totalBeats > 0
      ? [[`${report.metrics.fulfilledBeats} / ${report.metrics.totalBeats}`, "Beats Fulfilled"]]
      : []),
  ];

  const filters: ["all" | DiagnosticSeverity, string, number][] = [
    ["all", "All Issues", report.issues.length],
    ["error", "Errors", counts.error],
    ["warning", "Warnings", counts.warning],
    ["info", "Suggestions", counts.info],
  ];

  return (
    <div className="tln-dialog-scrim" onClick={onClose}>
      <div
        ref={dialogRef}
        className="tln-dialog tln-diag-dialog"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Story Architecture & Health Diagnostics"
      >
        <header className="tln-diag-head">
          <div className="tln-diag-title-row">
            <Activity size={18} className="tln-diag-issue-icon--info" />
            <h2 className="tln-diag-title">Story Architecture & Health</h2>
            <span className="tln-diag-tag">Structural Analysis</span>
          </div>
          <button className="tln-btn tln-btn--quiet" onClick={onClose} aria-label="Close dialog">
            <X size={16} />
          </button>
        </header>
        <div className="tln-diag-body">
          <div className="tln-diag-summary">
            <div className="tln-diag-score-box">
              <span className="tln-diag-score-num">{report.score}</span>
              <span className="tln-diag-score-max">/ 100</span>
              <span className="tln-diag-score-label">Health Score</span>
            </div>
            <div className="tln-diag-stats">
              <div className="tln-diag-rating">{report.rating}</div>
              <div className="tln-diag-metrics-grid">
                {metrics.map(([val, lbl]) => (
                  <div key={lbl} className="tln-diag-metric-item">
                    <span className="tln-diag-metric-val">{val}</span>
                    <span className="tln-diag-metric-lbl">{lbl}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div
            className="tln-diag-filter-row"
            role="toolbar"
            aria-label="Filter issues by severity"
          >
            {filters.map(([key, label, count]) => (
              <button
                key={key}
                className={`tln-diag-filter-btn${filter === key ? " tln-diag-filter-btn--active" : ""}`}
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {label} <span className="tln-diag-badge">{count}</span>
              </button>
            ))}
          </div>
          <div className="tln-diag-issues-list">
            {!filteredIssues.length ? (
              <div className="tln-diag-empty">
                <CheckCircle2 size={36} color="var(--ok)" style={{ marginBottom: 8 }} />
                <p>No {filter === "all" ? "" : filter} issues detected.</p>
                <small>
                  Your story graph is structurally coherent and narrative flow is continuous.
                </small>
              </div>
            ) : (
              filteredIssues.map((issue) => {
                const SevIcon = ICONS[issue.severity];
                return (
                  <div
                    key={issue.id}
                    className={`tln-diag-issue-card tln-diag-issue-card--${issue.severity}`}
                  >
                    <div className={`tln-diag-issue-icon tln-diag-issue-icon--${issue.severity}`}>
                      <SevIcon size={18} />
                    </div>
                    <div className="tln-diag-issue-content">
                      <div className="tln-diag-issue-head">
                        <h4 className="tln-diag-issue-title">{issue.title}</h4>
                        <span className="tln-diag-issue-cat">{issue.category}</span>
                      </div>
                      <p className="tln-diag-issue-msg">{issue.message}</p>
                      {issue.nodeIds.length > 0 && (
                        <div className="tln-diag-nodes-row">
                          {issue.nodeIds.map((nodeId) => {
                            const title = nodes[nodeId]?.title || nodeId;
                            return (
                              <button
                                key={nodeId}
                                className="tln-diag-node-jump"
                                onClick={() => {
                                  select([nodeId]);
                                  if (onNavigateToNode && nodes[nodeId])
                                    onNavigateToNode(nodeId, nodes[nodeId].type);
                                  onClose();
                                }}
                                title={`Jump to ${title}`}
                              >
                                <span>{title}</span>
                                <ChevronRight size={12} />
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
