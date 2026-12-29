"use client";
import { useRef, useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { type AdminLang, t } from "@/lib/admin-i18n";
import { type Summary, type Billing, person } from "@/lib/customer-fields";
import { Directory } from "./Directory";
import { CustomerForm } from "./CustomerForm";
import { listForInvoice, selectForInvoice } from "./actions";

// Only copies invoice fields. Editing a customer never rewrites an invoice.
export function InvoiceCustomer({ lang }: { lang: AdminLang }) {
  const l = (k: string) => t(lang, "customer." + k);
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [rows, setRows] = useState<Summary[]>();
  const [adding, add] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, wait] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (rows) dialog.current?.showModal();
  }, [rows]);
  async function open() {
    wait(true);
    add(false);
    setMessage("");
    setError("");
    try {
      setRows(await listForInvoice());
    } catch {
      setMessage(l("loadError"));
    } finally {
      wait(false);
    }
  }
  function fill(c: Billing) {
    const form = trigger.current?.form;
    if (!form) return;
    const values = {
      name: c.company || person(c),
      city: c.city,
      postcode: c.postcode,
      street: c.street,
      house_number: c.house_number,
      addition: c.addition,
    };
    const fields = Object.entries(values).map(([k, value]) => ({
      input: form.elements.namedItem("customer_" + k) as HTMLInputElement,
      value,
    }));
    if (
      fields.some(
        ({ input, value }) => input.value.trim() && input.value !== value,
      ) &&
      !window.confirm(l("replace"))
    ) {
      dialog.current?.close();
      return;
    }
    for (const { input, value } of fields) input.value = value;
    setMessage(l("copied"));
    dialog.current?.close();
  }
  async function pick(id: number) {
    if (busy) return;
    wait(true);
    setError("");
    try {
      const c = await selectForInvoice(id);
      if (!dialog.current?.open) return;
      if (c) fill(c);
      else setError(l("stale"));
    } catch {
      setError(l("loadError"));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="mb-3 text-sm">
      <button
        type="button"
        className="rounded-lg border border-edge hover:bg-panel px-3 py-2 text-white"
        ref={trigger}
        disabled={busy}
        onClick={open}
      >
        {l("choose")}
      </button>
      {message && (
        <span className="block mt-2" role="status">
          {message}
        </span>
      )}
      {rows &&
        createPortal(
          <dialog
            ref={dialog}
            onClose={() => setRows(undefined)}
            onSubmit={(e) => e.stopPropagation()}
            className="m-auto w-[calc(100%-2rem)] max-w-3xl max-h-[90dvh] rounded-2xl bg-ink border border-edge p-4 text-body backdrop:bg-black/70"
            aria-labelledby="customer-picker-heading"
          >
            <div className="flex items-center flex-wrap gap-3 justify-between mb-4">
              <h2
                className="font-semibold text-white"
                id="customer-picker-heading"
              >
                {l(adding ? "add" : "choose")}
              </h2>
              {!adding && (
                <button
                  type="button"
                  className="text-sm underline"
                  onClick={() => add(true)}
                >
                  + {l("add")}
                </button>
              )}
              <button
                type="button"
                className="text-sm"
                onClick={() => dialog.current?.close()}
              >
                {l("close")}
              </button>
            </div>
            {error && <p role="alert">{error}</p>}
            {adding ? (
              <CustomerForm
                lang={lang}
                onCancel={() => add(false)}
                onSelect={fill}
              />
            ) : (
              <Directory rows={rows} lang={lang} pick={pick} />
            )}
          </dialog>,
          document.body,
        )}
    </div>
  );
}
