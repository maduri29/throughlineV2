import { describe, expect, test } from "bun:test";
import { Effect } from "effect";

import {
  projectDeletionIds,
  scopedScenesByProjectEffect,
  summarizeStories,
} from "../src/data/library";

import { applyBatch, invertBatch } from "../src/data/ops";
import type { NodeMaps, Op } from "../src/data/ops";
import { autoScheduleDays, scopeToProject } from "../src/data/scopes";
import { TODS } from "../src/types";
import type { GraphEdge, GraphNode } from "../src/types";
import {
  applyPrefixToSlug,
  applyTodToSlug,
  parseSceneHeading,
} from "../src/views/script/scriptHeading";

const SEED = 0x70a1e;
const GENERATED_CASES = 256;

function rng(seed: number) {
  return (bound: number) => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return Math.floor((seed / 0x100000000) * bound);
  };
}

function shuffled<T>(values: readonly T[], choose: (bound: number) => number): T[] {
  const out = [...values];
  for (let i = out.length - 1; i > 0; i--) {
    const j = choose(i + 1);
    [out[i]!, out[j]!] = [out[j]!, out[i]!];
  }
  return out;
}

function node(id: string, type: GraphNode["type"], extra?: Partial<GraphNode>): GraphNode {
  return { id, type, title: id, ...extra };
}

function edge(id: string, type: GraphEdge["type"], from: string, to: string): GraphEdge {
  return { id, type, from, to };
}

function keyed<T extends { id: string }>(values: T[]): Record<string, T> {
  return Object.fromEntries(values.map((value) => [value.id, value]));
}

