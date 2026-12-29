"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { t, type AdminLang } from "@/lib/admin-i18n";
import {
  type Customer,
  type Billing,
  type Result,
  type Field,
  limits,
  displayName,
} from "@/lib/customer-fields";
import { btnCls, cardCls, inputCls, labelCls } from "@/lib/ui";
import { saveAction } from "./actions";

type Warning = Extract<Result, { error: string }> | { error: "error" };
export function CustomerForm({
  lang,
  record,
  onSelect,
  onCancel,
}: {
  lang: AdminLang;
  record?: Customer;
  onSelect?: (value: Billing,id:number) => void;
  onCancel?: () => void;
}) {
  const router = useRouter();
  const [warning, warn] = useState<Warning>();
  const [pending, setPending] = useState(false);
  const l = (k: string) => t(lang, "customer." + k);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    if (
      warning?.error === "duplicate" &&
      (e.nativeEvent as SubmitEvent).submitter?.getAttribute("name") ===
        "confirm"
    )
      data.set("confirm", warning.token);
    setPending(true);
    try {
      const result = await saveAction(
        record?.id ?? 0,
        record?.revision ?? 0,
        data,
      );
      if ("error" in result) {
        warn(result);
        setPending(false);
        return;
      }
      if (onSelect) {
        onSelect(result.billing,result.id);
        setPending(false);
      } else router.replace("/admin/customers/" + result.id + "?saved=1");
    } catch {
      warn({ error: "error" });
      setPending(false);
    }
  }
  function field(key: Field, type = "text", cls = "") {
    return (
      <label className={"min-w-0 space-y-1 " + cls}>
        <span className={labelCls}>{l(key)}</span>
        <input
          className={inputCls}
          type={type}
          name={key}
          maxLength={limits[key]}
          defaultValue={record?.[key] ?? ""}
        />
      </label>
    );
  }
  return (
    <form
      method="post"
      onSubmit={submit}
      onInput={() => warn(undefined)}
      className="space-y-4"
    >
      <fieldset className="space-y-4 min-w-0" disabled={pending}>
        <section className={cardCls}>
          <h2 className="font-semibold text-white">{l("person")}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {field("first_name")}
            {field("last_name")}
            {field("company", "text", "sm:col-span-2")}
            {field("phone", "tel")}
            {field("email", "email")}
          </div>
        </section>
        <section className={cardCls}>
          <h2 className="font-semibold text-white">{l("address")}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {field("city")}
            {field("postcode")}
            {field("street", "text", "sm:col-span-2")}
            {field("house_number")}
            {field("addition")}
          </div>
        </section>
        <label className="block space-y-1">
          <span className={labelCls}>{l("notes")}</span>
          <textarea
            name="notes"
            maxLength={limits.notes}
            className={inputCls}
            rows={3}
            defaultValue={record?.notes ?? ""}
          />
        </label>
        {warning && (
          <div
            role="alert"
            className="rounded-xl border border-amber-400/40 p-3 space-y-2 text-sm text-amber-200"
          >
            <p>{l(warning.error)}</p>
            {warning.error === "duplicate" && (
              <>
                {warning.matches.map((m) => (
                  <Link
                    className="block underline break-words"
                    key={m.id}
                    href={"/admin/customers/" + m.id}
                    target="_blank"
                    rel="noopener"
                  >
                    {[
                      displayName(m),
                      m.city,
                      m.phone,
                      m.email,
                      m.archived ? l("archived") : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </Link>
                ))}
              </>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="submit"
            className={btnCls}
            disabled={pending || warning?.error === "stale"}
          >
            {l("save")}
          </button>
          {warning?.error === "duplicate" && (
            <button name="confirm" type="submit" className="text-sm underline">
              {l("separate")}
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              onCancel
                ? onCancel()
                : router.replace(
                    "/admin/customers" + (record ? "/" + record.id : ""),
                  )
            }
          >
            {l("cancel")}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
