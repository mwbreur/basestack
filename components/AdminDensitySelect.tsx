"use client";

// Issue #24 §6: per-administrator table-density switch. Lives in the admin shell sidebar next to
// the language picker (#41) and follows the exact same contract: auto-submitting select, per-user
// column (users.admin_density), unknown values normalize to "comfortable" server-side so a stale
// or tampered form value can never blank the UI. Client component because the auto-submit select
// needs an onChange handler (same RSC serialization reason as AdminLangSelect).
export default function AdminDensitySelect({ value, action }: { value?: string; action: (formData: FormData) => void | Promise<void> }) {
  return (
    <form method="post" action={action} className="px-3 pb-2">
      <select
        name="density"
        defaultValue={value ?? "comfortable"}
        onChange={(e) => e.currentTarget.form?.submit()}
        aria-label="Dichtheid / Density"
        title="Dichtheid / Density"
        className="w-full bg-panel border border-edge rounded-lg px-2 py-1 text-xs text-body"
      >
        <option value="comfortable">Comfortable</option>
        <option value="compact">Compact</option>
      </select>
    </form>
  );
}
