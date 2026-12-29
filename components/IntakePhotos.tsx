"use client";
import { useEffect, useRef, useState } from "react";
import { photoError } from "@/lib/intake";
function Thumbnail({ file }: { file: File }) {
  const [url, set] = useState("");
  useEffect(() => {
    const src = URL.createObjectURL(file);
    set(src);
    return () => URL.revokeObjectURL(src);
  }, [file]);
  return url ? (
    <img
      className="size-14 rounded-lg object-cover bg-panel"
      alt=""
      src={url}
    />
  ) : null;
}
export function IntakePhotos({
  name,
  lang,
  title,
}: {
  name: string;
  lang: string;
  title: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [files, update] = useState<File[]>([]);
  const en = lang === "en",
    error = photoError(files, lang);
  function sync(list: File[]) {
    const el = input.current!;
    const dt = new DataTransfer();
    for (const f of list) dt.items.add(f);
    el.files = dt.files;
    el.setCustomValidity(photoError(list, lang));
    update(list);
  }
  return (
    <div className="mt-3 space-y-3 text-sm text-body min-w-0">
      <p>{title}</p>
      <div className="flex items-center flex-wrap gap-3">
        <button
          type="button"
          className="inline-flex items-center gap-2 rounded-xl border border-volt/40 bg-volt/10 px-4 py-2.5 font-semibold text-volt hover:bg-volt/20 cursor-pointer"
          onClick={() => input.current?.click()}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            className="size-5"
            aria-hidden="true"
          >
            <path d="M12 16V3m-6 6 6-6 6 6M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
          </svg>
          {en ? "Choose photos" : "Foto’s kiezen"}
        </button>
        <input
          type="file"
          name={name}
          ref={input}
          aria-label={title}
          tabIndex={-1}
          className="sr-only pointer-events-none"
          multiple
          accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
          onChange={(e) => {
            const added = Array.from(e.target.files ?? []);
            sync([
              ...files,
              ...added.filter(
                (f) =>
                  !files.some(
                    (old) =>
                      old.name === f.name &&
                      old.size === f.size &&
                      old.lastModified === f.lastModified,
                  ),
              ),
            ]);
          }}
        />
        <span aria-live="polite">
          {files.length}/6 ·{" "}
          {en ? "25 MB each, 45 MB total" : "25 MB per foto, 45 MB totaal"}
        </span>
      </div>
      {error && (
        <p role="alert" className="text-red-300 break-words">
          {error}
        </p>
      )}
      {files.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2">
          {files.map((file, i) => (
            <li
              className="flex items-center gap-3 p-2 min-w-0 rounded-xl bg-panel border border-edge"
              key={i}
            >
              <Thumbnail file={file} />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {file.name}
              </span>
              <button
                type="button"
                className="p-3 text-xl hover:text-red-300"
                aria-label={(en ? "Remove " : "Verwijder ") + file.name}
                onClick={() => sync(files.filter((_, k) => k !== i))}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
