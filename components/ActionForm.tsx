"use client";

import Link from "next/link";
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
  children,preserve,
}: {
  action: (formData: FormData) => Promise<{ ok?: boolean; error?: string;match?:number;open?:string } | void>;
  preserve?:boolean;className?: string;
  children: React.ReactNode;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy,wait]=useState(false);
  const [match,show]=useState<{id:number;label:string}>();
  if(preserve)return <form className={className} method="post" onSubmit={async e=>{
    e.preventDefault();if(busy)return;const form=e.currentTarget;wait(true);
    try{
      const result=await action(new FormData(form));
      if(result?.error) requestAnimationFrame(()=>form.querySelector('[role="alert"]')?.scrollIntoView({block:"nearest"}));
      setError(result?.error??null);
      show(result?.match?{id:result.match,label:result.open??"Open"}:undefined);
    }finally{wait(false)}
  }}>
    <fieldset disabled={busy} className="min-w-0 space-y-4">{children}</fieldset>
    {error&&<div role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-red-300 [overflow-wrap:anywhere]">{error} {match&&<Link className="underline" href={"/admin/workshop/"+match.id}>{match.label}</Link>}</div>}
  </form>;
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
