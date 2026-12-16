import { revalidatePath, revalidateTag } from "next/cache";
import { purgePaths } from "@/lib/cloudflare";
import { collection } from "@/lib/db/client";
import { DATA_SOURCE } from "@/lib/env";
import { toSitePath } from "@/lib/urls";

type SavedPost = {
  link?: unknown;
  status?: unknown;
  /** URLs the post has left (MongoDB backend); their cached pages must go too. */
  old_paths?: unknown;
  /** Category ids the post is in: the lists of those categories show it. */
  categories?: unknown;
  /** The author's user id: the author page lists it. */
  author?: unknown;
};

function postPath(link: unknown): string | null {
  if (typeof link !== "string" || !link) return null;
  try {
    return toSitePath(link);
  } catch {
    return null;
  }
}

const ids = (value: unknown): number[] => (Array.isArray(value) ? value.filter((id): id is number => Number.isInteger(id) && id > 0) : []);

/** The list pages a saved post shows on besides the front page: each of its categories and the categories above them
    (a parent's page lists its sub-categories' posts too), and its author's page. MongoDB backend only, where a page
    is cached as a whole; best effort, so a lookup failure never fails the save. */
async function listingPaths(post: SavedPost): Promise<string[]> {
  if (DATA_SOURCE !== "mongo") return [];
  try {
    const paths: string[] = [];
    const categories = await collection("categories");
    const seen = new Set<number>();
    let level = ids(post.categories);
    while (level.length) {
      level = level.filter((id) => !seen.has(id));
      for (const id of level) seen.add(id);
      if (!level.length) break;
      const docs = await categories.find({ _id: { $in: level } }, { projection: { path: 1, parent_id: 1 } }).toArray();
      level = [];
      for (const doc of docs) {
        if (doc.path) paths.push(doc.path);
        if (doc.parent_id) level.push(doc.parent_id);
      }
    }
    const [author] = ids([Number(post.author)]);
    if (author) {
      const user = await (await collection("users")).findOne({ _id: author }, { projection: { path: 1 } });
      if (user?.path) paths.push(user.path);
    }
    return paths;
  } catch {
    return [];
  }
}

/**
 * Drop the public cache after a write made through the admin workspace.
 *
 * The WordPress webhook covers edits made in wp-admin. The Next admin writes
 * through the REST API directly, so it must perform the same invalidation
 * itself or readers can continue to receive the old article until TTL expiry.
 *
 * Everything is expired outright, not marked stale-while-revalidate ("max"): an
 * editor who saves and reloads must see the new article, and with "max" the
 * first reload after a save was still served the old copy. The cost is that
 * the next visitor to each page waits for it to render once.
 */
export async function invalidatePublicPostCache(post: SavedPost): Promise<void> {
  const profile = { expire: 0 };
  const tags = ["wp", "wp:posts", "wp:categories", "wp:tags", "sitemap"];
  // the front page and "Read" list the newest articles; the rest of the lists a post shows on come from listingPaths
  const paths = new Set<string>(["/", "/read/"]);
  const articlePath = postPath(post.link);
  if (articlePath) paths.add(articlePath);
  for (const path of await listingPaths(post)) paths.add(path);
  /* A renamed post's old URL is cached as the article (200). Left to
     stale-while-revalidate, Next re-renders it in the background into a 308
     and replays that from cache without its Location header, so readers and
     Google get a redirect to nowhere. Purging the path makes the next visit
     render the redirect fresh, which keeps the header. */
  if (Array.isArray(post.old_paths)) for (const old of post.old_paths) if (typeof old === "string" && old.startsWith("/")) paths.add(old);

  for (const tag of tags) revalidateTag(tag, profile);
  for (const path of paths) revalidatePath(path);

  // Cloudflare is optional in local and preview environments. purgePaths is
  // deliberately best-effort, so a CDN outage never turns a successful WP
  // save into a failed admin request.
  await purgePaths(paths);
}
