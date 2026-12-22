"use client";

import type { ReactNode } from "react";

/**
 * Server components can't attach event handlers (they don't serialize across the
 * RSC boundary), so destructive actions that need a confirm() live in this
 * client wrapper: it renders a native <form> whose submit field posts straight
 * to the passed server action, with a pre-submit confirm dialog.
 */
export function ConfirmForm({
  action,
  confirmMsg,
  className,
  children,
}: {
  action: (formData: FormData) => Promise<void> | void;
  confirmMsg: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <form
      action={action}
      onSubmit={(e) => { if (!window.confirm(confirmMsg)) e.preventDefault(); }}
      className={className}
    >
      {children}
    </form>
  );
}
