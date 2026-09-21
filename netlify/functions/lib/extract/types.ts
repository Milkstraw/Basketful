// The shape every extraction tier returns (spec 4.4). Plain data only.

export interface Step {
  section?: string;
  text: string;
}

export interface ExtractedRecipe {
  /** high: structured data (JSON-LD, microdata); low: heuristic; none: nothing found. */
  confidence: 'high' | 'low' | 'none';
  source: 'jsonld' | 'microdata' | 'heuristic' | 'none';
  title: string | null;
  description: string | null;
  /** Raw lines as the site wrote them, headers included; lib/ingredients/parse.ts reads them. */
  ingredients: string[];
  instructions: Step[];
  servings: number | null;
  yieldText: string | null;
  prepMinutes: number | null;
  cookMinutes: number | null;
  totalMinutes: number | null;
  /** Absolute URL, resolved against the page URL. */
  image: string | null;
  keywords: string[];
  recipeCuisine: string[];
  recipeCategory: string[];
  suitableForDiet: string[];
  /** The recipe card's notes block as text (WP Recipe Maker only), else null. */
  notes: string | null;
  /** The structured data as received, stored in recipes.import_snapshot. */
  snapshot: unknown;
}
