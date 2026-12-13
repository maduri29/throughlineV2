import { inviteCode, jsonError, noStore, requireIdentity } from "../../../../lib/auth-server";
import { ACCOUNT_LIMIT, parseAccounts } from "../../../../lib/account-policy";
import { getAccountRegistry } from "../../../../lib/account-registry";

export async function GET(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  const owner = parseAccounts(process.env.THROUGHLINE_ACCOUNTS)[0];
  if (!owner || owner.uid !== identity.uid || owner.email !== identity.email)
    return noStore({ owner: false });
  try {
    const registry = getAccountRegistry();
    if (!registry) return jsonError("Account storage is unavailable.", 503);
    const used = await registry.count();
    return noStore({
      owner: true,
      code: inviteCode(),
      used,
      limit: ACCOUNT_LIMIT,
      remaining: Math.max(0, ACCOUNT_LIMIT - used),
    });
  } catch {
    return jsonError("Could not load invitations. Try again.", 503);
  }
}
