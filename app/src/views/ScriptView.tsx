import { useEffect, useMemo, useState } from "react";
import { Eye, EyeOff, ListOrdered, Maximize, Minimize, PenLine } from "lucide-react";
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

export default function ScriptView() {
  const nodeMap = useGraphStore((s) => s.nodes);
  const edgeMap = useGraphStore((s) => s.edges);
  const projectId = useGraphStore((s) => s.projectId);

  const [sceneId, setSceneId] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<"scenes" | "edit" | "preview">("edit");
  const [focusMode, setFocusMode] = useState(false);
  const [typography, setTypography] = useState<ScriptTypographyState>(() => loadScriptTypography());

  useEffect(() => {
    if (!focusMode) return;
    document.querySelector<HTMLElement>(".tln-script--focus .cm-content")?.focus();
    const exitFocusMode = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.isComposing) setFocusMode(false);
    };
    window.addEventListener("keydown", exitFocusMode);
    return () => window.removeEventListener("keydown", exitFocusMode);
  }, [focusMode]);

  const handleTypographyChange = (next: ScriptTypographyState) => {
    setTypography(next);
    saveScriptTypography(next);
  };

  const project = projectId ? nodeMap[projectId] : undefined;
  const sequence = useMemo(
    () => (project ? scriptSequence(project, nodeMap, edgeMap) : []),
    [project, nodeMap, edgeMap],
  );

  const locationBySceneId = useMemo(() => {
    const map = new Map<string, string>();
    for (const e of Object.values(edgeMap)) {
      if (e.type === "takes_place_at") {
        const title = nodeMap[e.to]?.title;
        if (title) map.set(e.from, title);
      }
    }
    return map;
  }, [nodeMap, edgeMap]);

  // Derived initial pick — no setState-in-effect cascade.
  const selectedId = useGraphStore((s) => s.selection[0]);
  const currentIndex = sequence.findIndex((item) => item.scene.id === sceneId);
  const selectedIndex = sequence.findIndex((item) => item.scene.id === selectedId);
  const sceneIndex = currentIndex >= 0 ? currentIndex : Math.max(selectedIndex, 0);
  const effectiveSceneId = sequence[sceneIndex]?.scene.id ?? null;

  const { buffers, scheduleScene, flushScene } = useScriptBuffers(effectiveSceneId);
  const { splitPct, collapsed, setCollapsed, wrapRef, onDividerDown, onDividerKeyDown } =
    useSplitPane();

  const scene = effectiveSceneId ? nodeMap[effectiveSceneId] : undefined;
  const savedText = scene?.fountain;
  const draftText = effectiveSceneId ? buffers[effectiveSceneId] : undefined;
  const isWritingTemplate = draftText == null && savedText == null;
  const text = draftText ?? savedText ?? (scene ? skeletonBody(scene) : "");

  const locationTitle =
    locationBySceneId.get(scene?.id ?? "") ??
    (scene?.title &&
    !scene.title.toLowerCase().startsWith("new scene") &&
    scene.title.toLowerCase() !== "untitled scene"
      ? scene.title
      : null);
  const slug = scene ? slugFor(scene, locationTitle) : "";
  const { previewHtml, wordCount, dialogueBeats } = useMemo(() => {
    const { els } = parseFountain(text);
    let wordCount = 0;
    let dialogueBeats = 0;
    for (const element of els) {
      if (element.type === "dialogue") dialogueBeats += 1;
      if (element.type === "action" || element.type === "dialogue" || element.type === "lyric") {
        wordCount +=
          element.text.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’][\p{L}\p{M}\p{N}]+)*/gu)
            ?.length ?? 0;
      }
    }
    return { previewHtml: renderPreview(els), wordCount, dialogueBeats };
  }, [text]);

  const handleInsertCueSnippet = () => {
    if (!scene) return;
    const addition = text.trim() ? "\n\n@పాత్ర పేరు\nసంభాషణ ఇక్కడ రాయండి…" : "@పాత్ర పేరు\nసంభాషణ ఇక్కడ రాయండి…";
    scheduleScene(scene.id, text + addition);
  };

  const handleAddScene = (targetContainerId?: string) => {
    if (!project) return;
    const parentId =
      targetContainerId ??
      (effectiveSceneId ? nodeMap[effectiveSceneId]?.parentId : undefined) ??
      project.order?.[0] ??
      project.id;
    const newId = useGraphStore.getState().addScene(parentId);
    if (newId) {
      setSceneId(newId);
      setMobileTab("edit");
    }
  };

  const handleMoveScene = (targetId: string, containerId: string, beforeId?: string) => {
    useGraphStore.getState().moveScene(targetId, containerId, beforeId);
  };

  const handleDeleteScene = (targetSceneId: string) => {
    const sc = nodeMap[targetSceneId];
    const name = sc?.title || "this scene";
    if (window.confirm(`Are you sure you want to delete "${name}"?`)) {
      useGraphStore.getState().deleteNodes([targetSceneId]);
      if (effectiveSceneId === targetSceneId) {
        const remaining = sequence.filter((it) => it.scene.id !== targetSceneId);
        setSceneId(remaining[0]?.scene.id ?? null);
      }
    }
  };

  const handlePatchScene = (patch: Partial<GraphNode>, locationName?: string) => {
    if (!scene) return;
    const store = useGraphStore.getState();
    store.patchNode(scene.id, patch);

    const cleanLoc = locationName?.trim();
    if (cleanLoc) {
      const currentLocEdge = Object.values(store.edges).find(
        (e) => e.type === "takes_place_at" && e.from === scene.id,
      );

      // Check if a location with this title already exists in the graph
      const existingLoc = Object.values(store.nodes).find(
        (n) => n.type === "location" && n.title.trim().toLowerCase() === cleanLoc.toLowerCase(),
      );

      if (existingLoc) {
        if (!currentLocEdge) {
          store.connect(scene.id, existingLoc.id, "takes_place_at");
        } else if (currentLocEdge.to !== existingLoc.id) {
          store.deleteEdge(currentLocEdge.id);
          store.connect(scene.id, existingLoc.id, "takes_place_at");
        }
      } else if (currentLocEdge && store.nodes[currentLocEdge.to]) {
        const otherScenesSharing = Object.values(store.edges).some(
          (e) => e.type === "takes_place_at" && e.to === currentLocEdge.to && e.from !== scene.id,
        );
        if (!otherScenesSharing) {
          store.patchNode(currentLocEdge.to, { title: cleanLoc });
        } else {
          const newLocId = store.addNode({
            type: "location",
            title: cleanLoc,
            parentId: project?.id,
          });
          store.deleteEdge(currentLocEdge.id);
          store.connect(scene.id, newLocId, "takes_place_at");
        }
      } else {
        const newLocId = store.addNode({
          type: "location",
          title: cleanLoc,
          parentId: project?.id,
        });
        store.connect(scene.id, newLocId, "takes_place_at");
      }
    }
  };

  const currentFont = getFontOption(typography.fontId);
  const typoStyles = {
    "--font-script-family": currentFont.cssFamily,
    "--font-script-size": `${typography.fontSize}px`,
    "--font-script-line-height": typography.lineHeight,
  } as React.CSSProperties;

  if (!project)
    return (
      <div className="tln-script" style={typoStyles}>
        <Loader label="Opening script" />
      </div>
    );

  const mobileClass = `tln-script--mobile-${focusMode ? "edit" : mobileTab}`;
  const previewHidden = collapsed || focusMode;

  return (
    <div
      className={`tln-script ${mobileClass}${focusMode ? " tln-script--focus" : ""}`}
      style={typoStyles}
    >
      <header className="tln-script__header">
        <div className="tln-script__header-copy">
          <span className="tln-script__workspace-label">
            {focusMode ? "Focus mode" : "Screenplay"}
          </span>
          <h1>{focusMode ? scene?.title || "Untitled scene" : project.title}</h1>
        </div>
        <div className="tln-script__header-actions">
          <button
            className="tln-script__view-button tln-script__preview-toggle"
            type="button"
            aria-controls="script-preview"
            aria-expanded={!collapsed}
            onClick={() => setCollapsed((value) => !value)}
          >
            {collapsed ? <Eye size={15} aria-hidden /> : <EyeOff size={15} aria-hidden />}
            {collapsed ? "Show preview" : "Hide preview"}
          </button>
          <button
            className="tln-script__view-button tln-script__focus-toggle"
            type="button"
            onClick={() => setFocusMode((value) => !value)}
            disabled={!scene && !focusMode}
          >
            {focusMode ? <Minimize size={15} aria-hidden /> : <Maximize size={15} aria-hidden />}
            {focusMode ? "Exit focus" : "Focus"}
          </button>
        </div>
      </header>

      <nav className="tln-script__mobile-nav" aria-label="Script mobile navigation">
        <button
          type="button"
          className={`tln-script__mobile-tab${mobileTab === "scenes" ? " tln-script__mobile-tab--active" : ""}`}
          onClick={() => setMobileTab("scenes")}
          aria-pressed={mobileTab === "scenes"}
        >
          <ListOrdered size={14} aria-hidden="true" />
          <span>Scenes ({sequence.length})</span>
        </button>
        <button
          type="button"
          className={`tln-script__mobile-tab${mobileTab === "edit" ? " tln-script__mobile-tab--active" : ""}`}
          onClick={() => setMobileTab("edit")}
          aria-pressed={mobileTab === "edit"}
        >
          <PenLine size={14} aria-hidden="true" />
          <span>Write</span>
        </button>
        <button
          type="button"
          className={`tln-script__mobile-tab${mobileTab === "preview" ? " tln-script__mobile-tab--active" : ""}`}
          onClick={() => setMobileTab("preview")}
          aria-pressed={mobileTab === "preview"}
        >
          <Eye size={14} aria-hidden="true" />
          <span>Preview</span>
        </button>
      </nav>

      <div className="tln-script__workspace">
        <ScriptSequenceRail
          sequence={sequence}
          effectiveSceneId={effectiveSceneId}
          locationBySceneId={locationBySceneId}
          onSelectScene={(id) => {
            setSceneId(id);
            setMobileTab("edit");
          }}
          onAddScene={handleAddScene}
          onMoveScene={handleMoveScene}
          onDeleteScene={handleDeleteScene}
          onCloseMobileRail={() => setMobileTab("edit")}
        />

        <div className="tln-script__writing">
          {scene && (
            <ScriptToolbar
              slug={slug}
              scene={scene}
              onPatchScene={handlePatchScene}
              typography={typography}
              onTypographyChange={handleTypographyChange}
              onInsertCueSnippet={handleInsertCueSnippet}
              sequence={sequence}
              effectiveSceneId={effectiveSceneId}
              onSelectScene={(id) => {
                setSceneId(id);
                setMobileTab("edit");
              }}
              locationBySceneId={locationBySceneId}
            />
          )}

          <div className="tln-script__main" ref={wrapRef}>
            <div
              className="tln-script__edit"
              style={{ flexBasis: previewHidden ? "100%" : `${splitPct}%` }}
              id="screenplay-editor"
            >
              {scene ? (
                <>
                  {focusMode && <p className="tln-script__focus-slug">{slug}</p>}
                  <FountainEditor
                    className="tln-script__ta"
                    value={text}
                    onChange={(v) => scheduleScene(scene.id, v)}
                    onBlur={() => flushScene(scene.id)}
                  />
                  <footer className="tln-script__metrics" aria-label="Writing metrics">
                    <span>
                      Scene {sceneIndex + 1} of {sequence.length}
                    </span>
                    <span>
                      {isWritingTemplate ? 0 : wordCount}{" "}
                      {wordCount === 1 && !isWritingTemplate ? "word" : "words"}
                    </span>
                    <span>
                      {isWritingTemplate ? 0 : dialogueBeats}{" "}
                      {dialogueBeats === 1 && !isWritingTemplate
                        ? "dialogue block"
                        : "dialogue blocks"}
                    </span>
                  </footer>
                </>
              ) : (
                <div className="tln-script__empty">
                  <p>Add a scene to start writing.</p>
                  <button
                    className="tln-script__view-button"
                    type="button"
                    onClick={() => handleAddScene()}
                  >
                    Add scene
                  </button>
                </div>
              )}
            </div>
            <div
              className={`tln-script__divider${previewHidden ? " tln-script__pane-hidden" : ""}`}
              role="separator"
              aria-label="Writing and preview split"
              aria-orientation="vertical"
              aria-controls="screenplay-editor"
              aria-valuemin={15}
              aria-valuemax={85}
              aria-valuenow={Math.round(splitPct)}
              tabIndex={0}
              onMouseDown={onDividerDown}
              onKeyDown={onDividerKeyDown}
            />
            <section
              id="script-preview"
              aria-label="Formatted screenplay preview"
              className={`tln-script__preview${previewHidden ? " tln-script__pane-hidden" : ""}`}
            >
              <div className="tln-script__preview-label">Scene preview</div>
              {scene ? (
                <article className="tln-script__paper">
                  <h2 className="tln-f-slug">{slug}</h2>
                  <div dangerouslySetInnerHTML={{ __html: previewHtml }} />
                </article>
              ) : (
                <p className="tln-script__empty">Select a scene to preview it.</p>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
