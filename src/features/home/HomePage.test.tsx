import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from '@/App';
import { noteError, resetDbStatus } from '@/app/dbStatus';
import { HomePage } from './HomePage';

const auth = vi.hoisted(() => ({ session: null as unknown }));
vi.mock('@/features/auth/AuthProvider', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/auth/AuthProvider')>()),
  useSession: () => auth.session,
}));

beforeEach(() => {
  auth.session = null;
  resetDbStatus();
});
afterEach(() => {
  cleanup();
  resetDbStatus();
});

function renderHome() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/recipes" element={<p>the library</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

test('signed out: the four blocks of spec 15 in order, and "request access"', () => {
  renderHome();
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
  expect(headings).toEqual(['What it does', 'What it is not', 'Request access']);
  // 1. what it is, before the second block.
  expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Shop one list');
  // 2. four things it does, one per feature heading.
  expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
    'Import a recipe from a link',
    'Plan the week',
    'One list, grouped by aisle',
    'Shop from your phone',
  ]);
  // 3. what it is not.
  expect(screen.getByText('No nutrition tracking.')).toBeTruthy();
  expect(screen.getByText(/One meal a day/)).toBeTruthy();
  // 4. access, with the approval wait named before anyone is asked to sign up.
  expect(screen.getByText(/waits\s+for approval/)).toBeTruthy();
});

test('the call to action is "request access" and leads to the sign-up path', () => {
  renderHome();
  const links = screen.getAllByRole('link', { name: 'Request access' });
  expect(links).toHaveLength(2);
  for (const link of links) expect(link.getAttribute('href')).toBe('/recipes?mode=sign-up');
  expect(screen.queryByText(/sign up free/i)).toBeNull();
});

test('signed in: a redirect to /recipes and none of the page', () => {
  auth.session = { user: { id: 'u1' } };
  renderHome();
  expect(screen.getByText('the library')).toBeTruthy();
  expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
  expect(screen.queryByText('Request access')).toBeNull();
});

test('session still loading: the page renders rather than blocking', () => {
  auth.session = undefined;
  renderHome();
  expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();
});

test('every screenshot has alt text, lazy loading and dimensions', () => {
  renderHome();
  const shots = screen
    .getAllByRole('img')
    .filter((img) => img.getAttribute('src')?.startsWith('/screenshots/'));
  expect(shots.map((img) => img.getAttribute('src'))).toEqual([
    '/screenshots/library.jpg',
    '/screenshots/import.jpg',
    '/screenshots/plan.jpg',
    '/screenshots/list.jpg',
    '/screenshots/shopping.jpg',
  ]);
  for (const img of shots) {
    expect(img.getAttribute('alt')?.length).toBeGreaterThan(10);
    expect(img.getAttribute('width')).toBe('780');
    expect(img.getAttribute('height')).toBe('1688');
  }
  expect(shots.every((img) => img.getAttribute('loading') === 'lazy')).toBe(true);
});

test('accessibility basics: one h1, a main landmark, every image named, every link named', () => {
  renderHome();
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  expect(within(document.body).getAllByRole('main')).toHaveLength(1);
  for (const img of screen.getAllByRole('img')) expect(img.getAttribute('alt')).toBeTruthy();
  for (const link of screen.getAllByRole('link')) expect(link.textContent?.trim()).toBeTruthy();
});

// The page needs no database, so a paused project must not answer a stranger.
test('a paused project still shows `/`, while an app route shows the paused screen', async () => {
  noteError({ message: 'Project is paused' });

  window.history.pushState({}, '', '/');
  const home = render(<App />);
  expect(await screen.findByRole('heading', { level: 1 })).toBeTruthy();
  expect(screen.queryByText('Database paused')).toBeNull();
  home.unmount();

  window.history.pushState({}, '', '/recipes');
  render(<App />);
  expect((await screen.findByRole('alert')).textContent).toContain('Database paused');
});

// "Request access" lands on the existing form, already on its sign-up mode.
test('the request-access link opens the sign-up form', async () => {
  window.history.pushState({}, '', '/recipes?mode=sign-up');
  render(<App />);
  expect(await screen.findByRole('button', { name: 'Create account' })).toBeTruthy();
  expect(screen.getByLabelText('Confirm password')).toBeTruthy();
});
