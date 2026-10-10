// Unit families, conversion, and display (spec 4.7 step 4, 10). Pure.
// Units are the short forms lib/ingredients/parse.ts produces.

export type UnitSystem = 'us' | 'metric';
type Kind = 'volume' | 'weight';

interface UnitDef {
  kind: Kind;
  system: UnitSystem;
  /** Size in the family base unit: tsp, ml, oz, or g. */
  factor: number;
  /** Eligible as a roll-up target when a total grows past it. */
  rollup: boolean;
}

const UNITS: Record<string, UnitDef> = {
  tsp: { kind: 'volume', system: 'us', factor: 1, rollup: true },
  tbsp: { kind: 'volume', system: 'us', factor: 3, rollup: true },
  'fl oz': { kind: 'volume', system: 'us', factor: 6, rollup: false },
  cup: { kind: 'volume', system: 'us', factor: 48, rollup: true },
  pint: { kind: 'volume', system: 'us', factor: 96, rollup: false },
  quart: { kind: 'volume', system: 'us', factor: 192, rollup: true },
  gallon: { kind: 'volume', system: 'us', factor: 768, rollup: true },
  ml: { kind: 'volume', system: 'metric', factor: 1, rollup: true },
  dl: { kind: 'volume', system: 'metric', factor: 100, rollup: false },
  l: { kind: 'volume', system: 'metric', factor: 1000, rollup: true },
  oz: { kind: 'weight', system: 'us', factor: 1, rollup: true },
  lb: { kind: 'weight', system: 'us', factor: 16, rollup: true },
  mg: { kind: 'weight', system: 'metric', factor: 0.001, rollup: false },
  g: { kind: 'weight', system: 'metric', factor: 1, rollup: true },
  kg: { kind: 'weight', system: 'metric', factor: 1000, rollup: true },
};

// Spec 4.7: 1 cup = 236.6 ml (so 1 tsp = 236.6 / 48 ml) and 1 oz = 28.35 g.
const METRIC_PER_US: Record<Kind, number> = { volume: 236.6 / 48, weight: 28.35 };
const SMALLEST: Record<Kind, Record<UnitSystem, string>> = {
  volume: { us: 'tsp', metric: 'ml' },
  weight: { us: 'oz', metric: 'g' },
};

const SNAP_TOLERANCE = 0.02;

export function isMeasured(unit: string | null): boolean {
  return unit !== null && unit in UNITS;
}

/** Which system a unit belongs to. An unmeasured unit ("clove", none) counts as US. */
export const systemOf = (unit: string | null): UnitSystem =>
  isMeasured(unit) ? UNITS[unit!]!.system : 'us';

export function sameKind(a: string | null, b: string | null): boolean {
  return isMeasured(a) && isMeasured(b) && UNITS[a!]!.kind === UNITS[b!]!.kind;
}

/** Converts between measured units of the same kind; null when that is not possible. */
export function convert(quantity: number, from: string | null, to: string | null): number | null {
  if (!sameKind(from, to)) return null;
  const a = UNITS[from!]!;
  const b = UNITS[to!]!;
  let base = quantity * a.factor;
  if (a.system !== b.system) {
    base = a.system === 'us' ? base * METRIC_PER_US[a.kind] : base / METRIC_PER_US[a.kind];
  }
  return base / b.factor;
}

const FRACTIONS: [number, string][] = [
  [1 / 8, '⅛'],
  [1 / 4, '¼'],
  [1 / 3, '⅓'],
  [3 / 8, '⅜'],
  [1 / 2, '½'],
  [5 / 8, '⅝'],
  [2 / 3, '⅔'],
  [3 / 4, '¾'],
  [7 / 8, '⅞'],
];

const VULGAR = '[⅛¼⅓⅜½⅝⅔¾⅞]';
// One whole form each: "1 1/2", "12/4", "1½" or "½", "1.5" or "1,5" or "1,000".
const AMOUNT_FORMS = new RegExp(
  `^(?:(\\d+)\\s+(\\d+)\\s*/\\s*(\\d+)|(\\d+)\\s*/\\s*(\\d+)|(\\d+)?\\s*(${VULGAR})|(\\d+(?:[.,]\\d+)?))$`,
);

/**
 * #121: an amount typed by hand: "1.5", "1,5", "1/2", "12/4", "1 1/2", "½",
 * "1½", "1 ½". A comma before exactly three digits groups thousands ("1,000").
 * null when the text is empty; undefined when it is not one amount ("abc",
 * "1/0", a half-typed "1/", "1.5 1/2").
 */
export function parseAmount(text: string): number | null | undefined {
  const t = text.trim();
  if (!t) return null;
  const m = AMOUNT_FORMS.exec(t);
  if (!m) return undefined;
  const fraction = (n: string, d: string) => (+d === 0 ? undefined : +n / +d);
  if (m[1] !== undefined) {
    const part = fraction(m[2]!, m[3]!);
    return part === undefined ? undefined : +m[1] + part;
  }
  if (m[4] !== undefined) return fraction(m[4], m[5]!);
  if (m[7] !== undefined) {
    return (m[6] ? +m[6] : 0) + FRACTIONS.find(([, f]) => f === m[7])![0];
  }
  const n = m[8]!;
  return Number(/,\d{3}$/.test(n) ? n.replace(',', '') : n.replace(',', '.'));
}

/**
 * #121: an amount as a person would type it back: "½" or "1 ½" when it is an
 * eighth or a third, else its decimal ("1.2" kg is never shown as "1 ¼").
 */
export function amountText(quantity: number): string {
  const nice = formatNumber(quantity);
  const back = parseAmount(nice);
  return back != null && Math.abs(back - quantity) < 0.002
    ? nice
    : String(Number(quantity.toFixed(3)));
}

