import Link from "next/link";
import { requireAreaPage } from "@/lib/auth";
import { customers } from "@/lib/customers";
import { getAdminLang } from "@/lib/db";
import { t } from "@/lib/admin-i18n";
import { btnCls } from "@/lib/ui";
import { Directory } from "./Directory";

export default async function Customers({
  searchParams,
}: {
  searchParams: Promise<{ archive?: string }>;
}) {
  const { username } = await requireAreaPage("customers");
  const lang = getAdminLang(username);
  const archived = (await searchParams).archive === "1";
  return (
    <div className="space-y-5 max-w-5xl">
      <header className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="font-display font-bold text-2xl md:text-3xl">
          {t(lang, "nav.customers")}
        </h1>
        <Link href="/admin/customers/new" className={btnCls}>
          + {t(lang, "customer.add")}
        </Link>
      </header>
      <nav className="flex gap-5 border-b border-edge text-sm">
        {[false, true].map((a) => (
          <Link
            key={String(a)}
            aria-current={archived === a ? "page" : undefined}
            className={
              archived === a
                ? "border-b-2 border-volt pb-2 text-white"
                : "text-body pb-2"
            }
            href={a ? "/admin/customers?archive=1" : "/admin/customers"}
          >
            {t(lang, a ? "customer.archived" : "customer.active")}
          </Link>
        ))}
      </nav>
      <Directory
        key={String(archived)}
        lang={lang}
        rows={customers(archived)}
        archived={archived}
      />
    </div>
  );
}
