import { dbDelete, dbGet, dbGetAllKeys, dbPut } from "./idb";
import type { Attachment } from "../types";

export const MAX_FILE_BYTES = 25 * 1024 * 1024;

type FileRecord = { id: string; blob: Blob };

export const putFile = (id: string, blob: Blob): Promise<void> =>
  dbPut("files", [{ id, blob } satisfies FileRecord]);

const getFile = async (id: string): Promise<Blob | null> =>
  (await dbGet<FileRecord>("files", id))?.blob ?? null;

export const deleteFile = (id: string): Promise<void> => dbDelete("files", [id]);

export async function checkAttachmentsPresence(
  attachmentIds: string[],
): Promise<Record<string, boolean>> {
  if (attachmentIds.length === 0) return {};
  try {
    const existing = new Set(await dbGetAllKeys("files"));
    return Object.fromEntries(attachmentIds.map((id) => [id, existing.has(id)]));
  } catch {
    return Object.fromEntries(attachmentIds.map((id) => [id, false]));
  }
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
