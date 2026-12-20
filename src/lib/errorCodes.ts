// #115: every error the app shows carries a code, so whoever sees it can send
// it over and the owner can look it up here and find the matching error
// report. A code is "E", two digits for the area, two for what went wrong
// there: E1402 is area 14 (importing a PDF), reason 02. Pure.
//
// A code never changes meaning once released. One no longer used stays here,
// marked retired, so an old report still reads.

export const ERROR_AREAS = {
  10: 'The app itself',
  11: 'Signing in and the household',
  12: 'Recipes: saving, editing, photos, tags',
  13: 'Importing from a link or pasted text',
  14: 'Importing a PDF',
  15: 'The plan',
  16: 'The shopping list',
  17: 'Settings',
  18: 'The admin portal',
} as const;

export const ERROR_CODES = {
  E1001: 'A screen failed to draw, so the “Something broke” screen showed.',
  E1002: 'This build went out without a setting it needs (a Supabase key).',
  E1003: 'The database is paused: Supabase pauses a free project after a week unused.',
  E1004: 'The database is behind the app: a migration has not been applied.',

  E1101: 'Signing in with an email and password failed.',
  E1102: 'Creating an account with an email and password failed.',
  E1103: 'The household could not be created.',
  E1104: 'Saving the person’s name failed.',
  E1105: 'The connection dropped before the household could load.',
  E1106: 'The sign-in lapsed and has not been renewed yet.',

  E1201: 'Someone else saved the recipe first.',
  E1202: 'That version of the recipe is not this person’s to edit.',
  E1203: 'The database could not read the recipe being saved.',
  E1204: 'The recipe being saved no longer exists.',
  E1205: 'Saving the recipe failed for another reason.',
  E1206: 'A recipe from that link is already in the library.',
  E1210: 'A recipe could not be loaded.',
  E1211: 'The recipe library could not be loaded.',
  E1212: 'Archiving a recipe failed.',
  E1213: 'Marking a recipe as a favorite, or unmarking it, failed.',
  E1214: 'Changing a recipe card’s color failed.',
  E1215: 'Detecting a recipe’s tags again failed.',
  E1216: 'Adding a new tag failed.',
  E1217: 'Deleting the household’s version of a recipe failed.',
  E1218: 'Copying a Basketful recipe into the library failed.',
  E1220: 'Uploading a recipe photo failed.',
  E1221: 'Removing a recipe photo failed.',
  E1222: 'Copying a recipe’s image from its site failed.',

  E1301: 'The import service could not be reached.',
  E1302: 'The import was sent something that is not a web link (bad_url).',
  E1303: 'The import was sent a request it could not read (bad_request).',
  E1304: 'The link points to a private address (blocked_host).',
  E1305: 'The link is not a web page (bad_content_type).',
  E1306: 'The page is too large to import (too_large).',
  E1307: 'The pasted text is over 2 MB (text_too_large).',
  E1308: 'The site took too long to answer (timeout).',
  E1309: 'The site redirected too many times (too_many_redirects).',
  E1310: 'The site could not be reached (network).',
  E1311: 'The site refused the request with 401 or 403 (http_error).',
  E1312: 'The site answered with another error status (http_error).',
  E1313: 'The sign-in had expired (no_session).',
  E1314: 'The import service refused the sign-in (unauthorized).',
  E1315: 'The account is not in a household yet (no_household).',
  E1316: 'The import service is missing its Supabase keys (misconfigured).',
  E1317: 'The import service failed on its side (internal).',
  E1318: 'The import service was called the wrong way (method_not_allowed).',
  E1319: 'The recipe to re-import is gone, or this account cannot edit it (not_found).',
  E1399: 'Something else went wrong while importing.',

  E1401: 'The chosen file is not a PDF.',
  E1402: 'The PDF is locked with a password.',
  E1403: 'The PDF is over 20 MB.',
  E1404: 'The PDF has more than 30 pages.',
  E1405: 'The PDF has no text to read: a scan or a photo.',
  E1406: 'The PDF reader did not load (offline, or a newer version went live).',
  E1410: 'pdf.js says the file is not a valid PDF.',
  E1411: 'pdf.js could not open the PDF, for another reason.',
  E1412: 'pdf.js could not open one of the pages.',
  E1413: 'pdf.js could not read the text of one of the pages.',
  E1414: 'The app could not put the pages’ text together.',
  E1499: 'Something else went wrong while reading the PDF.',

  E1501: 'The plan could not be loaded.',
  E1502: 'Rating a recipe failed.',
  E1503: 'Changing a planned recipe failed.',
  E1504: 'Changing a planned recipe’s servings failed.',
  E1505: 'Turning a day’s dinner off, or back on, failed.',
  E1506: 'Undoing the removal of a planned recipe failed.',
  E1507: 'Removing a recipe from the plan failed.',
  E1508: 'Finishing the week’s cooking failed.',
  E1509: 'Copying last week’s plan failed.',
  E1510: 'Moving a planned recipe failed.',
  E1511: 'Swapping two planned meals failed.',
  E1512: 'Saving a day’s note failed.',
  E1513: 'Adding a recipe to the plan failed.',
  E1514: 'A Basketful recipe was planned before it was added to the library.',

  E1601: 'The shopping list could not be loaded.',
  E1602: 'Where a list item came from could not be loaded.',
  E1603: 'Checking off or skipping a list item failed.',
  E1604: 'Adding an item to the list failed.',
  E1605: 'Moving a list item to another aisle failed.',
  E1606: 'Finishing shopping failed.',
  E1607: 'Building the shopping list failed.',
  E1608: 'Saving changes to a list item failed.',
  E1609: 'Removing a list item failed.',

  E1701: 'Changing the day the week starts failed.',
  E1702: 'Changing the unit system failed.',
  E1703: 'Adding an ingredient to the catalog failed.',
  E1704: 'Removing an ingredient from the catalog failed.',
  E1705: 'Saving a catalog ingredient failed.',
  E1706: 'Adding a store failed.',
  E1707: 'The household’s only store cannot be deleted.',
  E1708: 'Deleting a store failed.',
  E1709: 'Making a store the default failed.',
  E1710: 'Renaming a store failed.',
  E1711: 'Exporting the household’s data failed.',
  E1712: 'Importing the household’s data failed, and nothing was changed.',
  E1713: 'The chosen file is not a usable Basketful export.',
  E1714: 'The chosen import file could not be read.',
  E1715: 'Turning on notifications from the prompt card failed.',
  E1716: 'Changing notifications in Settings failed.',
  E1717: 'The recipes to check could not be loaded.',

  E1801: 'An admin action was refused: not permitted.',
  E1802: 'An admin action clashed with how things stand now.',
  E1803: 'An admin action’s target no longer exists.',
  E1804: 'An admin action was sent a value it could not use.',
  E1805: 'The admin portal could not read the system state.',
  E1899: 'Something else went wrong in the admin portal.',
} as const satisfies Record<string, string>;

