// #90: the Markdown report `npm run check:export` writes for a household
// export: what the current parser, step matcher and recipe checks make of every
// active recipe, so a change to them can be checked against what the household
// really cooks. Pure: an export's rows in, text out. The script around it
// (scripts/check-export.mjs) does the file reading and writing, and refuses to
// write the report anywhere inside the repository: it is household data.
import { hasBrokenName, needsCheck, checkRecipe } from './recipeCheck';
import { buildAliasIndex, normalizeName } from './normalize';
import { parseIngredientLine } from './parse';
import { matchStepIngredients, type MatchCatalogRow } from './stepMatch';
import { pickVersion } from '@/features/recipes/versions';
import { formatAmount } from '@/lib/units';

type Row = Record<string, unknown>;

/** The tables of an export (src/lib/export.ts) this report reads. */
export interface ExportRows {
  exported_at: string;
  recipes: Row[];
  recipe_versions: Row[];
  recipe_ingredients: Row[];
  ingredient_catalog: Row[];
}

export interface ReportOptions {
  /** Shown in the heading: the export's file name, never its path. */
  name: string;
  /** Only recipes created before this date (YYYY-MM-DD), to compare with an older export. */
  before?: string;
}

const SIZE_WORDS = /\b(small|medium|large|jumbo|mini|big|bunch|extra)\b/gi;

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => (typeof v === 'number' ? v : null);
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const oneLine = (text: string, max = 100) => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};
const quoted = (name: string) => `\`${name.replace(/`/g, "'")}\``;

