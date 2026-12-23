"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { absPath } from "@/lib/absPath";
import { checkRateLimit, registerFailure, clearFailures, verifyPassword, createSession, beginPasskeyLogin, verifyPasskeyLogin, destroySession, getUserRoleSafe } from "@/lib/auth";

export interface LoginResult { error?: string }

/** Password login form action: rate limit + lockout aware. */
export async function loginAction(formData: FormData): Promise<void> {
  const username = String(formData.get("username") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";

  const limited = checkRateLimit(username, ip);
  if (limited) redirect(absPath(`/admin/login?error=${encodeURIComponent(limited)}`));

  if (!username || !password) redirect(absPath("/admin/login?error=" + encodeURIComponent("Vul gebruikersnaam en wachtwoord in")));

  const ok = verifyPassword(username, password);
  if (!ok) {
    registerFailure(username);
    redirect(absPath("/admin/login?error=" + encodeURIComponent("Onjuiste gebruikersnaam of wachtwoord")));
  }

  clearFailures(username);
  await createSession(username, getUserRoleSafe(username));
  redirect(absPath("/admin"));
}

/** Step 1 of passkey login: asks the server for authentication options for this username. */
export async function passkeyOptions(username: string): Promise<unknown | null> {
  const u = username.trim().toLowerCase();
  if (!u) return null;
  return await beginPasskeyLogin(u);
}

/** Step 2: verifies the credential and starts the session. Returns "ok" or "error". */
export async function passkeyLogin(username: string, credentialID: string, credentialJSON: string): Promise<"ok" | "error"> {
  const u = username.trim().toLowerCase();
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
  redirect(absPath("/admin/login"));
}