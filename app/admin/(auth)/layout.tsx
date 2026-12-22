import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";

/** Admin area guard: already-logged-in users never see the login page. */
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  if (await currentUser()) redirect("/admin");
  return <>{children}</>;
}