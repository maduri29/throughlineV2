let localStudio = false;
let accountId: string | null = null;

export function openLocalStudio(): void {
  if (process.env.NODE_ENV !== "development" || accountId)
    throw new Error("Local studio unavailable.");
  localStudio = true;
}

export const isLocalStudio = (): boolean => localStudio;

/** Set once, before importing the editor. Account changes require a full reload. */
export function setWorkspaceAccount(uid: string): void {
  if (localStudio || (accountId && accountId !== uid))
    throw new Error("Reload before switching accounts.");
  accountId = uid;
}

export const getWorkspaceAccount = (): string | null => accountId;

export function accountStorageKey(key: string): string {
  if (localStudio) return `${key}.studio`;
  return accountId ? `${key}.user.${accountId}` : key;
}

export const workspaceDatabaseName = (): string => accountStorageKey("throughline.v1");