/**
 * Mixed-number text for a quantity: "1 ½", never "1.5". Snaps to the nearest
 * eighth or third so 3 x 0.3333 reads "1".
 */
export function formatNumber(quantity: number): string {
  let whole = Math.floor(quantity);
  const frac = quantity - whole;
  // Candidates: 0, every eighth and third, and 1 (carry into the whole part).
  const options: [number, string][] = [[0, ''], ...FRACTIONS, [1, '']];
  let best = options[0]!;
  for (const option of options) {
    if (Math.abs(frac - option[0]) < Math.abs(frac - best[0])) best = option;
  }
  // ponytail: a fraction outside the 0.02 snap tolerance (1.06) still takes the
  // nearest eighth or third; a shopping list reads better that way than "1.06".
  if (best[0] === 1) {
    whole += 1;
    best = [0, ''];
  }
  if (whole === 0 && best[1] === '') return quantity > 0 ? '⅛' : '0';
  if (whole === 0) return best[1];
  return best[1] ? `${whole} ${best[1]}` : String(whole);
}

function formatDecimal(quantity: number, unit: string): string {
  const places =
    unit === 'ml' || unit === 'g' || unit === 'mg' ? 0 : unit === 'l' || unit === 'kg' ? 2 : 1;
  return String(Number(quantity.toFixed(places)));
}

/**
 * A liquid's amount on the list (#76): fluid ounces for a US viewer, millilitres
 * or litres for a metric one, never rolled up to cups or quarts. Store labels
 * give fl oz. A total under a fluid ounce reads in teaspoons or tablespoons. A total that is not a volume (a weight, a count) reads as it
 * always did.
 */
export function formatLiquid(total: number, unit: string | null, system: UnitSystem): string {
  if (!sameKind(unit, 'fl oz')) return formatQuantity(total, unit, system);
  if (system === 'metric') return formatQuantity(total, unit, 'metric');
  const flOz = convert(total, unit, 'fl oz')!;
  // Under a fluid ounce, spoons are exact where an eighth of an ounce is not (1 tsp
  // is a sixth, 5 ml a sixth too), so a total stored in spoons or ml reads in the
  // spoons it comes to. One stored in fl oz keeps its unit: ½ fl oz is exact.
  if (flOz < 1 - SNAP_TOLERANCE && unit !== 'fl oz') return formatQuantity(total, unit, 'us');
  return `${formatNumber(flOz)} fl oz`;
}

const PLURAL: Record<string, string> = {
  cup: 'cups',
  pint: 'pints',
  quart: 'quarts',
  gallon: 'gallons',
  clove: 'cloves',
  can: 'cans',
  bag: 'bags',
  box: 'boxes',
  bunch: 'bunches',
  carton: 'cartons',
  container: 'containers',
  ear: 'ears',
  head: 'heads',
  jar: 'jars',
  crown: 'crowns',
  block: 'blocks',
  pack: 'packs',
  package: 'packages',
  piece: 'pieces',
  sprig: 'sprigs',
  stick: 'sticks',
  dash: 'dashes',
  drop: 'drops',
  pinch: 'pinches',
};

function withUnit(text: string, quantity: number, unit: string | null): string {
  if (!unit) return text;
  const plural = quantity > 1 + SNAP_TOLERANCE ? (PLURAL[unit] ?? unit) : unit;
  return `${text} ${plural}`;
}

/**
 * A recipe line's amount as written, scaled: "1 ½ cups", "½ onion", "2–3".
 * Unlike formatQuantity it keeps the unit and never rounds a count up, since
 * a recipe says half an onion where a shopping list says one.
 */
export function formatAmount(
  quantity: number | null,
  quantityMax: number | null,
  unit: string | null,
  multiplier = 1,
): string {
  if (quantity == null) return unit ?? '';
  const text = (q: number) =>
    UNITS[unit ?? '']?.system === 'metric' ? formatDecimal(q, unit!) : formatNumber(q);
  const low = quantity * multiplier;
  const high = quantityMax == null ? null : quantityMax * multiplier;
  const number = high == null ? text(low) : `${text(low)}–${text(high)}`;
  return withUnit(number, high ?? low, unit);
}

/**
 * Display text for a total stored in `unit`, in the viewer's unit system.
 * Measured amounts roll up to the largest roll-up unit the total reaches a
 * whole one of, never below the unit as written (spec 4.7 step 4). Amounts
 * converted across systems, and all metric amounts, show decimals. Countable
 * amounts round up.
 */
export function formatQuantity(total: number, unit: string | null, system: UnitSystem): string {
  if (!isMeasured(unit)) {
    const count = Math.ceil(total - 1e-9);
    return withUnit(String(count), count, unit);
  }
  const def = UNITS[unit!]!;
  const converted = def.system !== system;
  // The floor: the unit as written, or the smallest unit of the target system.
  const floor = converted ? SMALLEST[def.kind][system] : unit!;
  const floorFactor = UNITS[floor]!.factor;
  const inFloor = convert(total, unit, floor)!;

  let target = floor;
  for (const [name, candidate] of Object.entries(UNITS)) {
    if (candidate.kind !== def.kind || candidate.system !== system || !candidate.rollup) continue;
    if (candidate.factor <= UNITS[target]!.factor) continue;
    if ((inFloor * floorFactor) / candidate.factor >= 1 - SNAP_TOLERANCE) target = name;
  }

  const quantity = convert(total, unit, target)!;
  const text =
    converted || system === 'metric' ? formatDecimal(quantity, target) : formatNumber(quantity);
  return withUnit(text, quantity, target);
}
