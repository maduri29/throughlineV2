"use client";
import StudioCamera from "../StudioCamera";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  createUserWithEmailAndPassword,
  deleteUser,
  onIdTokenChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from "firebase/auth";
import { ArrowRight, Eye, EyeOff, Feather } from "lucide-react";
import { usePathname } from "next/navigation";
import { getWorkspaceAccount, openLocalStudio, setWorkspaceAccount } from "../../data/account";
import { firebaseAuth, prepareAuth } from "../../lib/auth-client";
import "./auth.css";
import ProfilePage from "./ProfilePage";

const AUTH_ERRORS: Record<string, string> = {
  "auth/too-many-requests": "Too many attempts. Wait a little before trying again.",
  "auth/network-request-failed": "Could not connect. Check your internet connection and try again.",
  "auth/email-already-in-use": "An account with this email already exists. Sign in instead.",
  "auth/weak-password": "Choose a stronger password with at least 8 characters.",
};

async function resolveEmail(login: string): Promise<string> {
  const res = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ login }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? "Unable to sign in.");
  return body.email;
}

function loginError(error: unknown): string {
  const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
  if (code in AUTH_ERRORS) return AUTH_ERRORS[code]!;
  if (code.startsWith("auth/")) return "Check your username or email and password, then try again.";
  return error instanceof Error ? error.message : "Unable to sign in. Please try again.";
}

const studioKey = "storyLane.localStudio";
const allowStudio = process.env.NODE_ENV === "development";

