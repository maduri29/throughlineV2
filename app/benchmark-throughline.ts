import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { buildEnvelope, envelopeToJson, parseEnvelope } from "./src/data/envelope";
import { assembleExport } from "./src/data/fountain";
import { autoScheduleDays } from "./src/data/scopes";
import type { GraphEdge, GraphNode } from "./src/types";
import type { Membership } from "./src/data/boneyard/types";
import { activeCollectionMembers } from "./src/views/boneyard/useBoneyardSearch";

// Run: bun --cwd app benchmark-throughline.ts [baseline ref, defaults to origin/main]
const ref = process.argv[2] ?? "origin/main";
const temporary = await mkdtemp(join(import.meta.dir, "src", ".throughline-bench-"));
try {
  async function baseline<T>(file: string): Promise<T> {
    const result = Bun.spawnSync(["git", "show", `${ref}:app/src/data/${file}.ts`], {
      cwd: import.meta.dir,
    });
    assert.equal(result.exitCode, 0, result.stderr.toString());
    const path = join(temporary, `${file}.ts`);
    await writeFile(path, result.stdout);
    return (await import(pathToFileURL(path).href)) as T;
  }

  const { autoScheduleDays: baselineSchedule } = await baseline<{
    autoScheduleDays: typeof autoScheduleDays;
  }>("scopes");
  const { assembleExport: baselineExport } = await baseline<{
    assembleExport: typeof assembleExport;
  }>("fountain");

  const { parseEnvelope: baselineImport } = await baseline<{
    parseEnvelope: typeof parseEnvelope;
  }>("envelope");

  function time(before: () => unknown, after: () => unknown, n: number) {
    const a: number[] = [];
    const b: number[] = [];
    const measure = (samples: number[], run: () => unknown) => {
      const start = performance.now();
      run();
      samples.push(performance.now() - start);
    };
    for (let i = 0; i < n; i++) {
      if (i % 2 === 0) {
        measure(a, before);
        measure(b, after);
      } else {
        measure(b, after);
        measure(a, before);
      }
    }
    const oldMs = a.sort((x, y) => x - y)[Math.floor(n / 2)]!;
    const newMs = b.sort((x, y) => x - y)[Math.floor(n / 2)]!;
    return `${oldMs.toFixed(3)} ms → ${newMs.toFixed(3)} ms (${(oldMs / newMs).toFixed(1)}×, median of ${n})`;
  }

  function fixtures(count: number, groups: number) {
    const project: GraphNode = {
      id: "project",
      type: "project",
      title: "Sample script",
      order: [],
    };
    const location: GraphNode = { id: "loc", type: "location", title: "Station" };
    const nodes: Record<string, GraphNode> = { project, loc: location };
    const edges: Record<string, GraphEdge> = {};
    const episodes: GraphNode[] = [];
    for (let i = 0; i < groups; i++) {
      const ep: GraphNode = {
        id: `ep-${i}`,
        type: "episode",
        title: `Sequence ${i}`,
        order: [],
        parentId: "project",
      };
      episodes.push(ep);
      nodes[ep.id] = ep;
      project.order!.push(ep.id);
    }
    for (let i = 0; i < count; i++) {
      const ep = episodes[Math.floor((i * groups) / count)]!;
      const id = `s-${i}`;
      nodes[id] = {
        id,
        type: "scene",
        title: id,
        parentId: ep.id,
        fountain: "A train arrives.\n\nMIRA\nWe are here.",
      };
      ep.order!.push(id);
      const orderId = `order-${i}`;
      edges[orderId] = { id: orderId, type: "contains", from: ep.id, to: id };
      if (i % 3 !== 0) {
        const locationId = `loc-${i}`;
        edges[locationId] = { id: locationId, type: "takes_place_at", from: id, to: "loc" };
      }
    }
    return { project, nodes, edges };
  }

  for (const [count, groups, samples] of [
    [120, 4, 21],
    [10000, 1, 7],
    [60000, 1, 5],
  ] as const) {
    const { nodes } = fixtures(count, groups);
    const list = Object.values(nodes);
    const before = () => baselineSchedule(list);
    const after = () => autoScheduleDays(list);
    assert.deepEqual(before(), after(), "scheduler must match baseline on valid order arrays");
    console.log(
      `Scheduler helper, ${count} scenes / ${groups} sequences: ${time(before, after, samples)}`,
    );
  }

  for (const [count, groups, samples] of [
    [120, 4, 21],
    [5000, 20, 5],
  ] as const) {
    const { project, nodes, edges } = fixtures(count, groups);
    const before = () => baselineExport(project, nodes, edges);
    const after = () => assembleExport(project, nodes, edges);
    assert.equal(before(), after(), "Fountain exports must be byte-for-byte identical");
    console.log(
      `Fountain export, ${count} scenes / ${Object.keys(edges).length} edges: ${time(before, after, samples)}`,
    );
  }
  for (const [count, groups, samples] of [
    [120, 4, 21],
    [5000, 20, 7],
  ] as const) {
    const { project, nodes, edges } = fixtures(count, groups);
    const text = envelopeToJson(buildEnvelope(project, nodes, edges));
    const before = () => baselineImport(text);
    const after = () => parseEnvelope(text);
    const old = before();
    const next = after();
    assert(old.ok && next.ok, "both parsers must accept this valid backup");
    assert.deepEqual(old, next, "valid imports must be identical");
    console.log(
      `Backup parser, ${count} scenes / ${Object.keys(edges).length} edges: ${time(before, after, samples)}`,
    );
  }

  for (const [ideaCount, membershipCount, samples] of [
    [120, 240, 21],
    [5000, 20000, 7],
  ] as const) {
    const ideas = Array.from({ length: ideaCount }, (_, i) => {
      return { id: `idea-${i}` };
    });
    const collectionId = "selected";
    const memberships: Membership[] = Array.from({ length: membershipCount }, (_, i) => ({
      id: `membership-${i}`,
      ideaId: ideas[i % ideaCount]!.id,
      collectionId: i % 3 ? "other" : collectionId,
      deleted: i % 7 === 0,
    }));
    const before = () =>
      ideas.filter((idea) =>
        memberships.some(
          (m) => !m.deleted && m.ideaId === idea.id && m.collectionId === collectionId,
        ),
      );
    const filterWith = (members: ReadonlySet<string>) =>
      ideas.filter((idea) => members.has(idea.id));
    const warmMembers = activeCollectionMembers(memberships, collectionId);
    const cold = () => filterWith(activeCollectionMembers(memberships, collectionId));
    const warm = () => filterWith(warmMembers);
    assert.deepEqual(before(), cold(), "Boneyard collection results must match in order");
    console.log(
      `Boneyard collection, ${ideaCount} ideas / ${membershipCount} memberships (cold): ${time(before, cold, samples)}`,
    );
    console.log(
      `Boneyard collection, ${ideaCount} ideas / ${membershipCount} memberships (cached): ${time(before, warm, samples)}`,
    );
  }
} finally {
  await rm(temporary, { recursive: true, force: true });
}
