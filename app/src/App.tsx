import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { useShallow } from "zustand/react/shallow";
import { useGraphStore } from "./store";
import { useWorkspaceTheme } from "./shell/useWorkspaceTheme";
import { LENSES, type Lens } from "./shell/navigation";
import { AppHeader } from "./shell/AppHeader";
import { StoryBar } from "./shell/StoryBar";
import { useGlobalShortcuts } from "./shell/useGlobalShortcuts";
import { useAutoSync } from "./shell/useAutoSync";
import Loader from "./views/Loader";
import LibraryView from "./views/LibraryView";
import ConnectionAdd from "./views/ConnectionAdd";
import { StoryOrigins } from "./views/boneyard/StoryOrigins";

const loadMap = () => import("./views/MapView");
const loadTimeline = () => import("./views/TimelineView");
const loadCharacters = () => import("./views/CharactersView");
const loadBoneyard = () => import("./views/BoneyardView");
const loadResearch = () => import("./views/ResearchView");
const loadScript = () => import("./views/ScriptView");
const loadInspector = () => import("./views/Inspector");
const loadPalette = () => import("./views/Palette");
const loadDiagnostics = () => import("./views/StoryDiagnosticsModal");

const MapView = lazy(loadMap);
const TimelineView = lazy(loadTimeline);
const CharactersView = lazy(loadCharacters);
const BoneyardView = lazy(loadBoneyard);
const ResearchView = lazy(loadResearch);
const ScriptView = lazy(loadScript);
const Inspector = lazy(loadInspector);
const Palette = lazy(loadPalette);
const StoryDiagnosticsModal = lazy(loadDiagnostics);

const LENS_LOADERS: Record<Lens, () => Promise<unknown>> = {
  map: loadMap,
  timeline: loadTimeline,
  characters: loadCharacters,
  script: loadScript,
};

const prefetchSection = (id: string) => {
  if (id === "boneyard") void loadBoneyard();
  else if (id === "research") void loadResearch();
};
const prefetchLens = (id: Lens) => void LENS_LOADERS[id]();

const Pane = ({
  label,
  kind = "clap",
  cls = "tln-workspace",
  children,
}: {
  label?: string;
  kind?: "clap" | "slug";
  cls?: string;
  children: ReactNode;
}) => (
  <Suspense
    fallback={
      <div className={cls}>
        <Loader kind={kind} label={label} />
      </div>
    }
  >
    {children}
  </Suspense>
);

