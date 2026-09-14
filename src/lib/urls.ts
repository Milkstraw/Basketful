// Recipe source URLs (spec 3, 4.4 dedupe). Pure.

const TRACKING = /^(utm_.*|fbclid|gclid|ref)$/i;

/**
 * The dedupe key for a recipe URL: lowercase host without `www.`, no
 * tracking params (`utm_*`, `fbclid`, `gclid`, `ref`), no fragment, no
 * trailing slash. The scheme is dropped too, so http and https match.
 * Null when the text is not an http(s) URL.
 */
export function normalizeSourceUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const params = [...url.searchParams].filter(([key]) => !TRACKING.test(key));
  const query = params.length ? `?${new URLSearchParams(params).toString()}` : '';
  const path = url.pathname.replace(/\/+$/, '');
  const port = url.port ? `:${url.port}` : '';
  return `${host}${port}${path}${query}`;
}

/** "www.Allrecipes.com" -> "allrecipes.com", for display and source_domain. */
export function sourceDomain(raw: string): string | null {
  try {
    return new URL(raw.trim()).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}
