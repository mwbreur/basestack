import { InkoopForm } from "@/components/InkoopForm";

export const metadata = { title: "Motor inkoop — MotoSchurink" };

export default function InkoopPage() {
  return (
    <section className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="font-display text-3xl md:text-4xl font-bold mb-2">
        Uw <span className="text-volt">motor</span> verkopen?
      </h1>
      <p className="text-body mb-8">
        Vul onderstaande gegevens in — binnen één werkdag ontvang je een waardevoorstel (vrijblijvend),
        en bij akkoord wordt het bedrag direct op je rekening overgemaakt.
      </p>

      {/* Steps strip */}
      <ol className="mb-8 grid gap-2 text-sm text-body">
        {[
          "1 · Vul het formulier + foto's in (duurt ~2 minuten)",
          "2 · Ontvang een waardebepaling — grotendeels geautomatiseerd, zonder afspraak",
          "3 · Accepteer het voorstel en lever de motor bij onze workshop af",
          "4 · Betaling vindt plaats bij oplevering",
        ].map((s) => (
          <li key={s} className="rounded-lg border border-edge bg-panel px-4 py-2.5">{s}</li>
        ))}
      </ol>

      <InkoopForm />
    </section>
  );
}
