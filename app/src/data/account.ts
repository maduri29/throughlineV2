let localStudio = false;

export function openLocalStudio() {
  if (process.env.NODE_ENV !== "development" || accountId)
    throw new Error("Local studio unavailable.");
  localStudio = true;
}

export function isLocalStudio() {
  return localStudio;
}

let accountId: string | null = null;

/** Set once, before importing the editor. Account changes require a full reload. */
export function setWorkspaceAccount(uid: string): void {
  if (localStudio || (accountId && accountId !== uid))
    throw new Error("Reload before switching accounts.");
  accountId = uid;
}

export function getWorkspaceAccount(): string | null {
  return accountId;
}

export function accountStorageKey(key: string): string {
  if (localStudio) return `${key}.studio`;
  return accountId ? `${key}.user.${accountId}` : key;
}

export function workspaceDatabaseName(): string {
  if (localStudio) return "throughline.v1.studio";
  return accountId ? `throughline.v1.user.${accountId}` : "throughline.v1";
}
