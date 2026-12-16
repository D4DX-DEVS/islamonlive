"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import type { Tab } from "@/components/TabbedSection";
import type { PostItem } from "@/components/PostCards";

/* A wide section: one big picture card (category, title, excerpt, byline and a
   "Read more" button over the photo) beside a short list of rows (thumbnail,
   category, title, byline), with the category's sub-categories as a pill
   filter. Picking a filter swaps both halves.

   SectionTabs hides its pills on phones; here the filters are the point of the
   section, so on phones they become a row that swipes sideways instead. */

/* One chip colour per sub-category, in the order of the filter, so Women and
   Family never share one. Literal class names, so Tailwind sees every one. */
const CHIPS = [
  "bg-purple-100 text-purple-800",
  "bg-emerald-100 text-emerald-800",
  "bg-orange-100 text-orange-800",
  "bg-sky-100 text-sky-800",
  "bg-rose-100 text-rose-800",
  "bg-amber-100 text-amber-800",
];

function chipClass(category: string, labels: string[]): string {
  const at = labels.indexOf(category);
  if (at > 0) return CHIPS[(at - 1) % CHIPS.length];
  // a category that is not one of the filters (or the parent itself): a stable colour from its name
  let hash = 0;
  for (const ch of category) hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  return CHIPS[hash % CHIPS.length];
}

function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="h-4 w-4 shrink-0">
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </svg>
  );
}

function HeartIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="h-4 w-4 shrink-0">
      <path d="M12 20.5s-7.5-4.6-9.2-9.4C1.7 7.7 3.7 4.5 7 4.5c2 0 3.4 1 5 3 1.6-2 3-3 5-3 3.3 0 5.3 3.2 4.2 6.6-1.7 4.8-9.2 9.4-9.2 9.4Z" />
    </svg>
  );
}

/* Date, then the author's photo and name as the site's other sections show
   them (the Malayalam name as written in the CMS). The data-meta marks are the
   ones Byline uses, so a section's "hide card details" setting still works. */