export default function App() {
  const {
    status,
    canUndo,
    canRedo,
    undo,
    redo,
    forceSave,
    bootError,
    syncStatus,
    syncMessage,
    projectTitle,
  } = useGraphStore(
    useShallow((s) => ({
      status: s.status,
      canUndo: s.canUndo,
      canRedo: s.canRedo,
      undo: s.undo,
      redo: s.redo,
      forceSave: s.forceSave,
      bootError: s.bootError,
      syncStatus: s.syncStatus,
      syncMessage: s.syncMessage,
      projectTitle: s.projectId ? s.nodes[s.projectId]?.title : undefined,
    })),
  );

  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const hasSelection = useGraphStore((s) => s.selection.length > 0);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const { theme, toggleTheme } = useWorkspaceTheme();
  const router = useRouter();
  const pathname = usePathname();
  const requestedLens = useSearchParams().get("view");
  const lens = LENSES.find((item) => item.id === requestedLens)?.id ?? "map";

  useAutoSync();
  useGlobalShortcuts({
    onSave: forceSave,
    onTogglePalette: () => setPaletteOpen((o) => !o),
    onUndo: undo,
    onRedo: redo,
  });

  const routeId = pathname.startsWith("/stories/")
    ? decodeURIComponent(pathname.slice("/stories/".length))
    : null;
  const section = routeId
    ? "story"
    : pathname.startsWith("/boneyard")
      ? "boneyard"
      : pathname.startsWith("/research")
        ? "research"
        : "stories";

  const selectLens = (nextLens: Lens) => {
    setDetailsOpen(false);
    const id = routeId ?? useGraphStore.getState().projectId;
    if (!id) return;
    const here = new URL(window.location.href);
    const story = routeId ? new URL(here) : new URL(`/stories/${encodeURIComponent(id)}`, here);
    if (nextLens === "map") story.searchParams.delete("view");
    else story.searchParams.set("view", nextLens);
    if (story.href === here.href) return;
    if (routeId) window.history.pushState(null, "", story);
    else router.push(story.pathname + story.search);
  };

  useEffect(() => {
    if (pathname !== "/" || status === "booting") return;
    const pid = useGraphStore.getState().projectId;
    router.replace(pid ? `/stories/${pid}` : "/stories");
  }, [pathname, status, router]);

  useEffect(() => {
    if (routeId && useGraphStore.getState().projectId !== routeId)
      void useGraphStore.getState().switchProject(routeId);
  }, [routeId]);

  const jumpTo = (id: string, type: string) => {
    if (type === "character") selectLens("characters");
    else if (type === "scene" && (lens === "script" || lens === "timeline")) selectLens(lens);
    else {
      selectLens("map");
      setDetailsOpen(true);
    }
    useGraphStore.getState().select([id]);
  };

  const addQuick = (type: "scene" | "character", title: string) => {
    const s = useGraphStore.getState();
    if (s.projectId) jumpTo(s.addNode({ type, title, parentId: s.projectId }), type);
  };

  return (
    <div className="tln-app" data-theme={theme}>
      <AppHeader
        section={section}
        theme={theme}
        status={status}
        bootError={bootError}
        toggleTheme={toggleTheme}
        onOpenPalette={() => setPaletteOpen(true)}
        onPrefetchSection={prefetchSection}
        onPrefetchPalette={() => void loadPalette()}
      />
      {section === "boneyard" ? (
        <Pane label="Loading Boneyard…">
          <BoneyardView onGrown={(id) => router.push(`/stories/${id}`)} />
        </Pane>
      ) : section === "research" ? (
        <Pane label="Loading Study Shelf…">
          <ResearchView />
        </Pane>
      ) : !routeId ? (
        <LibraryView
          onOpen={(id, view) => {
            const movie = useGraphStore.getState().nodes[id]?.format === "movie";
            router.push(
              `/stories/${encodeURIComponent(id)}${view === "script" || movie ? "?view=script" : ""}`,
            );
          }}
        />
      ) : (
        <>
          <StoryBar
            projectTitle={projectTitle}
            canUndo={canUndo}
            canRedo={canRedo}
            status={status}
            syncStatus={syncStatus}
            syncMessage={syncMessage}
            lens={lens}
            onUndo={undo}
            onRedo={redo}
            onOpenDiagnostics={() => setDiagnosticsOpen(true)}
            onSelectLens={selectLens}
            onPrefetchLens={prefetchLens}
            onPrefetchDiagnostics={() => void loadDiagnostics()}
          />
          <div className="tln-workspace">
            <StoryOrigins
              onOpen={(id) => router.push(`/boneyard?idea=${encodeURIComponent(id)}`)}
            />
            {lens === "map" && hasSelection && (
              <div className="tln-mobile-details-bar">
                <button
                  className="tln-btn"
                  aria-expanded={detailsOpen}
                  aria-controls="story-details"
                  onClick={() => setDetailsOpen((open) => !open)}
                >
                  {detailsOpen ? "Close details" : "Scene & connection details"}
                </button>
              </div>
            )}
            <div
              className="tln-workspace__lens"
              id="story-lens-panel"
              role="tabpanel"
              aria-labelledby={`story-lens-${lens}`}
              tabIndex={0}
            >
              {lens === "map" && (
                <Pane label="Loading story map…">
                  <MapView
                    key={routeId}
                    onDetails={() => setDetailsOpen(true)}
                    onScript={() => selectLens("script")}
                  />
                </Pane>
              )}
              {lens === "timeline" && (
                <Pane label="Loading sequence board…">
                  <TimelineView onScript={() => selectLens("script")} />
                </Pane>
              )}
              {lens === "characters" && (
                <Pane label="Loading character dossiers…">
                  <CharactersView
                    onOpenNode={(id) => {
                      const type = useGraphStore.getState().nodes[id]?.type;
                      selectLens(type === "scene" ? "script" : "map");
                      setDetailsOpen(type !== "scene");
                    }}
                  />
                </Pane>
              )}
              {lens === "script" && (
                <Pane kind="slug" cls="tln-script">
                  <ScriptView />
                </Pane>
              )}
            </div>
            {lens === "map" && hasSelection && (
              <div id="story-details" className={`tln-dock${detailsOpen ? " tln-dock--open" : ""}`}>
                <Suspense fallback={null}>
                  <Inspector />
                </Suspense>
                <ConnectionAdd />
              </div>
            )}
          </div>
        </>
      )}
      {paletteOpen && (
        <Suspense fallback={null}>
          <Palette
            open={paletteOpen}
            onClose={() => setPaletteOpen(false)}
            onJump={jumpTo}
            onNavigate={(href) => router.push(href)}
            onToggleTheme={toggleTheme}
            onOpenDiagnostics={() => setDiagnosticsOpen(true)}
            onSelectLens={selectLens}
            onAddScene={() => addQuick("scene", "New Scene")}
            onAddCharacter={() => addQuick("character", "New Character")}
          />
        </Suspense>
      )}
      {diagnosticsOpen && (
        <Suspense fallback={null}>
          <StoryDiagnosticsModal
            onClose={() => setDiagnosticsOpen(false)}
            onNavigateToNode={jumpTo}
          />
        </Suspense>
      )}
    </div>
  );
}
