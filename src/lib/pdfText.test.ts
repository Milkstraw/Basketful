import { describe, expect, test } from 'vitest';
import {
  assemblePdfText,
  fileNameTitle,
  hasNoText,
  pdfMetadataTitle,
  type PdfPageText,
  type PdfTextItem,
} from './pdfText';

/** A line item as a browser's print to PDF draws it: one item per line, 10pt text. */
const line = (str: string, y: number, opts: Partial<PdfTextItem> = {}): PdfTextItem => ({
  str,
  x: 48,
  y,
  width: str.length * 5,
  height: 10,
  hasEOL: true,
  ...opts,
});

const page = (items: PdfTextItem[]): PdfPageText => ({ width: 612, height: 792, items });

const header = (n: number, of: number) => [
  line('10/6/26, 12:20 AM Big Batch Chili - Example Kitchen', 772, { x: 9, height: 6 }),
  line(`https://kitchen.example/big-batch-chili/ ${n}/${of}`, 17, { x: 9, height: 6 }),
];

describe('assemblePdfText: lines', () => {
  test('puts each line on its own line, in the order the page drew them', () => {
    expect(
      assemblePdfText([
        page([
          line('Lentil Soup', 725, { height: 19 }),
          line('Ingredients', 626),
          line('1 onion', 602),
        ]),
      ]),
    ).toBe('Lentil Soup\nIngredients\n1 onion');
  });

  test('joins the words of a line drawn as separate items, with a space where there is a gap', () => {
    expect(
      assemblePdfText([
        page([
          line('1', 600, { x: 48, width: 5, hasEOL: false }),
          line('cup', 600, { x: 56, width: 15, hasEOL: false }),
          line('lent', 600, { x: 74, width: 20, hasEOL: false }),
          line('ils', 600, { x: 94, width: 12, hasEOL: false }),
          line('1 onion', 585),
        ]),
      ]),
    ).toBe('1 cup lentils\n1 onion');
  });

  test('starts a new line when the next item sits lower, even without an end-of-line mark', () => {
    expect(
      assemblePdfText([
        page([line('Salt', 600, { hasEOL: false }), line('Pepper', 585, { hasEOL: false })]),
      ]),
    ).toBe('Salt\nPepper');
  });

  test('drops empty items and collapses spacing', () => {
    expect(
      assemblePdfText([page([line('', 610), line('  2   carrots ', 600), line('   ', 590)])]),
    ).toBe('2 carrots');
  });
});