function Meta({ item, light = false, linkAuthor = false }: { item: PostItem; light?: boolean; /** Only where the meta is not already inside a link. */ linkAuthor?: boolean }) {
  const nameClass = `min-w-0 font-medium [overflow-wrap:anywhere] ${light ? "text-white" : "text-zinc-700"}`;
  return (
    <p data-meta="byline" className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-[13px] ${light ? "text-zinc-200" : "text-zinc-500"}`}>
      <span data-meta="date" className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
        <CalendarIcon />
        {item.date}
      </span>
      {item.author && (
        <>
          <span data-meta="sep" aria-hidden className={`h-3.5 w-px ${light ? "bg-white/40" : "bg-zinc-300"}`} />
          <span className="inline-flex min-w-0 items-center gap-1.5">
            {item.authorAvatar ? (
              <Image data-meta="author" src={item.authorAvatar} alt="" width={24} height={24} className="h-6 w-6 shrink-0 rounded-full object-cover ring-1 ring-black/10" unoptimized />
            ) : (
              <span data-meta="author" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-zinc-500">
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className="h-4 w-4">
                  <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0 1.8c-3.2 0-7 1.7-7 3.9V20h14v-2.3c0-2.2-3.8-3.9-7-3.9Z" />
                </svg>
              </span>
            )}
            {linkAuthor && item.authorHref ? (
              <Link data-meta="author" href={item.authorHref} className={`${nameClass} hover:underline`}>{item.author}</Link>
            ) : (
              <span data-meta="author" className={nameClass}>{item.author}</span>
            )}
          </span>
        </>
      )}
    </p>
  );
}

export default function FeatureSplitSection({ title, tabs, rows = 4, linkLabel = "" }: { title: string; tabs: Tab[]; /** Rows beside the big card. */ rows?: number; /** "" = "See all". */ linkLabel?: string }) {
  const [active, setActive] = useState(0);
  const tab = tabs[active];
  if (!tab) return null;

  const labels = tabs.map((t) => t.label);
  const [featured, ...rest] = tab.items;
  const list = rest.slice(0, rows);

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3 border-l-4 border-purple-800 pl-3 pr-2 sm:mb-5">
        <h2 className="text-xl font-extrabold text-zinc-900 sm:text-2xl">{title}</h2>
        {tabs.length > 1 && (
          // under the title on phones, between the title and "See all" from sm up; swipes sideways when it does not fit
          <div className="scrollbar-none order-last -ml-3 flex w-[calc(100%+0.75rem)] overflow-x-auto pl-3 pr-3 sm:order-none sm:m-0 sm:w-auto sm:min-w-0 sm:flex-1 sm:p-0">
            <div className="mx-auto inline-flex w-max items-center gap-1 rounded-full bg-zinc-100 p-1 ring-1 ring-zinc-200/80">
              {tabs.map((t, n) => (
                <button
                  key={t.label}
                  type="button"
                  onClick={() => setActive(n)}
                  aria-pressed={n === active}
                  className={`pill shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition sm:px-5 ${
                    n === active ? "bg-purple-800 text-white shadow-sm" : "text-zinc-600 hover:bg-white hover:text-purple-800"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        )}
        <Link href={tab.href} className="ml-auto inline-flex items-center gap-1.5 text-sm font-bold text-purple-800 hover:underline sm:ml-0 sm:text-base">
          {linkLabel || "See all"} →
        </Link>
      </div>

      <div className="grid gap-4 sm:gap-5 lg:grid-cols-[1.45fr_1fr] lg:gap-6 [&>*]:min-w-0">
        {featured && (
          <article className="group relative isolate flex min-h-[26rem] flex-col justify-end overflow-hidden rounded-2xl bg-zinc-900 shadow-lg sm:min-h-[30rem] lg:min-h-[32rem]">
            {/* the picture and the dark fade: one link over the whole card, under the text */}
            <Link href={featured.href} tabIndex={-1} aria-hidden className="absolute inset-0 -z-10 block">
              {featured.img && (
                <Image src={featured.img} alt="" fill sizes="(max-width: 1024px) 100vw, 58vw" className="object-cover object-top transition duration-700 group-hover:scale-105" />
              )}
              <span className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/50 to-black/0" />
            </Link>

            <div className="pointer-events-none p-5 pt-24 sm:p-7 sm:pt-28">
              {featured.category && (
                <span data-meta="category" className="pill pointer-events-auto mb-3 inline-flex items-center gap-1.5 rounded-full bg-purple-700 px-3.5 py-1.5 text-sm font-semibold text-white">
                  <HeartIcon />
                  {featured.category}
                </span>
              )}
              <Link href={featured.href} className="pointer-events-auto block">
                <h3
                  className="border-l-[3px] border-purple-500 pl-4 text-2xl font-extrabold leading-snug text-white sm:text-3xl sm:leading-snug"
                  dangerouslySetInnerHTML={{ __html: featured.title }}
                />
              </Link>
              {featured.excerpt && (
                <p data-meta="excerpt" className="mt-3 line-clamp-2 text-sm leading-relaxed text-white/90 sm:text-base">{featured.excerpt}</p>
              )}
              <div className="pointer-events-auto mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-white/25 pt-4">
                <Meta item={featured} light linkAuthor />
                <Link
                  href={featured.href}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-purple-700 px-6 text-sm font-semibold text-white shadow-lg transition hover:bg-purple-600 sm:text-base"
                >
                  Read more →
                </Link>
              </div>
            </div>
          </article>
        )}

        {list.length > 0 && (
          // on computers the rows share the big card's height, so both halves end level
          <ul className="flex flex-col gap-3 lg:gap-4 [&>li]:min-w-0 lg:[&>li]:flex-1">
            {list.map((p) => (
              <li key={p.href}>
                <Link
                  href={p.href}
                  className="group flex h-full items-stretch gap-3 rounded-2xl border border-zinc-200/80 bg-white p-2.5 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-purple-200 hover:shadow-md sm:gap-4 sm:p-3"
                >
                  <div className="relative min-h-24 w-28 shrink-0 self-stretch overflow-hidden rounded-xl bg-zinc-100 sm:w-32 lg:w-36">
                    {p.img && <Image src={p.img} alt="" fill sizes="160px" className="object-cover transition duration-500 group-hover:scale-105" />}
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 py-0.5">
                    {p.category && (
                      <span data-meta="category" className={`pill inline-flex w-fit items-center rounded-full px-3 py-1 text-xs font-semibold ${chipClass(p.category, labels)}`}>{p.category}</span>
                    )}
                    <h3
                      className="line-clamp-3 text-sm font-bold leading-snug text-zinc-900 [overflow-wrap:anywhere] group-hover:text-purple-800 sm:line-clamp-2 sm:text-base"
                      dangerouslySetInnerHTML={{ __html: p.title }}
                    />
                    <Meta item={p} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
