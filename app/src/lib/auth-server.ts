import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { accountSyncKey } from "./account-policy";
import { getAccountRegistry, registryConfigured } from "./account-registry";

type Identity = { uid: string; email: string; syncKey: string };

export const jsonError = (error: string, status: number, extra?: Record<string, unknown>) =>
  Response.json({ ...extra, error }, { status });

export const noStore = (data: unknown) =>
  Response.json(data, { headers: { "Cache-Control": "no-store" } });

export const inviteCode = () => {
  const code = process.env.THROUGHLINE_INVITE_CODE;
  return code && code.length >= 12 ? code : null;
};

export async function readSyncBody(req: Request, extra?: Record<string, unknown>) {
  const text = await req.text();
  if (text.length > 20_000_000)
    return jsonError("Sync payload exceeds 20 MB. Export a local backup.", 413, extra);
  return JSON.parse(text) as unknown;
}

export const loginConfigured = () =>
  Boolean(
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY &&
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID &&
    registryConfigured(),
  );

export async function verifyIdentity(request: Request): Promise<Identity | Response> {
  if (!loginConfigured())
    return jsonError("Login is not configured. Contact the workspace owner.", 503);
  const header = request.headers.get("authorization");
  if (!header?.startsWith("Bearer "))
    return jsonError("Sign in to access your private workspace.", 401);
  try {
    const app =
      getApps().find((entry) => entry.name === "throughline-auth") ??
      initializeApp({ projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID }, "throughline-auth");
    const token = await getAuth(app).verifyIdToken(header.slice(7));
    if (!token.email) return jsonError("An email/password account is required.", 403);
    return { uid: token.uid, email: token.email.toLowerCase(), syncKey: accountSyncKey(token.uid) };
  } catch {
    return jsonError("Your session has expired. Sign in again.", 401);
  }
}

export async function requireIdentity(request: Request): Promise<Identity | Response> {
  const identity = await verifyIdentity(request);
  if (identity instanceof Response) return identity;
  try {
    const registry = getAccountRegistry();
    if (!registry || !(await registry.member(identity.uid, identity.email)))
      return jsonError("This account does not have access to Story Lane.", 403);
    return identity;
  } catch {
    return jsonError("Could not verify workspace access. Please try again.", 503);
  }
}
