import { useMemo, useState } from "react";
import type { Idea, Membership, Thought } from "../../data/boneyard/types";

const PAGE_SIZE = 50;

export interface UseBoneyardSearchOptions {
  ideas: Idea[];
  thoughts: Thought[];
  memberships: Membership[];
}

export function useBoneyardSearch({ ideas, thoughts, memberships }: UseBoneyardSearchOptions) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("active");
  const [collectionId, setCollectionId] = useState("");
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);

  const term = query.trim().toLocaleLowerCase();

  const thoughtsByIdea = useMemo(() => {
    const grouped = new Map<string, Thought[]>();
    for (const thought of thoughts) {
      if (!thought.deleted) {
        const list = grouped.get(thought.ideaId) ?? [];
        list.push(thought);
        grouped.set(thought.ideaId, list);
      }
    }
    return grouped;
  }, [thoughts]);

  const searchIndex = useMemo(
    () =>
      new Map(
        ideas.map((idea) => [
          idea.id,
          [
            idea.title,
            idea.body,
            ...idea.tags,
            ...(thoughtsByIdea.get(idea.id) ?? []).map((t) => t.body),
          ]
            .join("\n")
            .toLocaleLowerCase(),
        ]),
      ),
    [ideas, thoughtsByIdea],
  );

  const ideasInCollection = useMemo(() => {
    if (!collectionId) return null;
    return new Set(
      memberships.filter((m) => !m.deleted && m.collectionId === collectionId).map((m) => m.ideaId),
    );
  }, [collectionId, memberships]);

  const matches = useMemo(() => {
    return ideas.filter((idea) => {
      if (
        filter === "pinned"
          ? !idea.pinned || idea.disposition !== "active"
          : idea.disposition !== filter
      ) {
        return false;
      }
      if (ideasInCollection && !ideasInCollection.has(idea.id)) return false;
      return !term || !!searchIndex.get(idea.id)?.includes(term);
    });
  }, [ideas, filter, ideasInCollection, term, searchIndex]);

  return {
    query,
    setQuery: (value: string) => {
      setQuery(value);
      setVisibleLimit(PAGE_SIZE);
    },
    filter,
    setFilter: (value: string) => {
      setFilter(value);
      setVisibleLimit(PAGE_SIZE);
    },
    collectionId,
    setCollectionId: (value: string) => {
      setCollectionId(value);
      setVisibleLimit(PAGE_SIZE);
    },
    visibleLimit,
    showMore: () => setVisibleLimit((limit) => limit + PAGE_SIZE),
    term,
    thoughtsByIdea,
    searchIndex,
    matches,
  };
}
