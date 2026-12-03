import { describe, expect, test } from "bun:test";
import { buildEnvelope, envelopeToJson, parseEnvelope, kebab } from "../src/data/envelope";
import { demoGraph } from "../src/demo";
import type { GraphEdge, GraphNode } from "../src/types";

function maps() {
  const g = demoGraph();
  const nodes: Record<string, GraphNode> = {};
  for (const n of g.nodes) nodes[n.id] = n;
  const edges: Record<string, GraphEdge> = {};
  for (const e of g.edges) edges[e.id] = e;
  const project = g.nodes.find((n) => n.type === "project") as GraphNode;
  return { project, nodes, edges };
}

describe("envelope round-trip", () => {
  test("keeps optional character dossier notes and drops malformed values", () => {
    const { project, nodes, edges } = maps();
    const character = Object.values(nodes).find((node) => node.type === "character")!;
    Object.assign(character, {
      age: "late 30s",
      traits: "Dry wit",
      motivation: "Protect home",
      conflict: "Hides the truth",
      appearance: "Salt-stained coat",
      relationships: "Trusts the captain",
    });
    const json = envelopeToJson(buildEnvelope(project, nodes, edges));
    const back = parseEnvelope(json);
    if (!back.ok) throw new Error(back.error);
    expect(back.envelope.nodes.find((node) => node.id === character.id)).toMatchObject({
      age: "late 30s",
      traits: "Dry wit",
      motivation: "Protect home",
      conflict: "Hides the truth",
      appearance: "Salt-stained coat",
      relationships: "Trusts the captain",
    });
    const malformed = parseEnvelope(
      JSON.stringify({
        ...JSON.parse(json),
        nodes: JSON.parse(json).nodes.map((node: GraphNode) =>
          node.id === character.id ? { ...node, age: 40 } : node,
        ),
      }),
    );
    if (!malformed.ok) throw new Error(malformed.error);
    expect(malformed.envelope.nodes.find((node) => node.id === character.id)?.age).toBeUndefined();
  });
  test("survives export -> JSON -> import with nothing lost", () => {
    const { project, nodes, edges } = maps();
    const out = parseEnvelope(envelopeToJson(buildEnvelope(project, nodes, edges)));
    if (!out.ok) throw new Error(out.error);
    expect(out.envelope.project.id).toBe(project.id);
    expect(out.envelope.nodes).toHaveLength(Object.keys(nodes).length - 1);
    expect(out.envelope.edges).toHaveLength(Object.keys(edges).length);
  });

  test("carries the graph the .fountain export cannot", () => {
    const { project, nodes, edges } = maps();
    const out = parseEnvelope(envelopeToJson(buildEnvelope(project, nodes, edges)));
    if (!out.ok) throw new Error("parse failed");
    const kinds = new Set(out.envelope.nodes.map((n) => n.type));
    expect(kinds.has("character")).toBe(true);
    expect(kinds.has("location")).toBe(true);
    expect(kinds.has("theme")).toBe(true);
    const et = new Set(out.envelope.edges.map((e) => e.type));
    expect(et.has("appears_in")).toBe(true);
    expect(et.has("flashback_of")).toBe(true);
    // story time is structured, not a string
    const dated = out.envelope.nodes.find((n) => n.storyTime?.storyDay != null);
    expect(dated?.storyTime?.tod).toBeTruthy();
  });

  test("rejects junk instead of corrupting the graph", () => {
    expect(parseEnvelope("not json").ok).toBe(false);
    expect(parseEnvelope('{"nodes":[]}').ok).toBe(false);
    const bad = parseEnvelope(
      '{"schemaVersion":1,"project":{"id":"p","type":"scene","title":"x"},"nodes":[],"edges":[]}',
    );
    expect(bad.ok).toBe(false);
    const future = parseEnvelope(
      '{"schemaVersion":99,"project":{"id":"p","type":"project","title":"x"},"nodes":[],"edges":[]}',
    );
    expect(future.ok).toBe(false);
    if (!future.ok) expect(future.error).toContain("99");
  });

  test("drops dangling edges rather than importing connections to nowhere", () => {
    const env =
      '{"schemaVersion":1,"project":{"id":"p","type":"project","title":"P"},"nodes":[{"id":"a","type":"scene","title":"A"}],"edges":[{"id":"e1","type":"precedes","from":"a","to":"ghost"}]}';
    const out = parseEnvelope(env);
    if (!out.ok) throw new Error(out.error);
    expect(out.envelope.edges).toHaveLength(0);
  });
});

