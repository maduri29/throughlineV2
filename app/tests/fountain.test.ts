import { describe, expect, test } from "bun:test";
import {
  assembleExport,
  classifySceneLines,
  parseFountain,
  renderPreview,
  scriptSequence,
  skeletonBody,
  slugFor,
  splitSceneChunks,
  kebab,
} from "../src/data/fountain";
import type { GraphEdge, GraphNode } from "../src/types";

function N(id: string, type: GraphNode["type"], extra: Partial<GraphNode> = {}): GraphNode {
  return { id, type, title: id, ...extra };
}
function E(id: string, type: GraphEdge["type"], from: string, to: string): GraphEdge {
  return { id, type, from, to };
}

describe("slug", () => {
  test("full form with location + tod", () => {
    const s = N("s", "scene", {
      intExt: "EXT.",
      storyTime: { storyDay: 3, tod: "Night", eraLabel: null },
    });
    expect(slugFor(s, "Boathouse")).toBe("EXT. BOATHOUSE - NIGHT");
  });

  test("degrades: no location → UNTITLED, no tod → bare slug", () => {
    const s = N("s", "scene", { storyTime: { storyDay: null, tod: null, eraLabel: null } });
    expect(slugFor(s, null)).toBe("INT. UNTITLED");
  });
});

describe("parser (subset spec fixtures)", () => {
  test("F1 plain scene + dialogue", () => {
    const { els } = parseFountain("EXT. BRICK'S PATIO - DAY\n\nSTEEL\nBeer's ready!");
    expect(els.map((e) => e.type)).toEqual(["scene_heading", "character", "dialogue"]);
    expect(els[1]?.text).toBe("STEEL");
    expect(els[2]?.text).toBe("Beer's ready!");
  });

  test("F2 forced heading + forced action stay distinct", () => {
    const { els } = parseFountain(".SNIPER SCOPE POV\n\n!SCANNING THE AISLES...");
    expect(els[0]).toMatchObject({ type: "scene_heading", text: "SNIPER SCOPE POV", forced: true });
    expect(els[1]).toMatchObject({ type: "action", text: "SCANNING THE AISLES...", forced: true });
  });

  test("F3 forced cues preserve mixed case and admit numeric names", () => {
    for (const cue of ["McClane", "23"]) {
      const { els } = parseFountain("@" + cue + "\nNot an action paragraph.");
      expect(els[0]).toMatchObject({ type: "character", text: cue, forced: true });
      expect(els[1]).toMatchObject({ type: "dialogue", text: "Not an action paragraph." });
    }
  });

  test("F4 parenthetical between cue and dialogue", () => {
    const { els } = parseFountain("STEEL\n(beer raised)\nTo retirement.");
    expect(els.map((e) => e.type)).toEqual(["character", "parenthetical", "dialogue"]);
  });

  test("F5 auto transition needs blank neighbors; forced > always wins", () => {
    const { els } = parseFountain("They speed off.\n\nCUT TO:\n\n>Burn to White.");
    const trans = els.filter((e) => e.type === "transition");
    expect(trans.map((t) => t.text)).toEqual(["CUT TO:", "Burn to White."]);
    expect(trans[0]?.forced).toBe(false);
    expect(trans[1]?.forced).toBe(true);
  });

  test("F6 dual dialogue: caret on second cue", () => {
    const { els } = parseFountain("BRICK\nScrew retirement.\n\nSTEEL ^\nScrew retirement.");
    const cues = els.filter((e) => e.type === "character");
    expect(cues).toHaveLength(2);
    expect(cues[0]?.dual).toBeUndefined();
    expect(cues[1]?.dual).toBe(true);
    expect(cues[1]?.text).toBe("STEEL");
  });

  test("F7 title page keeps tab-continued fields separate from the first scene", () => {
    const { titlePage, els } = parseFountain(
      "Title:\n\tHarbor Light\nCredit: Written by\nAuthor: A Writer\n" +
        "Draft date: 1/27/2012\nContact:\n\tStudio Desk\n\tProduction office\n\nEXT. POOL - NIGHT",
    );
    expect(titlePage).toEqual({
      Title: ["Harbor Light"],
      Credit: ["Written by"],
      Author: ["A Writer"],
      "Draft date": ["1/27/2012"],
      Contact: ["Studio Desk", "Production office"],
    });
    expect(els).toEqual([{ type: "scene_heading", text: "EXT. POOL - NIGHT" }]);
  });

  test("F8 ALL-CAPS action with lowercase words is action, not a cue", () => {
    const { els } = parseFountain("THE DEALER eyes the new player warily.");
    expect(els[0]?.type).toBe("action");
  });

  test("F9 notes extracted; boneyard excluded; sections/synopses present but hidden in preview", () => {
    const src = [
      "# ACT ONE",
      "",
      "= Set up the retirees.",
      "",
      "The take[[count it twice]] sits on the table.",
      "",
      "/*",
      "INT. GARAGE - DAY",
      "",
      "Cut scene.",
      "*/",
    ].join("\n");
    const { els } = parseFountain(src);
    expect(els.some((e) => e.type === "boneyard" || e.text.includes("GARAGE"))).toBe(false);
    const action = els.find((e) => e.type === "action");
    expect(action?.notes).toEqual(["count it twice"]);
    expect(action?.text).toContain("The take");
    const html = renderPreview(els);
    expect(html).not.toContain("ACT ONE");
    expect(html).toContain("tln-f-note");
    expect(html).not.toContain("GARAGE");
  });

  test("standalone single-line boneyard preserves following scenes and stays out of preview", () => {
    const src =
      "INT. STATION - NIGHT\n\nA light flickers.\n\n/* private note */\n\nEXT. STREET - DAY\n\nA bus pulls away.";
    const { els } = parseFountain(src);
    expect(
      els.filter((element) => element.type === "scene_heading").map((element) => element.text),
    ).toEqual(["INT. STATION - NIGHT", "EXT. STREET - DAY"]);
    const html = renderPreview(els);
    expect(html).toContain("A bus pulls away.");
    expect(html).not.toContain("private note");
    const highlighted = classifySceneLines(src);
    expect(highlighted.filter((line) => line.kind === "boneyard")).toHaveLength(1);
    expect(highlighted.at(-1)?.kind).toBe("action");
  });

  test("preview hides sections and synopses from body", () => {
    const { els } = parseFountain("# ACT ONE\n\n= Set up the retirees.\n\nHe left.");
    const html = renderPreview(els);
    expect(html).not.toContain("ACT ONE");
    expect(html).not.toContain("Set up the retirees.");
    expect(html).toContain("He left.");
  });
});

