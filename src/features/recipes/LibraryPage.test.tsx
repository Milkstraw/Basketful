import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { beforeEach, expect, test, vi } from 'vitest';
import type { LibraryRecipe } from './library';
import { LibraryPage } from './LibraryPage';

const state = vi.hoisted(() => ({
  recipes: [] as unknown[],
  searchIds: undefined as Set<string> | undefined,
  searchedFor: [] as string[],
}));

vi.mock('./libraryApi', () => ({
  useLibrary: () => ({ data: state.recipes, isPending: false, isError: false, isSuccess: true }),
  useSearchIds: (q: string) => {
    state.searchedFor.push(q);
    return { data: q.trim() ? state.searchIds : undefined, isFetching: false };
  },
  useSignedImageUrls: (paths: string[]) => ({
    data: new Map(paths.map((p) => [p, `https://signed/${p}`])),
  }),
}));
vi.mock('./api', () => ({
  useTagVocabulary: () => ({
    data: [
      { id: '1', family: 'cuisine', slug: 'mexican', label: 'Mexican', synonyms: [] },
      { id: '2', family: 'cuisine', slug: 'american', label: 'American', synonyms: [] },
      { id: '3', family: 'dish_type', slug: 'grill', label: 'Grill', synonyms: [] },
      { id: '4', family: 'diet', slug: 'dairy-free', label: 'Dairy-free', synonyms: [] },
    ],
  }),
}));

function recipe(over: Partial<LibraryRecipe>): LibraryRecipe {
  return {
    id: 'x',
    title: 'X',
    tint: 0,
    imagePath: null,
    versionId: 'v',
    versionServings: null,
    edited: false,
    tags: [],
    ingredientNames: [],
    totalMinutes: null,
    favorite: false,
    archived: false,
    global: false,
    cookedCount: 0,
    lastCookedAt: null,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    ...over,
  };
}

beforeEach(() => {
  state.searchIds = undefined;
  state.searchedFor = [];
  state.recipes = [
    recipe({
      id: 'tacos',
      title: 'Grilled Chicken Tacos',
      tint: 0,
      imagePath: 'h/tacos.jpg',
      edited: true,
      tags: [
        { family: 'cuisine', slug: 'mexican', label: 'Mexican' },
        { family: 'dish_type', slug: 'grill', label: 'Grill' },
        { family: 'diet', slug: 'dairy-free', label: 'Dairy-free' },
      ],
      ingredientNames: ['chicken thigh'],
      totalMinutes: 35,
      createdAt: '2026-03-01',
    }),
    recipe({
      id: 'chili',
      title: 'Weeknight Chili',
      tint: 1,
      tags: [{ family: 'cuisine', slug: 'american', label: 'American' }],
      ingredientNames: ['ground beef'],
      totalMinutes: 50,
      createdAt: '2026-05-01',
    }),
    recipe({ id: 'old', title: 'Old Stew', archived: true, createdAt: '2026-06-01' }),
    recipe({
      id: 'lentil',
      title: 'Red Lentil Soup',
      global: true,
      tags: [{ family: 'cuisine', slug: 'middle-eastern', label: 'Middle Eastern' }],
      createdAt: '2026-07-01',
    }),
  ];
});

function Location() {
  const location = useLocation();
  return <output aria-label="location">{location.search}</output>;
}

