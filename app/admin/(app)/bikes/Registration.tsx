"use client";
import { useState, type ReactNode } from "react";
import { type Summary } from "@/lib/customer-fields";
import { type AdminLang, t } from "@/lib/admin-i18n";
import { inputCls, cardCls } from "@/lib/ui";
import { type Reg, plate, tr } from "@/lib/vehicle";
import { ChooseCustomer } from "../customers/ChooseCustomer";

export function Registration({
  r,
  lang,
  rows,
  stockFields,
  pricing,
  vin,
  number,
  hidden,
  existing,
}: {
  r: Reg;
  lang: AdminLang;
  rows: Summary[] | null;
  stockFields: ReactNode;
  pricing: ReactNode;
  vin: string;
  number: string;
  hidden: boolean;
  existing: boolean;
}) {
  const l = tr(lang);
  const [owner, setOwner] = useState(r.owner);
  const [purpose, setPurpose] = useState(r.purpose);
  const [customer, pick] = useState(r.customer_id);
  const [imported, toggle] = useState(!!r.imported);
  const [published, publish] = useState(!hidden);
  const company = owner === "company";
  const stock = company && purpose === "stock";
  const dismantling = company && purpose === "parts";
  return (
    <>
      <section id="ownership" className={cardCls}>
        <input type="hidden" name="revision" value={r.revision} />
        <div className="grid gap-3 sm:grid-cols-2 text-sm">
          <label>
            {l("owner")}
            <select
              name="owner"
              className={inputCls}
              value={owner}
              onChange={(e) => {
                const v = e.target.value as Reg["owner"];
                setOwner(v);
                if (v !== "company") {
                  setPurpose("workshop");
                  publish(false);
                }
              }}
            >
              {(["company", "customer", "unknown"] as const).map((v) => (
                <option
                  key={v}
                  disabled={
                    (existing &&
                      (v === "company") !== (r.owner === "company")) ||
                    (!rows && (existing ? v !== r.owner : v === "company"))
                  }
                  value={v}
                >
                  {l(v)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {l("purpose")}
            <select
              name="purpose"
              className={inputCls}
              value={purpose}
              onChange={(e) => {
                setPurpose(e.target.value as Reg["purpose"]);
              }}
            >
              {(["stock", "workshop", "personal", "parts"] as const).map(
                (v) => (
                  <option
                    key={v}
                    value={v}
                    disabled={!company && v !== "workshop"}
                  >
                    {l(v)}
                  </option>
                ),
              )}
            </select>
          </label>
        </div>
        {owner === "customer" && rows && (
          <ChooseCustomer
            lang={lang}
            rows={rows}
            value={customer}
            change={pick}
          />
        )}
        <div className="grid gap-3 sm:grid-cols-2 text-sm">
          <label>
            {t(lang, "bikes.plateLabel")} {!dismantling && !imported && "*"}
            <input
              name="kenteken"
              defaultValue={plate(number)}
              required={!dismantling && !imported}
              maxLength={20}
              className={inputCls + " uppercase"}
              placeholder="12-AB-CD"
              onBlur={(e) => (e.target.value = plate(e.target.value))}
            />
          </label>
          <label>
            {t(lang, "bikes.frameLabel")} (VIN){" "}
            {!dismantling && imported && "*"}
            <input
              name="frame_number"
              defaultValue={vin}
              required={!dismantling && imported}
              maxLength={100}
              className={inputCls + " uppercase"}
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-4 text-sm">
          <label>
            <input
              type="checkbox"
              name="imported"
              checked={imported}
              disabled={!!r.imported}
              onChange={(e) => toggle(e.target.checked)}
            />{" "}
            {l("imported")}
          </label>
          {stock && (
            <label>
              <input
                type="checkbox"
                name="publish"
                checked={published}
                onChange={(e) => publish(e.target.checked)}
              />{" "}
              {l("publish")}
              <span className="block text-xs text-body">
                {published
                  ? lang === "en"
                    ? "Visible after saving. Enter an asking price of at least 50."
                    : "Zichtbaar na opslaan. Vul een vraagprijs van minimaal 50 in."
                  : lang === "en"
                    ? "Hidden after saving."
                    : "Verborgen na opslaan."}
              </span>
            </label>
          )}
          {dismantling && (
            <p>
              {lang === "en"
                ? "Registration and VIN are optional. An internal number identifies this motorcycle."
                : "Kenteken en VIN zijn optioneel. De motor krijgt een intern nummer."}
            </p>
          )}
          {!stock && <span>{l("photoHint")}</span>}
        </div>
        <fieldset hidden={!imported} disabled={!imported}>
          <div className="grid gap-3 sm:grid-cols-2 text-sm">
            <label>
              {l("foreign")}
              <input
                name="foreign_plate"
                maxLength={30}
                defaultValue={r.foreign_plate}
                className={inputCls}
              />
            </label>
            <label>
              {l("country")}
              <input
                name="country"
                list="origin-countries"
                maxLength={80}
                defaultValue={r.country}
                className={inputCls}
              />
            </label>
          </div>
          <datalist id="origin-countries">
            {[
              "NL",
              "BE",
              "DE",
              "FR",
              "IT",
              "GB",
              "ES",
              "AT",
              "CH",
              "US",
              "JP",
              "PL",
              "DK",
              "SE",
            ].map((code) => (
              <option
                key={code}
                value={new Intl.DisplayNames([lang], { type: "region" }).of(
                  code,
                )}
              />
            ))}
          </datalist>
        </fieldset>
      </section>
      <fieldset className="min-w-0" hidden={!company} disabled={!company}>
        {pricing}
      </fieldset>
      <fieldset className="min-w-0" hidden={!stock} disabled={!stock}>
        {stockFields}
      </fieldset>
    </>
  );
}
