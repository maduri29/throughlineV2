import { getApps, initializeApp } from "firebase/app";
import { browserLocalPersistence, getAuth, setPersistence, signOut } from "firebase/auth";
import { getWorkspaceAccount } from "../data/account";

export const firebaseAuth = () =>
  getAuth(
    getApps().find((entry) => entry.name === "throughline") ??
      initializeApp(
        {
          apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
          authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
          projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
          appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
        },
        "throughline",
      ),
  );

export async function prepareAuth() {
  const auth = firebaseAuth();
  await setPersistence(auth, browserLocalPersistence);
  return auth;
}

export async function authenticatedFetch(url: string, init?: RequestInit): Promise<Response> {
  const auth = firebaseAuth();
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user || user.uid !== getWorkspaceAccount()) throw new Error("Sign in again before syncing.");
  const headers = new Headers(init?.headers);
  headers.set("Authorization", `Bearer ${await user.getIdToken()}`);
  const response = await fetch(url, { ...init, headers, cache: "no-store" });
  // Hide private content before returning to login, including other open tabs.
  if (response.status === 401 || response.status === 403) await signOut(auth);
  return response;
}
