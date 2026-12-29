"use client";
import { useState } from "react";
import { IntakePhotos } from "@/components/IntakePhotos";
import { ReadingFields } from "@/components/ReadingFields";
import { ActionForm } from "@/components/ActionForm";
import { ChooseCustomer } from "../customers/ChooseCustomer";
import { orderAction } from "./order-actions";
import { type Intake, type choices } from "@/lib/orders";
import { type ServiceJobRow } from "@/lib/db";
import { type AdminLang, t } from "@/lib/admin-i18n";
import { displayName, fold } from "@/lib/customer-fields";
import { tr, compact } from "@/lib/vehicle";
import { inputCls, btnCls, cardCls } from "@/lib/ui";

export function OrderForm({
  lang,
  rows,
  bikes,
  start,
  client,
  templates = [],
  record,
  link,
  locked = false,
}: ReturnType<typeof choices> & {
  lang: AdminLang;
  start?: number;
  client?: number;
  templates?: { id: number; name: string; item_count: number }[];
  record?: ServiceJobRow;
  link?: Intake;
  locked?: boolean;
}) {
  const l = tr(lang);
  const first = bikes.find((b) => b.id === (record?.bike_id ?? start));
  const [bike, select] = useState(first?.id ?? 0);
  const [who, pick] = useState(
    record ? (link?.customer_id ?? null) : client || first?.customer || null,
  );
  const [internal, set] = useState(
    record ? !!link?.internal : !client && !!first?.company,
  );
  const [manualType, setManualType] = useState(false);
  const [q, search] = useState("");
  const recorded = record?.bike_id != null && link?.reading != null;
  const fixed = locked || (!!record && !rows);
  const [name, rename] = useState(record?.customer_name ?? "");
  const label = (b: (typeof bikes)[number]) => {
    const c = rows?.find((row) => row.id === b.customer);
    return b.label + (c ? " · " + displayName(c) : "");
  };
  function choose(id: number) {
    const b = bikes.find((b) => b.id === id);
    select(id);
    pick(b?.customer ?? (client || null));
    if (!manualType) set(!!b?.company && !client);
    rename("");
    search("");
  }
  const filtered = bikes.filter(
    (b) =>
      !q ||
      fold(label(b)).includes(fold(q)) ||
      (!!compact(q) && compact(label(b)).includes(compact(q))),
  );
  return (
    <ActionForm
      preserve
      action={orderAction.bind(null, record?.id ?? 0)}
      className={cardCls}
    >
      <input type="hidden" name="revision" value={link?.revision ?? 0} />
      {!record && (
        <h2 className="font-semibold">{t(lang, "service.newJobTitle")}</h2>
      )}
      <input type="hidden" name="bike_id" value={bike || ""} />
      <input
        type="hidden"
        name="order_type"
        value={internal ? "internal" : "customer"}
      />
      {fixed ? (
        <>
          <input
            type="hidden"
            name="customer_id"
            value={!internal && rows ? (who ?? "") : ""}
          />
          <input type="hidden" name="order_customer" value={name} />
        </>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-2 text-sm">
            <label>
              {l("bikes")}
              <input
                type="search"
                disabled={recorded}
                autoComplete="off"
                className={inputCls}
                placeholder={l("search")}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (q && filtered.length === 1) choose(filtered[0].id);
                  }
                }}
                value={q}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <label>
              {l("job")}
              <select
                className={inputCls}
                value={internal ? "internal" : "customer"}
                onChange={(e) => {
                  setManualType(true);
                  set(e.target.value === "internal");
                }}
              >
                <option value="customer">{l("external")}</option>
                <option value="internal">{l("internal")}</option>
              </select>
            </label>
          </div>
          {q && (
            <div className="max-h-48 overflow-auto rounded-xl border border-edge divide-y divide-edge">
              {!filtered.length && <p className="p-3">{l("empty")}</p>}
              {filtered.map((b) => (
                <button
                  type="button"
                  className="w-full p-3 hover:bg-panel text-left text-sm"
                  key={b.id}
                  onClick={() => choose(b.id)}
                >
                  {label(b)}
                </button>
              ))}
            </div>
          )}
          <select
            aria-label={l("bikes")}
            disabled={recorded}
            className={inputCls + " text-sm"}
            value={bike}
            onChange={(e) => choose(Number(e.target.value))}
          >
            <option value="0">{t(lang, "service.noBikeOption")}</option>
            {bikes.map((b) => (
              <option key={b.id} value={b.id}>
                {label(b)}
              </option>
            ))}
          </select>
          {internal ? (
            <p className="text-sm">
              Motoschurink ·{" "}
              {lang === "en" ? "No customer required" : "Geen klant nodig"}
            </p>
          ) : (
            rows && (
              <>
                <ChooseCustomer
                  rows={rows}
                  value={who}
                  change={pick}
                  lang={lang}
                />
                {!who && (
                  <input
                    name="order_customer"
                    value={name}
                    onChange={(e) => rename(e.target.value)}
                    placeholder={t(lang, "service.customerNamePlaceholder")}
                    className={inputCls}
                    maxLength={120}
                  />
                )}
              </>
            )
          )}
        </>
      )}
      <textarea
        name="description"
        rows={2}
        className={inputCls}
        defaultValue={record?.description ?? ""}
        maxLength={2000}
        placeholder={t(lang, "service.descriptionPlaceholder")}
      />
      {!internal && templates.length > 0 && (
        <select className={inputCls} name="template_id">
          <option value="">{t(lang, "service.noTemplateOption")}</option>
          {templates.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name} ({v.item_count})
            </option>
          ))}
        </select>
      )}
      <details
        open={!!record}
        className="rounded-xl border border-edge px-4 py-3 text-sm"
      >
        <summary className="cursor-pointer font-semibold">
          {l("intake")}
        </summary>
        <div className="grid sm:grid-cols-2 gap-3 mt-4">
          <div className="sm:col-span-2">
            <ReadingFields
              lang={lang}
              initial={link?.reading}
              linkedLater={!!bike && !record?.bike_id}
              previous={bikes.find((b) => b.id === bike)?.mileage}
              unit={link?.unit}
            />
          </div>
          <label>
            {l("fuel")}
            <select
              name="fuel"
              className={inputCls}
              defaultValue={link?.fuel ?? ""}
            >
              <option value="">—</option>
              {["0", "¼", "½", "¾", "1"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            {l("keys")}
            <select
              name="keys"
              className={inputCls}
              defaultValue={link?.keys ?? ""}
            >
              <option value="">—</option>
              {Array.from({ length: 100 }, (_, i) => (
                <option key={i} value={i}>
                  {i}
                </option>
              ))}
            </select>
          </label>
          <label>
            {l("damage")}
            <textarea
              className={inputCls}
              maxLength={4000}
              name="damage"
              defaultValue={link?.damage ?? ""}
            />
          </label>
          <label>
            {l("remarks")}
            <textarea
              className={inputCls}
              maxLength={4000}
              name="remarks"
              defaultValue={link?.remarks ?? ""}
            />
          </label>
          <div className="sm:col-span-2 min-w-0">
            <IntakePhotos
              name="intake_photos"
              lang={lang}
              title={l("pictures")}
            />
          </div>
        </div>
      </details>
      <button type="submit" className={btnCls}>
        {record ? l("save") : t(lang, "service.createJobButton")}
      </button>
    </ActionForm>
  );
}
