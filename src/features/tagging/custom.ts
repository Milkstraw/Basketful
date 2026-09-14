// Custom tags in the "Other" family (spec 4.1). Pure.
import type { TagDef } from './detect';

/** "Date Night!" -> "date-night"; "Crème brûlée" -> "creme-brulee". Empty when nothing is left. */
export function tagSlug(label: string): string {
  return label
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** A label cleaned for display: single spaces, trimmed, at most 40 characters. */
export function cleanTagLabel(label: string): string {
  return label.replace(/\s+/g, ' ').trim().slice(0, 40).trim();
}

/**
 * An existing tag the typed label already names, in any family, by label,
 * synonym, or slug, so "mexican" picks Mexican instead of making a copy in
 * Other.
 */
export function findExistingTag(label: string, vocabulary: TagDef[]): TagDef | undefined {
  const text = cleanTagLabel(label).toLowerCase();
  const slug = tagSlug(label);
  if (!text) return undefined;
  return vocabulary.find(
    (t) =>
      t.label.toLowerCase() === text ||
      t.synonyms.some((s) => s.toLowerCase() === text) ||
      (!!slug && t.slug === slug),
  );
}
