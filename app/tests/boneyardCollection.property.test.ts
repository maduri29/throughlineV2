import { expect, test } from "bun:test";
import { activeCollectionMembers } from "../src/views/boneyard/useBoneyardSearch";

test("collection index preserves stable results with duplicates, deleted and cross-collection rows", () => {
  const ids = Array.from({ length: 41 }, (_, i) => `idea-${i}`);
  for (let seed = 0; seed < 100; seed++) {
    let state = seed;
    const rand = (limit: number) => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return (state >>> 8) % limit;
    };
    const memberships = Array.from({ length: rand(120) }, (_, i) => ({
      id: `membership-${i}`,
      ideaId: ids[rand(ids.length)]!,
      collectionId: String(rand(4)),
      deleted: rand(2) === 0,
    }));
    for (const collection of ["0", "1", "2", "3", "missing"]) {
      const actual = activeCollectionMembers(memberships, collection);
      expect(ids.filter((id) => actual.has(id))).toEqual(
        ids.filter((id) =>
          memberships.some((m) => m.collectionId === collection && m.ideaId === id && !m.deleted),
        ),
      );
    }
  }
});
