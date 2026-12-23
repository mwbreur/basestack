"use client";

import { useState } from "react";
import { loginAction } from "@/app/admin/(auth)/login/actions";
import { PasskeyButton } from "@/components/PasskeyButton";

/** Admin login: username + password, with an optional passkey sign-in using the same username field. */
export function LoginForm() {
  const [username, setUsername] = useState("");

  return (
    <div className="rounded-2xl border border-edge bg-panel/60 p-6">
      <form action={loginAction} className="space-y-4">
        <div>
          <label className="block text-sm text-body mb-1.5">Gebruikersnaam</label>
          {/* name="username" so the field submits natively even with JS disabled —
              previously only a React-state-synced hidden input carried it, so
              no-JS logins sent an empty username. */}
          <input name="username" value={username} onChange={(e) => setUsername(e.target.value)}
            required autoComplete="username" placeholder="voornaam"
            className="w-full rounded-xl bg-panel border border-edge px-4 py-3 text-white placeholder:text-body/50 focus:border-volt outline-none" />
        </div>
        <div>
          <label className="block text-sm text-body mb-1.5">Wachtwoord</label>
          <input name="password" type="password" required autoComplete="current-password" placeholder="••••••••"
            className="w-full rounded-xl bg-panel border border-edge px-4 py-3 text-white placeholder:text-body/50 focus:border-volt outline-none" />
        </div>
        <button type="submit"
          className="w-full rounded-xl bg-volt hover:bg-volt-dim text-white font-semibold py-3 transition-colors glow-volt">
          Inloggen →
        </button>
      </form>

      <PasskeyButton username={username} />
    </div>
  );
}