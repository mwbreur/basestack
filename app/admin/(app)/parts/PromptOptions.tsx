"use client";

export function PromptOptions({price, description, priceLabel, descriptionLabel}: {
  price?: boolean; description?: boolean; priceLabel: string; descriptionLabel: string;
}) {
  return (
    <div className="col-span-full flex flex-wrap gap-x-6 gap-y-2 text-sm text-body">
      <label className="inline-flex cursor-pointer items-center gap-2">
        <input type="checkbox" className="size-4 accent-volt" name="ask_price" defaultChecked={price}
          onChange={e => {
            const field = e.currentTarget.form?.elements.namedItem("price");
            if (e.currentTarget.checked && field instanceof HTMLInputElement && !field.value) field.value = "0.00";
          }} />
        {priceLabel}
      </label>
      <label className="inline-flex cursor-pointer items-center gap-2">
        <input type="checkbox" className="size-4 accent-volt" name="ask_description" defaultChecked={description} />
        {descriptionLabel}
      </label>
    </div>
  );
}
