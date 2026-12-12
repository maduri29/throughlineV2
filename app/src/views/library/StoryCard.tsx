import { ArrowUpRight, Copy, Film, Pencil, Trash2, Users } from "lucide-react";
import type { GraphNode } from "../../types";
import type { StoryStats } from "../../data/library";

const palettes = ["dusk", "lagoon", "night", "desert"];

export function StoryCover({ seed }: { seed: string }) {
  let hash = 0;
  for (const character of seed) hash = (Math.imul(hash, 31) + character.charCodeAt(0)) | 0;
  return (
    <span
      className="tln-storycover"
      data-palette={palettes[Math.abs(hash) % palettes.length]}
      aria-hidden="true"
    >
      <span className="tln-storycover__sun" />
      <span className="tln-storycover__ridge" />
      <span className="tln-storycover__foreground" />
    </span>
  );
}

export function StoryCard({
  story,
  stats,
  disabled,
  onOpen,
  onDelete,
  onRename,
  onDuplicate,
}: {
  story: GraphNode;
  stats?: StoryStats;
  disabled: boolean;
  onOpen: () => void;
  onDelete: () => void;
  onRename: (trigger: HTMLButtonElement) => void;
  onDuplicate: (trigger: HTMLButtonElement) => void;
}) {
  return (
    <div className="tln-storycard-wrap">
      <button className="tln-storycard" disabled={disabled} onClick={onOpen}>
        <StoryCover seed={story.id} />
        <span className="tln-storycard__body">
          <span className="tln-storycard__title">{story.title}</span>
          {story.author && <span className="tln-storycard__by">by {story.author}</span>}
          {story.synopsis && <span className="tln-storycard__synopsis">{story.synopsis}</span>}
          <span className="tln-storycard__stats">
            <span>
              <Film size={14} aria-hidden="true" />{" "}
              {stats
                ? `${stats.scenes} scene${stats.scenes === 1 ? "" : "s"}`
                : "Counts unavailable"}
            </span>
            {stats && (
              <span>
                <Users size={14} aria-hidden="true" /> {stats.characters} in the cast
              </span>
            )}
          </span>
        </span>
        <ArrowUpRight className="tln-storycard__arrow" size={18} aria-hidden="true" />
      </button>
      <div className="tln-storycard-actions" aria-label={`Actions for ${story.title}`} role="group">
        <button
          type="button"
          disabled={disabled}
          aria-label={`Rename story ${story.title}`}
          onClick={(event) => onRename(event.currentTarget)}
        >
          <Pencil size={14} aria-hidden="true" /> Rename
        </button>
        <button
          type="button"
          disabled={disabled}
          aria-label={`Duplicate story ${story.title}`}
          onClick={(event) => onDuplicate(event.currentTarget)}
        >
          <Copy size={14} aria-hidden="true" /> Duplicate
        </button>
        <button
          className="tln-storycard-delete"
          type="button"
          disabled={disabled}
          aria-label={`Delete project ${story.title}`}
          title="Delete project"
          onClick={onDelete}
        >
          <Trash2 size={15} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
