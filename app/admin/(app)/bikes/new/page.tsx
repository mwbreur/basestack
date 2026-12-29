import type { Metadata } from "next";
import { requireAreaPage } from "@/lib/auth";
import { BikeEditor } from "../BikeEditor";
import { getAdminLang } from "@/lib/db";

export const metadata: Metadata = { title: "Nieuwe motor — admin" };

export default async function NewBikePage({searchParams}:{searchParams:Promise<{workshop?:string;customer?:string}>}) {
  const { username, role } = await requireAreaPage("vehicles");
  const q=await searchParams;
  return <BikeEditor workshop={q.workshop==="1"} customerId={Number(q.customer)||undefined} lang={getAdminLang(username)} role={role} />;
}
