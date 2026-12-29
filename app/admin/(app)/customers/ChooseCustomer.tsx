"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Directory } from "./Directory";
import { CustomerForm } from "./CustomerForm";
import { type Summary, displayName } from "@/lib/customer-fields";
import { type AdminLang, t } from "@/lib/admin-i18n";
import { tr } from "@/lib/vehicle";

export function ChooseCustomer({
  rows,
  lang,
  value,
  change,
}: {
  rows: Summary[];
  lang: AdminLang;
  value: number | null;
  change: (id: number | null) => void;
}) {
  const [extra, setExtra] = useState<Summary[]>([]);
  const [mode, set] = useState<"search" | "new" | null>(null);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (mode && !ref.current?.open) ref.current?.showModal();
  }, [mode]);
  const list = [
    ...rows,
    ...extra.filter((e) => !rows.some((c) => c.id === e.id)),
  ];
  const selected = list.find((c) => c.id === value);
  const choose = (id: number | null) => {
    change(id);
    set(null);
  };
  return (
    <div className="flex items-center flex-wrap gap-3 text-sm">
      <input type="hidden" name="customer_id" value={value ?? ""} />
      <button
        type="button"
        className="rounded-xl border border-edge hover:bg-panel p-2 text-white"
        onClick={() => set("search")}
      >
        {selected ? displayName(selected) : tr(lang)("choose")}
      </button>
      {value && (
        <button type="button" onClick={() => choose(null)}>
          {t(lang, "customer.clear")}
        </button>
      )}
      {!value && (
        <button type="button" className="underline" onClick={() => set("new")}>
          + {t(lang, "customer.add")}
        </button>
      )}
      {mode &&
        createPortal(
          <dialog
            ref={ref}
            onClose={() => set(null)}
            onSubmit={(e) => e.stopPropagation()}
            className="m-auto w-[calc(100%-2rem)] max-w-3xl max-h-[90dvh] rounded-2xl bg-ink border border-edge p-4 text-body backdrop:bg-black/70"
          >
            <div className="flex gap-3 justify-between mb-4">
              <h2 className="text-white">
                {mode === "new" ? t(lang, "customer.add") : tr(lang)("choose")}
              </h2>
              <button type="button" onClick={() => set(null)}>
                {t(lang, "customer.close")}
              </button>
            </div>
            {mode === "search" ? (
              <Directory
                rows={list.filter((c) => !c.archived)}
                lang={lang}
                pick={choose}
              />
            ) : (
              <CustomerForm
                lang={lang}
                onCancel={() => set(null)}
                onSelect={(v, id) => {
                  setExtra([
                    ...extra,
                    { ...v, id, archived: 0, phone: "", email: "" },
                  ]);
                  choose(id);
                }}
              />
            )}
          </dialog>,
          document.body,
        )}
    </div>
  );
}
