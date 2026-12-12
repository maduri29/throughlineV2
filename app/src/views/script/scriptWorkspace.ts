import type { GraphNode } from "../../types";

/** Keep the editor's slug fallback aligned with the full draft reader. */
export function sceneLocation(scene: GraphNode, locations: Map<string, string>): string | null {
  const title = scene.title.trim();
  const lower = title.toLowerCase();
  return (
    locations.get(scene.id) ??
    (title && !lower.startsWith("new scene") && lower !== "untitled scene" ? title : null)
  );
}
