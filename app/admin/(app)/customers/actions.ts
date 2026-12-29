"use server";

import { redirect } from "next/navigation";
import { absPath } from "@/lib/absPath";
import { revalidatePath } from "next/cache";
import { requirePerm } from "@/lib/auth";
import { actionRedirect } from "@/lib/actionRedirect";
import { billing, customers, saveCustomer, setArchived } from "@/lib/customers";
import type { Result } from "@/lib/customer-fields";

export async function saveAction(
  id: number,
  revision: number,
  data: FormData,
): Promise<Result> {
  const { username } = await requirePerm("customers");
  if (!Number.isSafeInteger(id) || id < 0 || !Number.isSafeInteger(revision))
    return { error: "invalid" };
  const result = saveCustomer.immediate(username, id, revision, data);
  if ("id" in result) revalidatePath("/admin/customers", "layout");
  return result;
}

export async function archiveAction(
  id: number,
  revision: number,
  archive: boolean,
) {
  const { username } = await requirePerm("customers");
  if (!setArchived.immediate(username, id, revision, archive)) {
    redirect(absPath("/admin/customers/" + id + "?stale=1"));
  }
  revalidatePath("/admin/customers", "layout");
  await actionRedirect("/admin/customers/" + id);
}

export async function listForInvoice() {
  await requirePerm("customers");
  await requirePerm("invoices");
  return customers();
}

export async function selectForInvoice(id: number) {
  await requirePerm("customers");
  await requirePerm("invoices");
  return billing(id);
}