export function buildExportReport(file: ExportRows, options: ReportOptions): string {
  const catalog: MatchCatalogRow[] = file.ingredient_catalog.map((c) => ({
    canonical_name: str(c.canonical_name),
    aliases: Array.isArray(c.aliases)
      ? c.aliases.filter((a): a is string => typeof a === 'string')
      : [],
    category: str(c.category) || null,
  }));

  // Names are stored normalized (singular, catalog aliases), so read lines the same way.
  const aliases = buildAliasIndex(catalog);
  const active = file.recipes
    .filter((r) => r.is_archived !== true && r.household_id != null)
    .filter((r) => !options.before || str(r.created_at).slice(0, 10) < options.before);

  let ingredients = 0;
  let underStep = 0;
  let used = 0;
  let mentioned = 0;
  let withAmount = 0;
  let alsoNeeded = 0;
  let noStepRows = 0;
  let steps = 0;
  let stepsWithoutList = 0;
  const noSteps: string[] = [];
  const toCheck: string[] = [];
  const broken: string[] = [];
  const sizeWords: string[] = [];
  const parserDiffs: string[] = [];
  const parserBroken: string[] = [];
  const recipes: string[] = [];

  const byTitle = active
    .map((recipe) => {
      const versions = file.recipe_versions
        .filter((v) => v.recipe_id === recipe.id)
        .map((v) => ({
          id: str(v.id),
          kind: v.kind as 'original' | 'variant',
          scope: v.scope as 'household' | 'user',
          scope_user_id: (v.scope_user_id as string | null) ?? null,
          title: str(v.title),
          instructions: v.instructions,
        }));
      const version = pickVersion(versions, {});
      return version ? { recipe, version } : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => a.version.title.localeCompare(b.version.title));

  for (const { version } of byTitle) {
    const title = version.title;
    const rows = file.recipe_ingredients
      .filter((i) => i.version_id === version.id)
      .sort((a, b) => (num(a.position) ?? 0) - (num(b.position) ?? 0))
      .map((i) => ({
        name: str(i.name),
        raw_text: typeof i.raw_text === 'string' ? i.raw_text : null,
        quantity: num(i.quantity),
        quantity_max: num(i.quantity_max),
        unit: typeof i.unit === 'string' ? i.unit : null,
      }));
    const list = Array.isArray(version.instructions)
      ? (version.instructions as { text?: unknown }[])
      : [];
    const stepList = list.map((s) => ({ text: str(s.text) }));
    const m = matchStepIngredients(stepList, rows, catalog);
    const check = checkRecipe(stepList, rows, catalog);

    ingredients += rows.length;
    steps += stepList.length;
    if (!stepList.length) {
      noSteps.push(title);
      noStepRows += rows.length;
    } else alsoNeeded += m.alsoNeeded.length;
    const under = stepList.length ? rows.length - m.alsoNeeded.length : 0;
    underStep += under;
    if (needsCheck(check)) {
      toCheck.push(
        `- ${title}: ${[
          check.unmatched.length >= 2 && `${check.unmatched.length} not in any step`,
          check.broken.length > 0 && count(check.broken.length, 'broken name', 'broken names'),
        ]
          .filter(Boolean)
          .join(', ')}`,
      );
    }
    for (const name of check.broken) broken.push(`- ${title}: ${quoted(name)}`);
    for (const row of rows) {
      const words = [...new Set([...row.name.matchAll(SIZE_WORDS)].map((x) => x[0].toLowerCase()))];
      if (words.length) sizeWords.push(`- ${title}: ${quoted(row.name)} (${words.join(', ')})`);
    }
    // What the parser makes of each line today, against what was stored.
    for (const row of rows) {
      if (!row.raw_text) continue;
      const today = parseIngredientLine(row.raw_text);
      for (const t of today)
        if (hasBrokenName(t.name)) parserBroken.push(`- ${title}: ${quoted(t.name)}`);
      const same =
        today.length === 1 &&
        normalizeName(today[0]!.name, aliases) === row.name &&
        today[0]!.quantity === row.quantity &&
        today[0]!.unit === row.unit;
      if (!same) {
        const asText = (n: string, q: number | null, u: string | null) =>
          `${[q, u].filter((x) => x !== null).join(' ')} ${quoted(n)}`.trim();
        parserDiffs.push(
          `- ${title}: ${quoted(row.raw_text)} was stored as ${asText(row.name, row.quantity, row.unit)}, now ${today.map((t) => asText(normalizeName(t.name, aliases), t.quantity, t.unit)).join(' + ')}`,
        );
      }
    }

    const lines: string[] = [`### ${title}`, ''];
    lines.push(
      `${count(rows.length, 'ingredient', 'ingredients')}, ${count(stepList.length, 'step', 'steps')}, ${under} under a step`,
      '',
    );
    m.steps.forEach((items, i) => {
      if (!items.length) stepsWithoutList++;
      for (const item of items) {
        if (item.role === 'use') used++;
        else mentioned++;
        if (item.showAmount && (rows[item.index]!.quantity ?? 0) > 0) withAmount++;
      }
      const shown = items
        .map((item) => {
          const row = rows[item.index]!;
          const amount =
            item.showAmount && (row.quantity ?? 0) > 0
              ? formatAmount(row.quantity, row.quantity_max, row.unit, 1)
              : '';
          const text = amount ? `${amount} ${item.label}` : item.label;
          return `${item.showAmount ? `[${text}]` : text}${item.role === 'mention' ? ' (mentioned)' : ''}`;
        })
        .join(' · ');
      lines.push(`${i + 1}. ${oneLine(stepList[i]!.text)}${shown ? ` → ${shown}` : ''}`);
    });
    if (m.alsoNeeded.length)
      lines.push(`Also needed: ${m.alsoNeeded.map((x) => x.label).join(' · ')}`);
    recipes.push(lines.join('\n'));
  }

  const out: string[] = [
    '# Export check',
    '',
    `Export: ${options.name} (taken ${file.exported_at})`,
    'Checked: the ingredient parser, the step matcher, Recipes to check. Not built yet: the allergy groups.',
    '',
    '## Totals',
    '',
    `- Recipes: ${byTitle.length}${options.before ? ` (created before ${options.before})` : ''}, of ${file.recipes.length} in the export`,
    `- Ingredients: ${ingredients}`,
    `- Ingredients under a step: ${underStep} of ${ingredients}`,
    `- Step listings: ${used} uses, ${mentioned} mentions`,
    `- Amounts shown: ${withAmount} of ${underStep} under a step`,
    `- Also needed: ${alsoNeeded} (and ${noStepRows} in recipes with no steps)`,
    `- Steps with no list: ${stepsWithoutList} of ${steps}`,
    `- Recipes with no steps: ${noSteps.length ? noSteps.join(', ') : 'none'}`,
    '',
    '## Recipes to check',
    '',
    ...(toCheck.length ? toCheck : ['Nothing to check.']),
    '',
    '## Names that look broken',
    '',
    ...(broken.length ? broken : ['None.']),
    '',
    '## Names with size words',
    '',
    ...(sizeWords.length ? sizeWords : ['None.']),
    '',
    '## The parser today, against what was stored',
    '',
    `- Lines it reads differently now: ${parserDiffs.length}`,
    `- Names that look broken when read now: ${parserBroken.length}`,
    '',
    ...parserDiffs,
    ...parserBroken.map((l) => `${l} (looks broken now)`),
    '',
    '## Recipes',
    '',
    recipes.join('\n\n'),
    '',
  ];
  return out.join('\n');
}

/**
 * The lines that differ between two reports, each under the recipe or section
 * it sits in: "+" is new, "-" is gone. Nothing is printed for what did not change.
 */
export function compareReports(oldReport: string, newReport: string): string[] {
  const entries = (report: string) => {
    let heading = '';
    const found: { heading: string; line: string }[] = [];
    for (const line of report.split(/\r?\n/)) {
      if (line.startsWith('#')) heading = line.replace(/^#+\s*/, '');
      else if (line.trim()) found.push({ heading, line });
    }
    return found;
  };
  const key = (e: { heading: string; line: string }) => `${e.heading}\u0000${e.line}`;
  const tally = (list: { heading: string; line: string }[]) => {
    const map = new Map<string, number>();
    for (const e of list) map.set(key(e), (map.get(key(e)) ?? 0) + 1);
    return map;
  };
  const before = entries(oldReport);
  const after = entries(newReport);
  const had = tally(before);
  const has = tally(after);
  const changes = new Map<string, string[]>();
  const note = (heading: string, line: string) =>
    changes.set(heading, [...(changes.get(heading) ?? []), line]);
  for (const e of after) {
    const left = had.get(key(e)) ?? 0;
    if (left > 0) had.set(key(e), left - 1);
    else note(e.heading, `+ ${e.line}`);
  }
  for (const e of before) {
    const left = has.get(key(e)) ?? 0;
    if (left > 0) has.set(key(e), left - 1);
    else note(e.heading, `- ${e.line}`);
  }
  return [...changes].flatMap(([heading, lines]) => [
    `${heading || '(top)'}:`,
    ...lines.map((l) => `  ${l}`),
  ]);
}
