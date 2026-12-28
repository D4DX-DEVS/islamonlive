import { afterEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { GET } from "@/app/share-image/[...path]/route";
import { seoMetadata } from "@/lib/seo";
import { SHARE_IMAGE_BYTES, shareImage, shareImageSource } from "@/lib/share-image";

const upload = "https://islamonlive.in/wp-content/uploads/2026/12/Marital_Infidelity.png";
const light = "https://islamonlive.in/share-image/2026/12/Marital_Infidelity.png.jpg";

afterEach(() => vi.unstubAllGlobals());

describe("shareImage", () => {
  it("names the light copy, at the size it will have", () => {
    expect(shareImage({ url: upload, width: 1536, height: 1024, type: "image/png" })).toEqual({ url: light, width: 1200, height: 800, type: "image/jpeg" });
  });

  it("leaves the site icon, vector files and other sites' images alone", () => {
    for (const url of ["https://islamonlive.in/icon-512.png", "https://islamonlive.in/wp-content/uploads/a.svg", "https://i.ytimg.com/vi/x/hqdefault.jpg"]) expect(shareImage({ url }).url).toBe(url);
  });

  it("leads back to the same upload, encoded names included, and never outside the folder", () => {
    expect(shareImageSource(new URL(light).pathname)).toBe(upload);
    expect(shareImageSource("/share-image/2020/01/%e0%b4%b8.jpeg.jpg")).toBe("https://islamonlive.in/wp-content/uploads/2020/01/%e0%b4%b8.jpeg");
    for (const bad of ["/share-image/a.jpg", "/share-image/a.svg.jpg", "/share-image/..%2fa.png.jpg", "/share-image/../a.png.jpg", "/share-image/%2e%2e/a.png.jpg"]) expect(shareImageSource(bad)).toBeNull();
  });
});

describe("what a shared page shows", () => {
  it("is the featured image for an article, from Yoast's data or the fallback", () => {
    const og = seoMetadata({ og_image: [{ url: upload, width: 1536, height: 1024, type: "image/png" }] }, { path: "/life/a/" });
    expect(og.openGraph?.images).toMatchObject([{ url: light }]);
    expect(og.twitter?.images).toEqual([light]);
    expect(seoMetadata(undefined, { path: "/life/a/", image: upload }).openGraph?.images).toMatchObject([{ url: light }]);
  });

  it("is the site icon when there is no image", () => {
    expect(seoMetadata(undefined, { path: "/life/a/" }).openGraph?.images).toMatchObject([{ url: "https://islamonlive.in/icon-512.png" }]);
  });
});

describe("GET /share-image", () => {
  it("answers a light JPEG for a heavy transparent PNG", async () => {
    const width = 1536, height = 1024;
    const noise = Buffer.alloc(width * height * 4);
    for (let i = 0; i < noise.length; i++) noise[i] = (i * 7919 + (i >> 5) * 31) & 255;
    const png = await sharp(noise, { raw: { width, height, channels: 4 } }).blur(3).png().toBuffer();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array(png))));
    const response = await GET(new Request(light));
    const jpeg = Buffer.from(await response.arrayBuffer());
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(jpeg.length).toBeLessThanOrEqual(SHARE_IMAGE_BYTES);
    expect(await sharp(jpeg).metadata()).toMatchObject({ format: "jpeg", width: 1200, height: 800 });
  });

  it("answers 404 for a missing upload and sends an unreadable one to the original", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 403 })));
    expect((await GET(new Request("https://islamonlive.in/share-image/gone.png.jpg"))).status).toBe(404);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("not an image")));
    const response = await GET(new Request("https://islamonlive.in/share-image/bad.png.jpg"));
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://islamonlive.in/wp-content/uploads/bad.png");
  });
});
