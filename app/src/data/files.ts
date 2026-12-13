import { Effect } from "effect";
import { dbDelete, dbGet, dbPut } from "./idb";
import type { Attachment } from "../types";

export const MAX_FILE_BYTES = 25 * 1024 * 1024;

type FileRecord = { id: string; blob: Blob };

export const putFile = (id: string, blob: Blob): Promise<void> =>
  dbPut("files", [{ id, blob } satisfies FileRecord]);

const getFile = async (id: string): Promise<Blob | null> =>
  (await dbGet<FileRecord>("files", id))?.blob ?? null;

export const deleteFile = (id: string): Promise<void> => dbDelete("files", [id]);

export function checkAttachmentsPresenceEffect(
  attachmentIds: string[],
): Effect.Effect<Record<string, boolean>> {
  if (attachmentIds.length === 0) return Effect.succeed({});
  return Effect.all(
    attachmentIds.map((id) =>
      Effect.tryPromise(async () => [id, (await getFile(id)) !== null] as const).pipe(
        Effect.catchAll(() => Effect.succeed([id, false] as const)),
      ),
    ),
    { concurrency: 16 },
  ).pipe(Effect.map((entries) => Object.fromEntries(entries)));
}

export async function openAttachment(a: Attachment): Promise<boolean> {
  const blob = await getFile(a.id);
  if (!blob) return false;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = a.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

export function describeSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