function renderPage(url = '/recipes') {
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route
          path="/recipes"
          element={
            <>
              <LibraryPage />
              <Location />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

const cardTitles = () =>
  within(screen.getByRole('list'))
    .getAllByRole('heading')
    .map((h) => h.textContent);
const search = () => screen.getByLabelText('location').textContent;

test('cards: newest first, meta line, edited badge, thumbnail, link; archived hidden', () => {
  renderPage();
  expect(screen.getByText('Recipes · 2')).toBeTruthy();
  expect(cardTitles()).toEqual(['Weeknight Chili', 'Grilled Chicken Tacos']);

  const tacos = screen.getByRole('link', { name: /Grilled Chicken Tacos/ });
  expect(tacos.getAttribute('href')).toBe('/recipes/tacos');
  expect(within(tacos).getByText('Mexican · Grill · 35 min')).toBeTruthy();
  expect(within(tacos).getByText('edited')).toBeTruthy();
  expect(tacos.querySelector('img')?.getAttribute('src')).toBe('https://signed/h/tacos.jpg');
  expect(screen.getByRole('link', { name: /Weeknight Chili/ }).querySelector('img')).toBeNull();
});

test('a quick tag chip filters and lands in the URL; its chip removes it', () => {
  renderPage();
  fireEvent.click(screen.getByRole('button', { name: 'Mexican' }));
  expect(search()).toBe('?cuisine=mexican');
  expect(cardTitles()).toEqual(['Grilled Chicken Tacos']);

  fireEvent.click(screen.getByRole('button', { name: 'Remove Mexican' }));
  expect(search()).toBe('');
  expect(cardTitles()).toHaveLength(2);
});

test('state comes from the URL', () => {
  renderPage('/recipes?cuisine=mexican,american&sort=title');
  expect(cardTitles()).toEqual(['Grilled Chicken Tacos', 'Weeknight Chili']);
  expect(screen.getByRole('button', { name: 'Sort: Title A-Z' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Filters, 2 active' })).toBeTruthy();
});

test('search sends the text to the server and shows only its matches', () => {
  state.searchIds = new Set(['chili']);
  renderPage();
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  fireEvent.change(screen.getByLabelText('Search recipes'), { target: { value: 'beef' } });
  expect(search()).toBe('?q=beef');
  expect(state.searchedFor).toContain('beef');
  expect(cardTitles()).toEqual(['Weeknight Chili']);
});

test('filter sheet: diet, ingredient without, and the archived view', async () => {
  renderPage();
  fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
  const sheet = await screen.findByRole('dialog', { name: 'Filters' });

  fireEvent.click(within(sheet).getByRole('button', { name: 'Dairy-free' }));
  expect(search()).toBe('?diet=dairy-free');
  expect(within(sheet).getByRole('button', { name: 'Show 1 recipe' })).toBeTruthy();
  fireEvent.click(within(sheet).getByRole('button', { name: 'Dairy-free' }));

  fireEvent.change(within(sheet).getByLabelText('Ingredient'), { target: { value: 'Chicken' } });
  fireEvent.click(within(sheet).getByRole('button', { name: 'Without' }));
  expect(search()).toBe('?without=chicken');
  expect(within(sheet).getByRole('button', { name: 'Show 1 recipe' })).toBeTruthy();

  fireEvent.click(within(sheet).getByLabelText('Archived'));
  expect(search()).toBe('?without=chicken&archived=1');
  fireEvent.click(within(sheet).getByRole('button', { name: 'Show 1 recipe' }));
  expect(cardTitles()).toEqual(['Old Stew']);
  expect(screen.getByText('Archived · 1')).toBeTruthy();
});

test('sort menu', async () => {
  renderPage();
  fireEvent.pointerDown(screen.getByRole('button', { name: 'Sort: Recently added' }), {
    button: 0,
    ctrlKey: false,
  });
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Total time' }));
  expect(search()).toBe('?sort=-time');
  expect(cardTitles()).toEqual(['Weeknight Chili', 'Grilled Chicken Tacos']);
});

test('no matches offers Clear filters; an empty library offers import', () => {
  renderPage('/recipes?cuisine=mexican&diet=dairy-free&without=chicken');
  expect(screen.getByText('No recipes match.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(search()).toBe('');
  expect(cardTitles()).toHaveLength(2);
});

// #120: four ways to add a recipe, each its own page, in the same order everywhere.
const WAYS_IN = [
  ['From a link', '/recipes/import'],
  ['Paste text', '/recipes/import/paste'],
  ['Upload a PDF', '/recipes/import/pdf'],
  ['By hand', '/recipes/new'],
];

test('an empty library says so, and offers the four ways in', () => {
  state.recipes = [];
  renderPage();
  expect(
    screen.getByText('No recipes yet. Add one from a link, pasted text or a PDF, or by hand.'),
  ).toBeTruthy();
  const links = screen
    .getAllByRole('link')
    .filter((a) => WAYS_IN.some(([name]) => a.textContent === name));
  expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual(WAYS_IN);
});

test('Add recipe lists the four ways in, each to its own page, each a 48 px row', async () => {
  renderPage();
  fireEvent.pointerDown(screen.getByRole('button', { name: 'Add recipe' }), {
    button: 0,
    ctrlKey: false,
  });
  const items = await screen.findAllByRole('menuitem');
  expect(items.map((i) => [i.textContent?.trim(), i.getAttribute('href')])).toEqual(WAYS_IN);
  for (const item of items) {
    expect(item.className).toContain('min-h-12');
    expect(item.querySelector('svg')).toBeTruthy();
  }
});

test('Basketful recipes: hidden from the library, shown under the Basketful chip', () => {
  renderPage();
  expect(cardTitles()).not.toContain('Red Lentil Soup');
  expect(screen.queryByRole('button', { name: 'Middle Eastern' })).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Basketful' }));
  expect(search()).toBe('?basketful=1');
  expect(screen.getByText('Basketful · 1')).toBeTruthy();
  expect(cardTitles()).toEqual(['Red Lentil Soup']);

  fireEvent.click(screen.getByRole('button', { name: 'Remove Basketful' }));
  expect(cardTitles()).toEqual(['Weeknight Chili', 'Grilled Chicken Tacos']);
});

test('a library with only Basketful recipes is empty, and offers them', () => {
  state.recipes = (state.recipes as LibraryRecipe[]).filter((r) => r.global);
  renderPage();
  fireEvent.click(screen.getByRole('button', { name: 'Browse Basketful recipes' }));
  expect(cardTitles()).toEqual(['Red Lentil Soup']);
});

// #97: the filter sheet is mostly toggles and tags, so its Ingredient field
// does not take focus (and raise the keyboard) when it opens.
test('the filter sheet opens focused on itself, not the Ingredient field', async () => {
  renderPage();
  fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
  const sheet = await screen.findByRole('dialog', { name: 'Filters' });
  expect(document.activeElement).toBe(sheet);
  expect(document.activeElement).not.toBe(within(sheet).getByLabelText('Ingredient'));
});
