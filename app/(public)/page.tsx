import fs from "node:fs";
import path from "node:path";
import Link from "next/link";
import { marqueeBikes, bikePhotos, listNieuws } from "@/lib/db";
import { mediaUrl, thumbUrl } from "@/lib/urls";
import { absPath } from "@/lib/absPath";
import { SaleMarquee } from "@/components/SaleMarquee";

export const dynamic = "force-dynamic"; // featured inventory must reflect admin edits immediately

const heroUpload = path.join(process.cwd(), "uploads", "hero.webp");
const brandBanner = path.join(process.cwd(), "public", "banner.jpg");
// prefer a custom-uploaded hero; otherwise fall back to the branded banner shipped in /public
const heroUrl = fs.existsSync(heroUpload) ? mediaUrl("hero.webp") : fs.existsSync(brandBanner) ? absPath("/banner.jpg") : null;

/* Small inline SVG icons — no icon dependency needed. */
const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" className="w-6 h-6 text-volt" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
);

export default function Home() {
  const bikes = marqueeBikes().map((b) => ({
    ...b,
    thumb: bikePhotos(b.id)[0]?.path ?? null,
  }));
  const nieuws = listNieuws(6);

  return (
    <>
      {/* Hero — full-bleed banner (public/banner.jpg) carries the wordmark; CTAs float over it */}
      <section className="relative w-full overflow-hidden min-h-[300px] md:min-h-[420px]">
        {heroUrl ? (
          // eslint-disable-next-line next/image/no-img-element -- media route streams from disk
          <img src={heroUrl} alt="MotoSchurink — in- en verkoop van motorfietsen" className="absolute inset-0 h-full w-full object-contain" />
        ) : (
          <div className="absolute inset-0 bg-[radial-gradient(120%_120%_at_80%_10%,#3b2a63_0%,#16161a_45%,#0b0b0d_100%)]" />
        )}
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/90 via-ink/25 to-transparent pt-16">
          <div className="mx-auto max-w-6xl px-4 pb-6 flex flex-wrap gap-3 justify-center md:justify-end animate-rise">
          <Link href="/motoren" className="px-5 py-3 rounded-lg bg-volt hover:bg-volt-dim text-white font-semibold glow-volt transition-colors">
            Bekijk motoren
          </Link>
          <Link href="/inkoop" className="px-5 py-3 rounded-lg border border-edge bg-panel/60 backdrop-blur hover:border-volt/60 text-white font-semibold transition-colors">
            Verkoop je motor →
          </Link>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 pb-16">
      {/* Featured inventory */}
      <section className="mt-8 md:mt-14">
        <div className="flex items-end justify-between mb-4">
          <h2 className="font-display text-2xl font-bold">Recentelijk <span className="text-volt">verkocht</span> / verkrijgbaar</h2>
          <Link href="/motoren" className="text-sm text-volt hover:underline whitespace-nowrap">Bekijk alle →</Link>
        </div>
        {bikes.length === 0 ? (
          <p className="text-body border border-edge rounded-xl p-8 text-center">Er zijn momenteel geen motoren te koop — kom soon terug of{" "}
          <Link href="/inkoop" className="text-volt hover:underline">koop je motor bij ons in</Link>.</p>
        ) : (
          <SaleMarquee bikes={bikes.map((b) => ({ ...b, thumb: b.thumb ? mediaUrl(thumbUrl(b.thumb)) : null }))} />
        )}
      </section>

      {/* News — managed at /admin/nieuws */}
      {nieuws.length > 0 && (
        <section className="mt-14">
          <h2 className="font-display text-2xl font-bold mb-4">Nieuws</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {nieuws.map((p) => (
              <article key={p.id} className="rounded-xl border border-edge bg-panel overflow-hidden">
                {p.image_path && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={mediaUrl(p.image_path)!} alt={p.title} className="w-full h-40 object-cover" />
                )}
                <div className="p-4">
                  <div className="text-xs text-body/70 mb-1">{new Date(p.created_at * 1000).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" })}</div>
                  <h3 className="font-display font-semibold text-white">{p.title}</h3>
                  {p.body && <p className="mt-1 text-sm text-body line-clamp-3">{p.body}</p>}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Services strip */}
      <section className="mt-14 grid gap-4 md:grid-cols-3">
        {[
          { href: "/motoren", title: "Verkoop", d: "Landelijke dekking, transparante prijzen, epoxy gecheckt op frames en suites." },
          { href: "/inkoop", title: "Inkoop", d: "Betaal direct, wij regelen de papieren en het transport." },
          { href: "/onderhoud", title: "Service", d: "APK-programma's, bandenservice, diagnostic en custom work in onze eigen workshop." },
        ].map((s) => (
          <Link key={s.href} href={s.href} className="group rounded-xl border border-edge bg-panel p-6 hover:border-volt/50 transition-colors">
            <div className="w-10 h-10 rounded-lg bg-volt/15 border border-volt/30 flex items-center justify-center mb-4 text-volt font-display font-bold">→</div>
            <h3 className="font-display font-semibold text-lg">{s.title}</h3>
            <p className="mt-1 text-sm text-body">{s.d}</p>
          </Link>
        ))}
      </section>
      </div>
    </>
  );
}