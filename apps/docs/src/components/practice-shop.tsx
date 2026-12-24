"use client";

import { type Language, LanguageFromLink } from "@probevia/ui";
import { useEffect, useState } from "react";
import { searchProducts } from "../../../../examples/demo-shop/products.mjs";
import { texts } from "../../../../examples/demo-shop/texts.mjs";

const button =
  "min-h-10 rounded bg-[#0b6477] px-3.5 font-medium text-white hover:bg-[#084d5c]";
const field = "min-h-10 min-w-0 rounded border border-[#9db0b8] px-3";

export function PracticeShop({
  language,
  notice,
}: {
  language: Language;
  notice: string;
}) {
  const text = texts[language];
  const [query, setQuery] = useState<string>();
  const [added, setAdded] = useState(false);

  useEffect(() => {
    setQuery(new URLSearchParams(location.search).get("q") ?? undefined);
  }, []);

  const found =
    query === undefined
      ? []
      : searchProducts({ query, maxPrice: Number.POSITIVE_INFINITY, language });

  return (
    <div className="min-h-dvh bg-white text-[#1c2b33] [color-scheme:light]">
      <LanguageFromLink />
      <div className="mx-auto max-w-240 p-6">
        <header className="flex flex-wrap items-center gap-4 border-[#d5dde1] border-b pb-4">
          <h1 className="text-[22px]">{text.shop}</h1>
          <form className="flex min-w-0 flex-wrap gap-2">
            <input
              key={query}
              type="search"
              name="q"
              defaultValue={query}
              placeholder={text.searchFor}
              data-testid="search-input"
              className={field}
            />
            <button type="submit" className={button}>
              {text.search}
            </button>
          </form>
        </header>
        <main className="py-6">
          {query === undefined ? (
            <p>{text.hint}</p>
          ) : (
            <>
              <h2 className="text-[22px]">{text.results}</h2>
              {found.length === 0 ? <p>{text.noResults}</p> : null}
              <ul className="results mt-3">
                {found.map(({ id, name, price }) => (
                  <li
                    key={id}
                    data-testid="product-card"
                    className="card flex flex-wrap items-center gap-4 border-[#d5dde1] border-b py-3"
                  >
                    <a href={`#${id}`} className="name mr-auto text-[#0b6477]">
                      {name}
                    </a>
                    <span className="price">{`${price} ${text.currency}`}</span>
                    <button
                      type="button"
                      className={button}
                      onClick={() => setAdded(true)}
                    >
                      {text.addToCart}
                    </button>
                  </li>
                ))}
              </ul>
              <p role="status" className="mt-4">
                {added ? text.added : ""}
              </p>
            </>
          )}
        </main>
        <p className="text-[#51646e] text-sm">{notice}</p>
      </div>
    </div>
  );
}
