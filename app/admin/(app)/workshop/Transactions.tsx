import Link from "next/link";
import { revalidatePath } from "next/cache";
import { DealDialog } from "./DealDialog";
import { requirePerm } from "@/lib/auth";
import { hasPerm } from "@/lib/permissions";
import { actionRedirect } from "@/lib/actionRedirect";
import { customers, customer } from "@/lib/customers";
import { displayName } from "@/lib/customer-fields";
import { tr } from "@/lib/vehicle";
import { getAdminLang, type BikeCost } from "@/lib/db";
import type { TimeLine } from "@/lib/cost-math";
import { deals, preview, transfer } from "@/lib/deals";
import { cardCls } from "@/lib/ui";
import type { AdminLang } from "@/lib/admin-i18n";

async function confirm(id: number, f: FormData) {
  "use server";
  const { username, role } = await requirePerm("vehicles");
  await requirePerm("customers");
  try {
    transfer.immediate(id, f, username, role);
  } catch (e) {
    const messages: Record<string, string[]> = {
      stale: [
        "This motorcycle or its orders changed. Refresh and check again.",
        "De motor of werkorders zijn gewijzigd. Vernieuw de pagina en controleer opnieuw.",
      ],
      stockShortage: [
        "Insufficient stock. Review quantities or choose supplier delivery.",
        "Onvoldoende voorraad. Controleer de aantallen of kies levering.",
      ],
      amount: ["Enter a valid amount.", "Vul een geldig bedrag in."],
      day: ["Check the transaction date.", "Controleer de transactiedatum."],
      existing: [
        "Review previous company costs before acquiring this motorcycle.",
        "Controleer eerdere bedrijfskosten voor de overname.",
      ],
      buyer: ["Choose an active customer.", "Kies een actieve klant."],
      decision: [
        "Review each open order and each cost.",
        "Controleer alle openstaande werkorders en kosten.",
      ],
      invalid: [
        "Transfer failed. Check the order status and amounts.",
        "Overdracht mislukt. Controleer werkorderstatus en bedragen.",
      ],
    };
    return {
      error: (messages[e instanceof Error ? e.message : ""] ??
        messages.invalid)[getAdminLang(username) === "en" ? 0 : 1],
    };
  }
  revalidatePath("/", "layout");
  return actionRedirect("/admin/workshop/" + id + "?tab=history");
}
type Props = { id: number; lang: AdminLang; role: string };
export function Transaction({
  id,
  lang,
  role,
  start,
}: { start: boolean } & Props) {
  const { model, r, bike } = preview(id);
  const c = r.customer_id ? customer(r.customer_id) : undefined;
  return (
    <DealDialog
      id={id}
      model={
        hasPerm(role, "jobs")
          ? model
          : { ...model, orders: model.orders.map((o) => ({ ...o, items: [] })) }
      }
      rows={model.sale ? customers() : []}
      lang={lang}
      name={[bike.make, bike.model, bike.kenteken || bike.frame_number || "#"+id].join(
        " ",
      )}
      owner={c ? displayName(c) : tr(lang)(r.owner)}
      action={confirm.bind(null, id)}
      canWork={hasPerm(role, "jobs")}
      start={start && model.sale}
    />
  );
}
export function Transactions({ id, lang, role }: Props) {
  const list = deals(id),
    en = lang === "en",
    l = (a: string, b: string) => (en ? a : b);
  if (!list.length) return null;
  return (
    <section className={cardCls}>
      <h2 className="font-semibold">
        {l("Purchases and sales", "Inkoop en verkoop")}
      </h2>
      {list.map((d) => {
        const c = d.customer_id ? customer(d.customer_id) : null;
        const fmt = (n: number) =>
          new Intl.NumberFormat(en ? "en-GB" : "nl-NL", {
            style: "currency",
            currency: d.currency,
          }).format(n / 100);
        const snap = JSON.parse(d.snapshot) as {
          rows?: BikeCost[];
          time?: TimeLine[];
          internal?: { id: number; voided: number | null }[];
          choices?: { job: number; choice: string }[];
          follow?: number;
          moved?: BikeCost[];
        };
        const job = (j: number) =>
          hasPerm(role, "jobs") ? (
            <Link className="underline" href={"/admin/service/" + j}>
              {tr(lang)("job")} #{j}
            </Link>
          ) : (
            <>#{j}</>
          );
        return (
          <div
            key={d.id}
            className="border-t border-edge pt-3 space-y-1 text-sm"
          >
            <div className="flex flex-wrap gap-2 justify-between">
              <strong>
                {d.kind === "sale"
                  ? l("Sale", "Verkoop")
                  : d.kind === "trade"
                    ? l("Trade-in", "Inruil")
                    : l("Purchase", "Inkoop")}{" "}
                · {d.day.split("-").reverse().join("-")}
              </strong>
              <strong>{fmt(d.amount)}</strong>
            </div>
            <p>
              {c ? (
                <Link className="underline" href={"/admin/customers/" + c.id}>
                  {displayName(c)}
                </Link>
              ) : (
                tr(lang)("unknown")
              )}{" "}
              · {tr(lang)(d.destination)}
            </p>
            {d.margin !== null && (
              <p>
                {l("Realised margin", "Gerealiseerde winst")}{" "}
                <strong>{fmt(d.margin)}</strong>
              </p>
            )}
            {snap.follow && (
              <p>
                {l("Continued internally", "Intern voortgezet")} ·{" "}
                {job(snap.follow)}
              </p>
            )}
            <details>
              <summary className="cursor-pointer text-volt">
                {l("Details", "Details")}
              </summary>
              {d.kind === "sale" && (
                <p>
                  {l("Purchase price", "Aankoopprijs")} {fmt(d.purchase!)} ·{" "}
                  {l("Costs", "Kosten")} {fmt(d.expenses!)}
                </p>
              )}
              {snap.choices?.map((o) => (
                <p key={o.job}>
                  {job(o.job)} ·{" "}
                  {o.choice === "keep"
                    ? l("Retained", "Behouden")
                    : o.choice === "finish"
                      ? l("Ready", "Gereed")
                      : l("Cancelled", "Geannuleerd")}
                </p>
              ))}
              {(snap.rows ?? snap.moved)?.map((r, i) => (
                <p key={i}>
                  {r.qty} × {r.description} · {fmt(r.cents * r.qty)}
                </p>
              ))}
              {snap.time?.map((t, i) => (
                <p key={i}>
                  {t.description} · {t.hundredths / 100} {l("hours", "uur")} ·{" "}
                  {fmt(
                    t.deduct ? Math.round((t.hundredths * t.rate) / 100) : 0,
                  )}
                </p>
              ))}
              {snap.internal
                ?.filter((j) => !j.voided)
                .map((j) => (
                  <p key={j.id}>{job(j.id)}</p>
                ))}
            </details>
          </div>
        );
      })}
    </section>
  );
}
