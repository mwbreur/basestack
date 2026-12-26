"use client";

import { useState } from "react";
import { startPasskeyEnroll, finishPasskeyEnroll, revokePasskey } from "@/app/admin/(app)/passkeys/actions";
import { t } from "@/lib/admin-i18n"; // component prose was hardcoded English until 2026-12-26
import { cardCls } from "@/lib/ui"; // issue #69: single source of primitives

/** Minimal shape of the options object returned by startPasskeyEnroll. */
type EnrollOptions = { challenge: string; rpId: string; user?: { id?: string; name?: string; displayName?: string } };

/* base64url helpers: browser gives ArrayBuffer (we buffer in binary); JSON test per RFC support */
function b64urlFromBuffer(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlToBuffer(b64url: string): ArrayBuffer {
  const padding = "=".repeat((4 - (b64url.length % 4)) % 4);
  const base64 = (b64url + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out.buffer;
}

export function PasskeyEnroll({ lang }: { lang: "nl" | "en" }) {
  const [state, setState] = useState<"idle" | "enrolling" | "error" | "ok">("idle");
  const [hasCredential, setHasCredential] = useState(false);

  async function enroll() {
    setState("enrolling");
    try {
      /* allows challenges to be replayed by a caller that can't modify httpOnly cookies
         in this environment read the cookie via document.cookie (insecure: dev/preview only) */
      const options = (await startPasskeyEnroll()) as EnrollOptions | null;
      if (!options) { setState("error"); return; }

      /* parse challenge → binary buffer, challenge is hidden when serializing to client */
      const challenge = (options.challenge ?? "") as string;
      const userId = (options.user?.id ?? "") as string;
      const userName = options.user?.name ?? "MotoSchurink Admin";
      const displayName = options.user?.displayName ?? "MotoSchurink Admin";

      const credential = (await navigator.credentials.create({
        publicKey: {
          challenge: b64urlToBuffer(challenge),
          rp: { name: "MotoSchurink", id: options.rpId },
          user: {
            id: b64urlToBuffer(userId),
            name: userName,
            displayName,
          },
          pubKeyCredParams: [
            { type: "public-key" as const, alg: -7 },
            { type: "public-key" as const, alg: -257 },
          ],
          timeout: 60_000,
          authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "preferred", userVerification: "preferred" },
        },
      }) as unknown as { id: string; rawId: ArrayBuffer; type: string; response: Record<string, unknown> });

      /* re-submit to server for verification at /api/admin/passkeys/finish */
      const fd = new FormData();
      fd.set("credential", JSON.stringify({
        id: credential.id,
        rawId: b64urlFromBuffer(credential.rawId),
        type: credential.type,
        response: {
          attestationObject: b64urlFromBuffer((credential as unknown as { response: { attestationObject: ArrayBuffer } }).response.attestationObject),
          clientDataJSON: b64urlFromBuffer((credential as unknown as { response: { clientDataJSON: ArrayBuffer } }).response.clientDataJSON),
        },
      }));
      const res = await finishPasskeyEnroll(fd);
      if (res === "ok") {
        setState("ok");
        setHasCredential(true);
      } else setState("error");
    } catch (e) {
      console.error("[v1] enroll error:", e);
      setState("error");
    }
  }

  async function revoke() {
    if (!confirm("Verwijder passkey van dit apparaat? Hiermee kunt u niet meer inloggen met deze key.")) return;
    const fd = new FormData();
    await revokePasskey(fd);
    setHasCredential(false);
    setState("idle");
  }

  return (
    <div className={cardCls}>
      <h2 className="font-display text-lg font-semibold">{t(lang, "passkeys.title")}</h2>
      {hasCredential ? (
        <p className="text-sm text-body">
          {t(lang, "passkeys.deviceNote")}{" "}
          <button type="button" onClick={revoke} className="text-red-300 underline hover:text-red-200">{t(lang, "passkeys.withdraw")}</button>
        </p>
      ) : state === "ok" ? (
        <p className="text-sm text-emerald-300">{t(lang, "passkeys.registeredNotice")}</p>
      ) : (
        <>
          <p className="text-sm text-body">
            {t(lang, "passkeys.intro")}
          </p>
          {state === "error" && <p className="text-sm text-red-300">{t(lang, "passkeys.enrollFailed")}</p>}
          <button
            type="button"
            onClick={enroll}
            disabled={state === "enrolling"}
            className="px-4 py-2.5 rounded-xl bg-volt/90 hover:bg-volt-action text-white text-sm font-semibold transition-colors disabled:opacity-50"
          >
            {state === "enrolling" ? t(lang, "passkeys.waiting") : t(lang, "passkeys.enrollButton")}
          </button>
        </>
      )}
    </div>
  );
}