describe("script order + export", () => {
  const project = N("p", "project", { title: "High Water", order: ["ep1"] });
  const ep1 = N("ep1", "episode", { title: "E1 · RISE", parentId: "p", order: ["sc1", "sc2"] });
  const sc1 = N("sc1", "scene", { title: "Cold open", parentId: "ep1" });
  const sc2 = N("sc2", "scene", { title: "The call", parentId: "ep1" });
  const fb = N("fb", "scene", {
    title: "Solo run",
    storyTime: { storyDay: -9, tod: "Dawn", eraLabel: null },
  });
  const nodes: Record<string, GraphNode> = { p: project, ep1, sc1, sc2, fb };
  const edges: Record<string, GraphEdge> = {
    c1: E("c1", "contains", "p", "ep1"),
    f1: E("f1", "flashback_of", "fb", "sc2"),
  };

  test("parentless flashback auto-inserts before its target", () => {
    const seq = scriptSequence(project, nodes, edges);
    expect(seq.map((x) => x.scene.id)).toEqual(["sc1", "fb", "sc2"]);
  });

  test("export emits title page, episode section, slugs, and skeleton bodies", () => {
    const doc = assembleExport(project, nodes, edges);
    expect(doc).toStartWith("Title:");
    expect(doc).toContain("\tHigh Water");
    expect(doc).toContain("# E1 · RISE");
    expect(doc).toContain("INT. UNTITLED"); // sc1 has no location/time
    expect(doc).toContain("[ACTION — what happens in this scene?]");
  });

  test("skeleton body carries hints but never the slug line", () => {
    const body = skeletonBody(sc1);
    expect(body).toContain("[ACTION — what happens in this scene?]");
    expect(body).not.toContain("INT.");
  });
});