/* ---- research material (reference nodes) ---------------------------------- */

test("a reference survives a round trip with its link", () => {
  const project: GraphNode = { id: "p1", type: "project", title: "Neon Harvest" };
  const ref: GraphNode = {
    id: "r1",
    type: "reference",
    title: "Save the Cat",
    parentId: "p1",
    url: "https://example.com/beats",
    synopsis: "- [ ] Opening Image",
  };
  const env = buildEnvelope(project, { p1: project, r1: ref }, {});
  const back = parseEnvelope(envelopeToJson(env));
  expect(back.ok).toBe(true);
  if (!back.ok) return;
  const got = back.envelope.nodes.find((n) => n.id === "r1");
  expect(got?.type).toBe("reference");
  expect(got?.url).toBe("https://example.com/beats");
  expect(got?.parentId).toBe("p1");
});

test("attachment metadata travels but is never trusted blindly", () => {
  const project: GraphNode = { id: "p1", type: "project", title: "Neon Harvest" };
  const ref: GraphNode = {
    id: "r1",
    type: "reference",
    title: "Location photos",
    attachments: [{ id: "f1", name: "pier.jpg", mime: "image/jpeg", size: 40_000 }],
  };
  const env = buildEnvelope(project, { p1: project, r1: ref }, {});
  const back = parseEnvelope(envelopeToJson(env));
  expect(back.ok).toBe(true);
  if (!back.ok) return;
  expect(back.envelope.nodes.find((n) => n.id === "r1")?.attachments?.[0]?.name).toBe("pier.jpg");
});

test("malformed attachment entries are dropped, not imported", () => {
  const raw = JSON.stringify({
    schemaVersion: 1,
    project: { id: "p1", type: "project", title: "P" },
    nodes: [
      {
        id: "r1",
        type: "reference",
        title: "Mixed",
        attachments: [{ name: "no-id.pdf" }, "nonsense", { id: "f2", name: "ok.pdf" }],
      },
    ],
    edges: [],
  });
  const back = parseEnvelope(raw);
  expect(back.ok).toBe(true);
  if (!back.ok) return;
  const atts = back.envelope.nodes[0]?.attachments ?? [];
  expect(atts.length).toBe(1);
  expect(atts[0]?.id).toBe("f2");
  // Absent size/mime become defaults rather than undefined holes downstream.
  expect(atts[0]?.size).toBe(0);
});

test("sequence board details survive a story backup round trip", () => {
  const { project, nodes, edges } = maps();
  const scene = Object.values(nodes).find((n) => n.type === "scene")!;
  scene.turningPoint = "The detective loses the only witness.";
  scene.needsWork = true;
  const parsed = parseEnvelope(envelopeToJson(buildEnvelope(project, nodes, edges)));
  if (!parsed.ok) throw new Error(parsed.error);
  const restored = parsed.envelope.nodes.find((n) => n.id === scene.id)!;
  expect(restored.turningPoint).toBe(scene.turningPoint);
  expect(restored.needsWork).toBe(true);
});

test("backup envelope kebab filename preserves Telugu and international titles", () => {
  expect(kebab("మాయాబజార్")).toBe("మాయాబజార్");
  expect(kebab("Project Inception 2026")).toBe("project-inception-2026");
  expect(kebab("   ")).toBe("untitled");
});

