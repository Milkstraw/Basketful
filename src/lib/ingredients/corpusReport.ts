// #117: what the ingredient parser makes of a sample of hand-labelled lines
// (src/test/ingredients/nyt-sample.json, from the New York Times'
// ingredient-phrase-tagger). Pure: the lines in, counts and a Markdown report
// out. `npm run check:corpus` prints the report; corpusReport.test.ts holds the
// problem counts to the committed baseline, so they can only go down.
import { buildAliasIndex, normalizeListName, singularize } from './normalize';
import { parseIngredientLine, PREP_AFTER_NAME, SHORT_UNIT, type ParsedLine } from './parse';

/** One labelled line. `qty` is 0 and `unit` empty where the line has none. */
export interface CorpusLine {
  input: string;
  name: string;
  qty: number;
  unit: string;
  comment: string;
}

/** What counts as the parser getting a line wrong, whatever NYT's conventions. */
export const PROBLEMS = {
  nothing: 'Parsed to nothing',
  prep: 'Name ends in a prep word',
  dangling: 'Name ends in "or" or "and"',
} as const;
export type Problem = keyof typeof PROBLEMS;

export interface CorpusResult {
  total: number;
  /** The sample's indices of the lines with each problem. */
  problems: Record<Problem, number[]>;
  /** Of the lines that parse to something, those whose quantity and unit match NYT's labels. */
  amountAgrees: number;
  amountOf: number;
  /** Of those NYT also names, the ones whose name matches once both are in shopping-list form. */
  nameAgrees: number;
  nameOf: number;
  parsed: ParsedLine[][];
}

const EXAMPLES = 20;
const NO_ALIASES = buildAliasIndex([]);

function words(name: string): string[] {
  return name
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-z-]/g, ''))
    .filter(Boolean);
}

/**
 * "fresh parsley chopped": the name ends in a prep word, after a word that isn't
 * one. "chopped fresh parsley" and "lean ground beef" are fine.
 */
function hasTrailingPrep(name: string, prep: ReadonlySet<string>): boolean {
  const all = words(name);
  return all.length > 1 && prep.has(all.at(-1)!) && all.some((w) => !prep.has(w));
}

function nytUnit(unit: string): string {
  const one = singularize(unit.toLowerCase());
  return SHORT_UNIT[one] ?? one;
}

const listName = (name: string) => normalizeListName(name, NO_ALIASES).name;

export function checkCorpus(
  lines: CorpusLine[],
  prepWords: readonly string[] = PREP_AFTER_NAME,
): CorpusResult {
  const prep = new Set(prepWords);
  const problems: Record<Problem, number[]> = { nothing: [], prep: [], dangling: [] };
  let amountAgrees = 0;
  let amountOf = 0;
  let nameAgrees = 0;
  let nameOf = 0;
  const parsed = lines.map((line, i) => {
    const rows = parseIngredientLine(line.input);
    if (!rows.length) {
      // A header ("For the sauce:") rightly parses to nothing; NYT gives it no name.
      if (line.name) problems.nothing.push(i);
      return rows;
    }
    if (rows.some((r) => hasTrailingPrep(r.name, prep))) problems.prep.push(i);
    if (rows.some((r) => /\b(?:or|and)$/i.test(r.name.trim()))) problems.dangling.push(i);
    const first = rows[0]!;
    amountOf++;
    if (
      Math.abs((first.quantity ?? 0) - line.qty) < 0.01 &&
      (first.unit ?? '') === nytUnit(line.unit)
    )
      amountAgrees++;
    if (line.name) {
      nameOf++;
      if (rows.some((r) => listName(r.name) === listName(line.name))) nameAgrees++;
    }
    return rows;
  });
  return { total: lines.length, problems, amountAgrees, amountOf, nameAgrees, nameOf, parsed };
}

const share = (n: number, total: number) =>
  `${total ? ((100 * n) / total).toFixed(1) : '0.0'}% (${n} of ${total})`;

function shown(line: CorpusLine, rows: ParsedLine[]): string {
  const ours = rows.length
    ? rows.map((r) => (r.prep_note ? `${r.name} [${r.prep_note}]` : r.name)).join(' + ')
    : '(nothing)';
  return `- \`${line.input}\` → ${ours}; NYT: ${line.name || '(none)'}`;
}

/** The Markdown report: totals, then up to 20 example lines under each problem. */
export function buildCorpusReport(lines: CorpusLine[], result = checkCorpus(lines)): string {
  const out = [
    '# Ingredient corpus check',
    '',
    `${result.total} hand-labelled lines from the NYT ingredient snapshot (src/test/ingredients/nyt-sample.json).`,
    '',
    '## Totals',
    '',
    ...(Object.keys(PROBLEMS) as Problem[]).map(
      (p) => `- ${PROBLEMS[p]}: ${result.problems[p].length}`,
    ),
    `- Quantity and unit agree with NYT: ${share(result.amountAgrees, result.amountOf)}`,
    `- Name agrees with NYT's, in list form (a guide only): ${share(result.nameAgrees, result.nameOf)}`,
    '',
  ];
  for (const p of Object.keys(PROBLEMS) as Problem[]) {
    const found = result.problems[p];
    if (!found.length) continue;
    out.push(`## ${PROBLEMS[p]}`, '');
    out.push(...found.slice(0, EXAMPLES).map((i) => shown(lines[i]!, result.parsed[i]!)));
    if (found.length > EXAMPLES) out.push(`- … and ${found.length - EXAMPLES} more`);
    out.push('');
  }
  return out.join('\n');
}
