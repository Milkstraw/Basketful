// #90: `npm run check:export -- <export.zip | export.json> [--out report.md]
// [--compare old-report.md] [--before YYYY-MM-DD]`
//
// Reads a Settings → Export everything file, runs the current ingredient
// parser, step matcher and recipe checks over every active recipe, and writes a
// Markdown report next to the export (src/lib/ingredients/exportReport.ts).
//
// The export is household data. The path is always an argument, never a repo
// path, and this script refuses to write the report anywhere inside a git
// checkout of this repository. .gitignore covers export and report files too.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const PROJECT = resolve(SCRIPT_DIR, '..');

const USAGE = `Usage: npm run check:export -- <export.zip | export.json> [options]

  --out <report.md>      where to write the report (default: next to the export;
                         never inside the repository)
  --compare <old.md>     also print the lines that changed since an earlier report
  --before <YYYY-MM-DD>  only recipes created before this date`;

function fail(message) {
  console.error(message);
  process.exit(2);
}

/** The git checkouts of this repository, by real path: this one, and the main one a worktree hangs off. */
export function repoRoots() {
  const roots = new Set([realpathSync(PROJECT)]);
  const git = (...args) => {
    try {
      return execFileSync('git', args, {
        cwd: PROJECT,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
    } catch {
      return '';
    }
  };
  for (const found of [
    git('rev-parse', '--show-toplevel'),
    dirname(git('rev-parse', '--path-format=absolute', '--git-common-dir')),
  ]) {
    if (found && found !== '.' && existsSync(found)) roots.add(realpathSync(found));
  }
  return [...roots];
}

/** The path with symlinks resolved as far as it exists, so a link into the repo does not hide it. */
function realish(path) {
  const full = resolve(path);
  let probe = full;
  const tail = [];
  while (!existsSync(probe)) {
    tail.unshift(basename(probe));
    const parent = dirname(probe);
    if (parent === probe) return full;
    probe = parent;
  }
  return join(realpathSync(probe), ...tail);
}

/** The repo root `path` is inside, or null. */
export function insideRepo(path, roots = repoRoots()) {
  const target = realish(path);
  return (
    roots.find((root) => {
      const rel = relative(root, target);
      return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
    }) ?? null
  );
}

function parseArgs(argv) {
  const args = { input: null, out: null, compare: null, before: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out' || a === '--compare' || a === '--before') {
      const value = argv[++i];
      if (!value) fail(`${a} needs a value.\n\n${USAGE}`);
      args[a.slice(2)] = value;
    } else if (a === '--help' || a === '-h') {
      console.log(USAGE);
      process.exit(0);
    } else if (a.startsWith('--')) {
      fail(`Unknown option ${a}.\n\n${USAGE}`);
    } else if (!args.input) {
      args.input = a;
    } else {
      fail(`Only one export at a time.\n\n${USAGE}`);
    }
  }
  if (!args.input) fail(USAGE);
  if (args.before && !/^\d{4}-\d{2}-\d{2}$/.test(args.before))
    fail('--before takes a date like 2026-09-28.');
  return args;
}

function refuseInsideRepo(path, what) {
  const root = insideRepo(path);
  if (root) {
    fail(
      `Refusing to ${what} ${path}: it is inside the repository (${root}).\n` +
        'An export and the report built from it are household data and must never be committed.\n' +
        'Keep the export outside the repository, for example in your Downloads folder, and write the report there too.',
    );
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const input = resolve(args.input);
  if (!existsSync(input)) fail(`No such file: ${args.input}`);
  const out = resolve(
    args.out ?? join(dirname(input), `${basename(input, extname(input))}-check.md`),
  );
  // The report holds the household's recipes: check before reading anything.
  refuseInsideRepo(out, 'write the report to');
  if (!args.out) refuseInsideRepo(input, 'check an export kept in');
  // Read the old report now: by default the new one is written to the same path.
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
    const { readExportArchive } = await server.ssrLoadModule('/src/lib/export.ts');
    const { buildExportReport, compareReports } = await server.ssrLoadModule(
      '/src/lib/ingredients/exportReport.ts',
    );
    const { file } = readExportArchive(new Uint8Array(readFileSync(input)));
    const report = buildExportReport(file, {
      name: basename(input),
      before: args.before ?? undefined,
    });
    writeFileSync(out, report);

    const totals = report.split('\n');
    const start = totals.indexOf('## Totals');
    console.log(totals.slice(start + 2, totals.indexOf('', start + 2)).join('\n'));
    console.log(`\nReport: ${out}`);
    if (previous !== null) {
      const changes = compareReports(previous, report);
      console.log(
        changes.length
          ? `\nChanged since ${args.compare}:\n${changes.join('\n')}`
          : `\nNo changes since ${args.compare}.`,
      );
    }
  } catch (error) {
    fail(`Could not check that export: ${error instanceof Error ? error.message : error}`);
  } finally {
    await server.close();
  }
}

// Run only as a script; the test imports insideRepo.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
