"use client";
import { useState } from "react";
import Link from "next/link";
import { t, type AdminLang } from "@/lib/admin-i18n";
import {
  displayName,
  person,
  matches,
  type Summary,
} from "@/lib/customer-fields";
import { inputCls, cardCls } from "@/lib/ui";

export function Directory({
  rows,
  lang,
  archived = false,
  pick,
}: {
  rows: Summary[];
  lang: AdminLang;
  archived?: boolean;
  pick?: (id: number) => void;
}) {
  const l = (k: string) => t(lang, "customer." + k);
  const [query, search] = useState("");
  const [page, go] = useState(0);
  const filtered = rows.filter((c) => matches(c, query));
  const size = pick ? 6 : 20;
  const last = Math.max(0, Math.ceil(filtered.length / size) - 1);
  const current = Math.min(page, last);
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <input
          type="search"
          autoFocus={!!pick}
          autoComplete="off"
          className={inputCls}
          placeholder={l("search")}
          aria-label={l("search")}
          value={query}
          onChange={(e) => {
            search(e.target.value);
            go(0);
          }}
        />
        {query && (
          <button
            type="button"
            className="text-sm"
            onClick={() => {
              search("");
              go(0);
            }}
          >
            {l("clear")}
          </button>
        )}
      </div>
      {!filtered.length ? (
        <p role="status" className={cardCls}>
          {l(query ? "noMatches" : archived ? "noArchive" : "empty")}
        </p>
      ) : (
        <div className="rounded-2xl bg-card border border-edge divide-y divide-edge overflow-hidden">
          <div className="hidden sm:grid sm:grid-cols-3 gap-3 px-4 py-3 bg-panel text-body text-xs uppercase tracking-wide">
            <span>
              {l("name")} ({filtered.length})
            </span>
            <span>{l("contact")}</span>
            <span>{l("city")}</span>
          </div>
          {filtered.slice(current * size, (current + 1) * size).map((c) => {
            const row = (
              <>
                <span className="block font-semibold text-white">
                  {displayName(c)}
                  {!!person(c) && !!c.company && (
                    <span className="block text-body text-sm font-normal">
                      {c.company}
                    </span>
                  )}
                </span>
                <span className="block text-body text-sm">
                  {c.phone}
                  <span className="block">{c.email}</span>
                </span>
                <span className="text-body text-sm">{c.city}</span>
              </>
            );
            const cls =
              "grid sm:grid-cols-3 gap-1 sm:gap-3 px-4 py-3 w-full items-center text-left hover:bg-panel focus-visible:bg-panel [overflow-wrap:anywhere]";
            return pick ? (
              <button
                key={c.id}
                type="button"
                className={cls}
                onClick={() => pick(c.id)}
              >
                {row}
              </button>
            ) : (
              <Link
                className={cls}
                key={c.id}
                href={"/admin/customers/" + c.id}
                prefetch={false}
              >
                {row}
              </Link>
            );
          })}
        </div>
      )}
      {last > 0 && (
        <div className="flex justify-between gap-2 text-sm">
          <button
            type="button"
            disabled={!current}
            onClick={() => go(current - 1)}
          >
            {l("prev")}
          </button>
          <span>
            {current + 1} / {last + 1}
          </span>
          <button
            type="button"
            disabled={current >= last}
            onClick={() => go(current + 1)}
          >
            {l("next")}
          </button>
        </div>
      )}
    </div>
  );
}