export type ErrorCode = keyof typeof ERROR_CODES;

/** "E" and four digits. */
export const ERROR_CODE_FORMAT = /^E\d{4}$/;

/** The area a code belongs to: E1402 → 14. */
export const errorArea = (code: string) => Number(code.slice(1, 3));

/**
 * What a tap on the code copies: the code and the app version, "E1402 · 1.3.0",
 * then, for an unforeseen failure, what the error itself said, so a report
 * from a phone with no console still says what broke.
 */
export function errorCodeCopy(code: ErrorCode, version: string, cause?: unknown): string {
  const copied = `${code} · ${version}`;
  if (cause === undefined || cause === null) return copied;
  const {
    name,
    message,
    code: own,
  } = cause as { name?: unknown; message?: unknown; code?: unknown };
  // A plain object is never stringified whole: its fields could hold a secret.
  const parts = typeof cause === 'object' ? [name, message || own] : [String(cause)];
  const detail = parts.filter((part) => typeof part === 'string' && part).join(': ');
  // ponytail: one line, cut at 300 characters; a stack trace if that proves too little.
  const line = detail
    // A sign-in token must not ride along into a message or an issue. ponytail:
    // report.ts's JWT pattern, copied so this file stays pure and mock-free.
    .replace(/\beyJ[\w-]{8,}\.[\w-]+\.[\w-]+/g, '[redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
  return line ? `${copied} · ${line}` : copied;
}
