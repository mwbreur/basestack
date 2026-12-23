import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/LoginForm";
import { currentUser } from "@/lib/auth";
import { absPath } from "@/lib/absPath";

export const metadata: Metadata = { title: "Admin inloggen — MotoSchurink" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  // Already signed in? Don't show the form again (issue #5). absPath so the
  // target carries the deployment basePath when the app is mounted under a sub-path.
  if (await currentUser()) redirect(absPath("/admin"));
  return (
    <main className="min-h-screen flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <div className="font-display text-2xl font-black tracking-tight text-white">Moto<span className="text-volt">Schurink</span></div>
          <div className="text-body text-sm mt-1">Beheer login</div>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-500/40 bg-red-500/10 text-red-200 text-sm px-4 py-3" role="alert">
            {error}
          </div>
        )}

        <LoginForm />

        <p className="mt-6 text-center text-xs text-body/70">
          Standaardwachtwoord staat in <code className="text-volt">.env.local</code> (SEED_PASSWORD).
        </p>
      </div>
    </main>
  );
}