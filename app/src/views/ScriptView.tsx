import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  Eye,
  EyeOff,
  ListOrdered,
  Maximize,
  Minimize,
  PenLine,
} from "lucide-react";
import {
  parseFountain,
  renderPreview,
  scriptSequence,
  skeletonBody,
  slugFor,
} from "../data/fountain";
import FountainEditor from "../editor/FountainEditor";
import { useGraphStore } from "../store";
import Loader from "./Loader";
import ScriptDraftReader from "./script/ScriptDraftReader";
import { bem, btn, sceneLocation } from "./script/scriptWorkspace";
import ScriptSequenceRail from "./script/ScriptSequenceRail";
import ScriptToolbar from "./script/ScriptToolbar";
import {
  getFontOption,
  loadScriptTypography,
  saveScriptTypography,
  type ScriptTypographyState,
} from "./script/scriptTypography";
import { useScriptBuffers } from "./script/useScriptBuffers";
import { useSplitPane } from "./script/useSplitPane";
import type { GraphNode } from "../types";
import "./script/script.css";

const WORD_RE = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’][\p{L}\p{M}\p{N}]+)*/gu;
const CUE_SNIPPET = "@పాత్ర పేరు\nసంభాషణ ఇక్కడ రాయండి…";

function syncSceneLocation(sceneId: string, projectId: string | undefined, loc: string) {
  const s = useGraphStore.getState();
  const edges = Object.values(s.edges);
  const cur = edges.find((e) => e.type === "takes_place_at" && e.from === sceneId);
  const match = Object.values(s.nodes).find(
    (n) => n.type === "location" && n.title.trim().toLowerCase() === loc.toLowerCase(),
  );
  if (
    !match &&
    cur &&
    s.nodes[cur.to] &&
    !edges.some((e) => e.type === "takes_place_at" && e.to === cur.to && e.from !== sceneId)
  )
    return s.patchNode(cur.to, { title: loc });
  if (match && cur?.to === match.id) return;
  if (cur && (match || s.nodes[cur.to])) s.deleteEdge(cur.id);
  const targetId = match?.id ?? s.addNode({ type: "location", title: loc, parentId: projectId });
  s.connect(sceneId, targetId, "takes_place_at");
}

