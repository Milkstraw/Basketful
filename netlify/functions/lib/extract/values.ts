// Normalizers for the loosely typed values recipe sites publish. Pure.
import { load } from 'cheerio/slim';

/** Decodes entities, turns <br> into newlines, strips tags, and tidies whitespace. */
export function cleanText(value: unknown): string {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  const html = String(value).replace(/<br\s*\/?>/gi, '\n');
  // Wrapping in a div makes cheerio treat bare text and entities as HTML.
  const text = /[<&]/.test(html) ? load(`<div>${html}</div>`)('div').text() : html;
  return text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

/** A string, an array of strings, or a comma-separated string, as a list. */
export function toList(value: unknown, splitCommas = true): string[] {
  const items = Array.isArray(value) ? value : value == null ? [] : [value];
  return items
    .flatMap((item) => {
      const text = cleanText(
        typeof item === 'object' && item ? (item as { name?: unknown }).name : item,
      );
      return splitCommas ? text.split(',') : [text];
    })
    .map((s) => s.trim())
    .filter(Boolean);
}

/** ISO 8601 durations ("PT1H30M", "P0DT0H20M", "PT90M") to whole minutes. */
export function durationMinutes(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const m =
    /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(
      value.trim(),
    );
  if (!m || value.trim().toUpperCase() === 'P' || value.trim().toUpperCase() === 'PT') return null;
  const [, d = '0', h = '0', min = '0', s = '0'] = m;
  const total = Number(d) * 1440 + Number(h) * 60 + Number(min) + Number(s) / 60;
  return total > 0 ? Math.round(total) : null;
}

/**
 * recipeYield as number, "4 servings", "Makes 12", "4-6", or an array of any
 * of those. servings is the first number; yieldText keeps the wordiest entry.
 */
export function parseYield(value: unknown): { servings: number | null; yieldText: string | null } {
  const entries = (Array.isArray(value) ? value : value == null ? [] : [value])
    .map((v) => cleanText(v))
    .filter(Boolean);
  let servings: number | null = null;
  for (const entry of entries) {
    const n = /(\d+(?:\.\d+)?)/.exec(entry);
    if (n) {
      servings = Number(n[1]);
      break;
    }
  }
  const wordy = entries.filter((e) => /[a-z]/i.test(e)).sort((a, b) => b.length - a.length)[0];
  return { servings: servings && servings > 0 ? servings : null, yieldText: wordy ?? null };
}

/**
 * image as a URL string, an ImageObject ({url} or {contentUrl}), or an array of
 * either. The largest by width x height wins when sizes are given, otherwise
 * the first. Relative URLs resolve against the page.
 */
export function pickImage(value: unknown, pageUrl: string): string | null {
  const candidates = (Array.isArray(value) ? value : value == null ? [] : [value])
    .map((item) => {
      if (typeof item === 'string') return { url: item, area: 0 };
      if (item && typeof item === 'object') {
        const o = item as Record<string, unknown>;
        const url =
          typeof o.url === 'string'
            ? o.url
            : typeof o.contentUrl === 'string'
              ? o.contentUrl
              : null;
        return url ? { url, area: Number(o.width) * Number(o.height) || 0 } : null;
      }
      return null;
    })
    .filter((c): c is { url: string; area: number } => c !== null && c.url.trim() !== '');
  if (!candidates.length) return null;
  const best = candidates.reduce((a, b) => (b.area > a.area ? b : a));
  return resolveUrl(best.url, pageUrl);
}

export function resolveUrl(url: string, pageUrl: string): string | null {
  try {
    const resolved = new URL(cleanText(url), pageUrl);
    return resolved.protocol === 'http:' || resolved.protocol === 'https:' ? resolved.href : null;
  } catch {
    return null;
  }
}
