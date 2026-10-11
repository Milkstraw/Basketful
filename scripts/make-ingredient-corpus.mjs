// #117: `node scripts/make-ingredient-corpus.mjs`
//
// Writes src/test/ingredients/nyt-sample.json: a fixed sample of hand-labelled
// ingredient lines from the New York Times' ingredient-phrase-tagger snapshot
// (Apache 2.0, see src/test/ingredients/NYT-LICENSE.md). `npm run check:corpus`
// and corpusReport.test.ts run the parser over it. The commit and the seed are
// pinned, so running this again writes the same file; the 14 MB snapshot itself
// is never committed.
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const COMMIT = 'e414c2ca279f23c99c8338ceba00653d88d40dfe';
const SOURCE = `https://raw.githubusercontent.com/nytimes/ingredient-phrase-tagger/${COMMIT}/nyt-ingredients-snapshot-2015.csv`;
const SIZE = 2000;
const SEED = 117;
const OUT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../src/test/ingredients/nyt-sample.json',
);

/** RFC 4180 rows: quoted fields may hold commas, newlines and doubled quotes. */
export function csvRows(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const endField = () => {
    row.push(field);
    field = '';
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') endField();
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      endField();
      rows.push(row);
      row = [];
    } else field += c;
  }
  if (field || row.length) {
    endField();
    rows.push(row);
  }
  return rows;
}

/** mulberry32: a small seeded generator, so the sample is the same every run. */
function random(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function main() {
  const response = await fetch(SOURCE);
  if (!response.ok) throw new Error(`${SOURCE}: ${response.status}`);
  const [header, ...rows] = csvRows(await response.text());
  const col = (name) => header.indexOf(name);
  const lines = rows
    .filter((r) => r.length === header.length && r[col('input')].trim())
    .map((r) => ({
      input: r[col('input')].trim(),
      name: r[col('name')].trim(),
      qty: Number(r[col('qty')]) || 0,
      unit: r[col('unit')].trim(),
      comment: r[col('comment')].trim(),
    }));
  // A partial Fisher-Yates shuffle, then back into the snapshot's order.
  const next = random(SEED);
  const picked = lines.map((_, i) => i);
  for (let i = 0; i < SIZE; i++) {
    const j = i + Math.floor(next() * (picked.length - i));
    [picked[i], picked[j]] = [picked[j], picked[i]];
  }
  const sample = picked
    .slice(0, SIZE)
    .sort((a, b) => a - b)
    .map((i) => lines[i]);
  writeFileSync(OUT, `[\n${sample.map((l) => JSON.stringify(l)).join(',\n')}\n]\n`);
  console.log(`Wrote ${sample.length} of ${lines.length} lines to ${OUT}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
