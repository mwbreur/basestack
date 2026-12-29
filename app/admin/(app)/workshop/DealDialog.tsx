"use client";
import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { btnCls, inputCls } from "@/lib/ui";
import { tr, stageLabel } from "@/lib/vehicle";
import type { DealModel } from "@/lib/deals";
import type { Summary } from "@/lib/customer-fields";
import type { AdminLang } from "@/lib/admin-i18n";
import { ChooseCustomer } from "../customers/ChooseCustomer";
type Order = DealModel["orders"][number];
function Line({ item, en }: { item: Order["items"][number]; en: boolean }) {
  const [source, set] = useState("");
  const l = (a: string, b: string) => (en ? a : b);
  return (
    <div className="space-y-2 border-t border-edge pt-2">
      <label>
        {item.qty} × {item.label}
        {item.partId ? " · " + l("Stock", "Voorraad") + " " + item.stock : ""}
        <select
          name={"line_" + item.id}
          className={inputCls}
          required
          value={source}
          onChange={(e) => set(e.target.value)}
        >
          <option value="">
            {l("How should this line be handled?", "Kies afhandeling")}
          </option>
          <option value="skip">
            {l("Exclude from costs", "Niet meenemen")}
          </option>
          {item.partId ? (
            <>
              <option value="stock">
                {l("Take from stock", "Uit voorraad")}
              </option>
              <option value="supplier">
                {l("Pending supplier delivery", "In afwachting van levering")}
              </option>
            </>
          ) : (
            <option value="cost">
              {l("Include as other cost", "Als overige kosten opnemen")}
            </option>
          )}
        </select>
      </label>
      {source && source !== "skip" && (
        <label>
          {item.partId
            ? l("Unit cost incl. VAT", "Inkoop per stuk incl. btw")
            : l("Internal cost per unit", "Interne kosten per eenheid")}
          <input
            className={inputCls}
            type="number"
            step=".01"
            min="0"
            max="5000000"
            required
            name={"unit_" + item.id}
            defaultValue={item.cents ? item.cents / 100 : ""}
          />
        </label>
      )}
    </div>
  );
}
function Handling({
  order: o,
  lang,
  canWork,
}: {
  order: Order;
  lang: AdminLang;
  canWork: boolean;
}) {
  const [choice, set] = useState("");
  const en = lang === "en",
    l = (a: string, b: string) => (en ? a : b);
  return (
    <div className="rounded-xl border border-edge p-3 space-y-3">
      <label>
        {tr(lang)("job")} #{o.id} · {stageLabel(lang, o.stage ?? "—")}
        <select
          className={inputCls}
          name={"job_" + o.id}
          required
          value={choice}
          onChange={(e) => set(e.target.value)}
        >
          <option value="">
            {l("Choose how to handle this order", "Kies afhandeling")}
          </option>
          <option value="keep">
            {l("Keep as customer work", "Als klantwerkorder behouden")}
          </option>
          {canWork && (
            <option value="finish">
              {l("Mark ready for customer", "Gereed melden voor klant")}
            </option>
          )}
          {canWork && !o.invoice && (
            <option value="cancel">
              {l("Cancel and review costs", "Annuleren en kosten beoordelen")}
            </option>
          )}
        </select>
      </label>
      {choice === "cancel" ? (
        <>
          <p className="text-amber-200">
            {l(
              "The original order becomes read-only. Selected lines go to a new internal order.",
              "De oorspronkelijke werkorder wordt alleen-lezen. Gekozen regels gaan naar een nieuwe interne werkorder.",
            )}
          </p>
          {o.items.map((i) => (
            <Line item={i} en={en} key={i.id} />
          ))}
        </>
      ) : (
        <p className="text-body">
          {l(
            "Customer costs and invoices stay separate.",
            "Klantkosten en facturen blijven apart.",
          )}
        </p>
      )}
    </div>
  );
}
export function DealDialog({
  model: m,
  rows,
  lang,
  name,
  owner,
  action,
  start,
  canWork,
  id,
}: {
  model: DealModel;
  rows: Summary[];
  lang: AdminLang;
  name: string;
  owner: string;
  action: (f: FormData) => Promise<{ error: string } | void>;
  start: boolean;
  canWork: boolean;
  id: number;
}) {
  const [open, set] = useState(false),
    ref = useRef<HTMLDialogElement>(null);
  const [who, pick] = useState<number | null>(null);
  const [amount, price] = useState(m.sale && m.ask ? String(m.ask / 100) : "");
  const [purchase, buy] = useState(
    m.purchase === null ? "" : String(m.purchase / 100),
  );
  const en = lang === "en",
    l = (a: string, b: string) => (en ? a : b);
  const fmt = (n: number) =>
    new Intl.NumberFormat(en ? "en-GB" : "nl-NL", {
      style: "currency",
      currency: m.currency,
    }).format(n / 100);
  const title = m.sale
    ? l("Sell motorcycle", "Motor verkopen")
    : l("Purchase / trade-in", "Overnemen / Inruilen");
  const blocked = m.sale && (m.open.length > 0 || m.pending);
  useEffect(() => {
    if (start) set(true);
  }, [start]);
  useEffect(() => {
    if (open && !ref.current?.open) ref.current?.showModal();
  }, [open]);
  const close = () => {
    set(false);
    pick(null);
    price(m.sale && m.ask ? String(m.ask / 100) : "");
    buy(m.purchase === null ? "" : String(m.purchase / 100));
  };
  return (
    <>
      <button
        type="button"
        className="block p-2 text-volt underline"
        onClick={() => set(true)}
      >
        {title}
      </button>
      {open &&
        createPortal(
          <dialog
            ref={ref}
            onCancel={close}
            className="m-auto w-[calc(100%-1.5rem)] max-w-lg max-h-[92dvh] rounded-2xl bg-ink border border-edge p-5 text-white backdrop:bg-black/70 text-sm"
            aria-labelledby="deal-title"
          >
            <div className="flex items-start justify-between mb-4 gap-3">
              <div>
                <h2 id="deal-title" className="font-display font-bold text-xl">
                  {title}
                </h2>
                <p>{name}</p>
                <p className="text-body">
                  {tr(lang)("owner")} · {owner}
                </p>
              </div>
              <button
                type="button"
                aria-label={l("Close", "Sluiten")}
                className="text-xl"
                onClick={close}
              >
                ×
              </button>
            </div>
            {blocked ? (
              <div className="space-y-3">
                {m.open.length > 0 && (
                  <p>
                    {l(
                      "Finish or cancel open internal orders before selling.",
                      "Rond open interne werkorders af of annuleer ze voor verkoop.",
                    )}{" "}
                    {m.open.map((job) => (
                      <Link
                        className="underline"
                        key={job}
                        href={"/admin/service/" + job}
                      >
                        {" "}
                        #{job}
                      </Link>
                    ))}
                  </p>
                )}
                {m.pending && (
                  <p>
                    {l(
                      "Receive or remove pending parts first.",
                      "Ontvang of verwijder eerst de openstaande onderdelen.",
                    )}{" "}
                    <Link className="underline" href="/admin/parts#orders">
                      {l("Parts", "Onderdelen")}
                    </Link>
                  </p>
                )}
                <Link
                  className="block underline"
                  href={"/admin/bikes/" + id + "/edit"}
                >
                  {l("View costs", "Kosten bekijken")}
                </Link>
              </div>
            ) : (
              <ActionForm preserve action={action} className="space-y-2">
                <input type="hidden" name="stamp" value={m.stamp} />
                {m.sale ? (
                  <input type="hidden" name="kind" value="sale" />
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label>
                      {l("Acquisition type", "Type overname")}
                      <select className={inputCls} name="kind">
                        <option value="purchase">
                          {l("Purchase", "Inkoop")}
                        </option>
                        <option value="trade">{l("Trade-in", "Inruil")}</option>
                      </select>
                    </label>
                    <label>
                      {tr(lang)("purpose")}
                      <select className={inputCls} name="destination">
                        {(
                          ["stock", "workshop", "personal", "parts"] as const
                        ).map((k) => (
                          <option key={k} value={k}>
                            {tr(lang)(k)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                  <label>
                    {m.sale
                      ? l("Sale price", "Verkoopprijs")
                      : l("Purchase price", "Aankoopprijs")}{" "}
                    ({m.currency})
                    <input
                      type="number"
                      name="amount"
                      className={inputCls}
                      required
                      min={m.sale ? 0.01 : 0}
                      max="5000000"
                      step=".01"
                      value={amount}
                      onChange={(e) => price(e.target.value)}
                    />
                  </label>
                  <label>
                    {m.sale
                      ? l("Sale date", "Verkoopdatum")
                      : l("Acquisition date", "Datum overname")}
                    <input
                      type="date"
                      name="day"
                      required
                      className={inputCls}
                      min={m.minDay ?? "1900-01-01"}
                      max={m.day}
                      defaultValue={m.day}
                    />
                  </label>
                </div>
                {m.sale ? (
                  <>
                    {m.purchase === null && (
                      <label className="block">
                        {l(
                          "Original purchase price",
                          "Oorspronkelijke aankoopprijs",
                        )}{" "}
                        ({m.currency})
                        <input
                          className={inputCls}
                          type="number"
                          name="purchase"
                          min="0"
                          max="5000000"
                          step=".01"
                          required
                          value={purchase}
                          onChange={(e) => buy(e.target.value)}
                        />
                      </label>
                    )}
                    <div className="p-3 bg-panel rounded-xl grid grid-cols-[1fr_auto] gap-2 tabular-nums">
                      <span>{l("Purchase price", "Aankoopprijs")}</span>
                      <span>
                        {purchase ? fmt(Math.round(+purchase * 100)) : "—"}
                      </span>
                      <span>{l("Costs", "Kosten")}</span>
                      <span>{fmt(m.expenses)}</span>
                      <strong>
                        {l("Realised margin", "Gerealiseerde winst")}
                      </strong>
                      <strong>
                        {amount && purchase
                          ? fmt(
                              Math.round(+amount * 100) -
                                Math.round(+purchase * 100) -
                                m.expenses,
                            )
                          : "—"}
                      </strong>
                    </div>
                    <p>
                      {l("New owner (optional)", "Nieuwe eigenaar (optioneel)")}
                    </p>
                    <ChooseCustomer
                      rows={rows}
                      value={who}
                      change={pick}
                      lang={lang}
                    />
                    <p className="text-body">
                      {l(
                        "Removes the motorcycle from inventory and the website. It stays available for service.",
                        "De motor verdwijnt uit de voorraad en van de website en blijft beschikbaar voor onderhoud.",
                      )}
                    </p>
                  </>
                ) : (
                  <>
                    {m.open.map((job) => (
                      <label key={job} className="block">
                        <input
                          type="checkbox"
                          required
                          name={"retain_" + job}
                        />{" "}
                        {l(
                          "Keep open internal work order",
                          "Open interne werkorder behouden",
                        )}{" "}
                        #{job}
                      </label>
                    ))}
                    {m.orders.map((o) => (
                      <Handling
                        order={o}
                        lang={lang}
                        key={o.id}
                        canWork={canWork}
                      />
                    ))}
                    {canWork && (
                      <label className="block">
                        <input type="checkbox" name="continue" />{" "}
                        {l(
                          "Continue on a new internal work order",
                          "Werkzaamheden intern voortzetten",
                        )}
                      </label>
                    )}
                    <p className="text-body">
                      {l(
                        "Motoschurink becomes the owner. The motorcycle stays hidden until you publish it.",
                        "Motoschurink wordt eigenaar. De motor blijft verborgen tot je hem publiceert.",
                      )}
                    </p>
                  </>
                )}
                <div className="flex flex-wrap gap-3 justify-end items-center">
                  <button type="button" onClick={close}>
                    {l("Cancel", "Annuleren")}
                  </button>
                  <button type="submit" className={btnCls}>
                    {m.sale
                      ? l("Confirm sale", "Verkoop bevestigen")
                      : l("Confirm acquisition", "Overname bevestigen")}
                  </button>
                </div>
              </ActionForm>
            )}
          </dialog>,
          document.body,
        )}
    </>
  );
}
