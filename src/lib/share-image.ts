import { MEDIA_PREFIX, SITE_URL } from "@/lib/env";
import { mediaUrl } from "@/lib/urls";

/* The featured image as link previews need it.

   Editors upload 2-4 MB PNGs. WhatsApp gives up on a preview image that heavy
   and shows the site icon instead, so og:image names /share-image/<upload>.jpg:
   the same picture as a light JPEG, made by app/share-image. The upload itself,
   and the address Google Images has indexed, are untouched. */

export const SHARE_IMAGE_PREFIX = "/share-image/";
export const SHARE_IMAGE_WIDTH = 1200;
/** WhatsApp is reliable below this. */
export const SHARE_IMAGE_BYTES = 300_000;

const UPLOADS = `${SITE_URL}${MEDIA_PREFIX}/uploads/`;
const RASTER = /\.(?:jpe?g|png|webp|avif|gif|tiff?)$/i;

export interface ShareImage {
  url: string;
  width?: number;
  height?: number;
  type?: string;
}

/** The light copy of one of our uploads; any other image is returned as it is. */
export function shareImage(image: ShareImage): ShareImage {
  const url = mediaUrl(image.url);
  if (!url.startsWith(UPLOADS) || !RASTER.test(url)) return image;
  const { width, height } = image;
  const scale = width && width > SHARE_IMAGE_WIDTH ? SHARE_IMAGE_WIDTH / width : 1;
  return {
    url: `${SITE_URL}${SHARE_IMAGE_PREFIX}${url.slice(UPLOADS.length)}.jpg`,
    ...(width && height ? { width: Math.round(width * scale), height: Math.round(height * scale) } : {}),
    type: "image/jpeg",
  };
}

/** The upload a /share-image/ path stands for, or null when it names none. */
export function shareImageSource(pathname: string): string | null {
  if (!pathname.startsWith(SHARE_IMAGE_PREFIX) || !pathname.endsWith(".jpg")) return null;
  const file = pathname.slice(SHARE_IMAGE_PREFIX.length, -".jpg".length);
  // an encoded slash, backslash or dot could climb out of the uploads folder
  if (!RASTER.test(file) || /%(?:2f|5c|2e|00)|\\|\/\/|(?:^|\/)\.\.?(?:\/|$)/i.test(file)) return null;
  return `${UPLOADS}${file}`;
}
