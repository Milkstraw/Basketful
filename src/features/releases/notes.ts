// REL-01: what changed in each release, newest first, in words a household
// using the app would recognise. Only what a user would notice: no refactors,
// no task ids. See CLAUDE.md "Release notes": every PR with such a change adds
// its own versioned entry here and bumps package.json in the same commit;
// notes.test.ts holds the two together.
//
// A `{ version: 'next', date: '' }` entry at the top is still accepted, and
// the app never shows it, but changes no longer wait there.
import type { Release } from '@/lib/releases';

export const RELEASE_NOTES: Release[] = [
  {
    version: '1.8.0',
    date: '2026-12-02',
    new: [
      'Every error now shows a short code under it. Tap it to copy, and send it over so the problem can be found.',
      'Settings now shows your household’s plan, free or premium, and what a free household has used.',
      'A free household keeps up to 20 recipes, imports 5 a month, and has 2 stores and 2 members. Recipes added from Basketful’s own collection do not count.',
      'Cook mode is part of premium.',
      'Opening the app now shows a loading screen instead of a blank page.',
      'Checking an item off now shows it happen: the tick draws, the name is struck through, and the item is carried to the bottom of its aisle.',
      'Changes from the other phone are easy to spot: an item they check off flashes green, and one they add is highlighted with their initial.',
      'Tap an aisle’s name to minimize it: it then shows how many items are left and counts anything added to it since.',
      'An aisle minimizes itself once everything in it is checked off, and Minimize all folds the whole list at once.',
    ],
    fixed: [
      'Moving between screens is smoother: a new screen no longer skips at the start or appears twice, and tapping away mid-way no longer makes it jump.',
      'Long item names on the shopping list no longer push the amount and the options button past the edge of their aisle.',
      'A staple with a buying hint, like milk, no longer squeezes the hint into one word per line on top of its amount.',
      'Imported ingredients written like “1/2 cup/113 grams butter” now get their amount and unit, instead of keeping “cup/113 grams” in the name.',
    ],
  },
  {
    version: '1.7.1',
    date: '2026-10-19',
    new: [],
    fixed: [
      'A recipe now opens, and goes on the plan, at the servings it makes instead of a default from Settings.',
      'A recipe opened from the plan shows the servings planned, and changing them there updates the plan and the shopping list.',
    ],
  },
  {
    version: '1.7.0',
    date: '2026-10-16',
    new: [
      'You now get a notification when someone finishes the shopping list, and when someone makes this week’s list.',
      'Finish shopping now lives at the bottom of the shopping list, and no longer counts the week’s meals as cooked.',
      'The plan has a new Everything’s cooked button: meals you did not get to move to next week, and you choose whether their ingredients go back on the list.',
    ],
    fixed: [],
  },
  {
    version: '1.6.0',
    date: '2026-10-16',
    new: [
      'Items you add to the shopping list now go straight to their aisle when the app knows them, so milk lands in Dairy & Eggs instead of Other.',
      'An item the app does not know yet shows a Pick aisle button; pick once and it goes there by itself next time.',
      'Adding something that is already on the list no longer adds it twice: the item already there comes back unticked.',
      'Items you add start with a capital letter.',
    ],
    fixed: [],
  },
  {
    version: '1.5.1',
    date: '2026-10-15',
    new: [],
    fixed: [
      'List notifications now arrive 5 to 10 minutes after the last item is added, instead of 10 to 15.',
    ],
  },
  {
    version: '1.5.0',
    date: '2026-10-11',
    new: [
      'Add recipe now offers Paste text and Upload a PDF as their own pages, next to From a link and By hand.',
    ],
    fixed: [],
  },
  {
    version: '1.4.2',
    date: '2026-10-11',
    new: [],
    fixed: [
      'The amount box under each ingredient now takes fractions and decimals like 1/2 or 1.5, and shows them as ½ or 1 ½.',
    ],
  },
  {
    version: '1.4.1',
    date: '2026-10-11',
    new: [],
    fixed: [
      'In recipes you import or type in, ingredients written like "carrots sliced into halfmoons" or "salt or to taste" now keep the prep as a note, so the name is just "carrots" or "salt" and adds up on the shopping list.',
    ],
  },
  {
    version: '1.4.0',
    date: '2026-10-11',
    new: [
      'You can now give yourself a name, under Your name at the top of Settings; the app asks for it once if you have not picked one.',
      'The Home Screen app can notify you when someone adds items to a store’s list; turn it on from the card in your library or in Settings.',
    ],
    fixed: [],
  },
  {
    version: '1.3.0',
    date: '2026-10-06',
    new: [
      'A recipe saved as a PDF can now be imported, and the PDF never leaves your phone.',
      'When a PDF cannot be read, the message shows an error code: tap it to copy it and send it over.',
    ],
    fixed: [],
  },
  {
    version: '1.2.0',
    date: '2026-10-05',
    new: [
      'When a recipe site will not let the app read a link, you can paste the recipe text from the page instead.',
    ],
    fixed: [],
  },
  {
    version: '1.1.0',
    date: '2026-10-05',
    new: [
      'Each step of a recipe, and Cook mode, now lists the ingredients that step uses, with amounts; anything no step uses shows as Also needed.',
      'Step ingredient lists know common other names, like scallions for green onions and coriander for cilantro.',
      'The recipe form warns about ingredients no step mentions and names that look broken, and Settings lists Recipes to check.',
    ],
    fixed: [
      'Water, milk, broth and other liquids written as "8 oz" now add up with the cups on the shopping list, shown in fluid ounces; a Liquid checkbox in the ingredient settings says which ingredients count.',
      'The shopping list now counts "medium carrots" and "carrots" as one item, and shows a small bunch of cilantro as a bunch.',
      'Adding an item to the shopping list now works on a week with nothing planned yet.',
      'Imported amounts written as a sum, like ¼ cup + 2 tbsp, now come in as one amount.',
      'Tapping Plan or Shop while already on it no longer slides the screen away and back.',
      'Tapping another tab just after opening the shopping list no longer sends you back to the list.',
      'Back on a recipe after leaving Cook mode goes back to where you opened the recipe, not into Cook mode again.',
      'The screen no longer zooms in when you tap into a text field, or when you double-tap.',
      'Opening an item on the shopping list, the library filters, or an ingredient in Settings no longer brings up the keyboard until you tap a field.',
      'When a recipe link cannot be imported, the Add by hand button now looks like a button on a computer screen.',
    ],
  },
  {
    version: '1.0.0',
    date: '2026-09-25',
    new: [
      'Adding a recipe to a day opens its own screen: search, filter, and tap a recipe to add it, with Undo.',
      'Imported recipes keep the notes from the recipe card.',
      'The save button sits at the top of the recipe form, so an import that needs no changes saves in one tap.',
      'Settings shows which version you are on and what changed in each update.',
      'When a new version is ready, a banner offers to reload.',
    ],
    fixed: [
      'Plan and Shop open on this week instead of jumping ahead to next week.',
      'Changing the day your week starts no longer leaves an empty plan. Your recipes move with it.',
      'A recipe that will not save says why and points to the field.',
      'A weak signal no longer signs you out, and signing back in returns you to where you were.',
      'The shopping list notices when it stops syncing with the other phone and catches up on its own.',
    ],
  },
];