describe("splitSceneChunks (import)", () => {
  test("splits at headings, parses prefix/location/tod, strips heading from body", () => {
    const src = [
      "INT. BOATHOUSE - NIGHT",
      "",
      "MAYA",
      "Hold it steady.",
      "",
      "EXT. SHALLOWS - DAWN",
      "",
      "The flare dies over flat water.",
    ].join("\n");
    const chunks = splitSceneChunks(src);
    expect(chunks.length).toBe(2);
    expect(chunks[0]?.intExt).toBe("INT.");
    expect(chunks[0]?.location).toBe("BOATHOUSE");
    expect(chunks[0]?.tod).toBe("Night");
    expect(chunks[0]?.body).toContain("MAYA");
    expect(chunks[0]?.body).not.toContain("INT.");
    expect(chunks[1]?.intExt).toBe("EXT.");
    expect(chunks[1]?.tod).toBe("Dawn");
  });

  test("line-1 heading is legal; caps action lines are not headings; unknown tod keeps location", () => {
    const src = [
      "EST. RANCH - GOLDEN HOUR",
      "",
      "!The door hangs open.",
      "",
      "LATER",
      "",
      "I/E. COUNTY RD",
      "",
      "The truck rolls on.",
    ].join("\n");
    const chunks = splitSceneChunks(src);
    expect(chunks.length).toBe(2);
    expect(chunks[0]?.intExt).toBe("EST.");
    expect(chunks[0]?.location).toBe("RANCH - GOLDEN HOUR");
    expect(chunks[0]?.tod).toBeNull();
    expect(chunks[0]?.body).toContain("!The door hangs open.");
    expect(chunks[0]?.body).not.toContain("EST.");
    expect(chunks[1]?.intExt).toBe("INT./EXT.");
    expect(chunks[1]?.location).toBe("COUNTY RD");
  });

  test("title-page preamble produces no chunk; no headings → no chunks", () => {
    const withTitle = "Title:\n\tHigh Water\n\n\nINT. DECK - DAY\n\nWave.";
    expect(splitSceneChunks(withTitle).length).toBe(1);
    expect(splitSceneChunks("Just some action.\nAnd more.").length).toBe(0);
  });
});

describe("sequence board export order", () => {
  test("loose scenes and sequences are both exported; explicit flashback order wins", () => {
    const project = N("p", "project", { order: ["a", "g"] });
    const nodes = {
      p: project,
      a: N("a", "scene", { parentId: "p" }),
      g: N("g", "episode", { parentId: "p", order: ["b", "f"] }),
      b: N("b", "scene", { parentId: "g" }),
      f: N("f", "scene", { parentId: "g" }),
      orphan: N("orphan", "scene", { parentId: "g" }),
    };
    const edges: Record<string, GraphEdge> = {
      e: { id: "e", type: "flashback_of", from: "f", to: "b" },
    };
    expect(scriptSequence(project, nodes, edges).map((item) => item.scene.id)).toEqual([
      "a",
      "b",
      "f",
      "orphan",
    ]);
    expect(new Set(scriptSequence(project, nodes, edges).map((item) => item.scene.id)).size).toBe(
      4,
    );
  });
});

describe("kebab filename generation", () => {
  test("generates clean hyphenated ASCII filenames", () => {
    expect(kebab("Project Inception 2026")).toBe("project-inception-2026");
    expect(kebab("My Screenplay Title")).toBe("my-screenplay-title");
    expect(kebab("Action / Adventure - Part 1!")).toBe("action-adventure-part-1");
  });

  test("preserves Telugu script characters and vowel marks accurately", () => {
    expect(kebab("మాయాబజార్")).toBe("మాయాబజార్");
    expect(kebab("RRR - రౌద్రం రణం రుధిరం")).toBe("rrr-రౌద్రం-రణం-రుధిరం");
    expect(kebab("బాహుబలి: ది బిగినింగ్")).toBe("బాహుబలి-ది-బిగినింగ్");
  });

  test("falls back to untitled on empty or punctuation-only strings", () => {
    expect(kebab("")).toBe("untitled");
    expect(kebab("   ")).toBe("untitled");
    expect(kebab("---///!@#$%^&*()")).toBe("untitled");
  });
});

