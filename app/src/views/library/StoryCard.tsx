import { ArrowUpRight, Film, Trash2, Users } from "lucide-react";
import type { GraphNode } from "../../types";
import type { StoryStats } from "../../data/library";

export function StoryCard({
  story,
  stats,
  featured = false,
  index,
  disabled,
  onOpen,
  onDelete,
}: {
  story: GraphNode;
  stats?: StoryStats;
  featured?: boolean;
  index?: number;
  disabled: boolean;
  onOpen: () => void;
  onDelete: () => void;
}) {
  return (
    <div className={`tln-storycard-wrap${featured ? " tln-storycard-wrap--featured" : ""}`}>
      <button className="tln-storycard" disabled={disabled} onClick={onOpen}>
        <span className="tln-storycard__top">
          <span>{featured ? "Current project" : "Project " + String(index).padStart(2, "0")}</span>
          <ArrowUpRight className="tln-storycard__arrow" size={20} aria-hidden="true" />
        </span>
        <span className="tln-storycard__title">{story.title}</span>
        {story.author && <span className="tln-storycard__by">by {story.author}</span>}
        {story.synopsis && <span className="tln-storycard__synopsis">{story.synopsis}</span>}
        {featured && <span className="tln-storycard__continue">Open workspace</span>}
        <span className="tln-storycard__stats">
          <span>
            <Film size={14} aria-hidden="true" />{" "}
            {stats ? `${stats.scenes} scene${stats.scenes === 1 ? "" : "s"}` : "Counts unavailable"}
          </span>
          {stats && (
            <span>
              <Users size={14} aria-hidden="true" /> {stats.characters} in the cast
            </span>
          )}
        </span>
        {featured && (
          <span className="tln-storycard__frame" aria-hidden="true">
            <span className="tln-storycard__frame-chrome">
              Projection <span>Dailies</span>
            </span>
            <span className="tln-storycard__projection">
              <span className="tln-storycard__beam" />
              <span className="tln-storycard__gate">
                <span className="tln-storycard__glass" />
              </span>
            </span>
            <span className="tln-storycard__frame-counter">
              {stats ? (
                <>
                  <b>{String(stats.scenes).padStart(2, "0")}</b>
                  {stats.scenes === 1 ? "Scene" : "Scenes"}
                </>
              ) : (
                "Story workspace"
              )}
            </span>
          </span>
        )}
      </button>
      <button
        className="tln-storycard-delete"
        disabled={disabled}
        aria-label={`Delete project ${story.title}`}
        onClick={onDelete}
      >
        <Trash2 size={14} aria-hidden="true" /> Delete project
      </button>
    </div>
  );
}