export default function AuthGate({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<"studio" | "checking" | "setup" | "login" | "ready">(
    "checking",
  );
  const [user, setUser] = useState<User | null>(null);
  const [login, setLogin] = useState("");
  const [reveal, setReveal] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const pathname = usePathname();
  const [creating, setCreating] = useState(false);
  const [registrationEnabled, setRegistrationEnabled] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [username, setUsername] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const registering = useRef(false);

  useEffect(() => {
    let generation = 0;
    let disposed = false;
    let stop: (() => void) | undefined;
    const channel =
      typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("throughline.auth");
    if (channel) {
      channel.onmessage = (e: MessageEvent) => {
        if (e.data?.type !== "signout" || !getWorkspaceAccount()) return;
        setPhase("checking");
        void signOut(firebaseAuth()).finally(() => window.location.assign("/stories"));
      };
    }

    void (async () => {
      try {
        const res = await fetch("/api/auth/login", { cache: "no-store" });
        if (!res.ok) throw new Error("Could not check login setup. Reload to try again.");
        const config = await res.json();
        if (disposed) return;
        if (!config.configured) {
          if (allowStudio && sessionStorage.getItem(studioKey)) {
            openLocalStudio();
            setPhase("studio");
          } else setPhase("setup");
          return;
        }
        setRegistrationEnabled(config.registrationEnabled === true);
        setRemaining(Number(config.remaining ?? 0));
        const auth = await prepareAuth();
        if (disposed) return;
        stop = onIdTokenChanged(auth, async (current) => {
          if (disposed || registering.current) return;
          const seq = ++generation;
          if (!current) {
            setUser(null);
            setPhase(getWorkspaceAccount() ? "checking" : "login");
            if (getWorkspaceAccount()) {
              channel?.postMessage({ type: "signout" });
              window.location.assign("/stories");
            }
            return;
          }
          if (getWorkspaceAccount() && getWorkspaceAccount() !== current.uid) {
            setPhase("checking");
            window.location.reload();
            return;
          }
          try {
            const access = await fetch("/api/auth/access", {
              headers: { Authorization: `Bearer ${await current.getIdToken()}` },
              cache: "no-store",
            });
            if (disposed || seq !== generation) return;
            if (!access.ok) {
              const body = await access.json();
              setPhase("login");
              setError(body.error ?? "Unable to access your workspace.");
              await signOut(auth);
              return;
            }
            setWorkspaceAccount(current.uid);
            setUser(current);
            setPassword("");
            setPhase("ready");
          } catch {
            if (disposed || seq !== generation) return;
            setPhase("login");
            setError("Could not verify your account. Check your connection and try again.");
          }
        });
      } catch (failure) {
        if (!disposed) {
          setError(loginError(failure));
          setPhase("login");
        }
      }
    })();

    return () => {
      disposed = true;
      generation++;
      stop?.();
      channel?.close();
    };
  }, []);

  async function runBusy(fn: () => Promise<void>, keepBusyOnSuccess = false) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
      if (!keepBusyOnSuccess) setBusy(false);
    } catch (failure) {
      setError(loginError(failure));
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (creating) {
      setBusy(true);
      setError("");
      setNotice("");
      registering.current = true;
      let newUser: User | undefined;
      let rejected = false;
      try {
        newUser = (await createUserWithEmailAndPassword(firebaseAuth(), login.trim(), password))
          .user;
        const res = await fetch("/api/auth/register", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${await newUser.getIdToken()}`,
          },
          body: JSON.stringify({ username, inviteCode }),
        });
        const result = await res.json();
        rejected = [400, 403, 409].includes(res.status);
        if (!res.ok) throw new Error(result.error ?? "Could not create your workspace.");
        window.location.reload();
      } catch (failure) {
        if (newUser && rejected) {
          await deleteUser(newUser).catch(() => signOut(firebaseAuth()));
        } else if (newUser) {
          try {
            const access = await fetch("/api/auth/access", {
              headers: { Authorization: `Bearer ${await newUser.getIdToken()}` },
              cache: "no-store",
            });
            if (access.ok) return window.location.reload();
          } catch {}
          await signOut(firebaseAuth());
        }
        registering.current = false;
        setError(loginError(failure));
        setBusy(false);
      }
      return;
    }
    await runBusy(async () => {
      await signInWithEmailAndPassword(firebaseAuth(), await resolveEmail(login), password);
      if (getWorkspaceAccount()) window.location.reload();
    });
  }

  const resetPassword = () =>
    runBusy(async () => {
      await sendPasswordResetEmail(firebaseAuth(), await resolveEmail(login));
      setNotice("Check your email for a password reset link.");
    });

  const leave = () =>
    runBusy(async () => {
      const { useGraphStore } = await import("../../store");
      await useGraphStore.getState().forceSave();
      if (useGraphStore.getState().status === "error") {
        throw new Error(
          "Your latest edits could not be saved. Export a backup before signing out.",
        );
      }
      await signOut(firebaseAuth());
    }, true);

  const importPrevious = () =>
    runBusy(async () => {
      const { importLegacyWorkspace } = await import("../../data/legacy-workspace");
      await importLegacyWorkspace();
      window.location.assign("/stories");
    }, true);

  if (phase === "studio") {
    if (!pathname.startsWith("/profile")) return <div className="auth-workspace">{children}</div>;
    return (
      <main className="auth-page">
        <section className="auth-card">
          <h1>Local studio</h1>
          <p>
            Your work lives in this browser on this device. Export backups before clearing site data
            or changing browsers.
          </p>
          <a className="tln-btn tln-btn--accent" href="/stories">
            Return to stories
          </a>
          <button
            className="tln-btn"
            onClick={() => {
              sessionStorage.removeItem(studioKey);
              window.location.assign("/");
            }}
          >
            Leave studio
          </button>
        </section>
      </main>
    );
  }

  if (phase === "ready" && user) {
    return pathname.startsWith("/profile") ? (
      <ProfilePage
        key={pathname}
        user={user}
        busy={busy}
        error={error}
        onSignOut={() => void leave()}
        onImport={() => void importPrevious()}
      />
    ) : (
      <div className="auth-workspace">{children}</div>
    );
  }

  const heading =
    phase === "checking"
      ? "Opening your workspace"
      : phase === "setup"
        ? allowStudio
          ? "Write your screenplay."
          : "Set up your workspace"
        : creating
          ? "Make room for your story."
          : "Back to your story.";

  return (
    <main className="auth-page doorway">
      <StudioCamera />
      <section className="auth-card" aria-labelledby="login-heading">
        <div className="studio-brand">
          <Feather size={25} /> Story Lane
        </div>
        <h1 id="login-heading">{heading}</h1>
        {phase === "checking" ? (
          <p role="status">Checking your saved sign-in…</p>
        ) : phase === "setup" ? (
          <>
            {allowStudio ? (
              <>
                <p>
                  Capture a thought, map your characters, and write your screenplay in one place.
                </p>
                <button
                  className="tln-btn tln-btn--accent enter-studio"
                  onClick={() => {
                    sessionStorage.setItem(studioKey, "1");
                    openLocalStudio();
                    setPhase("studio");
                  }}
                >
                  Open local studio <ArrowRight size={18} />
                </button>
                <p className="auth-help">
                  Saved in this browser only. Export backups to keep a separate copy.
                </p>
              </>
            ) : (
              <p>Ask the workspace owner to connect Firebase and provision your account.</p>
            )}
            <button className="tln-btn" onClick={() => window.location.reload()}>
              {allowStudio ? "Recheck account setup" : "Check again"}
            </button>
          </>
        ) : (
          <>
            <p>
              {creating
                ? "Create your own private workspace. Your stories and ideas stay separate from other users."
                : "Sign in to your private stories, characters and Boneyard."}
            </p>
            <form onSubmit={(e) => void submit(e)}>
              {creating && (
                <>
                  <label htmlFor="register-username">Username</label>
                  <input
                    id="register-username"
                    autoComplete="username"
                    autoCapitalize="none"
                    required
                    minLength={2}
                    maxLength={32}
                    pattern="[a-zA-Z0-9_.\-]{2,32}"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    disabled={busy}
                  />
                </>
              )}
              <label htmlFor="login-identity">{creating ? "Email" : "Username or email"}</label>
              <input
                id="login-identity"
                type={creating ? "email" : "text"}
                autoComplete={creating ? "email" : "username"}
                aria-label={creating ? "Email" : "Username or email"}
                autoCapitalize="none"
                spellCheck={false}
                required
                maxLength={254}
                value={login}
                onChange={(e) => setLogin(e.target.value)}
                disabled={busy}
              />
              <div className="password-row">
                <label htmlFor="login-password">Password</label>
                <button
                  type="button"
                  aria-label={reveal ? "Hide password" : "Show password"}
                  onClick={() => setReveal(!reveal)}
                >
                  {reveal ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <input
                id="login-password"
                type={reveal ? "text" : "password"}
                autoComplete={creating ? "new-password" : "current-password"}
                minLength={creating ? 8 : undefined}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={busy}
              />
              {creating && (
                <>
                  <label htmlFor="register-invite">Invitation code</label>
                  <input
                    id="register-invite"
                    required
                    autoComplete="off"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    disabled={busy}
                  />
                  <p className="auth-help">
                    Ask the workspace owner for the invitation code. Use a password of at least 8
                    characters.
                  </p>
                </>
              )}
              {error && (
                <p className="auth-error" role="alert">
                  {error}
                </p>
              )}
              {notice && <p role="status">{notice}</p>}
              <button className="tln-btn tln-btn--accent auth-submit" type="submit" disabled={busy}>
                {busy ? "Please wait…" : creating ? "Create account" : "Sign in"}
              </button>
              {!creating && (
                <button
                  className="tln-btn tln-btn--quiet"
                  type="button"
                  disabled={busy || !login.trim()}
                  onClick={() => void resetPassword()}
                >
                  Forgot password?
                </button>
              )}
              {registrationEnabled && (
                <button
                  className="tln-btn tln-btn--quiet"
                  type="button"
                  disabled={busy || (!creating && remaining === 0)}
                  onClick={() => {
                    setCreating(!creating);
                    setReveal(false);
                    setPassword("");
                    setError("");
                    setNotice("");
                  }}
                >
                  {creating
                    ? "Back to sign in"
                    : remaining === 0
                      ? "All 5 accounts are in use"
                      : "Create a new account"}
                </button>
              )}
            </form>
            <p className="auth-help">
              Access is limited to invited accounts. Contact the workspace owner for your username
              or email.
            </p>
          </>
        )}
      </section>
    </main>
  );
}
