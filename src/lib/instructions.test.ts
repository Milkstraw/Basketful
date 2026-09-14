import { describe, expect, test } from 'vitest';
import { formatInstructions, parseInstructions } from './instructions';

describe('parseInstructions', () => {
  test('one step per line, blank lines skipped', () => {
    expect(parseInstructions('Brown the beef.\n\nAdd the beans.\n')).toEqual([
      { text: 'Brown the beef.' },
      { text: 'Add the beans.' },
    ]);
  });

  test('a line ending with ":" starts a section until a blank line', () => {
    expect(
      parseInstructions('Preheat the oven.\n\nFor the sauce:\nWhisk.\nSimmer.\n\nServe hot.'),
    ).toEqual([
      { text: 'Preheat the oven.' },
      { section: 'For the sauce', text: 'Whisk.' },
      { section: 'For the sauce', text: 'Simmer.' },
      { text: 'Serve hot.' },
    ]);
  });

  test('a new header replaces the current section', () => {
    expect(parseInstructions('Dough:\nKnead.\nFilling:\nMix.').map((s) => s.section)).toEqual([
      'Dough',
      'Filling',
    ]);
  });

  test('strips pasted numbering and bullets', () => {
    expect(
      parseInstructions('1. Chop.\n2) Fry.\nStep 3: Plate.\n- Garnish.').map((s) => s.text),
    ).toEqual(['Chop.', 'Fry.', 'Plate.', 'Garnish.']);
  });
});

test('formatInstructions round-trips', () => {
  const text = 'Preheat.\n\nFor the sauce:\nWhisk.\nSimmer.\n\nServe.';
  expect(formatInstructions(parseInstructions(text))).toBe(text);
});