describe("Throughline historical regressions (generated properties)", () => {
  test("a prefix preset changes only a standalone header token, not a location name", () => {
    const prefixes = ["INT.", "EXT.", "INT./EXT."] as const;
    const names = ["INTERIOR", "ESTATE", "EXTENSION", "intake", "I/EXIT", "ఆవరణ"];
    const suffixes = ["", ...TODS.map((tod) => " - " + tod.toUpperCase())];
    for (const prefix of prefixes) {
      for (const name of names) {
        for (const suffix of suffixes) {
          const location = name + " COURTYARD";
          const bare = location + suffix;
          const expected = prefix + " " + bare;
          expect(applyPrefixToSlug(bare, prefix)).toBe(expected);
          expect(applyPrefixToSlug(expected, prefix)).toBe(expected);
          expect(applyPrefixToSlug("I/E. " + bare, prefix)).toBe(expected);
          expect(parseSceneHeading(expected).location).toBe(location);
        }
      }
    }
  });

  test("time presets preserve every location segment and replace only a real time suffix", () => {
    const locations = ["STATION", "STATION - PLATFORM 2", "ఆవరణ - NORTH", "HOME - GATE - 3"];
    for (const location of locations) {
      const base = "EXT. " + location;
      for (const old of ["", ...TODS]) {
        for (const tod of TODS) {
          const input = old ? base + " - " + old.toUpperCase() : base;
          const changed = applyTodToSlug(input, tod);
          expect(changed).toBe(base + " - " + tod.toUpperCase());
          const parsed = parseSceneHeading(changed);
          expect(parsed.location).toBe(location);
          expect(parsed.tod).toBe(tod);
          expect(parsed.intExt).toBe("EXT.");
        }
      }
    }
  });

  test("project reachability is an induced subgraph and explicit foreign ownership wins", () => {
    const choose = rng(SEED);
    const nodes = [
      node("p", "project"),
      node("ep", "episode", { parentId: "p" }),
      node("s", "scene", { parentId: "ep" }),
      node("q", "project"),
      node("qe", "episode", { parentId: "q" }),
      node("qs", "scene", { parentId: "qe" }),
      node("qc", "character", { parentId: "q" }),
      node("f", "scene"),
      node("c", "character"),
      node("l", "location"),
      node("t", "theme"),
    ];
    const candidates = [
      edge("a", "flashback_of", "f", "s"),
      edge("b", "appears_in", "c", "f"),
      edge("c", "takes_place_at", "s", "l"),
      edge("d", "related_to", "l", "t"),
      edge("e", "embodies", "c", "t"),
      edge("f", "appears_in", "qc", "s"),
      edge("g", "flashback_of", "qs", "s"),
      edge("h", "precedes", "s", "f"),
    ];
    for (let mask = 0; mask < 1 << candidates.length; mask++) {
      const has = (i: number) => (mask & (1 << i)) !== 0;
      const edges = candidates.filter((_, i) => has(i));
      // Independent closed-form oracle for this graph: c/l/t form a path with up to
      // two seeds; a non-flashback scene edge can never claim the legacy scene.
      const f = has(0);
      const cSeed = f && has(1);
      const lSeed = has(2);
      const c = cSeed || (lSeed && has(3) && has(4));
      const l = lSeed || (cSeed && has(4) && has(3));
      const t = (lSeed && has(3)) || (cSeed && has(4));
      const keep = new Set([
        "p",
        "ep",
        "s",
        ...(f ? ["f"] : []),
        ...(c ? ["c"] : []),
        ...(l ? ["l"] : []),
        ...(t ? ["t"] : []),
      ]);
      const scoped = scopeToProject(
        keyed(shuffled(nodes, choose)),
        keyed(shuffled(edges, choose)),
        "p",
      );
      expect(Object.keys(scoped.nodes).sort()).toEqual([...keep].sort());
      expect(Object.keys(scoped.edges).sort()).toEqual(
        edges
          .filter((e) => keep.has(e.from) && keep.has(e.to))
          .map((e) => e.id)
          .sort(),
      );
    }
  });

  test("library suggestions keep BFS scene order without giving the project ownership of shared material", () => {
    const choose = rng(SEED);
    const projects = [node("p", "project"), node("q", "project")];
    const direct = ["s0", "s1"];
    const nested = ["s2", "s3"];
    const legacy = ["f0", "f1", "f2", "f3"];
    const structural = [...direct, ...nested];
    for (let sample = 0; sample < GENERATED_CASES; sample++) {
      const nodes = shuffled(
        [
          ...projects,
          node("ep", "episode", { parentId: "p" }),
          ...direct.map((id) => node(id, "scene", { parentId: "p" })),
          ...nested.map((id) => node(id, "scene", { parentId: "ep" })),
          ...legacy.map((id) => node(id, "scene")),
          node("foreign", "scene", { parentId: "q" }),
          node("shared", "character"),
          node("owned", "character", { parentId: "q" }),
        ],
        choose,
      );
      const choices = shuffled(
        [...legacy.flatMap((id) => structural.map((s) => ({ id, s }))), { id: "foreign", s: "s0" }],
        choose,
      ).slice(0, 4 + choose(9));
      const edges = choices.map(({ id, s }, i) => {
        return choose(2)
          ? edge("f" + i, "flashback_of", id, s)
          : edge("f" + i, "flashback_of", s, id);
      });
      edges.push(
        edge("shared", "appears_in", "shared", "s0"),
        edge("owned", "appears_in", "owned", "s0"),
      );
      const firstLayer = nodes.filter((n) => n.parentId === "p");
      const nestedOrder = nodes.filter((n) => nested.includes(n.id)).map((n) => n.id);
      const neighbors = (scene: string) =>
        choices
          .filter((choice) => choice.s === scene && choice.id !== "foreign")
          .map((choice) => choice.id);
      // Children of the episode share the second layer with legacy neighbors of
      // direct scenes; their interleaving follows first-layer parent order.
      const secondLayer = firstLayer.flatMap((n) =>
        n.id === "ep" ? nestedOrder : neighbors(n.id),
      );
      const expected = [
        ...new Set([
          ...firstLayer.filter((n) => n.type === "scene").map((n) => n.id),
          ...secondLayer,
          ...nestedOrder.flatMap(neighbors),
        ]),
      ];
      const found = Effect.runSync(scopedScenesByProjectEffect(projects, nodes, edges));
      const scoped = scopeToProject(keyed(nodes), keyed(edges), "p");
      expect(found.p?.map((n) => n.id)).toEqual(expected);
      expect(found.q?.map((n) => n.id)).toEqual(["foreign"]);
      expect(
        Object.values(scoped.nodes)
          .filter((n) => n.type === "scene")
          .map((n) => n.id)
          .sort(),
      ).toEqual([...expected].sort());
      expect(summarizeStories(projects, nodes, edges)).toEqual({
        p: { scenes: expected.length, characters: 1 },
        q: { scenes: 1, characters: 1 },
      });
      expect([...projectDeletionIds(nodes, "p")].sort()).toEqual(["ep", "p", ...structural]);
    }
  });

  test("automatic scheduling orders each missing scene exactly once and never changes a dated scene", () => {
    const choose = rng(SEED);
    for (let sample = 0; sample < GENERATED_CASES; sample++) {
      const eps = ["e0", "e1", "e2"];
      const scenes = Array.from({ length: 8 + choose(20) }, (_, i) => {
        const parentId = eps[choose(eps.length + 1)];
        const storyDay = i < 2 || choose(3) > 0 ? null : choose(31) - 15;
        return node("s" + i, "scene", {
          parentId,
          storyTime: { storyDay, tod: null, eraLabel: null },
        });
      });
      const episodes = eps.map((id) => {
        const children = scenes.filter((s) => s.parentId === id).map((s) => s.id);
        const order = shuffled([...children, ...children, "unknown", scenes[0]!.id], choose).slice(
          0,
          Math.floor(children.length * 1.5),
        );
        return node(id, "episode", { order });
      });
      const input = shuffled([...scenes, ...episodes], choose);
      const episodeOrder = input.filter((n) => n.type === "episode");
      const ordered = input.flatMap((scene, index) => {
        if (scene.type !== "scene" || scene.storyTime?.storyDay != null) return [];
        const epRank = episodeOrder.findIndex((ep) => ep.id === scene.parentId);
        const childRank = episodeOrder[epRank]?.order?.indexOf(scene.id) ?? -1;
        return [
          {
            id: scene.id,
            epRank: epRank < 0 ? eps.length : epRank,
            childRank: childRank < 0 ? input.length * 2 : childRank,
            index,
          },
        ];
      });
      ordered.sort((a, b) => a.epRank - b.epRank || a.childRank - b.childRank || a.index - b.index);
      const start = Math.max(1, ...scenes.map((s) => (s.storyTime?.storyDay ?? 0) + 1));
      expect(autoScheduleDays(input)).toEqual(ordered.map(({ id }, i) => ({ id, day: start + i })));
    }
  });

  test("valid mixed operation histories round-trip in reverse order, including incident edges", () => {
    const choose = rng(SEED);
    for (let sample = 0; sample < GENERATED_CASES; sample++) {
      const ids = ["a", "b", "c", "d", "e", "f"];
      const original: NodeMaps = {
        nodes: keyed(ids.slice(0, 3).map((id) => node(id, "character"))),
        edges: keyed([{ ...edge("a:b", "relates_to", "a", "b"), label: "initial" }]),
      };
      const model = structuredClone(original);
      const batch: Op[] = [];
      for (let i = 0; i < 32; i++) {
        const id = ids[choose(ids.length)]!;
        const other = ids[choose(ids.length)]!;
        const prior = model.nodes[id];
        const edgeId = id + ":" + other;
        const priorEdge = model.edges[edgeId];
        if (!prior) {
          const added = node(id, "character");
          batch.push({ t: "addNode", node: added });
          model.nodes[id] = added;
        } else if (choose(4) === 0) {
          const incident = Object.values(model.edges).filter((e) => e.from === id || e.to === id);
          batch.push({ t: "deleteNodes", nodes: [prior], edges: incident });
          delete model.nodes[id];
          for (const e of incident) delete model.edges[e.id];
        } else if (choose(3) === 0 && id !== other && model.nodes[other]) {
          if (priorEdge && choose(2)) {
            batch.push({ t: "deleteEdge", edge: priorEdge });
            delete model.edges[edgeId];
          } else if (priorEdge) {
            const label = edgeId + " edit " + i;
            batch.push({
              t: "patchEdge",
              id: edgeId,
              patch: { label },
              prev: { label: priorEdge.label },
            });
            model.edges[edgeId] = { ...priorEdge, label };
          } else {
            const added = { ...edge(edgeId, "relates_to", id, other), label: "initial" };
            batch.push({ t: "addEdge", edge: added });
            model.edges[edgeId] = added;
          }
        } else {
          const title = id + " edit " + i;
          batch.push({ t: "patchNode", id, patch: { title }, prev: { title: prior.title } });
          model.nodes[id] = { ...prior, title };
        }
      }
      const actual = structuredClone(original);
      applyBatch(actual, batch);
      expect(actual).toEqual(model);
      applyBatch(actual, structuredClone(invertBatch(batch)));
      expect(actual).toEqual(original);
      applyBatch(actual, batch);
      expect(actual).toEqual(model);
    }
  });
});
