"use client";

import { useRef } from "react";

/** Huisstijl image controls (owner request 2026-12-27): picking a file uploads it RIGHT AWAY —
 *  there is no "Uploaden" button anymore. The change handler submits the form the moment a file
 *  is chosen in the picker dialog; cancelling picks nothing and fires no request. A server action
 *  rides as the `action` prop (same convention as ActionForm/StorefrontWizard), so the upload
 *  pipeline itself is unchanged — only the trigger moved from button to file selection. */
export function BrandAutoUpload({
  action,
  hint,
  inputCls,
}: {
  action: (formData: FormData) => Promise<void>;
  hint: string;
  inputCls: string;
}) {
  const ref = useRef<HTMLFormElement>(null);
  return (
    <form ref={ref} action={action} className="flex flex-wrap items-center gap-2 border-t border-edge pt-2">
      <input
        type="file"
        name="file"
        accept="image/png, image/jpeg, image/webp"
        className={inputCls}
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) ref.current?.requestSubmit();
        }}
      />
      <span className="text-xs text-body/60">{hint}</span>
    </form>
  );
}

/** The per-tile delete ✕ (owner request 2026-12-27): removes one server image from its category
 *  directory. A stray click must never destroy an image, so it asks for confirmation first; the
 *  action then clears the slot when the deleted file was the current pick (no dead references).
 *  It renders its OWN small form — tiles are no longer nested inside one big picker form, so this
 *  stays valid HTML and the thumbnail click remains an instant pick. */
export function BrandDeleteButton({
  action,
  kind,
  rel,
  confirmText,
  label,
}: {
  action: (formData: FormData) => Promise<void>;
  kind: string;
  rel: string;
  confirmText: string;
  label: string;
}) {
  return (
    <form action={action} className="absolute right-0 top-0 z-10">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="file" value={rel} />
      <button
        type="submit"
        title={label}
        aria-label={label}
        onClick={(e) => {
          if (!window.confirm(confirmText)) e.preventDefault();
        }}
        className="flex h-6 w-6 items-center justify-center rounded-full border border-red-400/60 bg-red-600/90 text-[11px] font-bold leading-none text-white transition-colors hover:bg-red-500"
      >
        ✕
      </button>
    </form>
  );
}