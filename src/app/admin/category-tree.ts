/* The article form's category list: every category with its sub-categories
   under it. Pure functions, so the ordering and the search are tested apart
   from the screen. */

export type TreeCategory = { id: number; name: string; /** 0 or missing = a top-level category. */ parent?: number; count?: number };

export type TreeRow<T extends TreeCategory = TreeCategory> = {
  category: T;
  /** 0 for a top-level category, 1 for its child, and so on. */
  depth: number;
  /** Parent first: the ids from the top-level category down to this one's parent. */
  ancestors: number[];
};

const byName = (a: TreeCategory, b: TreeCategory) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.id - b.id;

/** Every category in tree order: a top-level category, then its sub-categories (each followed by its own), siblings by name.
    A category whose parent is missing from the list is shown at the top level, and a parent loop is cut,
    so no category ever drops out of the list. */
export function categoryRows<T extends TreeCategory>(categories: T[]): TreeRow<T>[] {
  const known = new Set(categories.map((c) => c.id));
  const children = new Map<number, T[]>();
  const roots: T[] = [];
  for (const category of categories) {
    const parent = category.parent ?? 0;
    if (parent && parent !== category.id && known.has(parent)) children.set(parent, [...(children.get(parent) ?? []), category]);
    else roots.push(category);
  }

  const rows: TreeRow<T>[] = [];
  const seen = new Set<number>();
  const walk = (category: T, depth: number, ancestors: number[]) => {
    if (seen.has(category.id)) return;
    seen.add(category.id);
    rows.push({ category, depth, ancestors });
    for (const child of (children.get(category.id) ?? []).sort(byName)) walk(child, depth + 1, [...ancestors, category.id]);
  };
  for (const root of roots.sort(byName)) walk(root, 0, []);
  // only a parent loop leaves anything unvisited: show those at the top level
  for (const category of [...categories].sort(byName)) walk(category, 0, []);
  return rows;
}

/** The rows whose name contains the search text, each with the parents above it so a match keeps its place in the tree. */
export function filterRows<T extends TreeCategory>(rows: TreeRow<T>[], query: string): TreeRow<T>[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return rows;
  const matched = rows.filter((row) => row.category.name.toLocaleLowerCase().includes(needle));
  const keep = new Set<number>();
  for (const row of matched) { keep.add(row.category.id); for (const id of row.ancestors) keep.add(id); }
  return rows.filter((row) => keep.has(row.category.id));
}

/** A category choice as one comparable string: the same ids in any order are the same choice. */
export const categoryKey = (ids: number[]): string => [...ids].sort((a, b) => a - b).join(",");
