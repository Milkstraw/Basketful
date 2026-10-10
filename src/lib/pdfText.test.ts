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
          line('1', 600, { x: 48, width: 5 }),
          line('cup', 600, { x: 56, width: 15 }),
          line('lent', 600, { x: 74, width: 20 }),
          line('ils', 600, { x: 94, width: 12 }),
          line('1 onion', 585),
        ]),
      ]),
    ).toBe('1 cup lentils\n1 onion');
  });

  test('puts an item that sits lower on a line of its own', () => {
    expect(assemblePdfText([page([line('Salt', 600), line('Pepper', 585)])])).toBe('Salt\nPepper');
  });

  test('reads top to bottom, left to right, whatever order the page drew them in', () => {
    // iPhone printing draws a page font by font: the text, then the bold headings.
    expect(
      assemblePdfText([
        page([
          line('Greek Chicken Soup', 740, { height: 19 }),
          line('1 Tbsp olive oil', 600, { x: 48 }),
          line('$0.17', 600, { x: 200, width: 25 }),
          line('1 yellow onion', 585, { x: 48 }),
          line('1. Gather all ingredients.', 540, { x: 36 }),
          line('Ingredients', 620, { height: 13 }),
          line('Instructions', 560, { height: 13 }),
        ]),
      ]).split('\n'),
    ).toEqual([
      'Greek Chicken Soup',
      'Ingredients',
      '1 Tbsp olive oil $0.17',
      '1 yellow onion',
      'Instructions',
      '1. Gather all ingredients.',
    ]);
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

  test('joins wrapped lines on a loosely spaced page (line height 1.75)', () => {
    const full = { x: 36, width: 540 };
    expect(
      assemblePdfText([
        page([
          line(
            '1. Heat the oil in a wide pan over a medium heat and add the onion, stirring until it is',
            600,
            full,
          ),
          line('soft and golden, about eight minutes.', 582.5),
          line(
            '2. Add the garlic and cook for one more minute, stirring all the time so that it does',
            565,
            full,
          ),
          line('not catch on the bottom of the pan.', 547.5),
        ]),
      ]).split('\n'),
    ).toEqual([
      '1. Heat the oil in a wide pan over a medium heat and add the onion, stirring until it is soft and golden, about eight minutes.',
      '2. Add the garlic and cook for one more minute, stirring all the time so that it does not catch on the bottom of the pan.',
    ]);
  });

  test('in an ingredient list, a full line that is a whole ingredient keeps the next one apart', () => {
    expect(
      assemblePdfText([
        page([
          line('Ingredients', 640, { height: 13 }),
          line(
            '1 can (14 oz) diced fire-roasted tomatoes with green chiles, undrained and stirred',
            620,
            {
              x: 36,
              width: 540,
            },
          ),
          line('salt', 605, { x: 36 }),
        ]),
      ]).split('\n'),
    ).toEqual([
      'Ingredients',
      '1 can (14 oz) diced fire-roasted tomatoes with green chiles, undrained and stirred',
      'salt',
    ]);
  });

  test('in an ingredient list, joins a line cut off mid-phrase, but never onto an amount', () => {
    const full = { x: 36, width: 540 };
    expect(
      assemblePdfText([
        page([
          line('Ingredients', 640, { height: 13 }),
          line(
            '2 cups fresh spinach, stems removed and the leaves roughly torn into pieces, or',
            620,
            full,
          ),
          line('kale', 605, { x: 36 }),
          line(
            '1 bunch spring onions, trimmed and sliced into thin rounds, white and green parts and',
            590,
            full,
          ),
          line('2 cloves garlic', 575, { x: 36 }),
        ]),
      ]).split('\n'),
    ).toEqual([
      'Ingredients',
      '2 cups fresh spinach, stems removed and the leaves roughly torn into pieces, or kale',
      '1 bunch spring onions, trimmed and sliced into thin rounds, white and green parts and',
      '2 cloves garlic',
    ]);
  });

  test('never joins after a sentence ends, or onto a heading of the same size', () => {
    const full = { x: 36, width: 540 };
    expect(
      assemblePdfText([
        page([
          line(
            'We make this every autumn for the whole street, and it freezes well for months.',
            620,
            full,
          ),
          line('Serve with bread.', 605, { x: 36 }),
          line(
            'Everything here can be bought at one shop on the way home from work, which helps',
            590,
            full,
          ),
          line('Instructions', 575, { x: 36 }),
        ]),
      ]).split('\n'),
    ).toHaveLength(4);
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

describe('assemblePdfText: a meal-kit card (#102)', () => {
  // Two 14pt headings side by side over 9pt text: cookware on the left, and on
  // the right an ingredient table with the amount and the name in their own cells.
  const at = (str: string, x: number, y: number, height = 9) => line(str, y, { x, height });
  const card = [
    at('Find cookware', 63, 639, 14),
    at('Grab ingredients', 306, 639, 14),
    at("chef's knife", 63, 616),
    at('1 ½ lb', 306, 616),
    at('chicken breasts, boneless skinless', 389, 616),
    at('cutting board', 63, 604),
    at('12 fl oz', 306, 604),
    at('chicken broth', 389, 604),
    at('4', 306, 592),
    at('tomatoes', 389, 592),
    at('salt', 389, 580),
    at('Cook & enjoy', 63, 540, 14),
  ];

  test('reads two columns side by side one after the other, each table row whole', () => {
    expect(assemblePdfText([page(card)])).toBe(
      [
        'Find cookware',
        "chef's knife",
        'cutting board',
        'Grab ingredients',
        '1 ½ lb chicken breasts, boneless skinless',
        '12 fl oz chicken broth',
        '4 tomatoes',
        'salt',
        'Cook & enjoy',
      ].join('\n'),
    );
  });

  test('the columns end at a line that crosses the gap between them', () => {
    const text = assemblePdfText([
      page([
        ...card.slice(0, 5),
        at(
          'Fill a large pot with water and bring it to a boil over a high heat, covered.',
          63,
          604,
        ),
        at('cutting board', 63, 592),
      ]),
    ]);
    expect(text.split('\n').slice(-2)).toEqual([
      'Fill a large pot with water and bring it to a boil over a high heat, covered.',
      'cutting board',
    ]);
  });

  test('a wide gap between cells of the same size is a table, not two columns', () => {
    expect(assemblePdfText([page([at('1 ½ lb', 63, 616), at('chicken breasts', 300, 616)])])).toBe(
      '1 ½ lb chicken breasts',
    );
  });

  test("a step's number set large in the margin reads as a numbered step; an amount does not", () => {
    expect(
      assemblePdfText([
        page([
          at('1', 63, 400, 13.5),
          at('Fill a large pot about halfway with hot water.', 85, 402),
          at('4', 85, 380),
          at('tomatoes', 120, 380),
        ]),
      ]),
    ).toBe('1. Fill a large pot about halfway with hot water.\n4 tomatoes');
  });

  test('a title cut off mid-phrase goes on to the next line, however short', () => {
    expect(
      assemblePdfText([
        page([
          at('Chicken-Orzo Pasta Skillet with Tomato, Zucchini &', 63, 710, 15.7),
          at('Parmesan', 63, 691, 15.7),
          at('Ingredients', 63, 650, 14),
          at('2 lemons and', 63, 630),
          at('limes', 63, 618),
        ]),
      ]),
    ).toBe(
      'Chicken-Orzo Pasta Skillet with Tomato, Zucchini & Parmesan\nIngredients\n2 lemons and\nlimes',
    );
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

  test('does not join across a blank page, or from mid-page onto the next page', () => {
    const last = line(
      '3. Stir in the spinach and keep the pot over a low heat, stirring, until the onion',
      70,
      {
        x: 36,
        width: 557,
      },
    );
    expect(
      assemblePdfText([page([last]), page(header(2, 3)), page([line('is soft.', 746)])]).split(
        '\n',
      ),
    ).toHaveLength(2);
    const midPage = { ...last, y: 400 };
    expect(
      assemblePdfText([page([midPage]), page([line('is soft.', 746)])]).split('\n'),
    ).toHaveLength(2);
  });

  test('keeps a bare number at the edge of one page: a serving count, not a page number', () => {
    expect(
      assemblePdfText([page([line('Serves', 770), line('4', 755), line('Ingredients', 700)])]),
    ).toBe('Serves\n4\nIngredients');
  });

  test('drops bare page numbers at the foot of every page', () => {
    expect(
      assemblePdfText([
        page([line('Serves', 770), line('4', 755), line('Salt', 600), line('1', 20)]),
        page([line('Pepper', 700), line('2', 20)]),
      ]),
    ).toBe('Serves\n4\nSalt\nPepper');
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

  test('keeps a title with a colon in it', () => {
    expect(pdfMetadataTitle('Note:Soup', text)).toBe('Note:Soup');
    expect(pdfMetadataTitle('Recipe: Pho', text)).toBe('Recipe: Pho');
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
