import { expect, test } from './fixtures';

// Spec 5 smoke: sign up with email → waiting for approval → name (#70) → owner approves →
// create a household → library → sign out → sign back in with the password.
// Local stack only: approval goes through the REST API with the Supabase
// CLI's service-role demo key, public and the same on every machine (like
// .env.localdb). Email confirmation is off in supabase/config.toml.
const LOCAL_API = 'http://127.0.0.1:54321';
const LOCAL_SERVICE_ROLE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

test('sign up, get approved, create a household, sign back in', async ({ page }, testInfo) => {
  const email = `signup-${Date.now()}-${testInfo.workerIndex}@example.com`;
  const password = 'correct horse battery';

  await page.goto('/recipes');
  // The local test button only renders when the app talks to the local stack.
  // Without it this would create a real account on the hosted project.
  const localStack = page.getByRole('button', { name: 'Sign in as local test user' });
  await localStack.waitFor({ timeout: 5000 }).catch(() => {});
  test.skip(!(await localStack.isVisible()), 'needs `npm run dev:local` on the local stack');

  await page.getByRole('button', { name: 'New here? Create an account' }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Confirm password').fill('something else');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('alert')).toHaveText('The passwords do not match.');

  await page.getByLabel('Confirm password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Waiting for approval' })).toBeVisible();

  // #70: the name is asked for here, before approval, and echoed once saved.
  await page.getByLabel('Your name').fill('  Pat  ');
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(page.getByText(`Signed in as Pat (${email})`, { exact: false })).toBeVisible();
  await expect(page.getByLabel('Your name')).toBeHidden();

  const approve = await fetch(
    `${LOCAL_API}/rest/v1/account_approvals?email=eq.${encodeURIComponent(email)}`,
    {
      method: 'PATCH',
      headers: {
        apikey: LOCAL_SERVICE_ROLE_KEY,
        authorization: `Bearer ${LOCAL_SERVICE_ROLE_KEY}`,
        'content-type': 'application/json',
        prefer: 'return=representation',
      },
      body: JSON.stringify({ approved_at: new Date().toISOString() }),
    },
  );
  expect(await approve.json()).toHaveLength(1);

  await page.reload();
  await page.getByLabel('Household name').fill('Test kitchen');
  await page.getByRole('button', { name: 'Create household' }).click();
  await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();

  await page.goto('/settings');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('wrong password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();

  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeHidden();
  await expect(page.getByRole('heading', { name: /household|approval/i })).toBeHidden();
});
