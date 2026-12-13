import { uuidv7 } from "./data/uuid";
import type { EdgeType, GraphEdge, GraphNode, NodeType, Tod } from "./types";

export function demoGraph(): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const ids = new Map<string, string>();

  const N = (type: NodeType, title: string, extra?: Partial<GraphNode>): GraphNode => {
    const node: GraphNode = { id: uuidv7(), type, title, ...extra };
    nodes.push(node);
    ids.set(title, node.id);
    return node;
  };
  const E = (type: EdgeType, from: string, to: string, label?: string): void => {
    edges.push({
      id: uuidv7(),
      type,
      from: ids.get(from) ?? from,
      to: ids.get(to) ?? to,
      ...(label ? { label } : {}),
    });
  };

  const project = N("project", "HIGH WATER", {
    synopsis: "Limited series · storm season on the coast",
  });
  const episodes = ["E1 · RISE", "E2 · PRESSURE", "E3 · BREACH"].map((title) => {
    const ep = N("episode", title, { parentId: project.id });
    E("contains", project.id, ep.id);
    return ep;
  });
  project.order = episodes.map((ep) => ep.id);

  const chars: [string, string, string?, string?][] = [
    [
      "Maya",
      "Airboat captain; keeps the county honest.",
      "Protagonist",
      "Ran her father's charters from nine years old until the signature.",
    ],
    ["Eli", "Marina foreman; counts everything twice.", "Supporting"],
    ["Sam", "Shrimp deckhand with a talent for snagging county property."],
    ["Cole", "Permits man with dead LLCs.", "Antagonist"],
  ];
  for (const [t, synopsis, role, backstory] of chars) {
    N("character", t, { synopsis, ...(role ? { role } : {}), ...(backstory ? { backstory } : {}) });
  }
  for (const t of ["Boathouse", "Shallows", "Ranch", "County Rd"]) N("location", t);
  for (const t of ["The Water", "Duty"]) N("theme", t);

  const scenes: [number, number, Tod, string, string][] = [
    [0, 1, "Night", "Storm tips", "Maya drags the airboat onto the lift as the surge hits."],
    [0, 1, "Night", "Headcount", "Eli counts boats twice; one is missing."],
    [0, 2, "Dawn", "Flare", "A flare arcs over the shallows. Nobody radioed it in."],
    [0, 2, "Day", "Manifest", "Maya finds Cole's name on a manifest that shouldn't exist."],
    [0, 4, "Night", "Log book", "Two log books, one storm."],
    [1, 5, "Day", "Detour", "Cole reroutes dredge permits through a dead LLC."],
    [1, 6, "Day", "Catch", "Sam nets a gate hinge stamped with the county seal."],
    [1, 6, "Night", "Radio silence", "Maya calls the yard; someone hangs up mid-ring."],
    [1, 7, "Day", "Deed", "Eli learns the ranch was collateral all along."],
    [1, 8, "Night", "Buoy", "A strobe buoy marks nothing on any chart."],
    [2, 9, "Day", "Hearing", "The county hearing is a staged play with one missing actor."],
    [2, 10, "Night", "Tape", "Maya plays the yard recording to a silent garage."],
    [2, 10, "Dusk", "Offer", "Cole offers Eli the ranch back, signed clean."],
    [2, 11, "Day", "Arrest", "Cole surrenders before the cuff is offered."],
    [2, 12, "Dawn", "Launch", "Maya launches alone into a flat, honest morning."],
    [-1, -9, "Day", "Solo run", "Nine-year-old Maya steers the airboat solo, laughing."],
    [-1, -2, "Dusk", "The signature", "Dad signs something at the kitchen table, not reading it."],
  ];
  for (const [epIdx, storyDay, tod, title, synopsis] of scenes) {
    const ep = epIdx >= 0 ? episodes[epIdx] : undefined;
    const scene = N("scene", title, {
      ...(ep ? { parentId: ep.id } : {}),
      storyTime: { storyDay, tod, eraLabel: null },
      synopsis,
    });
    if (ep) {
      E("contains", ep.id, scene.id);
      ep.order = [...(ep.order ?? []), scene.id];
    }
  }

  for (const chain of [
    ["Storm tips", "Flare", "Manifest", "Log book"],
    ["Detour", "Catch", "Radio silence", "Deed", "Buoy"],
    ["Hearing", "Tape", "Offer", "Arrest", "Launch"],
  ]) {
    for (let i = 0; i < chain.length - 1; i++) E("precedes", chain[i]!, chain[i + 1]!);
  }

  const rels: [EdgeType, string, string, string?][] = [
    ["flashback_of", "Solo run", "Launch"],
    ["flashback_of", "The signature", "Deed"],
    ["sets_up", "Manifest", "Hearing"],
    ["sets_up", "Detour", "Offer"],
    ["parallels", "Flare", "Arrest", "signals in the storm"],
    ["appears_in", "Maya", "Manifest"],
    ["appears_in", "Cole", "Arrest"],
    ["appears_in", "Sam", "Catch"],
    ["appears_in", "Eli", "Radio silence"],
    ["takes_place_at", "Storm tips", "Boathouse"],
    ["takes_place_at", "Catch", "Shallows"],
    ["takes_place_at", "Deed", "Ranch"],
    ["takes_place_at", "Detour", "County Rd"],
    ["embodies", "Maya", "The Water"],
    ["embodies", "Eli", "Duty"],
    ["relates_to", "Maya", "Eli", "siblings"],
    ["relates_to", "Cole", "Eli", "holds the debt"],
    ["related_to", "Boathouse", "The Water"],
  ];
  for (const [type, from, to, label] of rels) E(type, from, to, label);

  return { nodes, edges };
}
