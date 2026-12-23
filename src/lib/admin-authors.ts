import { revalidatePath, revalidateTag } from "next/cache";
import { recordActivity } from "@/lib/activity";
import { authorPerson, withAuthor } from "@/lib/admin-rest/posts-seo";
import { staffRole, type AdminActor } from "@/lib/auth/actor";
import { purgePaths } from "@/lib/cloudflare";
import { collection } from "@/lib/db/client";
import type { UserDoc } from "@/lib/db/types";

/* Deleting author profiles from the Authors screen.

   A byline is public: the article, its search-engine data and the /author/ page
   all name it. So articles are never deleted with their author and never left
   pointing at nobody: they move to another author first, and the profile goes
   last. If anything fails part-way the profile still exists and the delete can
   simply be run again. Staff accounts are the Team page's to remove. */

/** The most profiles one request deletes. */
export const MAX_AUTHORS_PER_DELETE = 50;
/** Article pages refreshed at once, newest first; the rest follow when their own 60 seconds are up. */
const MAX_REFRESHED_ARTICLES = 200;
const BATCH = 200;

export class DeleteAuthorsError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

function idList(value: unknown): number[] {
  const ids = Array.isArray(value) ? [...new Set(value)] : [];
  if (!ids.length || !ids.every((id): id is number => Number.isInteger(id) && id > 0)) throw new DeleteAuthorsError("Choose an author to delete.");
  if (ids.length > MAX_AUTHORS_PER_DELETE) throw new DeleteAuthorsError(`Delete at most ${MAX_AUTHORS_PER_DELETE} authors at a time.`);
  return ids;
}

export interface AuthorUsage { articles: number; pages: number; media: number }

/** What the authors own, counting drafts and trash: those need an author too. */
export async function authorUsage(value: unknown): Promise<AuthorUsage> {
  const filter = { author_id: { $in: idList(value) } };
  const [articles, pages, media] = await Promise.all([
    (await collection("posts")).countDocuments(filter),
    (await collection("pages")).countDocuments(filter),
    (await collection("media")).countDocuments(filter),
  ]);
  return { articles, pages, media };
}

/** Articles per author id, the way the Articles list counts them: every status except trash. */
export async function articleCounts(): Promise<Map<number, number>> {
  const rows = await (await collection("posts")).aggregate<{ _id: number | null; n: number }>([
    { $match: { status: { $ne: "trash" } } },
    { $group: { _id: "$author_id", n: { $sum: 1 } } },
  ]).toArray();
  return new Map(rows.flatMap((row) => (row._id === null ? [] : [[row._id, row.n] as const])));
}

async function reassign(ids: number[], target: UserDoc): Promise<string[]> {
  const posts = await collection("posts");
  const person = await authorPerson(target);
  const refreshed: string[] = [];
  for (;;) {
    // moved articles leave the filter, so the first batch is always the next one
    const batch = await posts.find({ author_id: { $in: ids } }, { projection: { path: 1, status: 1, seo: 1, author_id: 1 } }).sort({ published_at: -1 }).limit(BATCH).toArray();
    if (!batch.length) break;
    await posts.bulkWrite(batch.map((post) => ({
      updateOne: {
        filter: { _id: post._id, author_id: post.author_id },
        update: { $set: { author_id: target._id, ...(post.seo ? { seo: withAuthor(post.seo, target, person) } : {}) } },
      },
    })));
    for (const post of batch) if (post.status === "publish" && post.path && refreshed.length < MAX_REFRESHED_ARTICLES) refreshed.push(post.path);
  }
  const filter = { author_id: { $in: ids } };
  await (await collection("pages")).updateMany(filter, { $set: { author_id: target._id } });
  await (await collection("media")).updateMany(filter, { $set: { author_id: target._id } });
  return refreshed;
}

export async function deleteAuthors(actor: AdminActor, value: unknown, reassignTo: unknown): Promise<{ deleted: number; moved: number }> {
  const ids = idList(value);
  const users = await collection("users");
  const docs = (await users.find({ _id: { $in: ids } }).toArray()) as UserDoc[];
  if (docs.length !== ids.length) throw new DeleteAuthorsError("That author no longer exists. Reload the page.", 404);
  // a deactivated editor is still a staff account
  const staff = docs.find((doc) => doc._id === actor.id || staffRole({ ...doc, is_active: true }));
  if (staff) throw new DeleteAuthorsError(`${staff.name} is an editor or administrator. Remove them on the Team page.`);
  // someone who once worked in the admin: "added by" and "last edited by" still name them
  const worked = await (await collection("posts")).findOne({ $or: [{ created_by: { $in: ids } }, { updated_by: { $in: ids } }] }, { projection: { created_by: 1, updated_by: 1 } });
  if (worked) {
    const name = docs.find((doc) => doc._id === worked.created_by || doc._id === worked.updated_by)?.name;
    throw new DeleteAuthorsError(`${name} added or edited articles as a team member, so the profile is kept for the record.`, 409);
  }

  const usage = await authorUsage(ids);
  let target: UserDoc | null = null;
  if (reassignTo !== undefined && reassignTo !== null) {
    if (!Number.isInteger(reassignTo) || ids.includes(reassignTo as number)) throw new DeleteAuthorsError("Choose a different author to receive the articles.");
    target = (await users.findOne({ _id: reassignTo as number })) as UserDoc | null;
    if (!target) throw new DeleteAuthorsError("The author chosen to receive the articles no longer exists.", 404);
  }
  if (usage.articles + usage.pages + usage.media > 0 && !target) throw new DeleteAuthorsError("Choose who the articles move to first.", 409);

  const articlePaths = target ? await reassign(ids, target) : [];
  await users.deleteMany({ _id: { $in: ids } });
  for (const doc of docs) await recordActivity(actor, "user.delete", { type: "user", id: doc._id, title: target && usage.articles ? `${doc.name} (author; articles moved to ${target.name})` : `${doc.name} (author)`, link: null });

  const paths = new Set(["/", "/read/", ...docs.map((doc) => doc.path), ...(target ? [target.path] : []), ...articlePaths].filter(Boolean));
  for (const tag of ["wp", "wp:posts", "wp:users", "sitemap"]) revalidateTag(tag, { expire: 0 });
  for (const path of paths) revalidatePath(path);
  await purgePaths(paths);
  return { deleted: docs.length, moved: usage.articles };
}