describe('assemblePdfText: reflow', () => {
  const step =
    '1. Soften the onion and carrots in a large pot over medium heat with a splash of oil, stirring now and then, until the onion';

  test('joins a step that wrapped onto the next line', () => {
    expect(
      assemblePdfText([
        page([
          line(step, 491, { x: 36, width: 557 }),
          line('is clear and just starting to brown at the edges.', 479, { width: 217 }),
          line('2. Add the lentils.', 464, { x: 36 }),
        ]),
      ]),
    ).toBe(`${step} is clear and just starting to brown at the edges.\n2. Add the lentils.`);
  });

  test('never joins the start of the next step, a bullet, or a line under a heading', () => {
    const full = { x: 36, width: 557 };
    expect(
      assemblePdfText([
        page([
          line(
            'Soften the onion and carrots in a large pot over medium heat until the onion is clear and soft and',
            500,
            full,
          ),
          line('2. Add the lentils.', 488),
          line(
            'Stir in the broth and the cumin and bring the pot back up to a simmer before turning it down',
            470,
            full,
          ),
          line('• then cover.', 458),
          line(
            'For the sauce, which can be made the day before and kept in the fridge until needed later:',
            440,
            full,
          ),
          line('1 cup tomato puree', 428),
        ]),
      ]).split('\n'),
    ).toHaveLength(6);
  });

  test('does not join short lines, lines a paragraph apart, or lines of another size', () => {
    const full = { x: 36, width: 557 };
    expect(
      assemblePdfText([
        page([
          line('1 cup lentils', 600),
          line('1 onion', 585),
          line(
            'We make this every autumn for the whole street and it freezes well for a month or more.',
            560,
            full,
          ),
          line('Ingredients', 520, { height: 13 }),
          line(
            'Simmer gently with the lid on until everything is soft, which takes about forty minutes or so',
            500,
            full,
          ),
          line('Notes', 488, { height: 13 }),
        ]),
      ]).split('\n'),
    ).toEqual([
      '1 cup lentils',
      '1 onion',
      'We make this every autumn for the whole street and it freezes well for a month or more.',
      'Ingredients',
      'Simmer gently with the lid on until everything is soft, which takes about forty minutes or so',
      'Notes',
    ]);
  });

  test('never joins on a page of short lines, where the widest is not near the page edge', () => {
    expect(
      assemblePdfText([
        page([
          line('2 cans kidney beans, drained', 731, { width: 137 }),
          line('2 cans diced tomatoes', 716, { width: 105 }),
          line('3 tablespoons chili powder', 701, { width: 124 }),
        ]),
      ]).split('\n'),
    ).toHaveLength(3);
  });

  test('joins a step that wrapped well short of the edge, because its next word was long', () => {
    expect(
      assemblePdfText([
        page([
          // A full line sets the column's edge at 593.
          line(
            'Toast the seeds in a dry pan over a medium heat until they smell nutty and golden.',
            540,
            {
              x: 36,
              width: 557,
            },
          ),
          // Ends 55pt short of it: "tablespoons," needed about 65pt.
          line('Whisk the dressing in a small bowl with the lemon juice, the honey and two', 500, {
            x: 36,
            width: 502,
          }),
          line('tablespoons, then pour it over.', 488, { x: 36 }),
        ]),
      ]),
    ).toBe(
      'Toast the seeds in a dry pan over a medium heat until they smell nutty and golden.\nWhisk the dressing in a small bowl with the lemon juice, the honey and two tablespoons, then pour it over.',
    );
  });

  test('does not join a long line that ended with room to spare for the next word', () => {
    expect(
      assemblePdfText([
        page([
          line(
            '1 (15-ounce) can fire-roasted diced tomatoes, drained and rinsed well before',
            600,
            {
              width: 442,
            },
          ),
          line('1 teaspoon ground cumin', 585),
        ]),
      ]).split('\n'),
    ).toEqual([
      '1 (15-ounce) can fire-roasted diced tomatoes, drained and rinsed well before',
      '1 teaspoon ground cumin',
    ]);
  });

  test('joins a word hyphenated across lines without a space', () => {
    expect(
      assemblePdfText([
        page([
          line('2 cups fresh spinach, stems removed and roughly torn into bite-', 600, {
            x: 36,
            width: 557,
          }),
          line('sized pieces', 588),
        ]),
      ]),
    ).toBe('2 cups fresh spinach, stems removed and roughly torn into bite-sized pieces');
  });
});

