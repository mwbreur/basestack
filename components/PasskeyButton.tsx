"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { passkeyOptions, passkeyLogin } from "@/app/admin/(auth)/login/actions";

/**
 * Passkey (WebAuthn) sign-in button: asks the server for options, runs
 * navigator.credentials.get(), then posts the credential back to finish login.
 */
export function PasskeyButton({ username }: { username: string }) {
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function start() {
    const u = username.trim().toLowerCase();
    if (!u) { alert("Vul eerst een gebruikersnaam in"); return; }
    setBusy(true);
    try {
      const options = (await passkeyOptions(u)) as Record<string, unknown> | null;
      if (!options) { alert("Geen passkey geregistreerd voor deze gebruiker"); return; }

      const challenge = (options.challenge as string);
      const allowCredentials = (options.allowCredentials ?? []) as { id: string }[];
      const cred = await navigator.credentials.get({
        publicKey: {
          challenge: buf(challenge),
          rpId: options.rpId as string,
          timeout: 60_000,
          userVerification: "preferred",
          allowCredentials: allowCredentials.map((c) => ({
            type: "public-key" as const,
            id: buf(c.id),
          })),
        },
      });
      if (!cred) return;

      const json = JSON.stringify(cred);
      const rawId = (cred as PublicKeyCredential).rawId;
      const res = await passkeyLogin(u, rawIdToBase64url(rawId), json);
      // useRouter().push() applies the deployment basePath automatically;
      // a raw location.assign would bypass it and 404 under sub-path mounts.
      if (res === "ok") router.push("/admin");
      else alert("Passkey inloggen mislukt — probeer opnieuw.");
    } catch {
      alert("Inloggen via passkey geannuleerd of mislukt.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" onClick={start} disabled={busy}
      className="w-full mt-3 rounded-xl border border-edge bg-white/5 py-3 font-semibold text-white hover:bg-white/10 transition-colors disabled:opacity-50">
      {busy ? "Bezig met scannen…" : "🔑 Log in met passkey"}
    </button>
  );
}

function buf(b64: string): ArrayBuffer {
  const pad = b64.endsWith("=") ? b64.slice(0, -2).replace(/=/g, "") : b64.replace(/=/g, "");
  const bin = atob(pad.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer as ArrayBuffer;
}

function rawIdToBase64url(raw: ArrayBuffer): string {
  const bytes = new Uint8Array(raw);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}