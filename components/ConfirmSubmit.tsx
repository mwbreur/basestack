"use client";

/**
 * Submit button with a confirm() guard (owner request 2026-12-26: destructive admin rows).
 * Server Components may not carry inline event handlers, so the guard lives here;
 * `message` is passed already translated by the server component.
 */
import type { ButtonHTMLAttributes } from "react";

export function ConfirmSubmit({ message, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { message: string }) {
  return (
    <button {...rest} onClick={(e) => { if (!window.confirm(message)) e.preventDefault(); }}>
      {children}
    </button>
  );
}