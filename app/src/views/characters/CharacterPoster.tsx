import type { CSSProperties } from "react";
import { posterHue, posterMonogram } from "./posterImage";

export function CharacterPoster(p: { id: string; title: string; src?: string }) {
  // Key the shared fallback artwork to the character's name, not its generated
  // database id, so the portrait remains recognizable across imports/devices.
  const name = p.title
    .trim()
    .toLocaleLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "");
  let hash = 0;
  for (const char of name || "untitled") hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const portrait = `/art/cast-${hash % 6}.webp`;

  return (
    <span
      className={`character-poster${p.src ? " is-uploaded" : " is-fallback"}`}
      style={{ "--poster-hue": posterHue(p.id) } as CSSProperties}
    >
      {p.src ? (
        <img src={p.src} alt={`${p.title} poster`} />
      ) : (
        <>
          <img src={portrait} alt="" aria-hidden="true" />
          <span className="character-poster__monogram" aria-hidden="true">
            {posterMonogram(p.title)}
          </span>
        </>
      )}
    </span>
  );
}
