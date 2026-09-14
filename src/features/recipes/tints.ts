// Spec 12: the six recipe card tints, in palette order (recipes.tint is the
// index), with the darker shade used for the card's arrow circle.
export const TINTS = [
  { name: 'Lavender', card: 'bg-card-lavender', circle: 'bg-card-lavender-circle' },
  { name: 'Yellow', card: 'bg-card-yellow', circle: 'bg-card-yellow-circle' },
  { name: 'Sage', card: 'bg-card-sage', circle: 'bg-card-sage-circle' },
  { name: 'Blush', card: 'bg-card-blush', circle: 'bg-card-blush-circle' },
  { name: 'Lilac', card: 'bg-card-lilac', circle: 'bg-card-lilac-circle' },
  { name: 'Coral', card: 'bg-card-coral', circle: 'bg-card-coral-circle' },
] as const;

export function tint(index: number) {
  return TINTS[((index % TINTS.length) + TINTS.length) % TINTS.length]!;
}
