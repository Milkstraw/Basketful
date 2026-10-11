// #117: `npm run check:corpus -- [--out report.md] [--compare old-report.md] [--baseline]`
//
// Runs the ingredient parser over the NYT sample (src/test/ingredients/
// nyt-sample.json) and prints what it got wrong (src/lib/ingredients/
// corpusReport.ts). --compare prints only what changed since an earlier report.
// --baseline rewrites the lines corpusReport.test.ts allows each problem: run
// it in the commit that fixes some of them.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SAMPLE = join(PROJECT, 'src/test/ingredients/nyt-sample.json');
const BASELINE = join(PROJECT, 'src/test/ingredients/nyt-baseline.json');
const USAGE = `Usage: npm run check:corpus -- [options]

  --out <report.md>      also write the report to a file
  --compare <old.md>     print only what changed since an earlier report
  --baseline             rewrite ${BASELINE.slice(PROJECT.length + 1)} from this run`;

function fail(message) {
  console.error(message);
  process.exit(2);
}

const args = { out: null, compare: null, baseline: false };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--out' || argv[i] === '--compare') {
    if (!argv[i + 1]) fail(`${argv[i]} needs a value.\n\n${USAGE}`);
    args[argv[i].slice(2)] = argv[++i];
  } else if (argv[i] === '--baseline') args.baseline = true;
  else if (argv[i] === '--help' || argv[i] === '-h') {
    console.log(USAGE);
    process.exit(0);
  } else fail(`Unknown option ${argv[i]}.\n\n${USAGE}`);
}
if (args.compare && !existsSync(args.compare)) fail(`No such report: ${args.compare}`);
const previous = args.compare ? readFileSync(args.compare, 'utf8') : null;

const { createServer } = await import('vite');
const server = await createServer({
  root: PROJECT,
  configFile: false,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  resolve: { alias: { '@': join(PROJECT, 'src') } },
});
try {
  const { checkCorpus, buildCorpusReport } = await server.ssrLoadModule(
    '/src/lib/ingredients/corpusReport.ts',
  );
  const { compareReports } = await server.ssrLoadModule('/src/lib/ingredients/exportReport.ts');
  const lines = JSON.parse(readFileSync(SAMPLE, 'utf8'));
  const result = checkCorpus(lines);
  const report = buildCorpusReport(lines, result);
  if (args.out) writeFileSync(args.out, report);
  if (previous === null) console.log(report);
  else {
    const changes = compareReports(previous, report);
    console.log(changes.length ? changes.join('\n') : `No changes since ${args.compare}.`);
  }
  if (args.baseline) {
    const baseline = Object.fromEntries(
      Object.entries(result.problems).map(([problem, found]) => [
        problem,
        found.map((i) => lines[i].input),
      ]),
    );
    writeFileSync(BASELINE, `${JSON.stringify(baseline, null, 2)}\n`);
    console.log(`\nBaseline written: ${BASELINE}`);
  }
} catch (error) {
  fail(`Could not check the corpus: ${error instanceof Error ? error.message : error}`);
} finally {
  await server.close();
}
