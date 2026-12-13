import { useRef, useState } from "react";
import { useGraphStore } from "../store";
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
    requestAnimationFrame(() =>
      root.current?.querySelector<HTMLElement>(".characters-roster__item.is-selected")?.focus(),
    );
  };

  return (
    <div
      ref={root}
      className={`characters-workspace${dossierOpen ? " characters-workspace--dossier" : ""}`}
    >
      <header className="cast-hero lens-masthead">
        <div>
          <h2>Characters</h2>
          <p>Build the cast. See where each character enters the story.</p>
        </div>
        <div className="lens-masthead__counts">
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
        <CharacterRoster ws={ws} onChoose={choose} />
        <CharacterDossier
          key={`${ws.projectId}:${ws.character?.id}`}
          ws={ws}
          onBack={back}
          onChoose={choose}
          onOpenNode={(id) => {
            useGraphStore.getState().select([id]);
            onOpenNode(id);
          }}
        />
      </div>
    </div>
  );
}
