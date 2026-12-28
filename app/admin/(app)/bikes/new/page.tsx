import type { Metadata } from "next";
import { requireAreaPage } from "@/lib/auth";
import { BikeEditor } from "../BikeEditor";
import { getAdminLang } from "@/lib/db";

export const metadata: Metadata = { title: "Nieuwe motor — admin" };

export default async function NewBikePage() {
  const { username, role } = await requireAreaPage("vehicles");
  return <BikeEditor lang={getAdminLang(username)} role={role} />;
}
