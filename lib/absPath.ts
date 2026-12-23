/** Prefixes internal redirect targets with the deployment's basePath.
 *
 *  Next.js does NOT apply `basePath` to redirect()/Location headers, so a
 *  deployment mounted under a sub-path (e.g. https://portal.mwbreur.eu/unsloth/x)
 *  must set BASE_PATH in its environment to the mount path (no trailing slash).
 *  Unset (the default) means the app is served from the domain root and
 *  behavior is unchanged. */
export const BASE_PATH = (process.env.BASE_PATH ?? "").replace(/\/$/, "");

/** Turn an app-absolute path ("/admin/login") into its full public path. */
export const absPath = (p: string): string =>
  `${BASE_PATH}${p.startsWith("/") ? p : `/${p}`}`;
