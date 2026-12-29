export const firstYear = 1900;
export const currentYear = () =>
  Number(
    new Intl.DateTimeFormat("en", {
      year: "numeric",
      timeZone: "Europe/Amsterdam",
    }).format(new Date()),
  );
export function productionYear(value: unknown) {
  const year = Number(value);
  return typeof value === "string" &&
    /^\d{4}$/.test(value) &&
    year >= firstYear &&
    year <= currentYear()
    ? year
    : null;
}
export function yearMessage(lang: string, max = currentYear()) {
  return lang === "en"
    ? `Choose a production year from ${firstYear} to ${max}.`
    : `Kies een bouwjaar van ${firstYear} t/m ${max}.`;
}
export const commonMakes = [
  "Aprilia",
  "Benelli",
  "Beta",
  "BMW",
  "BSA",
  "Buell",
  "Can-Am",
  "CFMOTO",
  "Ducati",
  "Fantic",
  "GasGas",
  "Harley-Davidson",
  "Honda",
  "Husqvarna",
  "Indian",
  "Kawasaki",
  "KTM",
  "Kymco",
  "Moto Guzzi",
  "Moto Morini",
  "MV Agusta",
  "Norton",
  "Peugeot",
  "Piaggio",
  "Royal Enfield",
  "Suzuki",
  "SYM",
  "Triumph",
  "Vespa",
  "Voge",
  "Yamaha",
  "Zero",
];
export const cleanName = (s: string) => s.trim().replace(/\s+/gu, " ");
export const makeKey = (s: string) =>
  cleanName(s).toLowerCase().replace(/[\s-]/g, "");
export function makeList(names: string[]) {
  const map = new Map<string, string>();
  for (const name of [...commonMakes, ...names]) {
    const key = makeKey(name);
    if (key && !map.has(key)) map.set(key, cleanName(name));
  }
  return [...map.values()].sort((a, b) => a.localeCompare(b, "nl"));
}
export function photoError(files: File[], lang: string) {
  const en = lang === "en";
  if (files.length > 6)
    return en
      ? "Select at most 6 photos per save."
      : "Kies maximaal 6 foto’s per keer.";
  if (files.reduce((n, f) => n + f.size, 0) > 45 * 1024 * 1024)
    return en
      ? "These photos exceed 45 MB in total. Remove a photo or choose smaller files."
      : "De foto’s zijn samen groter dan 45 MB. Verwijder een foto of kies kleinere bestanden.";
  for (const f of files) {
    if (
      ![
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/gif",
        "image/avif",
      ].includes(f.type)
    )
      return (
        f.name +
        (en
          ? " — Choose a JPEG, PNG, WebP, GIF or AVIF image."
          : " — Kies een JPEG-, PNG-, WebP-, GIF- of AVIF-afbeelding.")
      );
    if (f.size < 1000 || f.size > 25 * 1024 * 1024)
      return (
        f.name +
        (en
          ? " — Each photo must be between 1 KB and 25 MB."
          : " — Elke foto moet tussen 1 kB en 25 MB zijn.")
      );
  }
  return "";
}
