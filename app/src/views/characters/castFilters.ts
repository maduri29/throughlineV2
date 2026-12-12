import type { GraphNode } from "../../types";
import type { CharacterDetail } from "../../data/characters";

export type RoleFilter = { kind: "all" | "unset" } | { kind: "role"; role: string };
export type AppearanceFilter = "all" | "linked" | "unlinked";
export function characterRole(node: GraphNode) {
  return node.role?.trim().toLowerCase() ?? "";
}
export function matchesCast(
  node: GraphNode,
  query: string,
  role: RoleFilter,
  appearances: AppearanceFilter,
  context?: CharacterDetail,
) {
  const hasScenes = Boolean(context?.sceneIds.length);
  if (appearances === "linked" && !hasScenes) return false;
  if (appearances === "unlinked" && hasScenes) return false;
  if (role.kind === "unset" && characterRole(node)) return false;
  if (role.kind === "role" && characterRole(node) !== role.role) return false;
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const content = [
    node.title,
    node.role,
    node.age,
    node.synopsis,
    node.traits,
    node.motivation,
    node.conflict,
    node.backstory,
    node.appearance,
    node.relationships,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return terms.every((term) => content.includes(term));
}
