import { TODS, type GraphNode, type Tod } from "../../types";

type IntExt = "INT." | "EXT." | "EST." | "INT./EXT.";
type ParsedSceneHeading = { title: string; intExt?: IntExt; tod?: Tod | null; location?: string };
const PREFIX_RE = /^(I\/E\.?|INT\.?\/EXT\.?|INT\.?|EXT\.?|EST\.?)\s+(.*)$/i;
const PREFIX_ANY_RE = /^(I\/E\.?|INT\.?\/EXT\.?|INT\.?|EXT\.?|EST\.?)\s*(.*)$/i;

function splitTod(text: string): { location: string; tod?: Tod } {
  const i = text.lastIndexOf(" - ");
  const cand =
    i >= 0
      ? text
          .slice(i + 3)
          .trim()
          .toUpperCase()
      : "";
  const tod = cand ? TODS.find((t) => t.toUpperCase() === cand) : undefined;
  return tod ? { location: text.slice(0, i).trim(), tod } : { location: text };
}

export function parseSceneHeading(raw: string, currentScene?: GraphNode): ParsedSceneHeading {
  const trimmed = raw.trim();
  if (!trimmed) return { title: currentScene?.title ?? "Untitled Scene" };
  const m = PREFIX_RE.exec(trimmed);
  const { location, tod } = splitTod(m ? (m[2] ?? "").trim() : trimmed);
  const fallbackTod = currentScene?.storyTime?.tod ?? null;
  if (m) {
    const p = (m[1] ?? "INT").toUpperCase().replace(/\.$/, "");
    const intExt: IntExt =
      p === "EXT" ? "EXT." : p === "EST" ? "EST." : p.includes("/") ? "INT./EXT." : "INT.";
    return {
      title: location || currentScene?.title || "Scene",
      intExt,
      tod: tod ?? fallbackTod,
      location,
    };
  }
  return {
    title: tod ? location || trimmed : trimmed,
    intExt: tod ? (currentScene?.intExt ?? "INT.") : currentScene?.intExt,
    tod: tod ?? fallbackTod,
    location: tod ? location : trimmed,
  };
}

export function applyPrefixToSlug(prev: string, prefix: "INT." | "EXT." | "INT./EXT."): string {
  const trimmed = prev.trim();
  if (!trimmed) return `${prefix} UNTITLED - DAY`;
  const m = PREFIX_ANY_RE.exec(trimmed);
  const rest = m ? (m[2] ?? "").trim() : trimmed;
  return rest ? `${prefix} ${rest}` : `${prefix} UNTITLED - DAY`;
}

export function applyTodToSlug(prev: string, tod: string): string {
  const trimmed = prev.trim();
  const upper = tod.toUpperCase();
  if (!trimmed) return `INT. UNTITLED - ${upper}`;
  const i = trimmed.lastIndexOf(" - ");
  return `${i >= 0 ? trimmed.slice(0, i).trim() : trimmed} - ${upper}`;
}

export function getInitialSlugDraft(slug: string, scene?: GraphNode): string {
  if (slug && slug !== "INT. UNTITLED") return slug;
  const title = scene?.title;
  const lower = title?.toLowerCase() ?? "";
  if (title && !lower.startsWith("new scene") && lower !== "untitled scene") {
    const base = `${scene.intExt ?? "INT."} ${title.toUpperCase()}`;
    return scene.storyTime?.tod ? `${base} - ${scene.storyTime.tod.toUpperCase()}` : base;
  }
  return "INT. UNTITLED - DAY";
}
