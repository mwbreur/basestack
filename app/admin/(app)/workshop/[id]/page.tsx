import {Transaction,Transactions} from "../Transactions";
import {Mileage} from "../Mileage";
import {ShowroomReturn} from "../../service/ShowroomReturn";
import {stageLabel} from "@/lib/vehicle";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAreaPage, requirePerm } from "@/lib/auth";
import { actionRedirect } from "@/lib/actionRedirect";
import { hasPerm } from "@/lib/permissions";
import { getAdminLang, db, listBikes, bikePhotos } from "@/lib/db";
import { customer } from "@/lib/customers";
import { displayName } from "@/lib/customer-fields";
import { registration, archiveBike } from "@/lib/registration";
import { tr, type Reg } from "@/lib/vehicle";
import { btnCls, cardCls } from "@/lib/ui";
import { mediaUrl, thumbUrl } from "@/lib/urls";
import { t } from "@/lib/admin-i18n";
import { ConfirmForm } from "@/components/ConfirmForm";
import { revalidatePath } from "next/cache";

async function archive(id: number, value: boolean) {
  "use server";
  const { username } = await requirePerm("vehicles");
  archiveBike.immediate(id, username, value);
  revalidatePath("/", "layout");
  await actionRedirect("/admin/workshop/" + id);
}

