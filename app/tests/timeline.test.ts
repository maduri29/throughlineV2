import { describe, expect, test } from "bun:test";
import {
  chronologyBuckets,
  draftStatus,
  matchesDraft,
  storyDayLabel,
  timelineLocations,
} from "../src/views/timeline/timelineModel";
import type { SequenceItem } from "../src/data/fountain";

function item(
  id: string,
  storyDay?: number | null,
  fountain?: string,
  needsWork?: boolean,
): SequenceItem {
  return {
    container: null,
    scene: {
      id,
      title: id,
      type: "scene",
      fountain,
      needsWork,
      ...(storyDay !== undefined ? { storyTime: { storyDay, tod: null, eraLabel: null } } : {}),
    },
  };
}

describe("timeline model", () => {
  test("sorts numeric story days with ties in screenplay order and unscheduled at the end", () => {
    const source = [
      item("late", 8),
      item("now", 0),
      item("past", -2.5),
      item("same", 0),
      item("unplanned"),
      item("missing", null),
      item("bad", Infinity),
    ];
    expect(
      chronologyBuckets(source).map(([day, rows]) => [day, rows.map(({ scene }) => scene.id)]),
    ).toEqual([
      [-2.5, ["past"]],
      [0, ["now", "same"]],
      [8, ["late"]],
      [null, ["unplanned", "missing", "bad"]],
    ]);
    expect(source[0]?.scene.id).toBe("late");
    expect(storyDayLabel(-2.5)).toBe("Day −2.5");
    expect(storyDayLabel(0)).toBe("Day 0");
  });
  test("draft and review filters are independent", () => {
    const review = item("review", null, "Draft text", true).scene;
    const blank = item("blank", 0, "  ").scene;
    expect(draftStatus(review)).toBe("review");
    expect(matchesDraft(review, "drafted")).toBeTrue();
    expect(matchesDraft(review, "review")).toBeTrue();
    expect(matchesDraft(review, "outline")).toBeFalse();
    expect(matchesDraft(blank, "outline")).toBeTrue();
    expect(matchesDraft(blank, "review")).toBeFalse();
  });
  test("location lookup follows the existing first-location convention", () => {
    expect(
      timelineLocations(
        {
          a: { id: "a", title: "Harbor", type: "location" },
          b: { id: "b", title: "Hill", type: "location" },
        },
        {
          x: { id: "x", from: "s", to: "a", type: "takes_place_at" },
          y: { id: "y", from: "s", to: "b", type: "takes_place_at" },
        },
      ).get("s"),
    ).toBe("Harbor");
  });
});
