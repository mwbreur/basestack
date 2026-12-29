import Link from "next/link";
import { revalidatePath } from "next/cache";
import { requirePerm } from "@/lib/auth";
import { hasPerm } from "@/lib/permissions";
import { type AdminLang } from "@/lib/admin-i18n";
import { showroomState, returnToShowroom } from "@/lib/showroom";
import { fmtPrice } from "@/lib/format";
import { btnCls } from "@/lib/ui";
import { ActionForm } from "@/components/ActionForm";

async function publish(
  id: number,
  job: number,
  stamp: string,
  lang: AdminLang,
) {
  "use server";
  const { username } = await requirePerm("vehicles");
  await requirePerm("jobs");
  if (!returnToShowroom.immediate(id, job, stamp, username)) {
    return {
      error:
        lang === "nl"
          ? "De gegevens zijn gewijzigd. Vernieuw de pagina."
          : "The details changed. Refresh the page.",
    };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export function ShowroomReturn({
  id,
  job,
  role,
  lang,
}: {
  id: number;
  job?: number;
  role: string;
  lang: AdminLang;
}) {
  if (!hasPerm(role, "vehicles") || !hasPerm(role, "jobs")) return null;
  const state = showroomState(id, job);
  if (!state) return null;
  const { r, bike, stamp, reason } = state;
  const nl = lang === "nl";
  const messages = {
    ownership: nl
      ? "Alleen motoren van Motoschurink kunnen terug naar de showroom. Controleer het eigendom."
      : "Only Motoschurink motorcycles can return to the showroom. Check ownership.",
    purpose: nl
      ? "Controleer de bestemming van deze motor."
      : "Check the destination of this motorcycle.",
    busy: nl
      ? "Er staat nog een werkorder open voor deze motor."
      : "Another work order is still open for this motorcycle.",
    price: nl
      ? "Vul eerst een geldige verkoopprijs in."
      : "Enter a valid selling price first.",
    sold: nl
      ? "Deze motor staat op Verkocht. Controleer de verkoopstatus."
      : "This motorcycle is marked sold. Check its sales status.",
    live: nl ? "Beschikbaar in de showroom" : "Available in the showroom",
    ready: nl
      ? "Zet de motor op Beschikbaar en publiceer hem op de website."
      : "Set this bike to Available and publish it on the website.",
  };
  return (
    <section className="flex flex-wrap gap-3 justify-between items-center border border-edge rounded-xl p-4 bg-panel/40 text-sm">
      <div className="space-y-1">
        <p className="font-semibold text-white">{messages[reason]}</p>
        <div className="flex flex-wrap gap-4">
          {reason === "live" && (
            <Link
              className="text-volt underline"
              href={"/motoren/" + bike.slug}
            >
              {nl ? "Bekijk op website" : "View on website"}
            </Link>
          )}
          {r.purpose === "stock" && (
            <Link className="underline" href="/admin/bikes">
              {nl ? "Naar voorraad" : "View inventory"}
            </Link>
          )}
          {reason === "ready" && (
            <span>
              {fmtPrice(bike.price_cents)}
              {bike.status === "reserved" &&
                (nl
                  ? " · Reservering vervalt"
                  : " · Reservation will be cleared")}
            </span>
          )}
          {reason !== "busy" &&
            reason !== "live" &&
            hasPerm(role, "customers") && (
              <Link className="underline" href={"/admin/bikes/" + id + "/edit"}>
                {nl ? "Motor bewerken" : "Edit motorcycle"}
              </Link>
            )}
        </div>
      </div>
      {reason === "ready" && (
        <ActionForm
          key={stamp}
          action={publish.bind(null, id, bike.job_id, stamp, lang)}
        >
          <button type="submit" className={btnCls}>
            {nl ? "Terug naar showroom" : "Return to showroom"}
          </button>
        </ActionForm>
      )}
    </section>
  );
}
