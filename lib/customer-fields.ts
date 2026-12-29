export const limits = {
  first_name: 60,
  last_name: 59,
  company: 120,
  phone: 40,
  email: 254,
  city: 80,
  postcode: 16,
  street: 200,
  house_number: 12,
  addition: 24,
  notes: 4000,
} as const;
export type Field = keyof typeof limits;
export type Contact = Record<Field, string>;
export type Customer = Contact & {
  id: number;
  revision: number;
  archived: number;
};
export type Summary = Pick<
  Customer,
  | "id"
  | "first_name"
  | "last_name"
  | "company"
  | "city"
  | "phone"
  | "email"
  | "archived"
>;
export type Billing = Pick<
  Customer,
  | "first_name"
  | "last_name"
  | "company"
  | "city"
  | "street"
  | "postcode"
  | "house_number"
  | "addition"
>;
export type Result =
  | { error: "missing" | "invalid" | "stale" }
  | { error: "duplicate"; matches: Summary[]; token: string }
  | { id: number; billing: Billing };

export const person = (c: Pick<Contact, "first_name" | "last_name">) =>
  [c.first_name, c.last_name].filter(Boolean).join(" ");
export const displayName = (
  c: Pick<Contact, "first_name" | "last_name" | "company">,
) => person(c) || c.company;
export const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
export function phoneKey(s: string) {
  const digits = s.replace(/\D/g, "");
  return digits.replace(/^(?:0031|31)0?(?=\d{9}$)/, "0");
}
export function matches(c: Summary, query: string) {
  const q = fold(query);
  return (
    [person(c), c.company, c.city, c.email, c.phone].some((v) =>
      fold(v).includes(q),
    ) ||
    (/^[+0-9 ().-]+$/.test(q) &&
      !!phoneKey(q) &&
      phoneKey(c.phone).includes(phoneKey(q)))
  );
}
