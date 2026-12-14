import { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Layers,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { slugFor } from "../../data/fountain";
import { bem, btn, groupSequence, sceneLocation, type SequenceItem } from "./scriptWorkspace";

type Props = {
  movie?: boolean;
  sequence: SequenceItem[];
  effectiveSceneId: string | null;
  locationBySceneId: Map<string, string>;
  onSelectScene: (id: string) => void;
  onAddScene?: (containerId?: string) => void;
  onMoveScene?: (sceneId: string, containerId: string, beforeId?: string) => void;
  onDeleteScene?: (sceneId: string) => void;
  onCloseMobileRail?: () => void;
};
type Entry = { item: SequenceItem; overallIndex: number; episodeIndex: number };
type Group = { id: string; title: string; items: Entry[] };

export default function ScriptSequenceRail(props: Props) {
  const { sequence, effectiveSceneId, locationBySceneId, onAddScene } = props;
  const groupLabel = props.movie ? "sequence" : "episode";
  const [query, setQuery] = useState("");
  const [activeEp, setActiveEp] = useState<string | null>("all");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const episodes = useMemo(() => groupSequence(sequence, "Ungrouped Scenes", (x) => x), [sequence]);
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return groupSequence<Entry>(
      sequence,
      "Ungrouped Scenes",
      (item, overallIndex, episodeIndex, id, title) => {
        if (activeEp !== "all" && id !== activeEp) return null;
        const s = item.scene;
        if (
          q &&
          ![s.title, title, s.storyTime?.tod, s.intExt, locationBySceneId.get(s.id)].some((f) =>
            f?.toLowerCase().includes(q),
          )
        )
          return null;
        return { item, overallIndex, episodeIndex };
      },
    );
  }, [sequence, activeEp, query, locationBySceneId]);
  const move = (e: React.MouseEvent, sceneId: string, g: Group, i: number, dir: -1 | 1) => {
    e.stopPropagation();
    if (!props.onMoveScene || i + dir < 0 || i + dir >= g.items.length) return;
    const beforeId = dir < 0 ? g.items[i - 1]?.item.scene.id : g.items[i + 2]?.item.scene.id;
    if (dir < 0 && !beforeId) return;
    props.onMoveScene(sceneId, g.id, beforeId);
  };
  const addTarget = activeEp && activeEp !== "all" ? activeEp : undefined;
  const searching = Boolean(query.trim());
  const clearQuery = () => setQuery("");
  const pills = [
    { id: "all", label: `All (${sequence.length})`, title: undefined },
    ...episodes.map((ep) => ({
      id: ep.id,
      label: `${ep.title} (${ep.items.length})`,
      title: ep.title,
    })),
  ];
  const addBtn = (kind: "top" | "bottom" | Group) => {
    if (!onAddScene) return null;
    const top = kind === "top";
    const bot = kind === "bottom";
    const cls = top
      ? "tln-script__rail-add-top"
      : bot
        ? "tln-script__add-btn"
        : "tln-script__ep-add-btn";
    const target = top || bot ? addTarget : kind.id !== "standalone" ? kind.id : undefined;
    const tip = top || bot ? "Add a new scene" : `Add scene to ${kind.title}`;
    return (
      <button {...btn(cls, () => onAddScene(target), tip)} aria-label={bot ? undefined : tip}>
        <Plus size={top ? 13 : bot ? 14 : 12} aria-hidden="true" />
        <span>{top ? "New Scene" : bot ? "Add scene" : "Scene"}</span>
      </button>
    );
  };
  const moveBtn = (g: Group, scId: string, i: number, dir: -1 | 1) => {
    const lbl = dir < 0 ? "Move scene up" : "Move scene down";
    const Icon = dir < 0 ? ChevronUp : ChevronDown;
    const dis = dir < 0 ? i === 0 : i === g.items.length - 1;
    const onMove = (e: React.MouseEvent) => move(e, scId, g, i, dir);
    return (
      <button {...btn("tln-script__item-action-btn", onMove, lbl, dis)}>
        <Icon size={13} aria-hidden="true" />
      </button>
    );
  };
  const renderRow =
    (g: Group, canReorder: boolean) =>
    ({ item: { scene: sc }, overallIndex, episodeIndex }: Entry) => {
      const sel = sc.id === effectiveSceneId;
      const slug = slugFor(sc, sceneLocation(sc, locationBySceneId));
      const onDel = (e: React.MouseEvent) => {
        e.stopPropagation();
        props.onDeleteScene?.(sc.id);
      };
      const delCls = bem("tln-script__item-action-btn", true, "--delete");
      return (
        <div key={sc.id} className={bem("tln-script__item-wrap", sel)}>
          <button
            {...btn(bem("tln-script__item", sel, "--on"), () => props.onSelectScene(sc.id))}
            title={slug}
            aria-current={sel ? "true" : undefined}
          >
            <div className="tln-script__item-top">
              <span className="tln-script__item-num">#{overallIndex + 1}</span>
              {(sc.storyTime?.storyDay ?? 0) < 0 && (
                <span className="tln-script__item-tag">⟲ Flashback</span>
              )}
              <span className="tln-script__item-slug-preview">{slug}</span>
            </div>
            <span className="tln-script__ttl">{sc.title || "Untitled Scene"}</span>
          </button>
          <div className="tln-script__item-actions" role="toolbar" aria-label="Scene actions">
            {canReorder && (
              <>
                {moveBtn(g, sc.id, episodeIndex, -1)}
                {moveBtn(g, sc.id, episodeIndex, 1)}
              </>
            )}
            {props.onDeleteScene && (
              <button {...btn(delCls, onDel, "Delete scene")}>
                <Trash2 size={12} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      );
    };
  const renderGroup = (g: Group) => {
    const isCol = !searching && Boolean(collapsed[g.id]);
    const canReorder =
      Boolean(props.onMoveScene) && !searching && g.id !== "standalone" && g.items.length > 1;
    const ToggleIcon = isCol ? ChevronRight : ChevronDown;
    const tip = searching
      ? "Clear search to collapse"
      : isCol
        ? `Expand ${groupLabel}`
        : `Collapse ${groupLabel}`;
    const toggle = () => setCollapsed((p) => ({ ...p, [g.id]: !p[g.id] }));
    return (
      <section key={g.id} className="tln-script__ep-group" aria-label={g.title}>
        <div className="tln-script__ep-group-header">
          <button
            {...btn("tln-script__ep-toggle-btn", toggle, undefined, searching)}
            aria-expanded={!isCol}
            title={tip}
          >
            <ToggleIcon size={13} aria-hidden="true" />
            <span className="tln-script__ep-group-title">{g.title}</span>
            <span className="tln-script__ep-group-badge">{g.items.length}</span>
          </button>
          {addBtn(g)}
        </div>
        {!isCol && (
          <div className="tln-script__ep-group-items">{g.items.map(renderRow(g, canReorder))}</div>
        )}
      </section>
    );
  };

  const countText = `${sequence.length}${episodes.length > 1 ? ` · ${episodes.length} ${groupLabel}s` : ""}`;
  return (
    <aside className="tln-script__rail" aria-label="Script sequence and scenes">
      {props.onCloseMobileRail && (
        <div className="tln-script__mobile-rail-bar">
          <button {...btn("tln-script__mobile-rail-close", props.onCloseMobileRail)}>
            <ChevronLeft size={16} aria-hidden="true" />
            <span>Return to Editor</span>
          </button>
        </div>
      )}
      <div className="tln-script__rail-head">
        <div className="tln-script__rail-head-meta">
          <Layers size={13} className="tln-script__rail-head-icon" aria-hidden="true" />
          <span className="tln-script__rail-title">SCENES</span>
          <span className="tln-script__rail-count">{countText}</span>
        </div>
        {addBtn("top")}
      </div>
      <div className="tln-script__rail-search">
        <Search size={13} className="tln-script__search-icon" aria-hidden="true" />
        <input
          type="search"
          placeholder={`Search scene, slugline, ${groupLabel}…`}
          aria-label="Search scenes"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button {...btn("tln-script__search-clear", clearQuery)} aria-label="Clear search">
            ×
          </button>
        )}
      </div>
      {episodes.length > 1 && (
        <div className="tln-script__ep-pills" role="tablist" aria-label={`Filter by ${groupLabel}`}>
          {pills.map((p) => (
            <button
              key={p.id}
              {...btn(bem("tln-script__ep-pill", activeEp === p.id), () => setActiveEp(p.id))}
              role="tab"
              aria-selected={activeEp === p.id}
              title={p.title}
            >
              {p.label}
            </button>
          ))}
        </div>
      )}
      <div className="tln-script__rail-scenes">
        {groups.length === 0 ? (
          <div className="tln-script__rail-empty">
            <p>{query ? `No scenes match "${query}"` : "No scenes in this story yet"}</p>
            {(query || onAddScene) && (
              <button
                {...btn("tln-script__rail-empty-btn", query ? clearQuery : () => onAddScene?.())}
              >
                {query ? "Clear search" : "Add first scene"}
              </button>
            )}
          </div>
        ) : (
          groups.map(renderGroup)
        )}
      </div>
      {addBtn("bottom")}
    </aside>
  );
}