export default async function Profile({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ action?:string; tab?: string }>;
}) {
  const { username, role } = await requireAreaPage("vehicles");
  const lang = getAdminLang(username),
    l = tr(lang);
  const { action,tab = "profile" } = await searchParams;
  const id = Number((await params).id);
  const bike = listBikes().find((b) => b.id === id);
  if (!bike) notFound();
  const r = registration(id),
    canSee = hasPerm(role, "customers"),
    canWork = hasPerm(role, "jobs");
  const c = r.customer_id && canSee ? customer(r.customer_id) : undefined;
  const jobs = canWork
    ? (db
        .prepare(
          "SELECT j.id,j.description,j.created_at,s.name FROM service_jobs j LEFT JOIN job_statuses s ON j.status=s.id WHERE j.bike_id=? ORDER BY j.id DESC",
        )
        .all(id) as {
        id: number;
        description: string;
        created_at: number;
        name: string | null;
      }[])
    : [];
  const owners = db
    .prepare("SELECT * FROM bike_owners WHERE bike_id=? ORDER BY id DESC")
    .all(id) as {
    id: number;
    owner: Reg["owner"];
    customer_id: number | null;
    since: number;
    ended: number | null;
  }[];
  const date = (n: number) =>
    new Date(n * 1000).toLocaleDateString(lang === "en" ? "en-GB" : "nl-NL");
  const jobRows = (all: boolean) => (
    <section className={cardCls}>
      <h2 className="font-semibold">
        {l("jobs")} ({jobs.length})
      </h2>
      {jobs.slice(0, all ? undefined : 2).map((j) => (
        <Link
          className="block border-t border-edge pt-2 hover:text-volt"
          key={j.id}
          href={"/admin/service/" + j.id}
        >
          #{j.id} · {date(j.created_at)} · {stageLabel(lang,j.name??"—")}
          <p className="text-sm line-clamp-2">{j.description}</p>
        </Link>
      ))}
    </section>
  );
  return (
    <div className="space-y-5 max-w-4xl [overflow-wrap:anywhere]">
      <Link className="text-sm text-body" href="/admin/workshop">
        ← {l("bikes")}
      </Link>
      <h1 className="text-2xl font-bold font-display">
        {bike.make} {bike.model} · {bike.kenteken || bike.frame_number || "#"+id}
      </h1>
      <p>
        {[
          bike.year,
          bike.engine_cc ? bike.engine_cc + " cc" : "",
          bike.mileage.toLocaleString("nl-NL") + " km",
          l(r.purpose),
          r.archived ? l("archive") : "",
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <div className="flex gap-4 items-center flex-wrap">
        {canWork&&!r.archived&&<Link className="text-volt font-semibold" href={"/admin/service?bike="+id+"#create"}>+ {l("job")}</Link>}
        {!r.archived && (
          <Link className={btnCls} href={"/admin/bikes/" + id + "/edit"}>
            {t(lang, "customer.edit")}
          </Link>
        )}
        <details>
          <summary className="cursor-pointer">{t(lang, "shell.more")}</summary>
          {canSee&&!r.archived&&<Transaction id={id} lang={lang} role={role} start={action==="sale"}/>}
          {canSee&&!r.archived&&r.owner!=="company"&&<Link className="block p-2 underline" href={"/admin/bikes/"+id+"/edit#ownership"}>{lang==="en"?"Change owner":"Eigenaar wijzigen"}</Link>}
          <ConfirmForm
            action={archive.bind(null, id, !r.archived)}
            confirmMsg={l(r.archived ? "restore" : "archive") + "?"}
          >
            <button className="p-2 underline">
              {l(r.archived ? "restore" : "archive")}
            </button>
          </ConfirmForm>
        </details>
      </div>
      <ShowroomReturn id={id} role={role} lang={lang}/>
      <nav className="flex gap-4 flex-wrap border-b border-edge text-sm">
        {(["profile", "maintenance", "photos", "history"] as const).map((k) =>
          k === "maintenance" && !canWork ? null : (
            <Link
              key={k}
              className={
                tab === k ? "pb-2 border-b-2 border-volt" : "pb-2 text-body"
              }
              href={"/admin/workshop/" + id + "?tab=" + k}
            >
              {l(k)}
            </Link>
          ),
        )}
      </nav>
      {tab === "profile" && (
        <>
          <div className="grid sm:grid-cols-2 gap-3">
            <section className={cardCls}>
              <h2 className="font-semibold">{l("owner")}</h2>
              {c ? (
                <>
                  <Link className="text-volt" href={"/admin/customers/" + c.id}>
                    {displayName(c)}
                  </Link>
                  <p>
                    {c.phone}
                    <br />
                    {c.email}
                    <br />
                    {c.city}
                  </p>
                </>
              ) : (
                l(r.owner)
              )}
            </section>
            <section className={cardCls}>
              <h2 className="font-semibold">{l("bikes")}</h2>
              <p>
                {bike.kenteken || "—"}
                <br />
                VIN · {bike.frame_number || "—"}
              </p>
              {!!r.imported && (
                <p>
                  {l("imported")} · {r.foreign_plate} {r.country}
                </p>
              )}
            </section>
          </div>
          {r.notes && (
            <section className={cardCls}>
              <h2>{l("notes")}</h2>
              <p className="whitespace-pre-wrap">{r.notes}</p>
            </section>
          )}
          <Link className="text-sm underline" href={"/admin/workshop/"+id+"?tab=history"}>{lang==="en"?"Mileage history":"Kilometerhistorie"}</Link>
          {canWork && jobRows(false)}
        </>
      )}
      {tab === "maintenance" && canWork && jobRows(true)}
      {tab === "photos" && (
        <section className={cardCls}>
          <h2>
            {l("photos")} ({bikePhotos(id).length})
          </h2>
          <div className="grid grid-cols-2 gap-3">
            {bikePhotos(id).map((p) => (
              <a
                key={p.id}
                href={mediaUrl(p.path)}
                target="_blank"
                rel="noopener"
              >
                <img
                  src={mediaUrl(thumbUrl(p.path))}
                  alt={bike.model}
                  className="rounded-xl"
                />
              </a>
            ))}
          </div>
        </section>
      )}
      {tab==="history"&&canSee&&<Transactions id={id} lang={lang} role={role}/>}
      {tab==="history"&&<Mileage id={id} lang={lang} canWork={canWork}/>}
      {tab === "history" && (
        <section className={cardCls}>
          <h2>{l("owner")} · {lang==="en"?"Registration dates":"Registratiedata"}</h2>
          {owners.length === 0 && <p>{l(r.owner)}</p>}
          {owners.map((o) => {
            const prev =
              canSee && o.customer_id ? customer(o.customer_id) : null;
            return (
              <p key={o.id}>
                {date(o.since)} – {o.ended ? date(o.ended) : ""} ·{" "}
                {prev ? displayName(prev) : l(o.owner)}
              </p>
            );
          })}
        </section>
      )}
    </div>
  );
}
