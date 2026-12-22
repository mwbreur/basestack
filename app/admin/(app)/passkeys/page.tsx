import type { Metadata } from "next";
import { currentUser } from "@/lib/auth";
import { getUser } from "@/lib/db";
import { PasskeyEnroll } from "@/components/PasskeyEnroll";

export const metadata: Metadata = { title: "Passkey — admin" };

export default async function PasskeysPage() {
  const user = await currentUser();
  const hasPasskey = !!user && !!getUser(user.username)?.passkey_cred;

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <h1 className="font-display text-2xl font-bold">Passkey</h1>

      {hasPasskey ? (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-5 py-4 text-sm text-emerald-200">
          Je passkey is geregistreerd. Op dit apparaat ho je in te loggen met Touch ID / Windows Hello / Face ID — wachtwoord niet meer nodig bij{" "}
          <span className="font-semibold">&quot;Gebruikersnaam&quot;</span> op de login page.
        </div>
      ) : (
        <PasskeyEnroll />
      )}

      <p className="text-xs text-body/60">
        Wat is een passkey? Een &quot;device-bound&quot; credential (Touch ID / face ID / Windows Hello) 
          dat inloggen zonder wachtwoord. registrations zijn per device — als je een verloren raakt, doorloop die hieronder opnieuw.
      </p>
    </div>
  );
}