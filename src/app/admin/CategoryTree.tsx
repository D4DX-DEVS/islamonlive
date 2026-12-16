"use client";

import { useMemo, useState } from "react";
import { FieldLabel } from "./form-parts";
import { Icon } from "./icons";
import { inputClass, Skeleton, stripHtml, type Category } from "./ui";
import { categoryRows, filterRows } from "./category-tree";

/* Pick any number of categories for an article. Every category is listed,
   its sub-categories indented beneath it; the ticked ones also show as chips
   on top. The order they were ticked in is kept, and an id that is no longer
   in the list stays selected (shown as #id) rather than being dropped
   without the editor knowing. */
export default function CategoryTree({ categories, value, onChange, loading = false }: { categories: Category[]; value: number[]; onChange: (ids: number[]) => void; loading?: boolean }) {
  const [query, setQuery] = useState("");
  const clean = useMemo(() => categories.map((item) => ({ ...item, name: stripHtml(item.name) })), [categories]);
  const rows = useMemo(() => categoryRows(clean), [clean]);
  const shown = useMemo(() => filterRows(rows, query), [rows, query]);
  // "Life › Family": the same sub-category name can sit under several parents, so a chip names its parent too
  const names = useMemo(() => {
    const plain = new Map(clean.map((item) => [item.id, item.name]));
    return new Map(rows.map(({ category, ancestors }) => [category.id, ancestors.length ? `${plain.get(ancestors[ancestors.length - 1])} › ${category.name}` : category.name]));
  }, [clean, rows]);
  const chosen = new Set(value);
  const toggle = (id: number) => onChange(chosen.has(id) ? value.filter((item) => item !== id) : [...value, id]);

  return <div>
    <div className="flex items-baseline justify-between gap-3">
      <FieldLabel>Categories</FieldLabel>
      <span className="flex items-center gap-3 text-xs text-slate-500">
        {value.length > 0 ? `${value.length} selected` : "None selected"}
        {value.length > 0 && <button type="button" onClick={() => onChange([])} className="font-semibold text-violet-700 hover:underline">Clear</button>}
      </span>
    </div>
    <p className="mt-1 text-xs text-slate-500">Tick every category the article belongs to. Sub-categories are listed under their parent.</p>

    {value.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Selected categories">
      {value.map((id) => <span key={id} className="inline-flex min-h-8 max-w-full items-center gap-1 rounded-full bg-violet-50 pl-3 pr-1 text-xs font-semibold text-violet-800">
        <span className="min-w-0 [overflow-wrap:anywhere]">{names.get(id) ?? `#${id}`}</span>
        <button type="button" aria-label={`Remove ${names.get(id) ?? `category ${id}`}`} onClick={() => toggle(id)} className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full hover:bg-violet-100"><Icon name="close" className="h-3.5 w-3.5" strokeWidth={2.2} /></button>
      </span>)}
    </div>}

    <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={loading ? "Loading categories…" : "Search categories…"} aria-label="Search categories" disabled={loading} className={`${inputClass} mt-2`} />

    <div className="mt-2 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1">
      {loading
        ? <div className="space-y-2 p-2" aria-busy="true"><Skeleton className="h-6 w-1/2" /><Skeleton className="h-6 w-2/3" /><Skeleton className="h-6 w-1/3" /></div>
        : shown.length === 0
          ? <p className="px-3 py-3 text-sm text-slate-500">{rows.length ? "No categories match." : "No categories yet."}</p>
          : <ul aria-label="Categories">
            {shown.map(({ category, depth }) => {
              const on = chosen.has(category.id);
              return <li key={category.id}>
                <label className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg py-2 pr-3 transition hover:bg-violet-50 ${on ? "bg-violet-50/70" : ""}`} style={{ paddingLeft: 12 + depth * 24 }}>
                  <input type="checkbox" checked={on} onChange={() => toggle(category.id)} className="h-5 w-5 shrink-0 rounded border-slate-300 accent-violet-700" />
                  <span className={`min-w-0 flex-1 text-sm [overflow-wrap:anywhere] ${depth === 0 ? "font-semibold text-slate-900" : "text-slate-700"}`}>{category.name}</span>
                  <span className="shrink-0 text-xs tabular-nums text-slate-400" title="Articles in this category">{category.count}</span>
                </label>
              </li>;
            })}
          </ul>}
    </div>
  </div>;
}
