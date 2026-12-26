"use client";

import { useState } from "react";
import { submitInkoop } from "@/app/(public)/inkoop/actions";
import { inputCls } from "@/lib/ui"; // issue #69: single source of primitives
import { t, type PublicLang } from "@/lib/public-i18n";

const MAX_PHOTOS = 6;

type Values = { name: string; phone: string; email: string; kenteken: string; address: string; postcode: string; mileage: string; notes: string };
const emptyValues: Values = { name: "", phone: "", email: "", kenteken: "", address: "", postcode: "", mileage: "", notes: "" };

/** Kenteken field: forced uppercase, auto-inserted dashes (AB-12-C). Controlled — never drops typed characters. */
function PlateField({ value, onChange, error, label }: { value: string; onChange: (v: string) => void; error?: string; label: string }) {
  return (
    <div>
      <label className="block text-sm text-body mb-1.5">{label}</label>
      <input name="kenteken" value={value} placeholder="AB-12-C" inputMode="text"
        onChange={(e) => {
          const caps = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
          // Dutch plate pattern: keep every typed character, insert dashes by position (AB-12-C)
          let formatted = caps.slice(0, 2);
          if (caps.length > 2) formatted += "-" + caps.slice(2, 4);
          if (caps.length > 4) formatted += "-" + caps.slice(4);
          onChange(formatted);
        }}
        className={inputCls + (error ? " !border-red-500/70" : "")} />
      {error && <p className="mt-1 text-xs text-red-300">{error}</p>}
    </div>
  );
}

function Field({ label, name, value, onChange, error, ...rest }: { label: string; name: string; value: string; onChange: (v: string) => void; error?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange">) {
  return (
    <div>
      <label className="block text-sm text-body mb-1.5">{label}</label>
      <input name={name} value={value} onChange={(e) => onChange(e.target.value)} {...rest}
        className={inputCls + (error ? " !border-red-500/70" : "")} />
      {error && <p className="mt-1 text-xs text-red-300">{error}</p>}
    </div>
  );
}

/** Inkoop (sell your bike) intake form: contact details, plate, mileage, notes, up to 6 photos. */
export function InkoopForm({ lang }: { lang: PublicLang }) {
  const [values, setValues] = useState<Values>(emptyValues);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const setValue = (name: keyof Values) => (v: string) => {
    setValues((prev) => ({ ...prev, [name]: v }));
    // clear the field's own error as soon as the user starts fixing it
    setErrors((e) => { if (!(name in e)) return e; const n = { ...e }; delete n[name]; return n; });
  };

  if (done) return (
    <div className="rounded-xl border border-volt/40 bg-volt/10 p-8 text-center">
      <div className="text-3xl mb-2 text-volt">✓</div>
      <h2 className="font-display text-xl font-bold">{t(lang, "inkoop.form.doneTitle")}</h2>
      <p className="text-body mt-1 text-sm">{t(lang, "inkoop.form.doneBody")}</p>
    </div>
  );

  const addPhotos = (files: File[]) => {
    const room = MAX_PHOTOS - photoFiles.length;
    const next = [...files].slice(0, Math.max(0, room));
    setPhotoFiles((p) => [...p, ...next]);
    setPreviews((p) => [...p, ...next.map((f) => URL.createObjectURL(f))].slice(0, MAX_PHOTOS));
  };

  return (
    <form
      // @ts-expect-error React's FormAction type allows only void-returning fns; submitInkoop returns a result object for the JS onSubmit path, but the identifier is still recognized by Next for no-JS dispatch (issue #11 harness).
      action={submitInkoop}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setFormError("");
        const fd = new FormData();
        for (const [k, v] of Object.entries(values)) fd.append(k, v);
        for (const f of photoFiles) fd.append("photos", f);
        // honeypot (issue #9): the form builds FormData from state, so read the hidden trap field explicitly
        const hp = (e.currentTarget as HTMLFormElement).querySelector<HTMLInputElement>('input[name="website"]');
        if (hp?.value) fd.append("website", hp.value);
        const res = await submitInkoop(fd);
        setBusy(false);
        if (res?.ok) { setDone(true); return; }
        // per-field errors render under their own field — no alert popups, values never reset
        setErrors(res?.errors ?? {});
        if (!res?.errors && res?.error) setFormError(res.error);
      }}
      className="space-y-4">

      {formError && <div className="rounded-xl border border-red-500/40 bg-red-500/10 text-red-200 text-sm px-4 py-3" role="alert">{formError}</div>}

      {/* honeypot field (issue #9) — visually hidden, skipped by assistive tech; bots fill it, humans never see it */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t(lang, "inkoop.form.name")} name="name" value={values.name} onChange={setValue("name")} error={errors.name} autoComplete="name" />
        <Field label={t(lang, "inkoop.form.phoneLabel")} name="phone" value={values.phone} onChange={setValue("phone")} error={errors.phone} placeholder="06-…" inputMode="tel" />
      </div>
      <Field label={t(lang, "inkoop.form.email")} name="email" value={values.email} onChange={setValue("email")} error={errors.email} inputMode="email" />

      <div className="grid gap-4 sm:grid-cols-2">
        <PlateField value={values.kenteken} onChange={setValue("kenteken")} error={errors.kenteken} label={t(lang, "inkoop.form.kenteken")} />
        <Field label={t(lang, "inkoop.form.mileage")} name="mileage" value={values.mileage} onChange={setValue("mileage")} error={errors.mileage} inputMode="numeric" placeholder="12.345" />
      </div>

      <div className="grid sm:grid-cols-[140px,1fr] gap-3">
        <Field label={t(lang, "inkoop.form.postcode")} name="postcode" value={values.postcode} onChange={setValue("postcode")} error={errors.postcode} inputMode="text" placeholder="1234 AB" />
        <Field label={t(lang, "inkoop.form.address")} name="address" value={values.address} onChange={setValue("address")} error={errors.address} autoComplete="street-address" placeholder={t(lang, "inkoop.form.addressPlaceholder")} />
      </div>

      <div>
        <label className="block text-sm text-body mb-1.5">{t(lang, "inkoop.form.condition")}</label>
        <textarea name="notes" rows={3} value={values.notes} onChange={(e) => setValue("notes")(e.target.value)}
          placeholder={t(lang, "inkoop.form.conditionPlaceholder")}
          className={inputCls} />
      </div>

      {/* photo slots */}
      {previews.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {previews.map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={i} src={src} alt={t(lang, "inkoop.form.photoAlt", { n: String(i + 1) })} className="aspect-[4/3] object-cover rounded-lg border border-edge" />
          ))}
        </div>
      )}
      {photoFiles.length < MAX_PHOTOS && (
        <label className="block w-full py-3 text-center rounded-xl border border-dashed border-edge text-body hover:border-volt/60 hover:text-volt cursor-pointer text-sm transition-colors">
          {t(lang, "inkoop.form.addPhotos", { count: String(photoFiles.length), max: String(MAX_PHOTOS) })}
          <input type="file" accept="image/*" multiple className="hidden"
            onChange={(e) => { if (e.target.files) addPhotos(Array.from(e.target.files)); e.currentTarget.value = ""; }} />
        </label>
      )}

      <button type="submit" disabled={busy}
      >
        {busy ? t(lang, "inkoop.form.sending") : t(lang, "inkoop.form.send")}
      </button>
    </form>
  );
}
