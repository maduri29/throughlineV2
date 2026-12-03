import assert from "node:assert/strict";
import { chromium } from "playwright-core";

/** Disposable headless browser with test-only authentication; never targets production. */
export async function openWorkspaceFixture(
  base = process.env.TLN_URL ?? "http://localhost:4517",
  { touch = true } = {},
) {
  const localOrigin = new URL(base);
  assert.ok(
    localOrigin.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(localOrigin.hostname),
    "Workspace browser verification requires a loopback development server.",
  );
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    // A fresh context ensures these edits only touch a disposable copy of the sample story.
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: touch,
      isMobile: touch,
    });
    const email = "script-fixture@example.invalid";
    const uid = "script-browser-fixture";
    const issued = Math.floor(Date.now() / 1000);
    const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const idToken = [
      encode({ alg: "RS256", typ: "JWT" }),
      encode({
        sub: uid,
        user_id: uid,
        email,
        email_verified: true,
        iat: issued,
        exp: issued + 3600,
      }),
      "fixture-signature",
    ].join(".");
    // Use the private-workspace UI with synthetic, context-bound responses. No
    // credentials are real and no browser request may reach an external service.
    await context.route("**/*", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin === localOrigin.origin) {
        if (url.pathname === "/api/auth/login") {
          return route.fulfill({ json: req.method() === "GET" ? { configured: true } : { email } });
        }
        if (url.pathname === "/api/auth/access") return route.fulfill({ json: { uid, email } });
        if (url.pathname.startsWith("/api/")) return route.fulfill({ json: { configured: false } });
        return route.continue();
      }
      if (url.hostname === "identitytoolkit.googleapis.com") {
        if (url.pathname.endsWith("accounts:signInWithPassword")) {
          return route.fulfill({
            json: {
              localId: uid,
              email,
              idToken,
              refreshToken: "fixture-refresh",
              expiresIn: "3600",
              registered: true,
            },
          });
        }
        if (url.pathname.endsWith("accounts:lookup")) {
          return route.fulfill({
            json: {
              users: [
                {
                  localId: uid,
                  email,
                  emailVerified: true,
                  providerUserInfo: [{ providerId: "password", email }],
                  createdAt: String(Date.now()),
                  lastLoginAt: String(Date.now()),
                },
              ],
            },
          });
        }
        return route.fulfill({
          json: {
            projectId: "throughline-script-fixture",
            authorizedDomains: [localOrigin.hostname],
          },
        });
      }
      return route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(9000);
    await page.goto(base + "/stories");
    await page.getByLabel("Username or email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill("fixture-password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    return { browser, page };
  } catch (error) {
    await browser.close();
    throw error;
  }
}
