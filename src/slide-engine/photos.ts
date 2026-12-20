import type { Photo } from "./schema";

/** Unsplash asks apps to tag links back to them with these (API guidelines). */
const UTM = "utm_source=decko_ai&utm_medium=referral";

/**
 * Sized image URL from the Unsplash CDN ("imgix" parameters on the raw URL).
 * With a height the photo is cropped to exactly width × height, centred on the
 * most interesting part ("entropy") — used for PowerPoint, which can't crop.
 */
export function photoSrc(photo: Photo, width: number, height?: number): string {
  const url = new URL(photo.url);
  url.searchParams.set("w", String(Math.round(width)));
  if (height) {
    url.searchParams.set("h", String(Math.round(height)));
    url.searchParams.set("fit", "crop");
    url.searchParams.set("crop", "entropy");
  }
  url.searchParams.set("q", "80");
  url.searchParams.set("fm", "jpg");
  return url.toString();
}

export const authorLink = (photo: Photo) => `${photo.authorUrl}?${UTM}`;
export const unsplashLink = `https://unsplash.com/?${UTM}`;
export const photoCredit = (photo: Photo) => `Photo: ${photo.author} / Unsplash`;
