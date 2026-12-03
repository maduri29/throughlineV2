import { expect, test } from "bun:test";
import { mergeBeats, parseBeats, serializeBeats } from "../src/data/beats";
import type { Beat } from "../src/types";

test("normalized beat text round-trips checkbox-looking notes as notes", () => {
  const names = ["Camera", "తెలుగు", "ESTATE", "[x] bracketed", ""];
  const notes = [
    undefined,
    "plain",
    "- [x] check camera",
    "first\n\n- [ ] stage\nlast",
    "- [X] caps",
  ];
  for (const name of names) {
    for (const note of notes) {
      for (const done of [false, true]) {
        const next = { name: "Following beat", done: false };
        const textFields = { name, done, ...(note ? { note } : {}) };
        const beats = [
          { id: "first", ...textFields },
          { id: "next", ...next },
        ];
        expect(parseBeats(serializeBeats(beats))).toEqual([textFields, next]);
      }
    }
  }
  // Names and note lines retain the parser's existing whitespace normalization.
  expect(parseBeats("  - [x]   padded name  \r\n    padded note  \r\n")).toEqual([
    { name: "padded name", done: true, note: "padded note" },
  ]);
  for (const indent of ["", " ", "  ", "   ", "\t"]) {
    expect(parseBeats(`${indent}- [ ] legacy row`)).toEqual([{ name: "legacy row", done: false }]);
  }
});

test("linear name queues match first-unclaimed semantics including duplicate names", () => {
  let state = 0xbea75;
  const draw = (n: number): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state >>> 8) % n;
  };
  const names = ["A", "B", "తెలుగు", "__proto__", "", "A"];
  const choose = () => names[draw(names.length)] ?? "";
  for (let trial = 0; trial < 512; trial++) {
    const old: Beat[] = Array.from({ length: draw(21) }, (_, i) => ({
      id: `old-${i}`,
      name: choose(),
      done: draw(2) === 1,
      ...(draw(3) === 0 ? { sceneId: `scene-${i}` } : {}),
    }));
    const parsed: Omit<Beat, "id">[] = Array.from({ length: draw(21) }, () => ({
      name: choose(),
      done: draw(2) === 1,
      ...(draw(3) === 0 ? { note: "revised" } : {}),
    }));
    const remaining = [...old];
    let referenceNext = 0;
    const expected = parsed.map((beat) => {
      const index = remaining.findIndex((candidate) => candidate.name === beat.name);
      const prior = index < 0 ? undefined : remaining.splice(index, 1)[0];
      return {
        ...beat,
        id: prior?.id ?? `new-${referenceNext++}`,
        ...(prior?.sceneId ? { sceneId: prior.sceneId } : {}),
      };
    });
    let actualNext = 0;
    expect(mergeBeats(old, parsed, () => `new-${actualNext++}`)).toEqual(expected);
    expect(actualNext).toBe(referenceNext);
  }
});
