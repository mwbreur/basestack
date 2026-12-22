/** URL helper for uploaded photos (thumbnails derive from the stored full-size path). */
export const thumbUrl = (rel: string) => rel.replace(/\.webp$/, "-thumb.webp");
export const mediaUrl = (rel: string) => `/api/media/${rel.split("/").map(encodeURIComponent).join("/")}`;