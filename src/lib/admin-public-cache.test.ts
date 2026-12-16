import { beforeEach, describe, expect, it, vi } from "vitest";
import { collection } from "@/lib/db/client";

vi.mock("@/lib/env", async (original) => ({ ...(await original<typeof import("@/lib/env")>()), DATA_SOURCE: "mongo" }));
const { revalidatePath, revalidateTag, purgePaths } = vi.hoisted(() => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), purgePaths: vi.fn(async () => ({ ok: true })) }));
vi.mock("next/cache", () => ({ revalidatePath, revalidateTag }));
vi.mock("@/lib/cloudflare", () => ({ purgePaths }));

const { invalidatePublicPostCache } = await import("./admin-public-cache");

const refreshed = () => revalidatePath.mock.calls.map(([path]) => path as string).sort();

describe("refreshing the public site after an admin save", () => {
  beforeEach(async () => {
    const categories = await collection("categories");
    const users = await collection("users");
    await categories.deleteMany({});
    await users.deleteMany({});
    await categories.insertMany([
      { _id: 6, path: "/category/life/", parent_id: 0 },
      { _id: 18, path: "/category/life/family/", parent_id: 6 },
      { _id: 3, path: "/category/shariah/", parent_id: 0 },
      { _id: 30, path: "/category/shariah/tharbiya/", parent_id: 3 },
      { _id: 99, path: "/category/other/", parent_id: 0 },
    ] as never);
    await users.insertMany([{ _id: 5, path: "/author/auth5/" }] as never);
    revalidatePath.mockClear();
    revalidateTag.mockClear();
    purgePaths.mockClear();
  });

  it("refreshes the lists the article shows on: front page, Read, its categories, their parents and its author", async () => {
    await invalidatePublicPostCache({ link: "https://islamonlive.in/shariah/tharbiya/an-article/", status: "publish", categories: [30, 18], author: 5 });
    expect(refreshed()).toEqual([
      "/",
      "/author/auth5/",
      "/category/life/",
      "/category/life/family/",
      "/category/shariah/",
      "/category/shariah/tharbiya/",
      "/read/",
      "/shariah/tharbiya/an-article/",
    ]);
  });

  it("leaves other categories' pages alone", async () => {
    await invalidatePublicPostCache({ link: "https://islamonlive.in/x/", status: "publish", categories: [18], author: 5 });
    expect(refreshed()).not.toContain("/category/other/");
  });

  it("expires the cached copies outright, so the first reload after a save is not served the old page", async () => {
    await invalidatePublicPostCache({ link: "https://islamonlive.in/x/", status: "publish", categories: [18] });
    expect(revalidateTag).toHaveBeenCalled();
    for (const [, profile] of revalidateTag.mock.calls) expect(profile).toEqual({ expire: 0 });
  });

  it("purges the same pages from the CDN", async () => {
    await invalidatePublicPostCache({ link: "https://islamonlive.in/x/", status: "publish", categories: [18], author: 5 });
    const purged = [...(purgePaths.mock.calls[0] as unknown as [Iterable<string>])[0]].sort();
    expect(purged).toEqual(refreshed());
  });

  it("still refreshes the front page and article when it has no categories or author", async () => {
    await invalidatePublicPostCache({ link: "https://islamonlive.in/x/", status: "draft" });
    expect(refreshed()).toEqual(["/", "/read/", "/x/"]);
  });

  it("ignores category ids that no longer exist", async () => {
    await invalidatePublicPostCache({ link: "https://islamonlive.in/x/", status: "publish", categories: [4040], author: 4041 });
    expect(refreshed()).toEqual(["/", "/read/", "/x/"]);
  });
});