export default function ScriptView() {
  const nodeMap = useGraphStore((s) => s.nodes);
  const edgeMap = useGraphStore((s) => s.edges);
  const projectId = useGraphStore((s) => s.projectId);
  const selectedId = useGraphStore((s) => s.selection[0]);
  const [mobileTab, setMobileTab] = useState<"scenes" | "edit" | "preview">("edit");
  const [focusMode, setFocusMode] = useState(false);
  const [reading, setReading] = useState(false);
  const [typo, setTypoState] = useState<ScriptTypographyState>(loadScriptTypography);
  const readerTrigger = useRef<HTMLButtonElement>(null);
  const scriptRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focusMode) return;
    document.querySelector<HTMLElement>(".tln-script--focus .cm-content")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.isComposing) setFocusMode(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focusMode]);

  const project = projectId ? nodeMap[projectId] : undefined;
  const seq = useMemo(
    () => (project ? scriptSequence(project, nodeMap, edgeMap) : []),
    [project, nodeMap, edgeMap],
  );
  const locMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of Object.values(edgeMap))
      if (e.type === "takes_place_at" && nodeMap[e.to]?.title) m.set(e.from, nodeMap[e.to]!.title);
    return m;
  }, [nodeMap, edgeMap]);
  const idx = Math.max(
    seq.findIndex((item) => item.scene.id === selectedId),
    0,
  );
  const sceneId = seq[idx]?.scene.id ?? null;
  const { buffers, scheduleScene, flushScene } = useScriptBuffers(sceneId);
  const scene = sceneId ? nodeMap[sceneId] : undefined;
  const draftText = sceneId ? buffers[sceneId] : undefined;
  const isTemplate = project?.format !== "movie" && draftText == null && scene?.fountain == null;
  const { wrapRef, ...pane } = useSplitPane(
    isTemplate || (project?.format === "movie" && !scene?.fountain),
  );
  const text = draftText ?? scene?.fountain ?? (isTemplate && scene ? skeletonBody(scene) : "");
  const slug = scene ? slugFor(scene, sceneLocation(scene, locMap)) : "";
  const drafted = seq.reduce(
    (n, item) => n + Number(Boolean((buffers[item.scene.id] ?? item.scene.fountain)?.trim())),
    0,
  );
  const focusEditor = () =>
    requestAnimationFrame(() =>
      scriptRef.current?.querySelector<HTMLElement>(".cm-content")?.focus(),
    );
  const chooseScene = (id: string) => {
    useGraphStore.getState().select([id]);
    setMobileTab("edit");
  };
  const closeReader = () => {
    setMobileTab("edit");
    setReading(false);
    requestAnimationFrame(() => readerTrigger.current?.focus());
  };
  const stats = useMemo(() => {
    if (isTemplate) return { html: "", words: 0, beats: 0 };
    const { els } = parseFountain(text);
    let words = 0;
    let beats = 0;
    for (const el of els) {
      if (el.type === "dialogue") beats++;
      if (el.type === "action" || el.type === "dialogue" || el.type === "lyric")
        words += el.text.match(WORD_RE)?.length ?? 0;
    }
    return { html: renderPreview(els), words, beats };
  }, [text, isTemplate]);

  const handleAddScene = (cid?: string) => {
    if (!project) return;
    const parentId =
      cid ?? (sceneId ? nodeMap[sceneId]?.parentId : undefined) ?? project.order?.[0] ?? project.id;
    if (useGraphStore.getState().addScene(parentId)) setMobileTab("edit");
  };
  const handleDeleteScene = (id: string) => {
    if (!window.confirm(`Are you sure you want to delete "${nodeMap[id]?.title || "this scene"}"?`))
      return;
    useGraphStore.getState().deleteNodes([id]);
    if (sceneId === id) {
      const neighbor = seq[idx + 1]?.scene.id ?? seq[idx - 1]?.scene.id;
      if (neighbor) chooseScene(neighbor);
    }
  };
  const handlePatchScene = (patch: Partial<GraphNode>, locName?: string) => {
    if (!scene) return;
    useGraphStore.getState().patchNode(scene.id, patch);
    if (locName?.trim()) syncSceneLocation(scene.id, project?.id, locName.trim());
  };
  const typoStyles = {
    "--font-script-family": getFontOption(typo.fontId).cssFamily,
    "--font-script-size": `${typo.fontSize}px`,
    "--font-script-line-height": typo.lineHeight,
  } as React.CSSProperties;
  if (!project)
    return (
      <div className="tln-script" style={typoStyles}>
        <Loader label="Opening script" />
      </div>
    );

  // An empty formatted page adds little while a scene is still at its starter prompt.
  // Let the writer explicitly reveal it, and remember that choice across scene changes.
  const previewHidden = focusMode || pane.collapsed;
  const hiddenCls = previewHidden ? " tln-script__pane-hidden" : "";
  const PreviewIcon = previewHidden ? Eye : EyeOff;
  const FocusIcon = focusMode ? Minimize : Maximize;
  const vb = "tln-script__view-button";
  const shared = {
    sequence: seq,
    effectiveSceneId: sceneId,
    locationBySceneId: locMap,
    onSelectScene: chooseScene,
  };
  const mobileTabs = [
    ["scenes", ListOrdered, `Scenes (${seq.length})`],
    ["edit", PenLine, "Write"],
    ["preview", Eye, "Preview"],
  ] as const;
  const heading = focusMode ? scene?.title || "Untitled scene" : reading ? project.title : "Script";
  const editStyle = { flexBasis: previewHidden ? "100%" : `${pane.splitPct}%` };
  const onRead = () => {
    if (scene) flushScene(scene.id);
    setReading(true);
  };
  const onEditReader = (id: string) => {
    chooseScene(id);
    setReading(false);
    focusEditor();
  };
  const onTypo = (n: ScriptTypographyState) => {
    setTypoState(n);
    saveScriptTypography(n);
  };
  const onEditorChange = (v: string) => scene && scheduleScene(scene.id, v);
  const onEditorBlur = () => scene && flushScene(scene.id);

  const editorBody = scene ? (
    <>
      {focusMode && <p className="tln-script__focus-slug">{slug}</p>}
      {!focusMode && project.format === "movie" && !text && (
        <div className="tln-script__starter">
          <span>
            Edit the heading above. Write action here, then leave a blank line and put the speaker’s
            name in CAPS above their dialogue.
          </span>
        </div>
      )}
      {!focusMode && isTemplate && (
        <div className="tln-script__starter">
          <span>Starter text · Replace it to begin your draft.</span>
          <button
            type="button"
            onClick={() => {
              scheduleScene(scene.id, "");
              focusEditor();
            }}
          >
            Start blank
          </button>
        </div>
      )}
      <FountainEditor
        className="tln-script__ta"
        value={text}
        onChange={onEditorChange}
        onBlur={onEditorBlur}
      />
      <footer className="tln-script__metrics" aria-label="Writing metrics">
        <span>{`Scene ${idx + 1} of ${seq.length}`}</span>
        <span>{`${stats.words} ${stats.words === 1 ? "word" : "words"}`}</span>
        <span>{`${stats.beats} ${stats.beats === 1 ? "dialogue block" : "dialogue blocks"}`}</span>
      </footer>
    </>
  ) : (
    <div className="tln-script__empty">
      <p>Add a scene to start writing.</p>
      <button {...btn(vb, () => handleAddScene())}>Add scene</button>
    </div>
  );

  const previewBody = scene ? (
    <article className="tln-script__paper">
      <h2 className="tln-f-slug">{slug}</h2>
      {isTemplate ? (
        <p className="script-reader__outline">
          No draft text yet. Start writing to see the formatted scene.
        </p>
      ) : (
        <div dangerouslySetInnerHTML={{ __html: stats.html }} />
      )}
    </article>
  ) : (
    <p className="tln-script__empty">Select a scene to preview it.</p>
  );

  const rootCls = `tln-script tln-script--mobile-${focusMode ? "edit" : mobileTab}${focusMode ? " tln-script--focus" : ""}${reading ? " tln-script--reading" : ""}`;
  return (
    <div
      ref={scriptRef}
      className={rootCls}
      style={typoStyles}
      onKeyDown={(e) => {
        if (
          !reading ||
          e.key !== "Escape" ||
          e.nativeEvent.isComposing ||
          e.target instanceof HTMLSelectElement
        )
          return;
        e.stopPropagation();
        closeReader();
      }}
    >
      <header className={focusMode ? "tln-script__header" : "tln-script__header lens-masthead"}>
        <div className="tln-script__header-copy">
          {(focusMode || reading) && (
            <span className="tln-script__workspace-label">
              {focusMode ? "Focus mode" : "Reading room"}
            </span>
          )}
          <h1>{heading}</h1>
        </div>
        <div className="tln-script__header-actions">
          {!focusMode && !reading && (
            <span className="tln-script__draft-count">
              <progress aria-label="Scenes drafted" value={drafted} max={seq.length || 1} />
              <strong>
                {drafted}/{seq.length}
              </strong>{" "}
              drafted
            </span>
          )}
          {reading ? (
            <button type="button" className={vb} onClick={closeReader}>
              <ArrowLeft size={15} aria-hidden="true" /> Back to writing
            </button>
          ) : (
            <>
              {!focusMode && (
                <button
                  ref={readerTrigger}
                  {...btn(`${vb} tln-script__read-toggle`, onRead)}
                  disabled={!seq.length}
                >
                  <BookOpen size={15} aria-hidden="true" /> Read draft
                </button>
              )}
              <button
                {...btn(`${vb} tln-script__preview-toggle`, () => {
                  pane.setCollapsed((hidden) => !hidden);
                })}
                aria-controls="script-preview"
                aria-expanded={!previewHidden}
              >
                <PreviewIcon size={15} aria-hidden />
                {previewHidden ? "Show preview" : "Hide preview"}
              </button>
              <button
                {...btn(`${vb} tln-script__focus-toggle`, () => setFocusMode((v) => !v))}
                disabled={!scene && !focusMode}
              >
                <FocusIcon size={15} aria-hidden />
                {focusMode ? "Exit focus" : "Focus"}
              </button>
            </>
          )}
        </div>
      </header>
      {reading ? (
        <ScriptDraftReader
          sequence={seq}
          selectedId={sceneId}
          locations={locMap}
          buffers={buffers}
          onEdit={onEditReader}
        />
      ) : (
        <>
          <nav className="tln-script__mobile-nav" aria-label="Script mobile navigation">
            {mobileTabs.map(([id, Icon, label]) => (
              <button
                key={id}
                {...btn(bem("tln-script__mobile-tab", mobileTab === id), () => setMobileTab(id))}
                aria-pressed={mobileTab === id}
              >
                <Icon size={14} aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </nav>
          <div className="tln-script__workspace">
            <ScriptSequenceRail
              movie={project.format === "movie"}
              {...shared}
              onAddScene={handleAddScene}
              onMoveScene={(t, c, b) => useGraphStore.getState().moveScene(t, c, b)}
              onDeleteScene={handleDeleteScene}
              onCloseMobileRail={() => setMobileTab("edit")}
            />
            <div className="tln-script__writing">
              {scene && (
                <ScriptToolbar
                  {...shared}
                  slug={slug}
                  scene={scene}
                  onPatchScene={handlePatchScene}
                  typography={typo}
                  onTypographyChange={onTypo}
                  onInsertCueSnippet={() =>
                    scheduleScene(scene.id, `${text}${text.trim() ? "\n\n" : ""}${CUE_SNIPPET}`)
                  }
                />
              )}
              <div className="tln-script__main" ref={wrapRef}>
                <div className="tln-script__edit" style={editStyle} id="screenplay-editor">
                  {editorBody}
                </div>
                <div
                  className={`tln-script__divider${hiddenCls}`}
                  role="separator"
                  aria-label="Writing and preview split"
                  aria-orientation="vertical"
                  aria-controls="screenplay-editor"
                  aria-valuemin={15}
                  aria-valuemax={85}
                  aria-valuenow={Math.round(pane.splitPct)}
                  tabIndex={0}
                  onPointerDown={pane.onDividerDown}
                  onKeyDown={pane.onDividerKeyDown}
                />
                <section
                  id="script-preview"
                  aria-label="Formatted screenplay preview"
                  className={`tln-script__preview${hiddenCls}`}
                >
                  <div className="tln-script__preview-label">Scene preview</div>
                  {previewBody}
                </section>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
