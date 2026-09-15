// Pure helper for the per-store aisle order editor (spec 4.8, 7 Settings
// "per-store aisle order"). Swaps one aisle with its neighbor; out-of-range
// moves (top row "up", bottom row "down") are no-ops rather than errors, so
// the UI can just disable nothing and still stay correct.
export function swapAisle(order: string[], index: number, direction: 'up' | 'down'): string[] {
  const target = direction === 'up' ? index - 1 : index + 1;
  if (target < 0 || target >= order.length) return order;
  const next = [...order];
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
}
