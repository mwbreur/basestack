import type { Metadata } from "next";
import { LoginForm } from "@/components/LoginForm";

export const metadata: Metadata = { title: "Admin inloggen — MotoSchurink" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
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