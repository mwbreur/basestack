import {stageLabel} from "@/lib/vehicle";
import Link from "next/link";
import { requireAreaPage } from "@/lib/auth";
import { hasPerm } from "@/lib/permissions";
import { getAdminLang } from "@/lib/db";
import { customers } from "@/lib/customers";
import { displayName, fold } from "@/lib/customer-fields";
import { fleet } from "@/lib/registration";
import { tr, compact } from "@/lib/vehicle";
import { btnCls, inputCls } from "@/lib/ui";
import { t } from "@/lib/admin-i18n";

export default async function Workshop({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; view?: string }>;
}) {
  const { username, role } = await requireAreaPage("vehicles");
  const lang = getAdminLang(username),
    l = tr(lang);
  const { q = "", view = "workshop" } = await searchParams;
  const names = new Map(
    (hasPerm(role, "customers")
      ? [...customers(), ...customers(true)]
      : []
    ).map((c) => [c.id, displayName(c)]),
  );
  const rows = fleet()
    .filter((b) =>
      view === "archive"
        ? b.archived
        : !b.archived && (view === "all" || b.purpose !== "stock" || !!b.job),
    )
    .map((b) => ({ ...b, name: names.get(b.customer_id ?? 0) ?? l(b.owner) }))
    .filter(
      (b) =>
        !q ||
        fold([b.make, b.model, b.year, b.name, "#"+b.id].join(" ")).includes(fold(q)) ||
        (!!compact(q) &&
          [b.kenteken, b.frame_number].some((s) =>
            compact(s || "").includes(compact(q)),
          )),
    );
  return (
    <div className="space-y-5 max-w-6xl">
      <header className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="font-display font-bold text-2xl">
          {l("workshop")} · {l("bikes")}
        </h1>
        <Link href="/admin/bikes/new?workshop=1" className={btnCls}>
          + {l("new")}
        </Link>
      </header>
      <nav className="flex flex-wrap gap-5 border-b border-edge text-sm">
        {(["workshop", "all", "archive"] as const).map((v) => (
          <Link
            className={
              view === v
                ? "pb-2 border-b-2 border-volt text-white"
                : "pb-2 text-body"
            }
            key={v}
            href={"/admin/workshop?view=" + v}
          >
            {v==="archive"?t(lang,"customer.archived"):l(v)}
          </Link>
        ))}
      </nav>
      <form className="flex gap-2">
        <input name="view" type="hidden" value={view} />
        <input
          name="q"
          defaultValue={q}
          type="search"
          placeholder={l("search")}
          aria-label={l("search")}
          className={inputCls + " min-w-0"}
        />
        <button className="border rounded-xl border-edge px-4">
          {t(lang, "service.filter")}
        </button>
      </form>
      <div className="divide-y divide-edge rounded-2xl bg-card border border-edge">
        {rows.length === 0 && <p className="p-4">{l("empty")}</p>}
        {rows.map((b) => (
          <Link
            key={b.id}
            href={"/admin/workshop/" + b.id}
            className="grid gap-1 md:grid-cols-[1fr_2fr_1.5fr_1fr_1fr] items-center p-4 hover:bg-panel text-sm [overflow-wrap:anywhere]"
          >
            <span className="font-semibold">
              {b.kenteken || b.frame_number || "#"+b.id}
            </span>
            <span className="text-white">
              {b.make} {b.model} ({b.year})
            </span>
            <span>{b.name}</span>
            <span>{b.mileage.toLocaleString("nl-NL")} km</span>
            <span className="text-volt">{b.stage?stageLabel(lang,b.stage):l(b.purpose)}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
