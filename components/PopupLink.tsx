"use client";

/**
 * Link that opens its target in a clean, named pop-up window — used for the factuur
 * print view so the printed document contains only the invoice, never the admin chrome.
 * Modifier-clicks / middle-click / right-click fall through to normal browser behaviour;
 * if the browser blocks pop-ups we navigate the current tab instead.
 */
export function PopupLink({ href, children, className, width = 920, height = 780 }: {
  href: string; children: React.ReactNode; className?: string; width?: number; height?: number;
}) {
  return (
    <a
      href={href}
      className={className}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        const w = window.open(href, "ms-factuur-popup", `width=${width},height=${height}`);
        if (!w) window.location.href = href; // pop-up blocked → fall back to same-tab navigation
      }}
    >
      {children}
    </a>
  );
}
