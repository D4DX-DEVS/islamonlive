import sharp from "sharp";
import { SHARE_IMAGE_BYTES, SHARE_IMAGE_WIDTH, shareImageSource } from "@/lib/share-image";
import { mediaOriginUrl } from "@/lib/urls";

/* A featured image as a light JPEG for link previews: see lib/share-image.ts.
   Upload names never change content, so an answer can be kept for good. */

const MAX_SOURCE_BYTES = 25 * 1024 * 1024;
const KEEP = 40;

/** The latest copies: one shared article is asked for many times in a short while. */
const copies = new Map<string, Promise<Buffer | null>>();

/** null when the upload does not exist. */
async function make(source: string): Promise<Buffer | null> {
  const response = await fetch(mediaOriginUrl(source), { cache: "no-store", signal: AbortSignal.timeout(15_000) });
  // Spaces answers 403 for a missing file
  if (response.status === 404 || response.status === 403) return null;
  if (!response.ok) throw new Error(`media origin answered ${response.status}`);
  if (Number(response.headers.get("content-length")) > MAX_SOURCE_BYTES) throw new Error("the image is too large");
  // resized once, then only the JPEG quality steps down until it is light enough
  const { data, info } = await sharp(Buffer.from(await response.arrayBuffer()))
    .rotate()
    .resize({ width: SHARE_IMAGE_WIDTH, height: 2 * SHARE_IMAGE_WIDTH, fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#ffffff" })
    .toColourspace("srgb")
    .raw()
    .toBuffer({ resolveWithObject: true });
  let jpeg: Buffer = Buffer.alloc(0);
  for (const quality of [82, 70, 55, 40]) {
    jpeg = await sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } }).jpeg({ quality, mozjpeg: true }).toBuffer();
    if (jpeg.length <= SHARE_IMAGE_BYTES) break;
  }
  return jpeg;
}

function copyOf(source: string): Promise<Buffer | null> {
  const kept = copies.get(source);
  if (kept) return kept;
  const made = make(source);
  copies.set(source, made);
  if (copies.size > KEEP) copies.delete(copies.keys().next().value!);
  // only pictures are kept: a missing or failed one is tried again next time
  const forget = () => { if (copies.get(source) === made) copies.delete(source); };
  made.then((jpeg) => { if (!jpeg) forget(); }, forget);
  return made;
}

export async function GET(request: Request): Promise<Response> {
  const source = shareImageSource(new URL(request.url).pathname);
  if (!source) return new Response("Not found", { status: 404 });
  try {
    const jpeg = await copyOf(source);
    if (!jpeg) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
    return new Response(new Uint8Array(jpeg), {
      headers: { "Content-Type": "image/jpeg", "Content-Length": String(jpeg.length), "Cache-Control": "public, max-age=31536000, immutable" },
    });
  } catch (error) {
    console.error("[share-image] could not prepare", source, error instanceof Error ? error.message : error);
    // the original is still worth trying: most apps accept it
    return new Response(null, { status: 302, headers: { Location: source, "Cache-Control": "no-store" } });
  }
}
