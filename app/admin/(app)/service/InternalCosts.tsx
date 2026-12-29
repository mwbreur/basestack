import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { hasPerm } from "@/lib/permissions";
import { t, type AdminLang } from "@/lib/admin-i18n";
import {
  getBikeCosts,settled,
  bikeCostVersion,
  listCatalog,
  listJobTemplates,
  listTemplateItems,
  BikeCostError,
  getAdminLang,
} from "@/lib/db";
import { budget, saveExpenses, voided } from "@/lib/costs";
import { registration } from "@/lib/registration";
import { priceLabels } from "@/lib/price-labels";
import { currencyCode } from "@/lib/format";
import { ActionForm } from "@/components/ActionForm";
import { BikePricing } from "@/components/BikePricing";
import { btnCls, cardCls } from "@/lib/ui";
import { actionRedirect } from "@/lib/actionRedirect";
import { revalidatePath } from "next/cache";

async function save(id: number, job: number, data: FormData) {
  "use server";
  const { username } = await requirePerm("jobs");
  await requirePerm("inventory");
  try {
    saveExpenses.immediate(id, job, data, username);
  } catch (e) {
    return {
      error: t(
        getAdminLang(username),
        "bikes." + (e instanceof BikeCostError ? e.message : "saveFailed"),
      ),
    };
  }
  revalidatePath("/admin", "layout");
  return actionRedirect("/admin/service/" + job);
}
export function InternalCosts({
  id,
  job,
  role,
  lang,
}: {
  id: number | null;
  job: number;
  role: string;
  lang: AdminLang;
}) {
  const en = lang === "en";
  if (!id || (!settled(job) && registration(id).owner !== "company"))
    return (
      <p className={cardCls}>
        {en
          ? "Link a company motorcycle in Intake to record internal costs."
          : "Koppel bij Inname een motor van Motoschurink om interne kosten te boeken."}
      </p>
    );
  const cancelled = voided(job);
  const editable =
    hasPerm(role, "inventory") && !settled(job) && !cancelled && !registration(id).archived;
  const rows = getBikeCosts(id, job),
    version = bikeCostVersion(rows),
    values = budget(id, job);
  const parts = listCatalog().map((p) => ({
    id: p.id,
    name: p.name,
    stock: p.stock_qty,
    cents: p.buy_price_incl_cents ?? 0,
    url: p.wholesaler_url,
    askPrice: !!p.ask_price || !p.buy_price_incl_cents,
    askDescription: !!p.ask_description,
  }));
  const templates = editable
    ? listJobTemplates().map((t) => ({
        id: t.id,
        name: t.name,
        items: listTemplateItems(t.id).map(({ kind, part_id, qty, label }) => ({
          kind,
          part_id,
          qty,
          label,
        })),
      }))
    : [];
  return (
    <div className="space-y-3">
      <h2 className="font-semibold">
        {en ? "Internal costs" : "Interne kosten"}
      </h2>
      {!settled(job)&&<p className="text-sm text-body">
        {cancelled
          ? en
            ? "Cancelled. Stock was returned and these costs and hours are excluded."
            : "Geannuleerd. Voorraad is teruggeboekt. Kosten en uren tellen niet mee."
          : en
            ? "Saved lines are included once in the bike’s costs. Cancelling this order returns allocated stock."
            : "Opgeslagen regels tellen één keer mee bij de motor. Annuleren boekt de gebruikte voorraad terug."}{" "}
        <Link className="underline" href={"/admin/bikes/" + id + "/edit"}>
          {en ? "View profit" : "Bekijk winst"}
        </Link>
      </p>}
      <ActionForm
        preserve
        key={version + values.version + editable}
        action={save.bind(null, id, job)}
      >
        <BikePricing
          internal
          currency={currencyCode()}
          inventory={editable}
          parts={parts}
          lang={lang}
          costs={rows}
          version={version}
          budget={values}
          templates={templates}
          labels={priceLabels(lang)}
        />
        {editable && (
          <button type="submit" className={btnCls}>
            {en ? "Save costs" : "Kosten opslaan"}
          </button>
        )}
      </ActionForm>
    </div>
  );
}
