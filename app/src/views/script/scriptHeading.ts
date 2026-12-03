import { TODS } from "../../types";
import type { GraphNode, Tod } from "../../types";

const headingPrefix = /^(I\/E\.?|INT\.?\/EXT\.?|INT\.?|EXT\.?|EST\.?)(?:\s+(.*)$|$)/i;

function splitTimeOfDay(heading: string): { location: string; tod: Tod | null } {
  const dashIndex = heading.lastIndexOf(" - ");
  if (dashIndex >= 0) {
    const tail = heading
      .slice(dashIndex + 3)
      .trim()
      .toUpperCase();
    const tod = TODS.find((value) => value.toUpperCase() === tail);
    if (tod) return { location: heading.slice(0, dashIndex).trim(), tod };
  }
  return { location: heading, tod: null };
}

export type ParsedSceneHeading = {
  title: string;
  intExt?: "INT." | "EXT." | "EST." | "INT./EXT.";
  tod?: Tod | null;
  location?: string;
};

/**
 * Parses user input from the scene heading editor into structured screenplay properties.
 * Supports standard Fountain prefixes (INT., EXT., EST., INT./EXT., I/E.),
 * time-of-day indicators (- DAY, - NIGHT, etc.), and freeform scene titles.
 */
export function parseSceneHeading(raw: string, currentScene?: GraphNode): ParsedSceneHeading {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { title: currentScene?.title ?? "Untitled Scene" };
  }

  // 1. Standard Fountain heading prefix
  const prefixMatch = headingPrefix.exec(trimmed);
  if (prefixMatch?.[2] !== undefined) {
    const rawPrefix = (prefixMatch[1] ?? "INT").toUpperCase().replace(/\.$/, "");
    const intExt: "INT." | "EXT." | "EST." | "INT./EXT." =
      rawPrefix === "EXT"
        ? "EXT."
        : rawPrefix === "EST"
          ? "EST."
          : rawPrefix === "I/E" ||
              rawPrefix.startsWith("INT/EXT") ||
              rawPrefix.startsWith("INT./EXT")
            ? "INT./EXT."
            : "INT.";

    const { location, tod } = splitTimeOfDay(prefixMatch[2].trim());
    return {
      title: location || currentScene?.title || "Scene",
      intExt,
      tod: tod ?? currentScene?.storyTime?.tod ?? null,
      location,
    };
  }

  // 2. No prefix, but ends with " - [TOD]"
  const { location, tod } = splitTimeOfDay(trimmed);
  if (tod) {
    return {
      title: location || trimmed,
      intExt: currentScene?.intExt ?? "INT.",
      tod,
      location,
    };
  }

  // 3. Freeform title or location name
  return {
    title: trimmed,
    intExt: currentScene?.intExt,
    tod: currentScene?.storyTime?.tod ?? null,
    location: trimmed,
  };
}

/**
 * Applies a prefix preset (INT., EXT., INT./EXT.) to an existing slug string.
 */
export function applyPrefixToSlug(prev: string, prefix: "INT." | "EXT." | "INT./EXT."): string {
  const trimmed = prev.trim();
  if (!trimmed) {
    return `${prefix} UNTITLED - DAY`;
  }
  const prefixMatch = headingPrefix.exec(trimmed);
  if (prefixMatch) {
    const rest = (prefixMatch[2] ?? "").trim();
    return rest ? `${prefix} ${rest}` : `${prefix} UNTITLED - DAY`;
  }
  return `${prefix} ${trimmed}`;
}

/**
 * Applies a time-of-day preset (DAY, NIGHT, DAWN, DUSK, etc.) to an existing slug string.
 */
export function applyTodToSlug(prev: string, tod: string): string {
  const trimmed = prev.trim();
  if (!trimmed) {
    return `INT. UNTITLED - ${tod.toUpperCase()}`;
  }
  const { location } = splitTimeOfDay(trimmed);
  return `${location} - ${tod.toUpperCase()}`;
}

/**
 * Builds the default draft text when entering slug edit mode.
 */
export function getInitialSlugDraft(slug: string, scene?: GraphNode): string {
  if (slug && slug !== "INT. UNTITLED") {
    return slug;
  }
  if (
    scene?.title &&
    !scene.title.toLowerCase().startsWith("new scene") &&
    scene.title.toLowerCase() !== "untitled scene"
  ) {
    const p = scene.intExt ?? "INT.";
    const t = scene.storyTime?.tod;
    return t
      ? `${p} ${scene.title.toUpperCase()} - ${t.toUpperCase()}`
      : `${p} ${scene.title.toUpperCase()}`;
  }
  return "INT. UNTITLED - DAY";
}
