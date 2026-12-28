"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addBikePhotoAction, removeBikePhotoAction, reorderBikePhotosAction } from "@/app/admin/(app)/bikes/actions";
import { mediaUrl } from "@/lib/urls";

interface Photo { id: number; path: string }

/** Multi-photo uploader for one bike. Upload control mirrors the inkoop form's
 *  "Foto's toevoegen" label-button (tap opens the picker, files upload on selection);
 *  per-photo move/remove controls are always visible so they work on touch screens. */
export function PhotoManager({ bikeId, currentPathIds, showUploader = true }: { showUploader?: boolean; bikeId: number; currentPathIds: Photo[] }) {
  const router = useRouter();
  const [order, setOrder] = useState<Photo[]>(currentPathIds);
  const [, startTransition] = useTransition();

  // resync the local view after a server action re-renders the page
  useEffect(() => setOrder(currentPathIds), [currentPathIds]);

  function move(id: number, dir: -1 | 1) {
    setOrder((prev) => {
      const i = prev.findIndex((p) => p.id === id);
      if (i < 0) return prev;
      const next = [...prev];
      const j = Math.min(Math.max(i + dir, 0), next.length - 1);
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }

  function persist(newOrder: Photo[]) {
    setOrder(newOrder);
    startTransition(() => {
      const fd = new FormData();
      fd.set("bikeId", String(bikeId));
      fd.set("order", JSON.stringify(newOrder.map((p) => p.id)));
      reorderBikePhotosAction(fd).then((res) => { if (res?.error) alert(res.error); else router.refresh(); });
    });
  }

  const remove = (id: number) => {
    if (!confirm("Deze foto verwijderen?")) return;
    startTransition(() => {
      const fd = new FormData();
      fd.set("bikeId", String(bikeId));
      fd.set("photoId", String(id));
      removeBikePhotoAction(fd).then((res) => { if (res?.error) alert(res.error); else router.refresh(); });
    });
  };

  const uploadFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const fd = new FormData();
    fd.set("bikeId", String(bikeId));
    for (const f of Array.from(files)) fd.append("photos", f);
    startTransition(() => {
      addBikePhotoAction(fd).then((res) => { if (res?.error) alert(res.error); else router.refresh(); });
    });
  };

  return (
    <div className="space-y-3">
      {/* inkoop-style label-button: tap opens the file picker, selection uploads immediately */}
      {showUploader && <label className="block w-full py-3 text-center rounded-xl border border-dashed border-edge text-body hover:border-volt/60 hover:text-volt cursor-pointer text-sm transition-colors">
        📷 Foto&apos;s toevoegen — tap om te kiezen
        <input type="file" accept="image/*" multiple className="hidden"
          onChange={(e) => { uploadFiles(e.target.files); e.currentTarget.value = ""; }} />
      </label>}

      {order.length > 0 && (
        <ul className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
          {order.map((p) => (
            <li key={p.id} className="relative rounded-lg overflow-hidden border border-edge">
              {/* eslint-disable-next-line next/image/no-img-element */}
              <img src={mediaUrl(p.path)} alt="" className="aspect-[4/3] w-full object-cover" />
              {/* controls permanently visible (hover-only overlays vanish on touch screens) */}
              <div className="absolute inset-x-0 bottom-0 flex justify-center gap-1 bg-black/60 py-0.5">
                <button type="button" onClick={() => move(p.id, -1)}
                  className="bg-black/60 rounded px-1.5 text-sm text-white/90 hover:bg-black/80" aria-label="Verplaats naar links">←</button>
                <button type="button" onClick={() => remove(p.id)}
                  className="bg-red-600/70 rounded px-1.5 text-sm text-white hover:bg-red-600" aria-label="Verwijderen">×</button>
                <button type="button" onClick={() => move(p.id, 1)}
                  className="bg-black/60 rounded px-1.5 text-sm text-white/90 hover:bg-black/80" aria-label="Verplaats naar rechts">→</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {order.length > 1 && (
        <button type="button" onClick={() => persist(order)}
          className="px-3 py-1.5 rounded-lg bg-volt/20 text-volt text-xs font-semibold hover:bg-volt/30 transition-colors">
          Volgorde opslaan
        </button>
      )}
    </div>
  );
}