describe('assemblePdfText: pages, headers and footers', () => {
  test('keeps every page in order, so a list that runs onto page 2 comes through whole', () => {
    expect(
      assemblePdfText([
        page([
          line('Big Batch Chili', 725, { height: 19 }),
          line('Ingredients', 91, { height: 13 }),
          // In the bottom band with the footer, but neither repeated nor a print mark.
          line('2 pounds ground beef', 66),
          line('2 onions, diced', 51),
          ...header(1, 2),
        ]),
        page([
          line('4 cloves garlic, minced', 746),
          line('2 teaspoons salt', 731),
          ...header(2, 2),
        ]),
      ]),
    ).toBe(
      'Big Batch Chili\nIngredients\n2 pounds ground beef\n2 onions, diced\n4 cloves garlic, minced\n2 teaspoons salt',
    );
  });

  test('joins a step that wrapped across the page break', () => {
    expect(
      assemblePdfText([
        page([
          line(
            '3. Stir in the spinach and keep the pot over a low heat, stirring, until the onion',
            70,
            {
              x: 36,
              width: 557,
            },
          ),
          ...header(1, 2),
        ]),
        page([line('is soft.', 746), line('4. Serve.', 731, { x: 36 }), ...header(2, 2)]),
      ]),
    ).toBe(
      '3. Stir in the spinach and keep the pot over a low heat, stirring, until the onion is soft.\n4. Serve.',
    );
  });

  test('does not join across the page break onto a heading or a new step', () => {
    const last = line(
      'Soften the onion and carrots in a large pot over medium heat until clear and',
      70,
      {
        x: 36,
        width: 557,
      },
    );
    expect(
      assemblePdfText([page([last]), page([line('Instructions', 746, { height: 13 })])]).split(
        '\n',
      ),
    ).toHaveLength(2);
    expect(
      assemblePdfText([page([last]), page([line('2. Add the lentils.', 746, { x: 36 })])]).split(
        '\n',
      ),
    ).toHaveLength(2);
  });

  test('drops a single page’s print timestamp, address and counter', () => {
    expect(assemblePdfText([page([line('Lentil Soup', 725), ...header(1, 1)])])).toBe(
      'Lentil Soup',
    );
  });

  test('drops a top or bottom line repeated on every page with only its numbers changed', () => {
    const running = (n: number) => line(`Example Kitchen recipes, page ${n}`, 780);
    expect(
      assemblePdfText([
        page([running(1), line('Salt', 600)]),
        page([running(2), line('Pepper', 600)]),
      ]),
    ).toBe('Salt\nPepper');
  });

  test('keeps lines at the top of each page that differ only in their numbers', () => {
    expect(
      assemblePdfText([
        page([line('Salt', 600)]),
        page([line('Step 4', 780), line('Stir.', 600)]),
        page([line('Step 7', 780), line('Serve.', 600)]),
      ]),
    ).toBe('Salt\nStep 4\nStir.\nStep 7\nServe.');
  });

  test('keeps a line repeated in the middle of the page, and a one-off line at the edge', () => {
    expect(
      assemblePdfText([
        page([line('Lentil Soup', 760), line('Stir.', 400)]),
        page([line('Stir.', 400)]),
      ]),
    ).toBe('Lentil Soup\nStir.\nStir.');
  });

  test('leaves out a page with nothing on it', () => {
    expect(
      assemblePdfText([page([line('Salt', 600)]), page([]), page([line('Pepper', 600)])]),
    ).toBe('Salt\nPepper');
  });
});

describe('hasNoText', () => {
  test('is true with no letters at all', () => {
    expect(hasNoText('')).toBe(true);
    expect(hasNoText('1\n2/3')).toBe(true);
  });

  test('is false once there is a word, in any alphabet', () => {
    expect(hasNoText('Salt')).toBe(false);
    expect(hasNoText('Соль')).toBe(false);
  });
});

describe('pdfMetadataTitle', () => {
  const text = 'Weeknight Lentil Soup\nIngredients\n1 onion';

  test('uses the PDF’s own title', () => {
    expect(pdfMetadataTitle('Grandma’s Soup', text)).toBe('Grandma’s Soup');
  });

  test('drops a site name after the title when the title is a line of the text', () => {
    expect(pdfMetadataTitle('Weeknight Lentil Soup - Example Kitchen', text)).toBe(
      'Weeknight Lentil Soup',
    );
    expect(pdfMetadataTitle('Weeknight  Lentil Soup | Example Kitchen', text)).toBe(
      'Weeknight Lentil Soup',
    );
    expect(pdfMetadataTitle('weeknight lentil soup – Example', text)).toBe('weeknight lentil soup');
  });

  test('keeps the whole title when the part before the dash is not in the text', () => {
    expect(pdfMetadataTitle('Soup - Weeknight Edition', text)).toBe('Soup - Weeknight Edition');
  });

  test('is null for no title, a file name, or Untitled', () => {
    expect(pdfMetadataTitle(null, text)).toBeNull();
    expect(pdfMetadataTitle('  ', text)).toBeNull();
    expect(pdfMetadataTitle('scan0001.pdf', text)).toBeNull();
    expect(pdfMetadataTitle('Microsoft Word - card.docx', text)).toBeNull();
    expect(pdfMetadataTitle('Untitled', text)).toBeNull();
  });

  test('is null for a web address, which a browser uses for a page with no title', () => {
    expect(pdfMetadataTitle('https://kitchen.example/recipes/123', text)).toBeNull();
    expect(pdfMetadataTitle('about:blank', text)).toBeNull();
    expect(pdfMetadataTitle('www.kitchen.example', text)).toBeNull();
  });
});

describe('fileNameTitle', () => {
  test('is the name without its extension or underscores', () => {
    expect(fileNameTitle('lentil_soup.pdf')).toBe('lentil soup');
    expect(fileNameTitle('Mom’s Chili.PDF')).toBe('Mom’s Chili');
  });

  test('is null for a name that is only an extension', () => {
    expect(fileNameTitle('.pdf')).toBeNull();
  });
});
