import type { CharacterDetail } from "../../data/characters";
import type { GraphNode } from "../../types";

export type RoleFilter = { kind: "all" | "unset" } | { kind: "role"; role: string };
export type AppearanceFilter = "all" | "linked" | "unlinked";

export const characterRole = (node: GraphNode) => node.role?.trim().toLowerCase() ?? "";

export function matchesCast(
  node: GraphNode,
  query: string,
  role: RoleFilter,
  appearances: AppearanceFilter,
  context?: CharacterDetail,
) {
  const hasScenes = Boolean(context?.sceneIds.length);
  if ((appearances === "linked" && !hasScenes) || (appearances === "unlinked" && hasScenes))
    return false;
  const r = characterRole(node);
  if (role.kind === "unset" ? r : role.kind === "role" && r !== role.role) return false;
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const text =
    `${node.title} ${node.role ?? ""} ${node.age ?? ""} ${node.synopsis ?? ""} ${node.traits ?? ""} ${node.motivation ?? ""} ${node.conflict ?? ""} ${node.backstory ?? ""} ${node.appearance ?? ""} ${node.relationships ?? ""}`.toLowerCase();
  return terms.every((term) => text.includes(term));
}
