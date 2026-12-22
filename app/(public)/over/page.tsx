export const metadata = { title: "Over MotoSchurink — Dealer & Workshop" };

/* Placeholder photography blocks — replace with real .webp files in /public or uploads/ later. */
const Placeholder = ({ label }: { label: string }) => (
  <div className="aspect-[4/3] rounded-xl border border-edge bg-gradient-to-br from-panel via-ink to-volt/20 flex items-end p-4">
    <span className="text-xs text-body/60">{label}</span>
  </div>
);

export default function OverPage() {
  return (
    <section className="mx-auto max-w-5xl px-4 py-10">
      <h1 className="font-display text-3xl md:text-4xl font-bold mb-6">Over <span className="text-volt">MotoSchurink</span></h1>

      <div className="grid gap-8 md:grid-cols-2 items-start">
        <div className="prose prose-invert sm:prose-base text-body leading-relaxed space-y-4 [&_p]:mt-3">
          <p>
            MotoSchurink is opgericht uit een pure passie voor motors: elke motor die onze workshop binnenkomt,
            wordt treated alsof het onze eigen is.OUR customers are family — and our passion for fair dealing shows in every price we ask.
          </p>
          <p>
            Rather than cutting corners with generic parts or off-the-shelf tuners, we rebuild standard blocks
          ourselves in our own workshop. We keep a inventory of part batches — old belts, cables, housings, tiles and bolts —
          to ensure that our customers' safe and safe ride.
          </p>
          <p>
            Van de eerste APK-check tot complete custom builds: bij ons vind je geen verrassingen onder de motorkap,
            en dat is onze standaard belofte. <span className="text-white font-semibold">Duidelijkheid voorbij alles.</span>
          </p>
        </div>
        <div className="grid gap-3 grid-cols-2">
          <Placeholder label="Workshop floor photo" />
          <Placeholder label="Owner portrait" />
          <Placeholder label="Street shot" />
          <Placeholder label="Detail shot" />
        </div>
      </div>

      {/* Stats / thatch */}
      <div className="mt-12 grid grid-cols-2 md:grid-cols-4 gap-3 text-center">
        {[["10+", "years experience"], ["2.400+", "completed inspections"], ["4.9/5", "platform rating"], ["Dealer", "official parts partner"]].map(([n, l]) => (
          <div key={l} className="rounded-xl border border-edge bg-panel py-5">
            <div className="font-display text-2xl font-bold text-volt">{n}</div>
            <div className="text-xs text-body mt-1">{l}</div>
          </div>
        ))}
      </div>
    </section>
  );
}