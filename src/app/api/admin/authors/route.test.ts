import { beforeEach, describe, expect, it, vi } from "vitest";
import { collection } from "@/lib/db/client";
import type { MediaDoc, PostDoc, UserDoc } from "@/lib/db/types";

const session = vi.hoisted(() => ({ userId: 0 }));
const calls = vi.hoisted(() => ({ paths: [] as string[], purged: [] as string[] }));
vi.mock("@/lib/wp-admin", () => ({
  getAdminSessionUser: async () => session.userId ? { session, user: await (await collection("users")).findOne({ _id: session.userId }) } : null,
}));
vi.mock("@/lib/env", async (original) => ({ ...(await original<typeof import("@/lib/env")>()), DATA_SOURCE: "mongo" }));
vi.mock("next/cache", () => ({ revalidateTag: () => undefined, revalidatePath: (path: string) => { calls.paths.push(path); }, unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/cloudflare", () => ({ purgePaths: async (paths: Iterable<string>) => { calls.purged.push(...paths); return { ok: true }; } }));

const route = await import("./route");
const usage = await import("./usage/route");
const { articleCounts } = await import("@/lib/admin-authors");

const BOSS = 9301, EDITOR = 9302, OLD = 9303, HEIR = 9304, EMPTY = 9305;
const USERS = [BOSS, EDITOR, OLD, HEIR, EMPTY];
const POSTS = [9401, 9402, 9403];
const user = (_id: number, name: string, role: string) => ({ _id, name, slug: `u${_id}`, path: `/author/u${_id}/`, link: `https://islamonlive.in/author/u${_id}/`, description: "", avatars: {}, avatar_url: null, username: `u${_id}`, email: null, role, roles: [role], is_active: true }) as unknown as UserDoc;
const seo = { title: "T", description: "kept", author: "Old", twitter_misc: { "Written by": "Old", "Estimated reading time": "3 minutes" }, schema: { "@context": "https://schema.org", "@graph": [
  { "@type": "Article", headline: "T", author: { name: "Old", "@id": "#old" } }, { "@type": "WebPage", name: "T", author: { "@id": "#old" } }, { "@type": "Person", "@id": "#old", name: "Old" },
] } };
const remove = (body: unknown) => route.DELETE(new Request("http://localhost/api/admin/authors/", { method: "DELETE", body: JSON.stringify(body) }));
const exists = async (id: number) => Boolean(await (await collection("users")).findOne({ _id: id }));

describe("deleting authors", () => {
  beforeEach(async () => {
    session.userId = BOSS; calls.paths = []; calls.purged = [];
    const users = await collection("users"), posts = await collection("posts"), media = await collection("media");
    await users.deleteMany({ _id: { $in: USERS } });
    await posts.deleteMany({ _id: { $in: POSTS } });
    await media.deleteMany({ _id: 9501 });
    await users.insertMany([user(BOSS, "Boss", "administrator"), user(EDITOR, "Ed", "editor"), user(OLD, "Old", "author"), user(HEIR, "Heir", "author"), user(EMPTY, "Empty", "author")]);
    await posts.insertMany([
      { _id: 9401, status: "publish", path: "/life/a/", author_id: OLD, published_at: new Date(), seo },
      { _id: 9402, status: "trash", path: "/life/b/", author_id: OLD, published_at: new Date(), seo: null },
      { _id: 9403, status: "publish", path: "/life/c/", author_id: HEIR, published_at: new Date(), seo: null },
    ] as unknown as PostDoc[]);
    await media.insertOne({ _id: 9501, author_id: OLD } as unknown as MediaDoc);
  });

  it("is for administrators only", async () => {
    session.userId = 0;
    expect((await remove({ ids: [EMPTY] })).status).toBe(401);
    session.userId = EDITOR;
    expect((await remove({ ids: [EMPTY] })).status).toBe(403);
    expect((await usage.GET(new Request(`http://localhost/x?ids=${OLD}`))).status).toBe(403);
    expect(await exists(EMPTY)).toBe(true);
  });

  it("deletes an author with no articles, and records it", async () => {
    expect(await (await remove({ ids: [EMPTY] })).json()).toEqual({ ok: true, deleted: 1, moved: 0 });
    expect(await exists(EMPTY)).toBe(false);
    expect(await (await collection("admin_activity")).findOne({ action: "user.delete", "target.id": EMPTY })).toBeTruthy();
  });

  it("counts what an author has, drafts and trash included", async () => {
    expect(await (await usage.GET(new Request(`http://localhost/x?ids=${OLD}`))).json()).toEqual({ articles: 2, pages: 0, media: 1 });
  });

  it("totals each author's articles for the list, trash left out", async () => {
    const counts = await articleCounts();
    expect([counts.get(OLD), counts.get(HEIR), counts.get(EMPTY)]).toEqual([1, 1, undefined]);
  });

  it("refuses to orphan articles", async () => {
    expect((await remove({ ids: [OLD] })).status).toBe(409);
    expect((await remove({ ids: [OLD], reassignTo: OLD })).status).toBe(400);
    expect((await remove({ ids: [OLD], reassignTo: 999999 })).status).toBe(404);
    expect(await exists(OLD)).toBe(true);
    expect((await (await collection("posts")).findOne({ _id: 9401 }))?.author_id).toBe(OLD);
  });

  it("moves everything to the chosen author, then deletes the profile", async () => {
    expect(await (await remove({ ids: [OLD, EMPTY], reassignTo: HEIR })).json()).toEqual({ ok: true, deleted: 2, moved: 2 });
    expect([await exists(OLD), await exists(EMPTY), await exists(HEIR)]).toEqual([false, false, true]);
    const posts = await collection("posts");
    expect(await posts.countDocuments({ _id: { $in: POSTS }, author_id: HEIR })).toBe(3);
    expect((await (await collection("media")).findOne({ _id: 9501 }))?.author_id).toBe(HEIR);
    const head = (await posts.findOne({ _id: 9401 }))!.seo as unknown as typeof seo;
    expect(head).toMatchObject({ description: "kept", author: "Heir", twitter_misc: { "Written by": "Heir", "Estimated reading time": "3 minutes" } });
    const graph = head.schema["@graph"] as Record<string, unknown>[];
    const people = graph.filter((node) => node["@type"] === "Person");
    expect(people).toHaveLength(1);
    expect(people[0].name).toBe("Heir");
    expect(graph[0]).toMatchObject({ headline: "T", author: { name: "Heir", "@id": people[0]["@id"] } });
    expect(JSON.stringify(head)).not.toContain("#old");
    for (const path of [`/author/u${OLD}/`, `/author/u${HEIR}/`, "/life/a/", "/"]) { expect(calls.paths).toContain(path); expect(calls.purged).toContain(path); }
    expect(calls.paths).not.toContain("/life/b/");
  });

  it("leaves staff and people with an editing history alone", async () => {
    expect((await remove({ ids: [EDITOR] })).status).toBe(400);
    expect((await remove({ ids: [EMPTY, BOSS], reassignTo: HEIR })).status).toBe(400);
    await (await collection("posts")).updateOne({ _id: 9403 }, { $set: { created_by: EMPTY } });
    expect((await remove({ ids: [EMPTY] })).status).toBe(409);
    expect([await exists(EDITOR), await exists(BOSS), await exists(EMPTY)]).toEqual([true, true, true]);
  });

  it("rejects bad input", async () => {
    for (const ids of [undefined, [], ["1"], [{ $ne: 1 }], [-1], Array.from({ length: 51 }, (_, i) => i + 1)]) expect((await remove({ ids })).status).toBe(400);
    expect((await remove({ ids: [987654] })).status).toBe(404);
  });
});
