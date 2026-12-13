import { inviteCode, jsonError, loginConfigured, noStore } from "../../../../lib/auth-server";
import { ACCOUNT_LIMIT } from "../../../../lib/account-policy";
import { getAccountRegistry } from "../../../../lib/account-registry";

export async function GET() {
  const registry = getAccountRegistry();
  const configured = loginConfigured();
  try {
    const remaining = registry ? Math.max(0, ACCOUNT_LIMIT - (await registry.count())) : 0;
    return noStore({
      configured,
      registrationEnabled: Boolean(configured && inviteCode() && registry),
      remaining,
    });
  } catch {
    return jsonError("Could not check account setup.", 503);
  }
}

export async function POST(request: Request) {
  if (!loginConfigured()) return jsonError("Login setup is incomplete.", 503);
  try {
    const body: unknown = await request.json();
    const login = body && typeof body === "object" && "login" in body ? body.login : null;
    if (typeof login !== "string" || login.length > 254)
      return jsonError("Enter your username or email.", 400);
    const account = await getAccountRegistry()?.find(login);
    if (!account)
      return jsonError("Check your sign-in details or contact the workspace owner.", 403);
    return noStore({ email: account.email });
  } catch {
    return jsonError("Could not look up your account. Please try again.", 503);
  }
}
