import Link from "next/link";
import { listBikes, bikePhotos } from "@/lib/db";
import { mediaUrl, thumbUrl } from "@/lib/urls";
import { BikeCard } from "@/components/BikeParts";

export const dynamic = "force-dynamic"; // inventory changes in the admin must show up immediately

/** Sort whitelist — prevents SQL injection via the sort parameter. */
const SORTS = ["price_asc", "price_desc", "year_desc", "year_asc", "mileage_desc"] as const;

export default async function MotorenPage({ searchParams }: { searchParams: Promise<{ sort?: string }> }) {
  const { sort } = await searchParams;
  const valid = (SORTS as readonly string[]).includes(sort ?? "") ? sort : undefined;
  const bikes = listBikes({ sort: valid }).filter((b) => !b.hidden).map((b) => ({ ...b, _thumb: bikePhotos(b.id)[0]?.path ?? null }));

  return (
    <section className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="font-display text-3xl font-bold mb-2">Motoren te <span className="text-volt">koop</span></h1>
      <p className="text-body mb-6">Filter en sorteer op prijs, bouwjaar of kilometerstand.</p>

      {/* Sort bar */}
      <div className="flex flex-wrap gap-2 mb-8">
        {([["", "Nieuwste"], ["price_asc", "Prijs ↑"], ["price_desc", "Prijs ↓"], ["year_desc", "Jaar ↓"], ["mileage_desc", "KM ↓"]] as const).map(([value, label]) => (
          <Link key={value || "none"} href={value ? `/motoren?sort=${value}` : "/motoren"}
            className={`px-3.5 py-2 rounded-lg text-sm border transition-colors ${valid === value || (!value && !sort) ? "bg-volt text-white border-volt" : "bg-panel text-body border-edge hover:text-white"}`}>
            {label}
          </Link>
        ))}
      </div>

      {bikes.length === 0 ? (
        <p className="text-center text-body border border-edge rounded-xl py-16">Geen motoren gevonden in de voorraad. Checklater snel opnieuw of{" "}
        <Link href="/inkoop" className="text-volt hover:underline">lever ons een motor in</Link>.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {bikes.map((b) => (
            <BikeCard key={b.id} bike={b} thumb={b._thumb ? mediaUrl(thumbUrl(b._thumb)) : null} />
          ))}
        </div>
      )}
    </section>
  );
}