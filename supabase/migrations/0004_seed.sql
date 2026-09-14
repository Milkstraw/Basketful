-- P0-09: everything that needs no user id. Members arrive in 0005 after the
-- owners have signed in once (spec 5).

insert into public.households (id, name, default_servings)
values ('11111111-1111-1111-1111-111111111111', 'Home', 4);

-- 4.8: Winco is the default store; both stores use the default aisle order.
insert into public.stores (household_id, name, position, is_default) values
  ('11111111-1111-1111-1111-111111111111', 'Winco', 0, true),
  ('11111111-1111-1111-1111-111111111111', 'Costco', 1, false);

-- 4.2 global tag vocabulary. Synonyms are matched as whole words against the
-- title and import keywords; a synonym may appear under more than one tag.
insert into public.tags (family, slug, label, synonyms) values
  ('cuisine', 'american', 'American', '{"classic","diner","meatloaf","mac and cheese","pot roast"}'),
  ('cuisine', 'southern', 'Southern', '{"southern","fried chicken","biscuit","grits","collard","cornbread","chicken and dumplings"}'),
  ('cuisine', 'cajun', 'Cajun', '{"cajun","creole","gumbo","jambalaya","étouffée","etouffee","andouille","dirty rice"}'),
  ('cuisine', 'bbq', 'BBQ', '{"bbq","barbecue","barbeque","pulled pork","brisket","ribs","smoked"}'),
  ('cuisine', 'mexican', 'Mexican', '{"mexican","tex-mex","taco","enchilada","carnitas","burrito","quesadilla","fajita","salsa","tamale","pozole","birria","elote"}'),
  ('cuisine', 'italian', 'Italian', '{"italian","parmesan","parmigiana","marinara","bolognese","risotto","lasagna","carbonara","alfredo","piccata","pesto"}'),
  ('cuisine', 'mediterranean', 'Mediterranean', '{"mediterranean","greek","gyro","tzatziki","falafel","hummus","shawarma","souvlaki"}'),
  ('cuisine', 'chinese', 'Chinese', '{"chinese","kung pao","lo mein","chow mein","general tso","szechuan","sichuan","orange chicken","fried rice","dumpling","wonton","mapo"}'),
  ('cuisine', 'japanese', 'Japanese', '{"japanese","teriyaki","ramen","udon","katsu","miso","sushi","yakitori","donburi","gyoza"}'),
  ('cuisine', 'thai', 'Thai', '{"thai","pad thai","green curry","red curry","yellow curry","massaman","panang","tom yum","tom kha","larb","satay"}'),
  ('cuisine', 'korean', 'Korean', '{"korean","bulgogi","bibimbap","gochujang","kimchi","japchae","tteokbokki"}'),
  ('cuisine', 'vietnamese', 'Vietnamese', '{"vietnamese","pho","banh mi","bun","vermicelli bowl","nuoc cham"}'),
  ('cuisine', 'indian', 'Indian', '{"indian","curry","tikka","masala","korma","vindaloo","biryani","dal","naan","paneer","tandoori","saag"}'),
  ('cuisine', 'middle-eastern', 'Middle Eastern', '{"middle eastern","lebanese","turkish","persian","kofta","kebab","tabbouleh","za''atar","harissa","shakshuka"}'),
  ('cuisine', 'other-cuisine', 'Other', '{}'),

  ('dish_type', 'burger', 'Burger', '{"burger","slider","patty melt"}'),
  ('dish_type', 'tacos', 'Tacos', '{"taco","tacos","tostada"}'),
  ('dish_type', 'pizza', 'Pizza', '{"pizza","flatbread","calzone","stromboli"}'),
  ('dish_type', 'grill', 'Grill', '{"grill","grilled","kebab","skewer","bbq"}'),
  ('dish_type', 'soup', 'Soup', '{"soup","chowder","bisque","stew","chili","broth","ramen","pho","gumbo"}'),
  ('dish_type', 'salad', 'Salad', '{"salad","slaw"}'),
  ('dish_type', 'pasta', 'Pasta', '{"pasta","spaghetti","penne","fettuccine","linguine","rigatoni","lasagna","ravioli","gnocchi","mac and cheese","noodle"}'),
  ('dish_type', 'sandwich', 'Sandwich', '{"sandwich","sub","hoagie","wrap","panini","melt","banh mi","sloppy joe"}'),
  ('dish_type', 'bowl', 'Bowl', '{"bowl","poke","grain bowl","burrito bowl","bibimbap"}'),
  ('dish_type', 'sheet-pan', 'Sheet pan', '{"sheet pan","sheet-pan","one pan","one-pan","tray bake"}'),
  ('dish_type', 'casserole', 'Casserole', '{"casserole","bake","hotdish","gratin","enchilada casserole"}'),
  ('dish_type', 'stir-fry', 'Stir-fry', '{"stir fry","stir-fry","stirfry","lo mein","fried rice"}'),
  ('dish_type', 'slow-cooker', 'Slow cooker', '{"slow cooker","crockpot","crock pot","slow-cooked"}'),
  ('dish_type', 'instant-pot', 'Instant Pot', '{"instant pot","pressure cooker","instapot"}'),
  ('dish_type', 'breakfast', 'Breakfast', '{"breakfast","brunch","pancake","waffle","omelet","omelette","frittata","french toast","oatmeal","granola","hash"}'),
  ('dish_type', 'dessert', 'Dessert', '{"dessert","cake","cookie","brownie","pie","tart","cheesecake","pudding","ice cream","cobbler","crumble"}'),
  ('dish_type', 'side', 'Side', '{"side","side dish","roasted vegetables","mashed potatoes","rice pilaf","cornbread","biscuits"}'),
  ('dish_type', 'snack', 'Snack', '{"snack","dip","appetizer","bites","popcorn","trail mix"}'),

  ('protein', 'beef', 'Beef', '{}'),
  ('protein', 'chicken', 'Chicken', '{}'),
  ('protein', 'pork', 'Pork', '{}'),
  ('protein', 'seafood', 'Seafood', '{}'),
  ('protein', 'turkey', 'Turkey', '{}'),
  ('protein', 'lamb', 'Lamb', '{}'),
  ('protein', 'vegetarian', 'Vegetarian', '{}'),

  ('diet', 'dairy-free', 'Dairy-free', '{"dairy free","dairy-free"}'),
  ('diet', 'gluten-free', 'Gluten-free', '{"gluten free","gluten-free"}'),
  ('diet', 'vegan', 'Vegan', '{"vegan"}'),
  ('diet', 'vegetarian-diet', 'Vegetarian', '{"vegetarian"}'),
  ('diet', 'nut-free', 'Nut-free', '{"nut free","nut-free"}'),
  ('diet', 'low-carb', 'Low-carb', '{"low carb","low-carb","keto"}');

