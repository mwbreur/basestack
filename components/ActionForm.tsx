"use client";

import { useState } from "react";
import { Alert } from "@/components/ui";

/**
 * Issue #24 §4 (error surfacing): pages passed server actions straight to
 * <form action={fn}>, so an { error } returned on validation failure was
 * silently dropped — a rejected save looked like a no-op ("nothing happened").
 * This thin client boundary captures the action result into local state and
 * renders an inline Alert above the form; the next successful submit clears it.
 */
export function ActionForm({
  action,
  className,
  children,
}: {
  action: (formData: FormData) => Promise<{ ok?: boolean; error?: string } | void>;
  className?: string;
  children: React.ReactNode;
}) {
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      {error ? <Alert tone="error" className="mb-4">{error}</Alert> : null}
      <form
        action={async (formData) => {
          const result = await action(formData);
          setError(result && "error" in result ? result.error ?? null : null);
        }}
        className={className}
      >
        {children}
      </form>
    </>
  );
}
