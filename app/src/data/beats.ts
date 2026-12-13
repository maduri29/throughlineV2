// Beat sheet text serialization & name-based merge (preserves scene links).
import type { Beat } from "../types";

export type { Beat };

const LINE = /^\s*-\s*\[( |x|X)\]\s*(.*)$/;

export function parseBeats(text: string): Array<Omit<Beat, "id">> {
  const out: Array<Omit<Beat, "id">> = [];
  for (const raw of text.split(/\r?\n/)) {
    const m = LINE.exec(raw);
    if (m) {
      out.push({ name: (m[2] ?? "").trim(), done: (m[1] ?? " ").toLowerCase() === "x" });
      continue;
    }
    const last = out.at(-1);
    const trimmed = raw.trim();
    if (!last || (!trimmed && !last.note)) continue;
    last.note = last.note ? `${last.note}\n${trimmed}` : trimmed;
  }
  for (const b of out) if (b.note !== undefined) b.note = b.note.replace(/\s+$/, "");
  return out;
}

export function serializeBeats(beats: Beat[]): string {
  return beats
    .map((b) => {
      const head = `- [${b.done ? "x" : " "}] ${b.name}`;
      if (!b.note) return head;
      return `${head}\n${b.note
        .split("\n")
        .map((l) => `    ${l}`)
        .join("\n")}`;
    })
    .join("\n");
}

export function mergeBeats(
  existing: Beat[],
  parsed: Array<Omit<Beat, "id">>,
  newId: () => string,
): Beat[] {
  const unclaimed = [...existing];
  return parsed.map((p) => {
    const idx = unclaimed.findIndex((b) => b.name === p.name);
    const prior = idx === -1 ? undefined : unclaimed.splice(idx, 1)[0];
    return {
      id: prior?.id ?? newId(),
      name: p.name,
      done: p.done,
      ...(p.note ? { note: p.note } : {}),
      ...(prior?.sceneId ? { sceneId: prior.sceneId } : {}),
    };
  });
}

export function beatProgress(beats: Beat[]): { done: number; total: number } {
  return { done: beats.filter((b) => b.done).length, total: beats.length };
}
