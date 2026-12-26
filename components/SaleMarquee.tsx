import { BikeCard } from "./BikeParts";
import type { BikeRow } from "@/lib/db";
import { t, type PublicLang } from "@/lib/public-i18n";

/**
 * Auto-scrolling "for sale" bar. Pure CSS animation (no client JS): the track
 * holds two identical halves and slides -50%, so the loop is seamless as long
 * as one half is at least as wide as the viewport — guaranteed by repeating the
 * list enough times (computed server-side from the data, so SSR output matches).
 * Hover pauses; prefers-reduced-motion disables the animation.
 */

const CARD_W = 408; // estimated tile width incl. gap, 20% larger than the 340px baseline
const HALF_TARGET_PX = 2560; // covers ultra-wide desktops without gaps

export function SaleMarquee({ bikes, lang }: { bikes: (BikeRow & { thumb?: string | null })[]; lang: PublicLang }) {
  const n = bikes.length;
  if (n === 0) return null;

  const copiesPerHalf = Math.max(1, Math.ceil(HALF_TARGET_PX / (n * CARD_W)));
  const halfTiles: (BikeRow & { thumb?: string | null })[] = [];
  for (let c = 0; c < copiesPerHalf; c++) halfTiles.push(...bikes);
  // duration scales with content width so speed stays constant (~4.2s per tile)
  const seconds = Math.max(25, Math.round(n * copiesPerHalf * 4.2));

  return (
    <div className="marquee-viewport relative overflow-hidden border-b-4 border-volt" aria-label={t(lang, "bikes.title")}>
      <div
        className="marquee-track flex w-max"
        style={{ animationDuration: `${seconds}s` }}
      >
        {[0, 1].map((half) => (
          <div key={half} className="flex gap-5 pr-5 shrink-0" aria-hidden={half === 1}>
            {halfTiles.map((b, i) => (
              <div key={`${half}-${i}`} className="marquee-tile w-[336px] md:w-[384px] shrink-0">
                <BikeCard bike={b} thumb={b.thumb ?? null} large />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
