# Recipe page fixtures

Saved HTML from real recipe pages, fetched once on 2026-09-14 with a plain
browser User-Agent request, so extractor tests never hit the network (spec
section 8, phase 1). Test data only; the pages belong to their publishers.

| File | Source | Notes |
|---|---|---|
| `allrecipes.html` | https://www.allrecipes.com/recipe/16354/easy-meatloaf/ | JSON-LD |
| `seriouseats.html` | https://www.seriouseats.com/the-food-lab-best-chocolate-chip-cookie-recipe | JSON-LD |
| `minimalistbaker-wprm.html` | https://minimalistbaker.com/1-pot-everyday-lentil-soup/ | WordPress Recipe Maker. Stands in for budgetbytes.com, whose page Windows Defender quarantined on download as `Trojan:HTML/Phish.RPD!MTB` |
| `foodnetwork-403.html` | https://www.foodnetwork.com/recipes/food-network-kitchen/creamy-skillet-chicken-3696427 | The site's bot protection answered 403 "Access Denied" to every request; kept as the blocked-site case |
| `bonappetit.html` | https://www.bonappetit.com/recipe/bas-best-chocolate-chip-cookies | JSON-LD |
| `simplyrecipes.html` | https://www.simplyrecipes.com/recipes/homemade_pizza/ | JSON-LD |
| `smittenkitchen.html` | https://smittenkitchen.com/2007/09/tortilla-de-patatas/ | No JSON-LD; Jetpack microdata, read by the microdata tier |
| `kingarthurbaking.html` | https://www.kingarthurbaking.com/recipes/classic-sandwich-bread-recipe | JSON-LD |
| `pinchofyum-tasty.html` | https://pinchofyum.com/the-best-soft-chocolate-chip-cookies | Tasty Recipes plugin |
| `nytcooking.html` | https://cooking.nytimes.com/recipes/1015819-chocolate-chip-cookies | Fetched without an account |
| `recipetineats-wprm.html` | https://www.recipetineats.com/ground-beef-tacos-recipe/ | WordPress Recipe Maker. Fetched 2026-09-19. The ingredient lines carry the prep in a trailing parenthetical (`1 onion (, finely chopped)`), dual metric/imperial amounts (`500 g / 1 lb beef`), and `EACH` for a shared amount |
| `mealime.html` | https://www.mealime.com/recipes/thai-chicken-zucchini-noodle-salad-spicy-peanut-sauce/2825 | JSON-LD. Fetched 2026-10-03 in Chrome. **Trimmed:** the page was 166 KB; this keeps its Recipe JSON-LD block (query strings dropped from the URLs), a title and a heading, and drops the scripts, styles and images the extractor does not read. Mealime gives ingredient lines with no amounts for pantry items (`natural peanut butter`, `salt`, `soy sauce`) and the amounts only in the app, which is why #74 and #90 want it. Its steps are the ones #74's Thai-salad criteria quote |
