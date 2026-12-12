import { useRef, useState } from "react";
import { CharacterDossier } from "./characters/CharacterDossier";
import { CharacterRoster } from "./characters/CharacterRoster";
import { useCharacterWorkspace } from "./characters/useCharacterWorkspace";
import "./characters.css";

export default function CharactersView({ onOpenNode }: { onOpenNode: (id: string) => void }) {
  const ws = useCharacterWorkspace();
  const [closedId, setClosedId] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const dossierOpen = Boolean(ws.draft || (ws.fromGraph && ws.fromGraph !== closedId));
  const choose = (id: string) => {
    ws.choose(id);
    setClosedId(null);
  };
  const back = () => {
    setClosedId(ws.fromGraph ?? null);
    requestAnimationFrame(() => {
      root.current?.querySelector<HTMLElement>(".characters-roster__item.is-selected")?.focus();
    });
  };
  return (
    <div
      ref={root}
      className={`characters-workspace${dossierOpen ? " characters-workspace--dossier" : ""}`}
    >
      <header className="cast-hero">
        <div>
          <span className="cast-hero__kicker">Story planning</span>
          <h2>Characters</h2>
          <p>Build the cast. See where each character enters the story.</p>
        </div>
        <div className="cast-hero__metrics">
          <div>
            <strong>{ws.characters.length}</strong>
            <span>Cast</span>
          </div>
          <div>
            <strong>{ws.castWithScenes}</strong>
            <span>In scenes</span>
          </div>
        </div>
      </header>
      <div className="cast-body">
        <CharacterRoster
          charactersCount={ws.characters.length}
          visibleCharacters={ws.visibleCharacters}
          activeId={ws.activeId}
          draftActive={Boolean(ws.draft)}
          castQuery={ws.castQuery}
          onCastQueryChange={ws.setCastQuery}
          roleFilter={ws.roleFilter}
          onRoleFilterChange={ws.setRoleFilter}
          roleOptions={ws.roleOptions}
          appearanceFilter={ws.appearanceFilter}
          onAppearanceFilterChange={ws.setAppearanceFilter}
          onReset={ws.clearFilters}
          onCreate={ws.create}
          onChoose={choose}
          details={ws.details}
        />
        <CharacterDossier
          key={ws.projectId + ":" + ws.character?.id}
          character={ws.character}
          draft={ws.draft}
          context={ws.context}
          nodes={ws.nodes}
          availableScenes={ws.availableScenes}
          onLinkScene={ws.linkScene}
          imageBusy={ws.imageBusy}
          imageError={ws.imageError}
          onBack={back}
          onEdit={() => ws.edit()}
          onCancel={ws.cancel}
          onSave={ws.save}
          onCreate={ws.create}
          onChoose={choose}
          onOpenNode={(id) => {
            ws.select([id]);
            onOpenNode(id);
          }}
          onChangeField={ws.changeField}
          onUploadPoster={(file) => void ws.uploadPoster(file)}
          onDelete={() => ws.remove()}
        />
      </div>
    </div>
  );
}
