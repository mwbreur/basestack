import type { Metadata } from "next";
import { requireAreaPage } from "@/lib/auth";
import { BikeEditor } from "../../BikeEditor";
import { notFound } from "next/navigation";
import { getAdminLang, listBikes } from "@/lib/db";

export const metadata: Metadata = { title: "Motor bewerken — admin" };

export default async function EditBikePage({ params }: { params: Promise<{ id: string }> }) {
  const { username, role } = await requireAreaPage("vehicles");
  const id = Number((await params).id);
  const bike = Number.isSafeInteger(id) ? listBikes().find(b => b.id === id) : undefined;
  if (!bike) notFound();
  return <BikeEditor bike={bike} lang={getAdminLang(username)} role={role} />;
}
