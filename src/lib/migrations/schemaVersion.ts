// What the database must say about itself, and how to tell it is behind.
// Pure: file names, SQL text and numbers in, answers out. Spec: #87,
// docs/specs/87-schema-version-check.md.

/** The migration that creates `record_schema_version`. Earlier numbers cannot call it. */
export const RECORDER_MIGRATION = 32;

/**
 * The migrations that existed before the recording did. They do not record
 * their number, and never will. A list rather than "numbered below 32": two
 * claims below 32 (0028, 0030) are not built yet, and when they are they are
 * held to the rule like any other.
 */
export const LEGACY_MIGRATIONS: readonly string[] = [
  '0001_foundations.sql',
  '0002_recipes.sql',
  '0003_plans.sql',
  '0004_seed.sql',
  '0005_household_members.sql',
  '0006_save_recipe_version.sql',
  '0007_save_recipe_tags.sql',
  '0008_import_ingredients.sql',
  '0009_add_recipe_to_week.sql',
  '0010_library.sql',
  '0011_merge_vegetarian.sql',
  '0012_plan_screen.sql',
  '0013_move_plan_recipe.sql',
  '0014_generate_plan_items.sql',
  '0015_shopping.sql',
  '0016_finish_plan.sql',
  '0017_store_settings.sql',
  '0018_import_household.sql',
  '0019_curated_recipes.sql',
  '0020_curated_seed.sql',
  '0021_locked_version_cascades.sql',
  '0022_plan_rearrange.sql',
  '0023_account_approvals.sql',
  '0024_admin_foundation.sql',
  '0025_admin_households_recipes.sql',
  '0026_admin_list_members.sql',
  '0027_admin_system_state.sql',
  '0029_week_start_dow.sql',
  '0031_last_seen_version.sql',
];

const NAME = /^(\d{4})_[a-z0-9_]+\.sql$/;

/** The number a migration file name starts with, or null if it is not one. */
export function migrationNumber(file: string): number | null {
  const m = NAME.exec(file);
  return m ? Number(m[1]) : null;
}

/** The highest migration number among file names; 0 when there are none. */
export function latestMigrationNumber(files: readonly string[]): number {
  return files.reduce((max, f) => Math.max(max, migrationNumber(f) ?? 0), 0);
}

/**
 * SQL without its comments, leaving quoted text alone: a `--` inside a string
 * or a dollar-quoted body is not a comment.
 */
function withoutComments(sql: string): string {
  const dollarTag = /\$[A-Za-z_]*\$/y;
  let out = '';
  let i = 0;
  while (i < sql.length) {
    let end = i + 1; // by default, copy one character
    let keep = true;
    dollarTag.lastIndex = i;
    const tag = dollarTag.exec(sql)?.[0];
    if (sql.startsWith('--', i)) {
      const eol = sql.indexOf('\n', i);
      end = eol === -1 ? sql.length : eol;
      keep = false;
    } else if (sql.startsWith('/*', i)) {
      const close = sql.indexOf('*/', i + 2);
      end = close === -1 ? sql.length : close + 2;
      keep = false;
    } else if (tag) {
      const close = sql.indexOf(tag, i + tag.length);
      end = close === -1 ? sql.length : close + tag.length;
    } else if (sql[i] === "'") {
      let j = i + 1;
      while (j < sql.length && (sql[j] !== "'" || sql[j + 1] === "'")) j += sql[j] === "'" ? 2 : 1;
      end = Math.min(j + 1, sql.length);
    }
    if (keep) out += sql.slice(i, end);
    i = end;
  }
  return out;
}

/** The number in the file's last statement, if that statement is the recording call. */
export function recordedNumber(sql: string): number | null {
  const m = /(?:^|;)\s*select\s+public\.record_schema_version\(\s*(\d+)\s*\)\s*;\s*$/i.exec(
    withoutComments(sql),
  );
  return m ? Number(m[1]) : null;
}

/** Why a migration file breaks the recording rule; empty when it keeps it. */
export function recordingProblems(file: string, sql: string): string[] {
  if (!file.endsWith('.sql') || LEGACY_MIGRATIONS.includes(file)) return [];
  const number = migrationNumber(file);
  if (number === null) {
    // The Supabase CLI applies any digits_name.sql, so a name this check cannot
    // number would escape both the rule and the build's number.
    return [
      `${file} is not named NNNN_name.sql (four digits, then lowercase words and underscores)`,
    ];
  }
  if (number < RECORDER_MIGRATION) {
    return [
      `${file} is numbered below ${RECORDER_MIGRATION}, before record_schema_version exists, ` +
        'so it fails on a fresh reset. Renumber it to the next free number.',
    ];
  }
  const recorded = recordedNumber(sql);
  if (recorded === null) {
    return [`${file} must end with: select public.record_schema_version(${number});`];
  }
  if (recorded !== number) {
    return [`${file} records ${recorded}; it must end with record_schema_version(${number});`];
  }
  return [];
}

/**
 * Whether the database is older than the build. `database` is null when it
 * could not say: the table is missing or unreadable, which means the migration
 * that adds it has not run.
 */
export function isBehind(expected: number, database: number | null): boolean {
  return database === null || database < expected;
}
