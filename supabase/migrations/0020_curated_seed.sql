-- P3-09: the curated Basketful recipes. Written for Basketful; nothing here is
-- copied from another site. Global rows (household_id null), readable by
-- every signed-in user and writable by no one (0019).
--
-- Ids are derived from each recipe's slug (md5 as a uuid), so re-running this
-- inserts nothing twice. Tags resolve by slug among the global tags; an
-- unknown slug fails the migration rather than silently dropping the tag.
-- Changing a curated recipe later is a new migration that updates these rows.

do $seed$
declare
  v_recipe jsonb;
  v_slug text;
  v_recipe_id uuid;
  v_version_id uuid;
  v_missing text;
begin
  for v_recipe in select x from jsonb_array_elements($json$[
    {
      "slug": "sheet-pan-lemon-chicken-potatoes",
      "title": "Sheet-Pan Lemon Chicken and Potatoes",
      "servings": 4, "prep_minutes": 15, "cook_minutes": 40,
      "tags": ["mediterranean", "sheet-pan", "chicken", "gluten-free", "dairy-free"],
      "notes": "Bone-in thighs stay juicy if you forget them for five extra minutes. Boneless thighs work too; start them 15 minutes after the potatoes.",
      "ingredients": [
        {"raw_text": "2 lb bone-in chicken thighs", "quantity": 2, "unit": "lb", "name": "chicken thighs", "prep_note": "bone-in, skin-on"},
        {"raw_text": "1 1/2 lb small potatoes, halved", "quantity": 1.5, "unit": "lb", "name": "small potatoes", "prep_note": "halved"},
        {"raw_text": "1 red onion, cut into wedges", "quantity": 1, "name": "red onion", "prep_note": "cut into wedges"},
        {"raw_text": "3 tbsp olive oil", "quantity": 3, "unit": "tbsp", "name": "olive oil"},
        {"raw_text": "1 lemon", "quantity": 1, "name": "lemon"},
        {"raw_text": "4 cloves garlic, smashed", "quantity": 4, "unit": "clove", "name": "garlic", "prep_note": "smashed"},
        {"raw_text": "2 tsp dried oregano", "quantity": 2, "unit": "tsp", "name": "dried oregano"},
        {"raw_text": "salt", "name": "salt"},
        {"raw_text": "black pepper", "name": "black pepper"}
      ],
      "instructions": [
        {"text": "Heat the oven to 425°F."},
        {"text": "On a rimmed sheet pan, toss the potatoes and onion with 2 tablespoons of the oil, a big pinch of salt, and some pepper. Spread them out."},
        {"text": "Pat the chicken dry. Rub it with the last tablespoon of oil, the oregano, salt, and pepper, and nestle it skin side up among the vegetables with the garlic."},
        {"text": "Slice the lemon into thin rounds and tuck them under the chicken and around the pan."},
        {"text": "Roast 35 to 40 minutes, until the skin is browned and the potatoes are tender. Spoon the pan juices over everything before serving."}
      ]
    },
    {
      "slug": "black-bean-tacos-pickled-onions",
      "title": "Black Bean Tacos with Quick Pickled Onions",
      "servings": 4, "prep_minutes": 15, "cook_minutes": 10,
      "tags": ["mexican", "tacos", "vegetarian"],
      "notes": "The onions keep a week in the fridge and are good on almost anything.",
      "ingredients": [
        {"section": "Pickled onions", "raw_text": "1 red onion, thinly sliced", "quantity": 1, "name": "red onion", "prep_note": "thinly sliced"},
        {"section": "Pickled onions", "raw_text": "1/2 cup apple cider vinegar", "quantity": 0.5, "unit": "cup", "name": "apple cider vinegar"},
        {"section": "Pickled onions", "raw_text": "1 tsp sugar", "quantity": 1, "unit": "tsp", "name": "sugar"},
        {"section": "Tacos", "raw_text": "2 cans black beans, drained", "quantity": 2, "unit": "can", "name": "black beans", "prep_note": "drained"},
        {"section": "Tacos", "raw_text": "1 tsp ground cumin", "quantity": 1, "unit": "tsp", "name": "ground cumin"},
        {"section": "Tacos", "raw_text": "1 tsp chili powder", "quantity": 1, "unit": "tsp", "name": "chili powder"},
        {"section": "Tacos", "raw_text": "12 corn tortillas", "quantity": 12, "name": "corn tortillas"},
        {"section": "Tacos", "raw_text": "1 avocado, sliced", "quantity": 1, "name": "avocado", "prep_note": "sliced"},
        {"section": "Tacos", "raw_text": "1/2 cup crumbled cotija", "quantity": 0.5, "unit": "cup", "name": "cotija", "prep_note": "crumbled", "is_optional": true},
        {"section": "Tacos", "raw_text": "1 lime, cut into wedges", "quantity": 1, "name": "lime", "prep_note": "cut into wedges"}
      ],
      "instructions": [
        {"section": "Pickled onions", "text": "Put the onion in a jar. Warm the vinegar with the sugar and a pinch of salt until the sugar dissolves, pour it over, and let it sit while you make the rest."},
        {"section": "Tacos", "text": "Warm the beans in a skillet with the cumin, chili powder, a splash of water, and salt. Mash about a third of them with a fork so the filling holds together."},
        {"section": "Tacos", "text": "Char the tortillas one at a time in a dry pan or over a gas flame and keep them wrapped in a towel."},
        {"section": "Tacos", "text": "Fill the tortillas with beans, avocado, pickled onions, and cotija if you like. Serve with lime."}
      ]
    },
    {
      "slug": "weeknight-beef-chili",
      "title": "Weeknight Beef Chili",
      "servings": 6, "prep_minutes": 15, "cook_minutes": 45,
      "tags": ["american", "soup", "beef", "gluten-free", "dairy-free"],
      "notes": "Better the next day. Freezes well for up to three months.",
      "ingredients": [
        {"raw_text": "1 tbsp vegetable oil", "quantity": 1, "unit": "tbsp", "name": "vegetable oil"},
        {"raw_text": "1 1/2 lb ground beef", "quantity": 1.5, "unit": "lb", "name": "ground beef"},
        {"raw_text": "1 yellow onion, diced", "quantity": 1, "name": "yellow onion", "prep_note": "diced"},
        {"raw_text": "1 green bell pepper, diced", "quantity": 1, "name": "green bell pepper", "prep_note": "diced"},
        {"raw_text": "3 cloves garlic, minced", "quantity": 3, "unit": "clove", "name": "garlic", "prep_note": "minced"},
        {"raw_text": "3 tbsp chili powder", "quantity": 3, "unit": "tbsp", "name": "chili powder"},
        {"raw_text": "2 tsp ground cumin", "quantity": 2, "unit": "tsp", "name": "ground cumin"},
        {"raw_text": "1 can crushed tomatoes (28 oz)", "quantity": 1, "unit": "can", "name": "crushed tomatoes", "prep_note": "28 oz"},
        {"raw_text": "2 cans kidney beans, drained", "quantity": 2, "unit": "can", "name": "kidney beans", "prep_note": "drained"},
        {"raw_text": "1 cup beef broth", "quantity": 1, "unit": "cup", "name": "beef broth"},
        {"raw_text": "salt", "name": "salt"}
      ],
      "instructions": [
        {"text": "Heat the oil in a large pot over medium-high. Brown the beef, breaking it up, about 8 minutes. Spoon off most of the fat."},
        {"text": "Add the onion and pepper and cook until soft, about 5 minutes. Stir in the garlic, chili powder, and cumin for 1 minute."},
        {"text": "Add the tomatoes, beans, and broth. Bring to a boil, then lower the heat and simmer uncovered for 30 minutes, stirring now and then."},
        {"text": "Taste and add salt. Serve with whatever toppings you have."}
      ]
    },
    {
      "slug": "pork-green-bean-stir-fry",
      "title": "Ginger Pork and Green Bean Stir-Fry",
      "servings": 4, "prep_minutes": 15, "cook_minutes": 12,
      "tags": ["chinese", "stir-fry", "pork", "dairy-free"],
      "notes": "Have everything cut and the sauce mixed before the pan goes on; it moves fast.",
      "ingredients": [
        {"raw_text": "1 lb ground pork", "quantity": 1, "unit": "lb", "name": "ground pork"},
        {"raw_text": "12 oz green beans, trimmed and cut in half", "quantity": 12, "unit": "oz", "name": "green beans", "prep_note": "trimmed and cut in half"},
        {"raw_text": "1 tbsp vegetable oil", "quantity": 1, "unit": "tbsp", "name": "vegetable oil"},
        {"raw_text": "1 tbsp minced fresh ginger", "quantity": 1, "unit": "tbsp", "name": "fresh ginger", "prep_note": "minced"},
        {"raw_text": "3 cloves garlic, minced", "quantity": 3, "unit": "clove", "name": "garlic", "prep_note": "minced"},
        {"raw_text": "3 tbsp soy sauce", "quantity": 3, "unit": "tbsp", "name": "soy sauce"},
        {"raw_text": "1 tbsp rice vinegar", "quantity": 1, "unit": "tbsp", "name": "rice vinegar"},
        {"raw_text": "1 tsp sugar", "quantity": 1, "unit": "tsp", "name": "sugar"},
        {"raw_text": "1 tsp cornstarch", "quantity": 1, "unit": "tsp", "name": "cornstarch"},
        {"raw_text": "3 green onions, sliced", "quantity": 3, "name": "green onions", "prep_note": "sliced"},
        {"raw_text": "rice, cooked, for serving", "name": "rice", "prep_note": "cooked, for serving"}
      ],
      "instructions": [
        {"text": "Stir together the soy sauce, vinegar, sugar, cornstarch, and 3 tablespoons of water."},
        {"text": "Heat the oil in a large skillet or wok over high. Add the green beans and cook, tossing, until blistered in spots, 4 to 5 minutes. Move them to a plate."},
        {"text": "Add the pork to the pan and cook, breaking it up, until browned and a little crisp, about 5 minutes."},
        {"text": "Add the ginger and garlic for 30 seconds, then return the beans and pour in the sauce. Toss until glossy, about 1 minute."},
        {"text": "Top with green onions and serve over rice."}
      ]
    },
    {
      "slug": "red-lentil-soup",
      "title": "Red Lentil Soup with Lemon",
      "servings": 6, "prep_minutes": 10, "cook_minutes": 30,
      "tags": ["middle-eastern", "soup", "vegan", "vegetarian", "gluten-free", "dairy-free"],
      "notes": "The lentils fall apart as they cook, so there is nothing to blend. Thin leftovers with a little water.",
      "ingredients": [
        {"raw_text": "3 tbsp olive oil", "quantity": 3, "unit": "tbsp", "name": "olive oil"},
        {"raw_text": "1 yellow onion, diced", "quantity": 1, "name": "yellow onion", "prep_note": "diced"},
        {"raw_text": "2 carrots, diced", "quantity": 2, "name": "carrots", "prep_note": "diced"},
        {"raw_text": "2 cloves garlic, minced", "quantity": 2, "unit": "clove", "name": "garlic", "prep_note": "minced"},
        {"raw_text": "2 tsp ground cumin", "quantity": 2, "unit": "tsp", "name": "ground cumin"},
        {"raw_text": "1 tbsp tomato paste", "quantity": 1, "unit": "tbsp", "name": "tomato paste"},
        {"raw_text": "1 1/2 cups red lentils, rinsed", "quantity": 1.5, "unit": "cup", "name": "red lentils", "prep_note": "rinsed"},
        {"raw_text": "6 cups vegetable broth", "quantity": 6, "unit": "cup", "name": "vegetable broth"},
        {"raw_text": "1 lemon, juiced", "quantity": 1, "name": "lemon", "prep_note": "juiced"},
        {"raw_text": "salt", "name": "salt"}
      ],
      "instructions": [
        {"text": "Warm the oil in a pot over medium. Cook the onion and carrots with a pinch of salt until soft, about 8 minutes."},
        {"text": "Stir in the garlic, cumin, and tomato paste and cook 1 minute, until the paste darkens."},
        {"text": "Add the lentils and broth. Bring to a boil, then simmer partly covered for 20 minutes, until the lentils have broken down."},
        {"text": "Whisk hard for a few seconds to smooth it out. Stir in the lemon juice, taste, and add salt."}
      ]
    },
    {
      "slug": "sausage-greens-pasta",
      "title": "Pasta with Sausage and Greens",
      "servings": 4, "prep_minutes": 10, "cook_minutes": 20,
      "tags": ["italian", "pasta", "pork"],
      "notes": "Kale, chard, or spinach all work. Spinach needs only a minute.",
      "ingredients": [
        {"raw_text": "1 lb short pasta", "quantity": 1, "unit": "lb", "name": "short pasta"},
        {"raw_text": "1 lb Italian sausage, casings removed", "quantity": 1, "unit": "lb", "name": "Italian sausage", "prep_note": "casings removed"},
        {"raw_text": "1 bunch kale, stems removed and chopped", "quantity": 1, "unit": "bunch", "name": "kale", "prep_note": "stems removed and chopped"},
        {"raw_text": "3 cloves garlic, sliced", "quantity": 3, "unit": "clove", "name": "garlic", "prep_note": "sliced"},
        {"raw_text": "1/4 tsp red pepper flakes", "quantity": 0.25, "unit": "tsp", "name": "red pepper flakes", "is_optional": true},
        {"raw_text": "1/2 cup grated parmesan", "quantity": 0.5, "unit": "cup", "name": "parmesan", "prep_note": "grated"},
        {"raw_text": "1 tbsp olive oil", "quantity": 1, "unit": "tbsp", "name": "olive oil"},
        {"raw_text": "salt", "name": "salt"}
      ],
      "instructions": [
        {"text": "Bring a large pot of well-salted water to a boil and cook the pasta until just shy of done. Save a cup of the water before draining."},
        {"text": "Meanwhile, heat the oil in a wide skillet over medium-high and brown the sausage in small pieces, about 7 minutes."},
        {"text": "Add the garlic and pepper flakes for 30 seconds, then pile in the kale with a splash of water and cook until wilted, 3 to 4 minutes."},
        {"text": "Add the pasta, the parmesan, and enough pasta water to make a light sauce that clings. Toss for a minute over the heat and serve."}
      ]
    },
    {
      "slug": "teriyaki-salmon-rice-bowls",
      "title": "Teriyaki Salmon Rice Bowls",
      "servings": 4, "prep_minutes": 15, "cook_minutes": 15,
      "tags": ["japanese", "bowl", "seafood", "dairy-free"],
      "notes": "Use tamari instead of soy sauce to make it gluten-free.",
      "ingredients": [
        {"raw_text": "4 salmon fillets (about 6 oz each)", "quantity": 4, "name": "salmon fillets", "prep_note": "about 6 oz each"},
        {"raw_text": "1/4 cup soy sauce", "quantity": 0.25, "unit": "cup", "name": "soy sauce"},
        {"raw_text": "2 tbsp honey", "quantity": 2, "unit": "tbsp", "name": "honey"},
        {"raw_text": "1 tbsp rice vinegar", "quantity": 1, "unit": "tbsp", "name": "rice vinegar"},
        {"raw_text": "1 tsp grated fresh ginger", "quantity": 1, "unit": "tsp", "name": "fresh ginger", "prep_note": "grated"},
        {"raw_text": "2 cups short-grain rice", "quantity": 2, "unit": "cup", "name": "short-grain rice"},
        {"raw_text": "1 cucumber, thinly sliced", "quantity": 1, "name": "cucumber", "prep_note": "thinly sliced"},
        {"raw_text": "2 carrots, shredded", "quantity": 2, "name": "carrots", "prep_note": "shredded"},
        {"raw_text": "1 cup shelled edamame", "quantity": 1, "unit": "cup", "name": "shelled edamame"},
        {"raw_text": "1 tbsp sesame seeds", "quantity": 1, "unit": "tbsp", "name": "sesame seeds", "is_optional": true}
      ],
      "instructions": [
        {"text": "Cook the rice according to the package."},
        {"text": "Simmer the soy sauce, honey, vinegar, and ginger in a small pan until slightly thickened, about 3 minutes."},
        {"text": "Heat the broiler. Set the salmon on a foil-lined pan, brush with some of the sauce, and broil 7 to 9 minutes, brushing once more halfway, until it flakes."},
        {"text": "Warm the edamame in boiling water for 2 minutes and drain."},
        {"text": "Fill bowls with rice, salmon, cucumber, carrots, and edamame. Drizzle with the rest of the sauce and sprinkle with sesame seeds."}
      ]
    },
    {
      "slug": "chickpea-coconut-curry",
      "title": "Chickpea and Spinach Coconut Curry",
      "servings": 4, "prep_minutes": 10, "cook_minutes": 25,
      "tags": ["indian", "vegan", "vegetarian", "gluten-free", "dairy-free"],
      "notes": "Curry powders vary a lot in heat. Start with less if yours is hot.",
      "ingredients": [
        {"raw_text": "2 tbsp vegetable oil", "quantity": 2, "unit": "tbsp", "name": "vegetable oil"},
        {"raw_text": "1 yellow onion, diced", "quantity": 1, "name": "yellow onion", "prep_note": "diced"},
        {"raw_text": "3 cloves garlic, minced", "quantity": 3, "unit": "clove", "name": "garlic", "prep_note": "minced"},
        {"raw_text": "1 tbsp minced fresh ginger", "quantity": 1, "unit": "tbsp", "name": "fresh ginger", "prep_note": "minced"},
        {"raw_text": "2 tbsp curry powder", "quantity": 2, "unit": "tbsp", "name": "curry powder"},
        {"raw_text": "1 can diced tomatoes (14 oz)", "quantity": 1, "unit": "can", "name": "diced tomatoes", "prep_note": "14 oz"},
        {"raw_text": "1 can coconut milk (14 oz)", "quantity": 1, "unit": "can", "name": "coconut milk", "prep_note": "14 oz"},
        {"raw_text": "2 cans chickpeas, drained", "quantity": 2, "unit": "can", "name": "chickpeas", "prep_note": "drained"},
        {"raw_text": "5 oz baby spinach", "quantity": 5, "unit": "oz", "name": "baby spinach"},
        {"raw_text": "salt", "name": "salt"},
        {"raw_text": "rice, cooked, for serving", "name": "rice", "prep_note": "cooked, for serving"}
      ],
      "instructions": [
        {"text": "Heat the oil in a deep skillet over medium. Cook the onion with a pinch of salt until golden, about 8 minutes."},
        {"text": "Add the garlic, ginger, and curry powder and stir for 1 minute."},
        {"text": "Pour in the tomatoes and coconut milk, add the chickpeas, and simmer 12 to 15 minutes, until thickened."},
        {"text": "Stir in the spinach a handful at a time until it wilts. Taste for salt and serve over rice."}
      ]
    },
    {
      "slug": "herby-turkey-burgers",
      "title": "Herby Turkey Burgers",
      "servings": 4, "prep_minutes": 15, "cook_minutes": 12,
      "tags": ["american", "burger", "turkey"],
      "notes": "Turkey is lean, so the grated onion keeps the patties from drying out. Cook them through to 165°F.",
      "ingredients": [
        {"raw_text": "1 1/4 lb ground turkey", "quantity": 1.25, "unit": "lb", "name": "ground turkey"},
        {"raw_text": "1/2 small onion, grated", "quantity": 0.5, "name": "onion", "prep_note": "small, grated"},
        {"raw_text": "1/4 cup chopped parsley", "quantity": 0.25, "unit": "cup", "name": "parsley", "prep_note": "chopped"},
        {"raw_text": "1 tbsp Worcestershire sauce", "quantity": 1, "unit": "tbsp", "name": "Worcestershire sauce"},
        {"raw_text": "1 tsp garlic powder", "quantity": 1, "unit": "tsp", "name": "garlic powder"},
        {"raw_text": "1 tbsp vegetable oil", "quantity": 1, "unit": "tbsp", "name": "vegetable oil"},
        {"raw_text": "4 hamburger buns", "quantity": 4, "name": "hamburger buns"},
        {"raw_text": "4 slices cheddar", "quantity": 4, "unit": "slice", "name": "cheddar", "is_optional": true},
        {"raw_text": "4 lettuce leaves", "quantity": 4, "name": "lettuce leaves"},
        {"raw_text": "1 tomato, sliced", "quantity": 1, "name": "tomato", "prep_note": "sliced"},
        {"raw_text": "salt", "name": "salt"},
        {"raw_text": "black pepper", "name": "black pepper"}
      ],
      "instructions": [
        {"text": "Gently mix the turkey, onion, parsley, Worcestershire, garlic powder, 3/4 teaspoon salt, and some pepper. Do not overwork it."},
        {"text": "Shape into 4 patties a little wider than the buns and press a shallow dent into the middle of each."},
        {"text": "Heat the oil in a skillet over medium-high. Cook the patties 5 to 6 minutes per side, adding cheese for the last minute if using."},
        {"text": "Toast the buns in the pan and build the burgers with lettuce and tomato."}
      ]
    },
    {
      "slug": "eggs-in-spiced-tomato-sauce",
      "title": "Eggs Baked in Spiced Tomato Sauce",
      "servings": 4, "prep_minutes": 10, "cook_minutes": 25,
      "tags": ["middle-eastern", "breakfast", "vegetarian", "gluten-free"],
      "notes": "Good for dinner as much as breakfast. Serve with crusty bread for dipping.",
      "ingredients": [
        {"raw_text": "2 tbsp olive oil", "quantity": 2, "unit": "tbsp", "name": "olive oil"},
        {"raw_text": "1 yellow onion, sliced", "quantity": 1, "name": "yellow onion", "prep_note": "sliced"},
        {"raw_text": "1 red bell pepper, sliced", "quantity": 1, "name": "red bell pepper", "prep_note": "sliced"},
        {"raw_text": "2 cloves garlic, minced", "quantity": 2, "unit": "clove", "name": "garlic", "prep_note": "minced"},
        {"raw_text": "1 tsp smoked paprika", "quantity": 1, "unit": "tsp", "name": "smoked paprika"},
        {"raw_text": "1 tsp ground cumin", "quantity": 1, "unit": "tsp", "name": "ground cumin"},
        {"raw_text": "1 can crushed tomatoes (28 oz)", "quantity": 1, "unit": "can", "name": "crushed tomatoes", "prep_note": "28 oz"},
        {"raw_text": "6 eggs", "quantity": 6, "name": "eggs"},
        {"raw_text": "1/3 cup crumbled feta", "quantity": 0.33, "unit": "cup", "name": "feta", "prep_note": "crumbled", "is_optional": true},
        {"raw_text": "2 tbsp chopped cilantro", "quantity": 2, "unit": "tbsp", "name": "cilantro", "prep_note": "chopped"},
        {"raw_text": "salt", "name": "salt"}
      ],
      "instructions": [
        {"text": "Warm the oil in a large skillet with a lid over medium. Cook the onion and pepper with a pinch of salt until very soft, about 10 minutes."},
        {"text": "Stir in the garlic, paprika, and cumin for 1 minute, then add the tomatoes and simmer 5 minutes, until slightly thick. Taste for salt."},
        {"text": "Make 6 wells in the sauce with a spoon and crack an egg into each. Season the eggs with a little salt."},
        {"text": "Cover and cook on low for 6 to 8 minutes, until the whites are set and the yolks are still soft."},
        {"text": "Scatter the feta and cilantro over the top and serve from the pan."}
      ]
    }
  ]$json$::jsonb) as x
  loop
    v_slug := v_recipe ->> 'slug';
    v_recipe_id := md5('basketful-recipe:' || v_slug)::uuid;
    v_version_id := md5('basketful-version:' || v_slug)::uuid;

    select string_agg(s, ', ') into v_missing
    from jsonb_array_elements_text(v_recipe -> 'tags') s
    where not exists (select 1 from public.tags t where t.household_id is null and t.slug = s);
    if v_missing is not null then
      raise exception 'curated recipe %: unknown tag slug(s) %', v_slug, v_missing;
    end if;

    insert into public.recipes (id, household_id)
    values (v_recipe_id, null)
    on conflict (id) do nothing;

    insert into public.recipe_versions (
      id, recipe_id, kind, scope, title, servings, prep_minutes, cook_minutes, instructions, notes
    )
    values (
      v_version_id, v_recipe_id, 'original', 'household', v_recipe ->> 'title',
      (v_recipe ->> 'servings')::numeric, (v_recipe ->> 'prep_minutes')::integer,
      (v_recipe ->> 'cook_minutes')::integer, v_recipe -> 'instructions', v_recipe ->> 'notes'
    )
    on conflict (id) do nothing;

    insert into public.recipe_ingredients (
      id, version_id, position, section, raw_text, quantity, unit, name, prep_note, is_optional
    )
    select md5('basketful-ingredient:' || v_slug || ':' || (x.ord - 1))::uuid, v_version_id,
      x.ord - 1, x.section, x.raw_text, x.quantity, x.unit, x.name, x.prep_note,
      coalesce(x.is_optional, false)
    from rows from (
      jsonb_to_recordset(v_recipe -> 'ingredients') as (
        section text, raw_text text, quantity numeric, unit text, name text, prep_note text,
        is_optional boolean
      )
    ) with ordinality as x (section, raw_text, quantity, unit, name, prep_note, is_optional, ord)
    on conflict (id) do nothing;

    insert into public.recipe_tags (recipe_id, tag_id, source)
    select v_recipe_id, t.id, 'user'
    from public.tags t
    where t.household_id is null
      and t.slug in (select jsonb_array_elements_text(v_recipe -> 'tags'))
    on conflict (recipe_id, tag_id) do nothing;
  end loop;
end;
$seed$;
