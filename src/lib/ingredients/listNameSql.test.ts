import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import {
  LEADING_SIZE_WORDS,
  PACKAGING_WORDS,
  PREP_WORD_LIST,
  singularize,
  VARIETY_NOUNS,
} from './normalize';

// The catalog migration (#83) strips the same leading words as the grocery
// list does, in SQL. The word lists live in two places; this holds them
// together, so adding "tub" to one and not the other fails here.
const sql = readFileSync(
  resolve('supabase/migrations/0034_merge_size_variant_catalog.sql'),
  'utf8',
);

/** The words in the migration's `v_name constant text[] := array[...]`, in order. */
function sqlWords(variable: string): string[] {
  const match = new RegExp(`${variable} constant text\\[\\] := array\\[([^\\]]*)\\]`).exec(sql);
  expect(match, `${variable} is declared in the migration`).not.toBeNull();
  return [...match![1]!.matchAll(/'([^']+)'/g)].map((m) => m[1]!);
}

// The plural a packaging word is matched by: the SQL lists both forms, the
// TypeScript matches by singular, so the forms that singularize back are the set.
const forms = (word: string) =>
  [word, `${word}es`, `${word}s`].filter((form) => singularize(form) === word);

test('the size words are the same', () => {
  expect(sqlWords('v_sizes').sort()).toEqual([...LEADING_SIZE_WORDS].sort());
});

test('the packaging words are the same, singular and plural', () => {
  const expected = PACKAGING_WORDS.flatMap((word) =>
    word.endsWith('ch') ? [word, `${word}es`] : [word, `${word}s`],
  );
  expect(sqlWords('v_packaging').sort()).toEqual(expected.sort());
  // And each plural really is what the list would match as that word.
  for (const word of PACKAGING_WORDS) {
    for (const form of sqlWords('v_packaging').filter((w) => forms(word).includes(w))) {
      expect(singularize(form)).toBe(word);
    }
  }
});

test('the prep words are the same', () => {
  expect(sqlWords('v_prep').sort()).toEqual([...PREP_WORD_LIST].sort());
});

test('the variety nouns are the same, singular and plural', () => {
  const expected = VARIETY_NOUNS.flatMap((word) => [word, `${word}s`]);
  expect(sqlWords('v_varieties').sort()).toEqual(expected.sort());
});
