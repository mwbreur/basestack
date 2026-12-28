import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
// Admin isolation (owner report 2026-12-28): the login shell keeps the shipped dark palette even
// when the public storefront runs a light theme — see app/admin/(app)/layout.tsx for the rationale.
import { adminPaletteReset } from "@/lib/storefront-themes";
import type { CSSProperties } from "react";

/** Protected admin area guard: already-logged-in users never see the login page. */
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  if (await currentUser()) redirect("/admin");
  return (
    <div className="min-h-screen bg-ink" style={adminPaletteReset() as CSSProperties}>
      {children}
    </div>
  );
}