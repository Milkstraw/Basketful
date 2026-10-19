import { describe, expect, test } from 'vitest';
import sample from '@/test/ingredients/nyt-sample.json';
import baseline from '@/test/ingredients/nyt-baseline.json';
import {
  buildCorpusReport,
  checkCorpus,
  PROBLEMS,
  type CorpusLine,
  type Problem,
} from './corpusReport';
import { compareReports } from './exportReport';

const line = (input: string, name: string, qty = 0, unit = ''): CorpusLine => ({
  input,
  name,
  qty,
  unit,
  comment: '',
});

describe('#117: checking the parser against labelled lines', () => {
  test('a name ending in a prep word is a problem; one starting with it is not', () => {
    const lines = [
      line('1 or 2 sprigs parsley to yield 2 tablespoons chopped', 'parsley'),
      line('1 cup chopped fresh parsley', 'parsley', 1, 'cup'),
      line('1 pound lean ground beef', 'beef', 1, 'pound'),
      line('2 carrots, sliced', 'carrots', 2),
    ];
    expect(checkCorpus(lines).problems.prep).toEqual([0]);
  });

  test('the shares count only lines that parse, and names only where NYT gives one', () => {
    const result = checkCorpus([
      line('For the sauce:', ''),
      line('2 cups flour', 'flour', 2, 'cup'),
    ]);
    expect([result.amountAgrees, result.amountOf, result.nameAgrees, result.nameOf]).toEqual([
      1, 1, 1, 1,
    ]);
  });

  test('a name ending in "or" or "and" is a problem', () => {
    const lines = [line('salt or', 'salt'), line('2 cups flour', 'flour', 2, 'cup')];
    expect(checkCorpus(lines).problems.dangling).toEqual([0]);
  });

  test('a line that parses to nothing is a problem only if NYT found an ingredient in it', () => {
    const lines = [line('For the sauce:', ''), line('Garnish:', 'garnish')];
    expect(checkCorpus(lines).problems.nothing).toEqual([1]);
  });

  test("the amount agrees in the parser's own units: tablespoons are tbsp", () => {
    const lines = [
      line('2 tablespoons butter', 'butter', 2, 'tablespoons'),
      line('1 1/4 cups flour', 'flour', 1.25, 'cup'),
      line('3 cloves garlic', 'garlic', 3, 'clove'),
      line('2 cups flour', 'flour', 3, 'cup'),
    ];
    expect(checkCorpus(lines).amountAgrees).toBe(3);
  });

  test('the name agrees in list form: "Cloves garlic" and "garlic" are one thing', () => {
    const lines = [line('2 cloves garlic', 'garlic'), line('1 onion', 'shallot')];
    expect(checkCorpus(lines).nameAgrees).toBe(1);
  });

  test('the report gives the totals and the lines behind each problem', () => {
    const lines = [line('salt or', 'salt'), line('2 cups flour', 'flour', 3, 'cup')];
    const report = buildCorpusReport(lines);
    expect(report).toContain('- Name ends in "or" or "and": 1');
    expect(report).toContain('- Quantity and unit agree with NYT: 50.0% (1 of 2)');
    expect(report).toContain('## Name ends in "or" or "and"\n\n- `salt or` → salt or; NYT: salt');
  });

  test('two reports compare to just the lines that changed', () => {
    const before = buildCorpusReport([line('salt or', 'salt')]);
    const after = buildCorpusReport([line('salt', 'salt')]);
    expect(compareReports(before, after)).toEqual([
      'Totals:',
      '  + - Name ends in "or" or "and": 0',
      "  + - Name agrees with NYT's, in list form (a guide only): 100.0% (1 of 1)",
      '  - - Name ends in "or" or "and": 1',
      "  - - Name agrees with NYT's, in list form (a guide only): 0.0% (0 of 1)",
      'Name ends in "or" or "and":',
      '  - - `salt or` → salt or; NYT: salt',
    ]);
  });
});

// The ratchet: each problem may only shrink. A line that newly goes wrong fails
// here by name. A line that is fixed fails too, until the baseline is rewritten
// (`npm run check:corpus -- --baseline`) in the same commit, so the count can't
// creep back up later.
describe('#117: the NYT sample does no worse than the committed baseline', () => {
  const lines = sample as CorpusLine[];
  const result = checkCorpus(lines);
  const allowed = baseline as Record<Problem, string[]>;

  /** What `a` holds that `b` doesn't, counting repeats. */
  const minus = (a: string[], b: string[]) => {
    const left = [...b];
    return a.filter((x) => {
      const at = left.indexOf(x);
      if (at === -1) return true;
      left.splice(at, 1);
      return false;
    });
  };

  test('the sample is the 2,000 committed lines', () => {
    expect(lines).toHaveLength(2000);
  });

  test.each(Object.keys(PROBLEMS) as Problem[])('%s', (problem) => {
    const now = result.problems[problem].map((i) => lines[i]!.input);
    expect(minus(now, allowed[problem]), `newly wrong: ${PROBLEMS[problem]}`).toEqual([]);
    expect(
      minus(allowed[problem], now),
      'fixed: run `npm run check:corpus -- --baseline` and commit the baseline',
    ).toEqual([]);
  });
});
