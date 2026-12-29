import {stageLabel} from "@/lib/vehicle";
import { history } from "@/lib/orders";
import { hasPerm } from "@/lib/permissions";
import { tr } from "@/lib/vehicle";
import { db } from "@/lib/db";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAreaPage } from "@/lib/auth";
import { getAdminLang } from "@/lib/db";
import { customer } from "@/lib/customers";
import { displayName, person } from "@/lib/customer-fields";
import { t } from "@/lib/admin-i18n";
import { btnCls, cardCls } from "@/lib/ui";
import { ConfirmForm } from "@/components/ConfirmForm";
import { CustomerForm } from "../CustomerForm";
import { archiveAction } from "../actions";

export default async function Profile({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edit?: string; stale?: string; tab?: string }>;
}) {
  const { username, role } = await requireAreaPage("customers");
  const lang = getAdminLang(username);
  const l = (k: string) => t(lang, "customer." + k);
  const { id } = await params;
  const query = await searchParams;
  const title =
    "font-display font-bold text-2xl md:text-3xl text-white [overflow-wrap:anywhere]";
  if (id === "new")
    return (
      <div className="max-w-3xl space-y-5">
        <h1 className={title}>{l("add")}</h1>
        <CustomerForm lang={lang} />
      </div>
    );
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) notFound();
  const c = customer(Number(id));
  if (!c) notFound();
  if (query.edit === "1" && !c.archived)
    return (
      <div className="max-w-3xl space-y-5">
        <h1 className={title}>{l("editTitle")}</h1>
        <CustomerForm lang={lang} record={c} />
      </div>
    );
  const work = hasPerm(role, "jobs"),
    money = hasPerm(role, "invoices");
  const jobs = history(c.id);
  const tab = query.tab ?? "profile";
  const v = tr(lang);
  const invoices = jobs.filter((j) => !!j.invoice);
  const vehicles = db
    .prepare(
      `SELECT b.id,b.make,b.model,b.kenteken,MAX(o.ended IS NULL) current FROM bike_owners o JOIN bikes b ON b.id=o.bike_id WHERE o.customer_id=? GROUP BY b.id ORDER BY current DESC,b.id DESC`,
    )
    .all(c.id) as {
    id: number;
    make: string;
    model: string;
    kenteken: string;
    current: number;
  }[];
  return (
    <div className="max-w-3xl space-y-5 [overflow-wrap:anywhere]">
      <Link
        className="text-sm text-body hover:text-white"
        href={c.archived ? "/admin/customers?archive=1" : "/admin/customers"}
      >
        ← {l("back")}
      </Link>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className={title}>{displayName(c)}</h1>
        {!c.archived && work && (
          <Link
            href={"/admin/service?customer=" + id + "#create"}
            className="text-volt"
          >
            + {v("job")}
          </Link>
        )}
        {!c.archived && (
          <Link className={btnCls} href={"/admin/customers/" + id + "?edit=1"}>
            {l("edit")}
          </Link>
        )}
      </div>
      {query.stale && <p role="alert">{l("stale")}</p>}
      {!!c.archived && <p className="text-amber-200">{l("archivedInfo")}</p>}
      <nav className="flex flex-wrap gap-4 border-b border-edge text-sm">
        {(["profile", "bikes", "jobs", "invoices"] as const).map((k) =>
          (k === "jobs" && !work) || (k === "invoices" && !money) ? null : (
            <Link
              key={k}
              href={"/admin/customers/" + id + "?tab=" + k}
              className={
                tab === k
                  ? "text-white border-b-2 border-volt pb-2"
                  : "text-body pb-2"
              }
            >
              {v(k)}{" "}
              {k === "jobs"
                ? jobs.length
                : k === "bikes"
                  ? vehicles.length
                  : k === "invoices"
                    ? invoices.length
                    : ""}
            </Link>
          ),
        )}
      </nav>
      {tab === "profile" && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <section className={cardCls}>
              <h2 className="font-semibold text-white">{l("contact")}</h2>
              {!!person(c) && c.company && <p>{c.company}</p>}
              {c.phone && (
                <a
                  className="block hover:underline"
                  href={"tel:" + c.phone.replace(/[^+0-9]/g, "")}
                >
                  {c.phone}
                </a>
              )}
              {c.email && (
                <a
                  className="block hover:underline"
                  href={
                    "mailto:" + encodeURIComponent(c.email).replace("%40", "@")
                  }
                >
                  {c.email}
                </a>
              )}
              {!c.phone && !c.email && <p>—</p>}
            </section>
            <section className={cardCls}>
              <h2 className="font-semibold text-white">{l("address")}</h2>
              <p>
                {[c.street, c.house_number, c.addition]
                  .filter(Boolean)
                  .join(" ") || "—"}
                <br />
                {[c.postcode, c.city].filter(Boolean).join(" ")}
              </p>
            </section>
          </div>
          {c.notes && (
            <section className={cardCls}>
              <h2 className="font-semibold text-white">{l("notes")}</h2>
              <p className="whitespace-pre-wrap">{c.notes}</p>
            </section>
          )}
        </>
      )}
      {(tab === "bikes" || tab === "profile") && (
        <section className={cardCls}>
          <div className="flex flex-wrap gap-3 justify-between">
            <h2 className="font-semibold">
              {tr(lang)("bikes")} ({vehicles.length})
            </h2>
            {!c.archived && (
              <Link
                className="text-volt"
                href={"/admin/bikes/new?workshop=1&customer=" + c.id}
              >
                + {tr(lang)("new")}
              </Link>
            )}
          </div>
          {vehicles.slice(0, tab === "profile" ? 2 : undefined).map((v) => (
            <Link
              className="block underline"
              key={v.id}
              href={"/admin/workshop/" + v.id}
            >
              {v.make} {v.model} · {v.kenteken || "#"+v.id}{" "}
              {!v.current && "(" + tr(lang)("old") + ")"}
            </Link>
          ))}
        </section>
      )}
      {tab === "jobs" && work && (
        <section className={cardCls}>
          <h2>
            {v("jobs")} ({jobs.length})
          </h2>
          {jobs.map((j) => (
            <Link
              className="block border-t border-edge pt-2 hover:text-volt"
              key={j.id}
              href={"/admin/service/" + j.id}
            >
              #{j.id} · {stageLabel(lang,j.status??"—")} · {j.description}
            </Link>
          ))}
        </section>
      )}
      {tab === "invoices" && money && (
        <section className={cardCls}>
          <h2>
            {v("invoices")} ({invoices.length})
          </h2>
          {invoices.map((j) => (
            <div key={j.id}>
              <Link
                className="underline"
                href={"/admin/service/" + j.id + "/factuur"}
              >
                {j.number ?? "Concept #" + j.invoice} · {v("job")} #{j.id}
              </Link>
              {!!j.credited && (
                <Link
                  className="ml-3 underline"
                  href={"/admin/service/" + j.id + "/factuur?credit=1"}
                >
                  Credit
                </Link>
              )}
            </div>
          ))}
        </section>
      )}
      {tab === "profile" && (
        <ConfirmForm
          action={archiveAction.bind(null, c.id, c.revision, !c.archived)}
          confirmMsg={l(c.archived ? "restore" : "confirmArchive")}
        >
          <button className="text-sm rounded-xl border border-edge hover:bg-panel px-4 py-2">
            {l(c.archived ? "restore" : "archive")}
          </button>
        </ConfirmForm>
      )}
    </div>
  );
}
