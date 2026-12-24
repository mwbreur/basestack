"use client";

// Issue #41 admin language switcher. Lives in a client component because the
// auto-submitting select needs an onChange handler, which server components
// cannot pass as props (RSC serialization error "Event handlers cannot be
// passed to Client Component props"). Only nl/en exist (see lib/admin-i18n.ts),
// so only those two options are offered — unknown values fall back to Dutch.
export default function AdminLangSelect({ value, action }: { value?: string; action: (formData: FormData) => void | Promise<void> }) {
  return (
    <form method="post" action={action} className="px-3 pb-2">
      <select
        name="lang"
        defaultValue={value ?? "nl"}
        onChange={(e) => e.currentTarget.form?.submit()}
        aria-label="Taal / Language"
        title="Taal / Language"
        className="w-full bg-panel border border-edge rounded-lg px-2 py-1 text-xs text-body"
      >
        <option value="nl">NL</option>
        <option value="en">EN</option>
      </select>
    </form>
  );
}