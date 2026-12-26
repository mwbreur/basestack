import { site, brandParts } from "@/lib/site";

/**
 * Two-tone admin wordmark driven by the `site_name` setting
 * (admin → Website-instellingen → Huisstijl). The name is fully owner-configurable:
 * "MotoSchurink" renders as Moto + volt-colored Schurink, a single-word brand like
 * "Lego" renders whole without an accent split. Replaces the previously hardcoded
 * `Moto<span>Schurink</span>` chrome so a fresh install selling anything (not just
 * motors) can brand the admin shell with its own name.
 */
export default function BrandLogo({ className = "" }: { className?: string }) {
  const { head, accent } = brandParts(site.name);
  return (
    <div className={className}>
      {head}
      {accent ? <span className="text-volt">{accent}</span> : null}
    </div>
  );
}