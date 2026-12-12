/** The URL of a file the site serves from public/, under the site's base path
 *  ("/geo-analyzer/" on GitHub Pages). Vite fills in the base at build time, so this
 *  works the same in the page and in the worker. */
export function assetUrl(path: string): string {
  return import.meta.env.BASE_URL + path;
}
