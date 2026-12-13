import type { CSSProperties } from "react";
import { posterHue, posterMonogram } from "./posterImage";

export function CharacterPoster(p: { id: string; title: string; src?: string }) {
  return (
    <span className="character-poster" style={{ "--poster-hue": posterHue(p.id) } as CSSProperties}>
      {p.src ? (
        <img src={p.src} alt={`${p.title} poster`} />
      ) : (
        <>
          <svg viewBox="0 0 240 320" aria-hidden="true">
            <circle cx="120" cy="113" r="43" />
            <path d="M30 320v-48c0-62 40-101 90-101s90 39 90 101v48Z" />
          </svg>
          <span className="character-poster__monogram" aria-hidden="true">
            {posterMonogram(p.title)}
          </span>
        </>
      )}
    </span>
  );
}
