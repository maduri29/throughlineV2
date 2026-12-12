import { describe, expect, it } from "bun:test";
import type { CharacterDetail } from "../src/data/characters";
import type { GraphNode } from "../src/types";
import { characterRole, matchesCast } from "../src/views/characters/castFilters";

const maya: GraphNode = {
  id: "maya",
  type: "character",
  title: "Maya",
  role: " Protagonist ",
  motivation: "Keep the river open",
  conflict: "Distrusts the captain",
};
const detail: CharacterDetail = {
  sceneIds: ["scene"],
  firstSceneId: "scene",
  lastSceneId: "scene",
  relations: [],
  themeIds: [],
  locationIds: [],
};

describe("cast filters", () => {
  it("combines normalized query terms, named roles, and appearances", () => {
    expect(characterRole(maya)).toBe("protagonist");
    expect(
      matchesCast(
        maya,
        " RIVER  CAPTAIN ",
        { kind: "role", role: "protagonist" },
        "linked",
        detail,
      ),
    ).toBe(true);
    expect(matchesCast(maya, "river captain", { kind: "all" }, "unlinked", detail)).toBe(false);
    expect(matchesCast(maya, "river captain", { kind: "role", role: "foil" }, "all", detail)).toBe(
      false,
    );
    expect(matchesCast(maya, "river secret", { kind: "all" }, "all", detail)).toBe(false);
  });
  it("treats blank roles and missing scene context as unset", () => {
    expect(matchesCast({ ...maya, role: " " }, "", { kind: "unset" }, "unlinked")).toBe(true);
    expect(matchesCast(maya, "", { kind: "unset" }, "all")).toBe(false);
  });
});
