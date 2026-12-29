export type TimeLine = {
  description: string;
  hundredths: number;
  rate: number;
  deduct: number;
};
export type Costs = {
  parts: number;
  other: number;
  labour: number;
  time: number;
};
export type OrderTotal = Costs & { job: number };
export function totals(
  rows: { partId: number | null; qty: number; cents: number }[],
  hours: TimeLine[],
  orders: Costs[] = [],
) {
  const base = { parts: 0, other: 0, labour: 0, time: 0 };
  for (const item of rows)
    base[item.partId === null ? "other" : "parts"] += item.qty * item.cents;
  for (const line of hours) {
    base.time += line.hundredths;
    if (line.deduct)
      base.labour += Math.round((line.rate * line.hundredths) / 100);
  }
  for (const job of orders) {
    base.time += job.time;
    base.parts += job.parts;
    base.other += job.other;
    base.labour += job.labour;
  }
  return base;
}
export function sum(cost: Costs) {
  return cost.parts + cost.other + cost.labour;
}
