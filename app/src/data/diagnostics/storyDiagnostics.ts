import type { GraphEdge, GraphNode } from "../../types";

export type DiagnosticSeverity = "error" | "warning" | "info";
type DiagnosticCategory = "flow" | "timeline" | "characters" | "structure";

type DiagnosticIssue = {
  id: string;
  severity: DiagnosticSeverity;
  category: DiagnosticCategory;
  code: string;
  title: string;
  message: string;
  nodeIds: string[];
};

type StoryHealthRating =
  | "Flawless Narrative Architecture"
  | "Strong Story Structure"
  | "Needs Revision"
  | "Structural Issues Found";

type StoryHealthReport = {
  score: number;
  rating: StoryHealthRating;
  issues: DiagnosticIssue[];
  metrics: {
    totalScenes: number;
    connectedScenes: number;
    totalCharacters: number;
    activeCharacters: number;
    totalBeats: number;
    fulfilledBeats: number;
  };
  analyzedAt: string;
};

const MAJOR_ROLES = new Set(["protagonist", "antagonist", "mentor", "deuteragonist"]);
const PENALTY: Record<DiagnosticSeverity, number> = { error: 25, warning: 8, info: 2 };

const RULES = {
  SELF_LOOP: ["error", "flow", "Self-referential Connection"],
  FLOW_CYCLE: ["error", "flow", "Narrative Causal Loop Detected"],
  SCENE_ORPHAN: ["warning", "structure", "Floating Scene (No Connections)"],
  SCENE_EMPTY: ["info", "structure", "Empty Scene Outline"],
  CHARACTER_UNUSED: ["info", "characters", "Character With No Scene Appearances"],
  CHARACTER_CRAFT_GAP: ["info", "characters", "Major Character Needs Motivation / Conflict"],
  LOCATION_UNUSED: ["info", "structure", "Location With No Scenes"],
  THEME_UNUSED: ["info", "structure", "Theme Not Embodied"],
  CHRONOLOGY_INVERSION: ["warning", "timeline", "Chronological Sequence Conflict"],
  SCENE_UNSCHEDULED: ["info", "timeline", "Unscheduled Story Time"],
  BEAT_UNFULFILLED: ["info", "structure", ""],
} as const satisfies Record<string, readonly [DiagnosticSeverity, DiagnosticCategory, string]>;

type RuleCode = keyof typeof RULES;

function addIssue(
  list: DiagnosticIssue[],
  code: RuleCode,
  id: string,
  message: string,
  nodeIds: string[],
  title?: string,
): void {
  const [severity, category, defaultTitle] = RULES[code];
  list.push({ id, severity, category, code, title: title ?? defaultTitle, message, nodeIds });
}

const inc = (map: Map<string, number>, key: string): void => {
  map.set(key, (map.get(key) ?? 0) + 1);
};

function findPrecedesCycles(
  nodes: Record<string, GraphNode>,
  adj: Map<string, string[]>,
): DiagnosticIssue[] {
  const issues: DiagnosticIssue[] = [];
  const visited = new Set<string>();
  const recStack = new Set<string>();
  const reported = new Set<string>();
  const path: string[] = [];

  const dfs = (nodeId: string): void => {
    visited.add(nodeId);
    recStack.add(nodeId);
    path.push(nodeId);
    for (const next of adj.get(nodeId) ?? []) {
      if (!visited.has(next)) {
        dfs(next);
      } else if (recStack.has(next)) {
        const cycle = path.slice(path.indexOf(next));
        const key = [...cycle].sort().join("->");
        if (!reported.has(key)) {
          reported.add(key);
          const titles = cycle.map((id) => nodes[id]?.title ?? id).join(" ➔ ");
          const msg = `Scenes form a closed sequence loop: ${titles} ➔ ${nodes[next]?.title ?? next}`;
          addIssue(issues, "FLOW_CYCLE", `cycle-${key}`, msg, cycle);
        }
      }
    }
    recStack.delete(nodeId);
    path.pop();
  };

  for (const nodeId of adj.keys()) if (!visited.has(nodeId)) dfs(nodeId);
  return issues;
}

