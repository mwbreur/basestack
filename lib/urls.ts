/** URL helper for uploaded photos (thumbnails derive from the stored full-size path). */
export const thumbUrl = (rel: string) => rel.replace(/\.webp$/, "-thumb.webp");
import { absPath } from "./absPath";
// Sub-path deployments (BASE_PATH set) serve the app under a prefix; raw <img src>
// strings are NOT auto-prefixed by Next.js, so every media URL must be built through
// absPath() or images 404 when the site is mounted below the domain root.
export const mediaUrl = (rel: string) => absPath(`/api/media/${rel.split("/").map(encodeURIComponent).join("/")}`);