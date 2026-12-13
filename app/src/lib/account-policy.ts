export type Account = { username?: string; email: string; uid: string };
export const ACCOUNT_LIMIT = 5;
export const USERNAME_RE = /^[a-z0-9_.-]{2,32}$/;

/** A small, explicitly provisioned group. Invalid configuration fails closed. */
export function parseAccounts(raw: string | undefined): Account[] {
  if (!raw) return [];
  try {
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list) || list.length < 1 || list.length > ACCOUNT_LIMIT) return [];
    const accounts: Account[] = [];
    const seen = new Set<string>();
    const claim = (k: string) => (seen.has(k) ? false : Boolean(seen.add(k)));
    for (const item of list) {
      if (!item || typeof item.email !== "string" || typeof item.uid !== "string") return [];
      const email = item.email.trim().toLowerCase();
      const username =
        typeof item.username === "string" ? item.username.trim().toLowerCase() : undefined;
      if (
        !/^[A-Za-z0-9_-]{1,128}$/.test(item.uid) ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        !claim(`e:${email}`) ||
        !claim(`u:${item.uid}`) ||
        (username !== undefined && (!USERNAME_RE.test(username) || !claim(`n:${username}`)))
      )
        return [];
      accounts.push({ email, username, uid: item.uid });
    }
    return accounts;
  } catch {
    return [];
  }
}

export const accountSyncKey = (uid: string) => `user:${uid}`;
