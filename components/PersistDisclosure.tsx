"use client";

/** Keeps <details data-persist> panels in the state the owner left them in (owner request
 *  2026-12-26: "don't close/fold in the current panel people are using").
 *
 *  Server-action form submits re-render the page, and unmarked <details> snap back to their
 *  default closed state — throwing the owner out of the very panel they just saved in. Marked
 *  panels remember open/closed per page + summary title in localStorage: restored whenever the
 *  nodes are (re)created — including via MutationObserver after client-side navigations — and
 *  written on every user toggle. Details without data-persist (e.g. the mobile "Meer" dropdown)
 *  are never touched. Presentation only; no data, no form behaviour. */

import { useEffect } from "react";

const SELECTOR = "details[data-persist]";

export function PersistDisclosure() {
  useEffect(() => {
    const storageKey = (d: Element) =>
      `basestack.disclosure:${window.location.pathname}#${(d.querySelector("summary")?.textContent ?? "").trim().slice(0, 60)}`;
    const openIfRemembered = (d: Element) => {
      if (localStorage.getItem(storageKey(d)) === "1") (d as HTMLDetailsElement).open = true;
    };
    document.querySelectorAll(SELECTOR).forEach(openIfRemembered);

    // toggle does not bubble → capture phase catches every panel, including programmatic opens.
    const onToggle = (e: Event) => {
      const t = e.target;
      if (t instanceof HTMLDetailsElement && t.hasAttribute("data-persist")) {
        localStorage.setItem(storageKey(t), t.open ? "1" : "0");
      }
    };
    document.addEventListener("toggle", onToggle, true);

    // RSC navigations replace the page subtree; re-apply remembered state to new panels.
    const mo = new MutationObserver((muts) => {
      for (const m of muts) {
        for (const n of m.addedNodes) {
          if (!(n instanceof HTMLElement)) continue;
          if (n.matches(SELECTOR)) openIfRemembered(n);
          n.querySelectorAll(SELECTOR).forEach(openIfRemembered);
        }
      }
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });

    return () => { document.removeEventListener("toggle", onToggle, true); mo.disconnect(); };
  }, []);
  return null;
}