export function analyzeStoryHealth(
  nodes: Record<string, GraphNode>,
  edges: Record<string, GraphEdge>,
): StoryHealthReport {
  const flowIssues: DiagnosticIssue[] = [];
  const orphanIssues: DiagnosticIssue[] = [];
  const timelineIssues: DiagnosticIssue[] = [];
  const structureIssues: DiagnosticIssue[] = [];

  const adj = new Map<string, string[]>();
  const precedesEdges: GraphEdge[] = [];
  const flashbacks = new Set<string>();
  const nodeDegree = new Map<string, number>();
  const charApps = new Map<string, number>();
  const locScenes = new Map<string, number>();
  const themeEmbs = new Map<string, number>();

  for (const e of Object.values(edges)) {
    inc(nodeDegree, e.from);
    inc(nodeDegree, e.to);
    if (e.from === e.to) {
      const msg = `"${nodes[e.from]?.title ?? e.from}" connects directly to itself with "${e.type}".`;
      addIssue(flowIssues, "SELF_LOOP", `self-loop-${e.id}`, msg, [e.from]);
    } else if (e.type === "precedes") {
      const list = adj.get(e.from) ?? [];
      if (!adj.has(e.from)) adj.set(e.from, list);
      list.push(e.to);
    }
    if (e.type === "precedes") precedesEdges.push(e);
    else if (e.type === "flashback_of") {
      flashbacks.add(`${e.from}->${e.to}`);
      flashbacks.add(`${e.to}->${e.from}`);
    } else if (e.type === "appears_in") inc(charApps, e.from);
    else if (e.type === "takes_place_at") inc(locScenes, e.to);
    else if (e.type === "embodies") inc(themeEmbs, e.to);
  }

  flowIssues.push(...findPrecedesCycles(nodes, adj));

  let totalScenes = 0;
  let connectedScenes = 0;
  let totalCharacters = 0;
  let activeCharacters = 0;
  let totalBeats = 0;
  let fulfilledBeats = 0;
  let anyDated = false;
  const scenes: GraphNode[] = [];

  for (const n of Object.values(nodes)) {
    if (n.type === "scene") {
      totalScenes++;
      scenes.push(n);
      if (n.storyTime?.storyDay != null) anyDated = true;
      if ((nodeDegree.get(n.id) ?? 0) > 0 || n.parentId) connectedScenes++;
      else {
        const msg = `"${n.title}" has no container and no connections to characters, locations, or sequence.`;
        addIssue(orphanIssues, "SCENE_ORPHAN", `orphan-scene-${n.id}`, msg, [n.id]);
      }
      if (!n.synopsis?.trim() && !n.fountain?.trim()) {
        const msg = `"${n.title}" has no synopsis outline or screenplay text yet.`;
        addIssue(structureIssues, "SCENE_EMPTY", `empty-scene-${n.id}`, msg, [n.id]);
      }
    } else if (n.type === "character") {
      totalCharacters++;
      if ((charApps.get(n.id) ?? 0) > 0) activeCharacters++;
      else {
        const msg = `"${n.title}" has not been linked to appear in any scene yet.`;
        addIssue(orphanIssues, "CHARACTER_UNUSED", `unused-char-${n.id}`, msg, [n.id]);
      }
      if (
        MAJOR_ROLES.has((n.role ?? "").trim().toLowerCase()) &&
        !n.motivation?.trim() &&
        !n.conflict?.trim()
      ) {
        const msg = `"${n.title}" is designated as ${n.role}, but has neither motivation nor core conflict outlined in their dossier.`;
        addIssue(orphanIssues, "CHARACTER_CRAFT_GAP", `char-craft-${n.id}`, msg, [n.id]);
      }
    } else if (n.type === "location" && (locScenes.get(n.id) ?? 0) === 0) {
      const msg = `Location "${n.title}" has no scenes set to take place at it.`;
      addIssue(orphanIssues, "LOCATION_UNUSED", `unused-loc-${n.id}`, msg, [n.id]);
    } else if (n.type === "theme" && (themeEmbs.get(n.id) ?? 0) === 0) {
      const msg = `Theme "${n.title}" is not linked to any embodying scene or character.`;
      addIssue(orphanIssues, "THEME_UNUSED", `unused-theme-${n.id}`, msg, [n.id]);
    } else if (n.type === "reference" && Array.isArray(n.beats)) {
      for (const b of n.beats) {
        totalBeats++;
        if (b.done || (b.sceneId && nodes[b.sceneId])) fulfilledBeats++;
        else {
          const msg = `Beat "${b.name}" in reference sheet "${n.title}" has not been linked to a scene or completed.`;
          addIssue(
            structureIssues,
            "BEAT_UNFULFILLED",
            `unfulfilled-beat-${n.id}-${b.id}`,
            msg,
            [n.id],
            `Unlinked Beat: ${b.name}`,
          );
        }
      }
    }
  }

  for (const e of precedesEdges) {
    const from = nodes[e.from];
    const to = nodes[e.to];
    const fromDay = from?.type === "scene" ? from.storyTime?.storyDay : null;
    const toDay = to?.type === "scene" ? to.storyTime?.storyDay : null;
    if (
      from &&
      to &&
      fromDay != null &&
      toDay != null &&
      fromDay > toDay &&
      !flashbacks.has(`${from.id}->${to.id}`)
    ) {
      const msg = `"${from.title}" (Day ${fromDay}) precedes "${to.title}" (Day ${toDay}), traveling backwards in story time without a flashback edge.`;
      addIssue(timelineIssues, "CHRONOLOGY_INVERSION", `chronology-conflict-${e.id}`, msg, [
        from.id,
        to.id,
      ]);
    }
  }

  if (anyDated) {
    for (const s of scenes) {
      if (s.storyTime?.storyDay == null && s.storyTime?.tod == null) {
        const msg = `"${s.title}" has no story day or time-of-day scheduled.`;
        addIssue(timelineIssues, "SCENE_UNSCHEDULED", `unscheduled-${s.id}`, msg, [s.id]);
      }
    }
  }

  const issues = [...flowIssues, ...orphanIssues, ...timelineIssues, ...structureIssues];
  const score = Math.max(
    0,
    Math.min(100, 100 - issues.reduce((sum, item) => sum + PENALTY[item.severity], 0)),
  );
  const rating: StoryHealthRating =
    score >= 95
      ? "Flawless Narrative Architecture"
      : score >= 80
        ? "Strong Story Structure"
        : score >= 60
          ? "Needs Revision"
          : "Structural Issues Found";

  return {
    score,
    rating,
    issues,
    metrics: {
      totalScenes,
      connectedScenes,
      totalCharacters,
      activeCharacters,
      totalBeats,
      fulfilledBeats,
    },
    analyzedAt: new Date().toISOString(),
  };
}
