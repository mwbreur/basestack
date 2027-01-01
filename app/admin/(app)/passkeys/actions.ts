"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin, beginPasskeyRegistration, verifyPasskeyRegistration, changePassword, createSession } from "@/lib/auth";
import { db, getAdminLang } from "@/lib/db";
import { actionRedirect } from "@/lib/actionRedirect";
import { t } from "@/lib/admin-i18n";

/** Start a passkey registration ceremony for the current admin. Returns options JSON or null. */
export async function startPasskeyEnroll(): Promise<unknown | null> {
  const user = await requireAdmin();
  try {
    return await beginPasskeyRegistration(user.username);
  } catch {
    return null;
  }
}

/** Finish: verifies the attestation and stores the credential on the user row. */
interface CredentialJSON {
  id?: string; rawId?: string; type?: string;
  response?: {
    attestationObject?: string; authenticatorData?: string; clientDataJSON?: string;
    transports?: string[]; publicKeyAlgorithm?: number; publicKey?: string;
  };
}
export async function finishPasskeyEnroll(formData: FormData): Promise<"ok" | "error"> {
  const user = await requireAdmin();
  /* packages expect base64url-raw strings; standard JSON encodings are widely used but
     base64url with padding=URL-safe. Convert to the canonical form @simplewebauthn/server can consume */
  const raw = String(formData.get("credential") ?? "");
  let credential: CredentialJSON;
  try {
    credential = JSON.parse(raw);
  } catch {
    return "error";
  }

    const attestation = {
      id: credential.id,
      rawId: typeof credential.rawId === "string" ? credential.rawId : "",
      type: credential.type,
      response: {
        attestationObject: credential.response?.attestationObject,
        authenticatorData: credential.response?.authenticatorData,
        clientDataJSON: credential.response?.clientDataJSON,
        transports: credential.response?.transports,
        publicKeyAlgorithm: credential.response?.publicKeyAlgorithm,
        publicKey: credential.response?.publicKey,
      },
    };

    const ok = await verifyPasskeyRegistration(user.username, attestation);
    if (!ok) return "error";
    revalidatePath("/admin/passkeys");
    return "ok";
}

/** Revoke a passkey of the current admin */
export async function revokePasskey(formData: FormData) {
  const user = await requireAdmin();
  db.prepare("UPDATE users SET passkey_cred = NULL WHERE username = ?").run(user.username);
  revalidatePath("/admin/passkeys");
}
/**
 * Issue #130: change the signed-in user's own password. Re-authentication with the
 * current password is required (enforced in changePassword, with the login lockout);
 * on success every other session is invalidated via the session-version bump and
 * this device is immediately re-issued a fresh session cookie so it stays signed
 * in. Failures redirect back with ?error= (actions never throw — golden rule).
 */
export async function changePasswordAction(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const lang = getAdminLang(user.username);
  const back = (error?: string): Promise<never> =>
    actionRedirect("/admin/passkeys" + (error ? `?error=${encodeURIComponent(error)}` : "?password=changed"));
  const current = String(formData.get("current_password") ?? "");
  const next = String(formData.get("new_password") ?? "");
  const confirm = String(formData.get("confirm_password") ?? "");
  if (!current || !next || !confirm) return back(t(lang, "password.error.missing"));
  if (next !== confirm) return back(t(lang, "password.error.mismatch"));
  const res = changePassword(user.username, current, next);
  if (!res.ok) return back(t(lang, `password.error.${res.error}`));
  await createSession(user.username, user.role);
  revalidatePath("/admin/passkeys");
  return back();
}
