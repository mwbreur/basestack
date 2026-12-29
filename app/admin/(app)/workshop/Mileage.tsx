import Link from "next/link";
import { readings } from "@/lib/odometer";
import { cardCls } from "@/lib/ui";
export function Mileage({
  id,
  lang,
  canWork,
}: {
  id: number;
  lang: string;
  canWork: boolean;
}) {
  const rows = readings(id),
    en = lang === "en",
    locale = en ? "en-GB" : "nl-NL";
  return (
    <section className={cardCls}>
      <h2 className="font-semibold">
        {en ? "Mileage history" : "Kilometerhistorie"} ({rows.length})
      </h2>
      {!rows.length && <p>—</p>}
      {rows.map((r, i) => {
        const prev = rows[i + 1];
        const diff = prev ? r.km - prev.km : null;
        return (
          <div key={r.id} className="border-t border-edge pt-3 text-sm">
            <div className="grid gap-1 sm:grid-cols-4">
              <span>
                {new Date(r.recorded_at * 1000).toLocaleDateString(locale)}
              </span>
              <strong className="text-white">
                {r.reading.toLocaleString(locale)} {r.unit}
                {r.unit === "mi" && " (" + r.km.toLocaleString(locale) + " km)"}
              </strong>
              <span
                className={
                  diff != null && diff < 0 ? "text-amber-300" : "text-body"
                }
              >
                {diff == null
                  ? "—"
                  : (diff >= 0 ? "+" : "") +
                    diff.toLocaleString(locale) +
                    " km"}
              </span>
              {r.job_id ? (
                canWork ? (
                  <Link
                    className="text-volt underline"
                    href={"/admin/service/" + r.job_id}
                  >
                    {en ? "Work order" : "Werkorder"} #{r.job_id}
                  </Link>
                ) : en ? (
                  "Intake"
                ) : (
                  "Inname"
                )
              ) : r.source === "registration" ? (
                en ? (
                  "Registration"
                ) : (
                  "Registratie"
                )
              ) : en ? (
                "Manual"
              ) : (
                "Handmatig"
              )}
            </div>
            {r.reason && <p className="mt-1 text-body">{r.reason}</p>}
          </div>
        );
      })}
    </section>
  );
}
