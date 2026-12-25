"use server";

import { redirect } from "next/navigation";
import { actionRedirect } from "@/lib/actionRedirect";
import { checkRateLimit, rateOk, verifyPassword, createSession, beginPasskeyLogin, verifyPasskeyLogin, destroySession, getUserRoleSafe } from "@/lib/auth";

export interface LoginResult { error?: string }

/** Password login form action: rate limit + lockout aware. */
export async function loginAction(formData: FormData): Promise<void> {
  const username = String(formData.get("username") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  // Rate limit is keyed per-account (no client-supplied IP in the key — spoofable, see issue #4)
  const limited = checkRateLimit(username);
  if (limited) await actionRedirect(`/admin/login?error=${encodeURIComponent(limited)}`);

  if (!username || !password) await actionRedirect("/admin/login?error=" + encodeURIComponent("Vul gebruikersnaam en wachtwoord in"));

  const ok = verifyPassword(username, password);
  // Failure counting (and clearing on success) is owned by verifyPassword() alone —
  // counting again here doubled every strike and locked users out after ~3 attempts (issue #8).
  if (!ok) await actionRedirect("/admin/login?error=" + encodeURIComponent("Onjuiste gebruikersnaam of wachtwoord"));
  await createSession(username, getUserRoleSafe(username));
  await actionRedirect("/admin");
}

/** Step 1 of passkey login: asks the server for authentication options for this username. */
export async function passkeyOptions(username: string): Promise<unknown | null> {
  const u = username.trim().toLowerCase();
  if (!u) return null;
  // Issue #81: challenge issuance is a SQLite write + WebAuthn option generation per call,
  // so it's soft-throttled per account exactly like password login (same 8-per-15-min budget).
  // Without this, an unauthenticated caller could mint unlimited challenges for random names.
  if (!rateOk("pkc:" + u)) return null;
  return await beginPasskeyLogin(u);
}

/** Step 2: verifies the credential and starts the session. Returns "ok" or "error". */
export async function passkeyLogin(username: string, credentialID: string, credentialJSON: string): Promise<"ok" | "error"> {
  const u = username.trim().toLowerCase();
  // Issue #81: verification runs signature checks + counter writes; bound it per account so a
  // caller cannot hammer expensive crypto or race the consume-once challenge store.
  if (!rateOk("pkv:" + u)) return "error";
  try {
    /* full assertion (id/rawId/response...) — v13 verifies signature against the stored credential */
    const cred = JSON.parse(credentialJSON) as Record<string, unknown>;
    const ok = await verifyPasskeyLogin(u, cred);
    if (!ok) return "error";
    await createSession(u, getUserRoleSafe(u));
    return "ok";
  } catch {
    return "error";
  }
}

export async function logoutAction() {
  await destroySession();
  await actionRedirect("/admin/login");
}