describe("private Fountain block boundaries across surfaces", () => {
  const opening = "INT. HARBOR - DAY";
  const phantom = "EXT. PRIVATE NOTE - NIGHT";
  const following = "EXT. PIER - NIGHT";

  test("a whitespace-padded closing line resumes preview, highlighting and import", () => {
    const lines = [
      opening,
      "",
      "Visible action.",
      "",
      "/*",
      "A note",
      "",
      phantom,
      "",
      "This */ marker is not a standalone close.",
      " \t*/ \t",
      "",
      following,
      "",
      "Visible again.",
    ];
    for (const newline of ["\n", "\r\n"]) {
      const source = lines.join(newline);
      const parsed = parseFountain(source);
      expect(parsed.els.filter((el) => el.type === "scene_heading").map((el) => el.text)).toEqual([
        opening,
        following,
      ]);
      expect(renderPreview(parsed.els)).not.toContain(phantom);
      const spans = classifySceneLines(source);
      expect(spans[7]?.kind).toBe("boneyard");
      expect(spans[12]?.kind).toBe("scene_heading");
      expect(source.slice(spans[12]?.from, spans[12]?.to).trim()).toBe(following);
      const chunks = splitSceneChunks(source);
      expect(chunks.map((chunk) => chunk.location)).toEqual(["HARBOR", "PIER"]);
      expect(chunks[0]?.body).toContain(phantom);
      expect(chunks[0]?.body).toContain(" \t*/ \t");
    }
  });

  test("an adjacent action paragraph cannot consume a private comment", () => {
    const text = "Visible action.\n/* private words */\nVisible again.";
    const parsed = parseFountain(text).els;
    expect(parsed.map((el) => el.text)).toEqual(["Visible action.", "Visible again."]);
    expect(classifySceneLines(text).map((span) => span.kind)).toEqual([
      "action",
      "boneyard",
      "action",
    ]);
  });

  test("unterminated comments never create headings but an inline comment still closes", () => {
    const source = [opening, "", "/*", "", phantom, "", "prose */ here", "", following, ""].join(
      "\n",
    );
    expect(splitSceneChunks(source).map((chunk) => chunk.location)).toEqual(["HARBOR"]);
    expect(parseFountain(source).els.map((el) => el.text)).toEqual([opening]);
    expect(classifySceneLines(source).at(-1)?.kind).toBe("boneyard");
    const inline = ["/* private */", "", following, "", "Visible."].join("\n");
    expect(splitSceneChunks(inline).map((chunk) => chunk.location)).toEqual(["PIER"]);
    expect(classifySceneLines(inline)[2]?.kind).toBe("scene_heading");
  });
});

test("retains the exact CRLF bytes of private lines in an imported body", () => {
  const body = ["Visible.", "", "/*", "Private notes.", " \t*/"].join("\r\n");
  const source = ["INT. HARBOR - DAY", "", body, "", "EXT. PIER - NIGHT", "", "Outside."].join(
    "\r\n",
  );
  expect(splitSceneChunks(source)[0]?.body).toBe(body);
});

test("the parser and editor agree on the same mixed Fountain grammar", () => {
  const source = [
    "INT. ROOM - DAY",
    "",
    "WRITER",
    "(quiet)",
    "Keep the scene.",
    "",
    ">CUT TO:",
    "",
    ".DREAM",
    "",
    "!CAPS can be action",
    "It continues.",
    "",
    "===",
  ].join("\n");
  const kinds = [
    "scene_heading",
    "character",
    "parenthetical",
    "dialogue",
    "transition",
    "scene_heading",
    "action",
    "page_break",
  ];
  expect(parseFountain(source).els.map((item) => item.type)).toEqual(kinds);
  expect(
    classifySceneLines(source)
      .filter((span) => span.kind !== "blank")
      .map((span) => span.kind),
  ).toEqual([...kinds.slice(0, -1), "action", "page_break"]);
});
