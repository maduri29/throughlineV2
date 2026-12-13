import { noStore, requireIdentity } from "../../../../lib/auth-server";
import { getAccountRegistry } from "../../../../lib/account-registry";

export async function GET(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  const username = (await getAccountRegistry()?.find(identity.email))?.username;
  return noStore({ uid: identity.uid, email: identity.email, username });
}
