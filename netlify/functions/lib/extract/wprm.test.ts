// @vitest-environment node
import { load } from 'cheerio/slim';
import { expect, test } from 'vitest';
import { wprmNotes } from './wprm';

const card = (notes: string) =>
  `<div class="wprm-recipe-container"><div class="wprm-recipe-notes">${notes}</div></div>`;
const notes = (html: string) => wprmNotes(load(html));

test('finds the notes, paragraphs kept as newlines, tags removed', () => {
  expect(notes(card('<p>Swap in <strong>GF</strong> flour.</p><p>Brown it first.</p>'))).toBe(
    'Swap in GF flour.\nBrown it first.',
  );
});

test('captures the whole block when notes hold nested divs, spans and lists', () => {
  const nested =
    '<div class="wprm-recipe-notes-container"><div><span>Tip one.</span></div>' +
    '<ul><li>Add breasts last.</li></ul><div>Tip three.</div></div>';
  expect(notes(card(nested))).toBe('Tip one.\nAdd breasts last.\nTip three.');
});

test('no card, no notes div, or whitespace / stray character gives null', () => {
  expect(notes('<p>Hello</p>')).toBeNull();
  expect(notes('<div class="wprm-recipe-container"></div>')).toBeNull();
  expect(notes(card('  \n '))).toBeNull();
  expect(notes(card('<p>-</p>'))).toBeNull();
});

test('several cards give null rather than another recipe’s notes', () => {
  expect(notes(card('<p>First.</p>') + card('<p>Second.</p>'))).toBeNull();
});
