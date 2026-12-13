import { createHash, timingSafeEqual } from "node:crypto";
import { inviteCode, jsonError, verifyIdentity } from "../../../../lib/auth-server";
import { USERNAME_RE } from "../../../../lib/account-policy";
import { AccountRegistrationError, getAccountRegistry } from "../../../../lib/account-registry";

const sha256 = (value: string) => createHash("sha256").update(value).digest();

export async function POST(request: Request) {
  const secret = inviteCode();
  const registry = getAccountRegistry();
  if (!secret || !registry)
    return jsonError("Account creation is not configured. Contact the workspace owner.", 503);
  try {
    const body: unknown = await request.json();
    const rec = body && typeof body === "object" ? (body as Record<string, unknown>) : null;
    if (typeof rec?.username !== "string" || typeof rec?.inviteCode !== "string")
      return jsonError("Enter a username and invitation code.", 400);
    const username = rec.username.trim().toLowerCase();
    if (!USERNAME_RE.test(username))
      return jsonError(
        "Use 2–32 letters, numbers, dots, underscores or hyphens for your username.",
        400,
      );
    if (!timingSafeEqual(sha256(secret), sha256(rec.inviteCode.trim())))
      return jsonError("The invitation code is incorrect.", 403);
    const identity = await verifyIdentity(request);
    if (identity instanceof Response) return identity;
    await registry.register({ uid: identity.uid, email: identity.email, username });
    return Response.json({ uid: identity.uid, email: identity.email, username }, { status: 201 });
  } catch (error) {
    if (error instanceof AccountRegistrationError) return jsonError(error.message, error.status);
    if (error instanceof SyntaxError) return jsonError("Invalid account request.", 400);
    return jsonError("Could not create your workspace. Please try again.", 503);
  }
}