describe("envelope graph integrity", () => {
  const project: GraphNode = { id: "p", type: "project", title: "Story" };
  const scene = (id: string, parentId = project.id): GraphNode => ({
    id,
    type: "scene",
    title: id,
    parentId,
  });
  const edge = (id: string, from: string, to: string): GraphEdge => ({
    id,
    from,
    to,
    type: "precedes",
  });
  const parse = (nodes: GraphNode[], edges: GraphEdge[] = [], root = project) =>
    parseEnvelope(JSON.stringify({ schemaVersion: 1, project: root, nodes, edges }));
  const reject = (result: ReturnType<typeof parseEnvelope>, message: string) => {
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain(message);
  };

  test("rejects duplicate node identities, including collision with the project root", () => {
    for (let i = 0; i < 32; i++) {
      const nodes = Array.from({ length: i + 1 }, (_, j) => scene(`s${j}`));
      reject(parse([...nodes, scene(`s${i}`)]), "duplicate node id");
      reject(parse([...nodes, scene(project.id)]), "duplicate node id");
    }
  });

  test("rejects duplicate edge identities before dropping dangling edges", () => {
    const nodes = [scene("a"), scene("b")];
    reject(parse(nodes, [edge("same", "a", "b"), edge("same", "b", "a")]), "duplicate edge id");
    reject(
      parse(nodes, [edge("same", "a", "b"), edge("same", "b", "missing")]),
      "duplicate edge id",
    );
  });

  test("requires exactly one top-level project", () => {
    reject(parse([{ ...project, id: "second", parentId: project.id }]), "another project");
    reject(parse([{ ...project, id: "second" }]), "another project");
    reject(parse([], [], { ...project, parentId: "external" }), "top-level");
  });

  test("rejects parent cycles but preserves portable legacy graph links", () => {
    for (let length = 1; length <= 32; length++) {
      const nodes = Array.from({ length }, (_, i) => scene(`s${i}`, `s${(i + 1) % length}`));
      reject(parse([scene("leaf", "s0"), ...nodes]), "parent cycle");
    }
    // Missing parents attach to the new project at the import boundary; missing
    // edge endpoints are ignored. An edge cycle isn't a structural parent cycle.
    const nodes = [scene("a", "b"), scene("b", "external"), scene("loose", "")];
    const edges = [edge("a", "a", "b"), edge("b", "b", "a")];
    const result = parse(nodes, [...edges, edge("lost", "a", "external")]);
    if (!result.ok) throw new Error(result.error);
    expect(result.envelope.nodes).toEqual(nodes);
    expect(result.envelope.edges).toEqual(edges);
  });

  test("rejects out-of-range numeric days but preserves historical negative and fractional days", () => {
    const node = {
      ...scene("a"),
      storyTime: { storyDay: 7, tod: null, eraLabel: null },
    };
    for (const day of [Number.MAX_SAFE_INTEGER + 1, -Number.MAX_SAFE_INTEGER - 1, 1e30]) {
      reject(parse([{ ...node, storyTime: { ...node.storyTime, storyDay: day } }]), "storyDay");
    }
    const raw = JSON.stringify({ schemaVersion: 1, project, nodes: [node], edges: [] });
    reject(parseEnvelope(raw.replace('"storyDay":7', '"storyDay":1e309')), "storyDay");

    for (const day of [-100, -2.5, 0, 0.5, 42, null]) {
      const result = parse([{ ...node, storyTime: { ...node.storyTime, storyDay: day } }]);
      if (!result.ok) throw new Error(result.error);
      expect(result.envelope.nodes[0]?.storyTime?.storyDay).toBe(day);
    }
  });

  test("round-trips generated acyclic chains even when parents appear after children", () => {
    for (let length = 1; length <= 32; length++) {
      const nodes = Array.from({ length }, (_, i) => scene(`s${i}`, i ? `s${i - 1}` : project.id));
      nodes.reverse();
      const edges = nodes.slice(1).map((node, i) => edge(node.id, node.id, nodes[i]!.id));
      // Node and edge IDs are from distinct stores and may coincide.
      const sorted = Object.fromEntries(nodes.map((node) => [node.id, node]));
      const connections = Object.fromEntries(edges.map((link) => [link.id, link]));
      const result = parseEnvelope(envelopeToJson(buildEnvelope(project, sorted, connections)));
      if (!result.ok) throw new Error(result.error);
      expect(result.envelope.nodes).toEqual(nodes);
      expect(result.envelope.edges).toEqual(edges);
    }
  });
});