-- 4.7 default catalog: staples that stay on the list flagged "check pantry",
-- common aliases, and purchase units. ponytail: a starter set; it grows as
-- the owners correct items from the list (spec 4.7 step 5).
insert into public.ingredient_catalog (household_id, canonical_name, aliases, category, is_staple, purchase_unit, purchase_size) values
  -- staples
  ('11111111-1111-1111-1111-111111111111', 'salt', '{"kosher salt","sea salt","table salt"}', 'Spices', true, null, null),
  ('11111111-1111-1111-1111-111111111111', 'black pepper', '{"pepper","ground black pepper","freshly ground black pepper"}', 'Spices', true, null, null),
  ('11111111-1111-1111-1111-111111111111', 'olive oil', '{"extra virgin olive oil","extra-virgin olive oil","evoo"}', 'Pantry', true, null, null),
  ('11111111-1111-1111-1111-111111111111', 'vegetable oil', '{"canola oil","neutral oil","cooking oil"}', 'Pantry', true, null, null),
  ('11111111-1111-1111-1111-111111111111', 'all-purpose flour', '{"flour","ap flour","plain flour"}', 'Pantry', true, 'lb', 5),
  ('11111111-1111-1111-1111-111111111111', 'sugar', '{"granulated sugar","white sugar"}', 'Pantry', true, 'lb', 4),
  ('11111111-1111-1111-1111-111111111111', 'brown sugar', '{"light brown sugar","dark brown sugar"}', 'Pantry', true, null, null),
  ('11111111-1111-1111-1111-111111111111', 'baking soda', '{"bicarbonate of soda"}', 'Pantry', true, null, null),
  ('11111111-1111-1111-1111-111111111111', 'baking powder', '{}', 'Pantry', true, null, null),
  ('11111111-1111-1111-1111-111111111111', 'vanilla extract', '{"vanilla"}', 'Pantry', true, null, null),
  ('11111111-1111-1111-1111-111111111111', 'soy sauce', '{"shoyu","tamari"}', 'Pantry', true, null, null),
  ('11111111-1111-1111-1111-111111111111', 'garlic powder', '{}', 'Spices', true, null, null),
  ('11111111-1111-1111-1111-111111111111', 'onion powder', '{}', 'Spices', true, null, null),
  ('11111111-1111-1111-1111-111111111111', 'paprika', '{"smoked paprika","sweet paprika"}', 'Spices', true, null, null),
  ('11111111-1111-1111-1111-111111111111', 'cumin', '{"ground cumin"}', 'Spices', true, null, null),
  ('11111111-1111-1111-1111-111111111111', 'chili powder', '{}', 'Spices', true, null, null),
  ('11111111-1111-1111-1111-111111111111', 'oregano', '{"dried oregano"}', 'Spices', true, null, null),
  ('11111111-1111-1111-1111-111111111111', 'cinnamon', '{"ground cinnamon"}', 'Spices', true, null, null),
  ('11111111-1111-1111-1111-111111111111', 'red pepper flakes', '{"crushed red pepper","chili flakes"}', 'Spices', true, null, null),
  ('11111111-1111-1111-1111-111111111111', 'honey', '{}', 'Pantry', true, null, null),
  -- dairy and eggs with purchase units (4.7 examples)
  ('11111111-1111-1111-1111-111111111111', 'milk', '{"whole milk","2% milk","skim milk"}', 'Dairy & Eggs', false, 'gallon', 0.5),
  ('11111111-1111-1111-1111-111111111111', 'egg', '{"eggs","large egg","large eggs"}', 'Dairy & Eggs', false, 'dozen', 12),
  ('11111111-1111-1111-1111-111111111111', 'butter', '{"unsalted butter","salted butter"}', 'Dairy & Eggs', false, 'lb', 1),
  ('11111111-1111-1111-1111-111111111111', 'heavy cream', '{"heavy whipping cream","whipping cream"}', 'Dairy & Eggs', false, 'pint', 1),
  ('11111111-1111-1111-1111-111111111111', 'sour cream', '{}', 'Dairy & Eggs', false, null, null),
  ('11111111-1111-1111-1111-111111111111', 'parmesan', '{"parmesan cheese","parmigiano-reggiano","parmigiano reggiano","grated parmesan"}', 'Dairy & Eggs', false, null, null),
  ('11111111-1111-1111-1111-111111111111', 'cheddar', '{"cheddar cheese","sharp cheddar","shredded cheddar"}', 'Dairy & Eggs', false, null, null),
  ('11111111-1111-1111-1111-111111111111', 'mozzarella', '{"mozzarella cheese","shredded mozzarella"}', 'Dairy & Eggs', false, null, null),
  -- produce aliases
  ('11111111-1111-1111-1111-111111111111', 'green onion', '{"scallion","scallions","spring onion","spring onions"}', 'Produce', false, null, null),
  ('11111111-1111-1111-1111-111111111111', 'cilantro', '{"fresh cilantro","coriander leaves"}', 'Produce', false, null, null),
  ('11111111-1111-1111-1111-111111111111', 'bell pepper', '{"capsicum","red bell pepper","green bell pepper","yellow bell pepper"}', 'Produce', false, null, null),
  ('11111111-1111-1111-1111-111111111111', 'yellow onion', '{"onion","onions"}', 'Produce', false, null, null),
  ('11111111-1111-1111-1111-111111111111', 'garlic', '{"garlic clove","garlic cloves","clove garlic","cloves garlic"}', 'Produce', false, null, null),
  ('11111111-1111-1111-1111-111111111111', 'zucchini', '{"courgette"}', 'Produce', false, null, null),
  ('11111111-1111-1111-1111-111111111111', 'eggplant', '{"aubergine"}', 'Produce', false, null, null),
  ('11111111-1111-1111-1111-111111111111', 'lime', '{"limes","lime juice"}', 'Produce', false, null, null),
  ('11111111-1111-1111-1111-111111111111', 'lemon', '{"lemons","lemon juice"}', 'Produce', false, null, null),
  -- meat and pantry aliases
  ('11111111-1111-1111-1111-111111111111', 'ground beef', '{"minced beef","hamburger","lean ground beef"}', 'Meat & Seafood', false, 'lb', 1),
  ('11111111-1111-1111-1111-111111111111', 'chicken breast', '{"boneless skinless chicken breast","chicken breasts","boneless chicken breast"}', 'Meat & Seafood', false, 'lb', 1),
  ('11111111-1111-1111-1111-111111111111', 'chicken thigh', '{"boneless skinless chicken thighs","chicken thighs"}', 'Meat & Seafood', false, 'lb', 1),
  ('11111111-1111-1111-1111-111111111111', 'chickpeas', '{"garbanzo beans","chick peas"}', 'Canned', false, 'can', 1),
  ('11111111-1111-1111-1111-111111111111', 'black beans', '{}', 'Canned', false, 'can', 1),
  ('11111111-1111-1111-1111-111111111111', 'diced tomatoes', '{"canned tomatoes","canned diced tomatoes"}', 'Canned', false, 'can', 1),
  ('11111111-1111-1111-1111-111111111111', 'chicken broth', '{"chicken stock","chicken bouillon"}', 'Canned', false, 'quart', 1),
  ('11111111-1111-1111-1111-111111111111', 'confectioners sugar', '{"powdered sugar","icing sugar"}', 'Pantry', false, null, null),
  ('11111111-1111-1111-1111-111111111111', 'rice', '{"white rice","long grain rice","jasmine rice"}', 'Pantry', false, null, null),
  ('11111111-1111-1111-1111-111111111111', 'tortillas', '{"flour tortillas","corn tortillas","tortilla"}', 'Bakery', false, null, null);
