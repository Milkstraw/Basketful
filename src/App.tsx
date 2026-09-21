import { lazy, Suspense } from 'react';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Outlet, Route } from 'react-router';
import { Toaster } from '@/components/ui/sonner';
import { AuthGate } from '@/features/auth/AuthGate';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { AdminPage } from '@/features/admin/AdminPage';
import { HomePage } from '@/features/home/HomePage';
import { NewRecipePage } from '@/features/recipes/NewRecipePage';
import { CookModePage } from '@/features/recipes/CookModePage';
import { EditRecipePage } from '@/features/recipes/EditRecipePage';
import { ImportRecipePage } from '@/features/recipes/ImportRecipePage';
import { LibraryPage } from '@/features/recipes/LibraryPage';
import { AddRecipePage } from '@/features/recipes/AddRecipePage';
import { RecipeDetailPage } from '@/features/recipes/RecipeDetailPage';
import { AppShell } from './app/AppShell';
import { DatabaseGate } from './app/DatabaseGate';
import { noteError } from './app/dbStatus';
import { PageTransitions } from './app/PageTransition';
import { ErrorBoundary } from './app/ErrorBoundary';
import { ItemSourcesPage } from '@/features/plans/ItemSourcesPage';
import { PlanPage, PlanRedirect } from '@/features/plans/PlanPage';
import { ShopRedirect, ShoppingPage } from '@/features/plans/ShoppingPage';
import { SettingsPage } from './app/pages';
import { reportError } from './lib/report';

// Every failed query and mutation in the app reports from here, so a feature
// never has to remember to log. TanStack still hands the error to the caller
// for whatever the UI shows (spec 12: inline banner with retry). noteError is
// the same seam used to spot a paused Supabase project, which no single
// feature could recognise on its own.
const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => {
      noteError(error);
      reportError(error, { scope: 'query', queryKey: query.queryKey });
    },
  }),
  mutationCache: new MutationCache({
    onError: (error, _variables, _context, mutation) => {
      noteError(error);
      reportError(error, { scope: 'mutation', mutationKey: mutation.options.mutationKey });
    },
  }),
});
const TokensPage = import.meta.env.DEV ? lazy(() => import('./app/TokensPage')) : () => null;

export function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
            <Suspense>
              <PageTransitions>
                {import.meta.env.DEV && <Route path="/_tokens" element={<TokensPage />} />}
                {/* Public, outside AuthGate and DatabaseGate (spec 15). */}
                <Route path="/" element={<HomePage />} />
                {/* DatabaseGate is a layout route rather than a wrapper around
                    the whole tree, so a route can sit outside it. Spec 15's
                    public home page is the reason: it needs no database, and a
                    paused project must not answer a stranger who clicked the
                    link with "Database paused". Every route below is gated. */}
                <Route
                  element={
                    <DatabaseGate>
                      <Outlet />
                    </DatabaseGate>
                  }
                >
                  <Route element={<AuthGate />}>
                    <Route element={<AppShell />}>
                      <Route path="/recipes" element={<LibraryPage />} />
                      <Route path="/recipes/new" element={<NewRecipePage />} />
                      <Route path="/recipes/import" element={<ImportRecipePage />} />
                      <Route path="/recipes/:id" element={<RecipeDetailPage />} />
                      <Route path="/recipes/:id/edit" element={<EditRecipePage />} />
                      <Route path="/plan" element={<PlanRedirect />} />
                      <Route path="/plan/:weekStart" element={<PlanPage />} />
                      <Route path="/plan/:weekStart/shop" element={<ShoppingPage />} />
                      <Route
                        path="/plan/:weekStart/shop/item/:itemId"
                        element={<ItemSourcesPage />}
                      />
                      <Route path="/shop" element={<ShopRedirect />} />
                      <Route path="/settings" element={<SettingsPage />} />
                      {/* Pushed page with a back button, not a fifth tab (spec 12,
                          14). The page gates itself on platform_admins and
                          redirects anyone else, and every action it offers is an
                          RPC that refuses a non-admin anyway. */}
                      <Route path="/admin" element={<AdminPage />} />
                    </Route>
                    {/* Full screen, no nav pill (spec screen 9; add-to-a-day is spec 4.5a). */}
                    <Route path="/plan/:weekStart/add/:day" element={<AddRecipePage />} />
                    <Route path="/recipes/:id/cook" element={<CookModePage />} />
                  </Route>
                </Route>
                <Route path="*" element={<Navigate to="/recipes" replace />} />
              </PageTransitions>
            </Suspense>
            <Toaster />
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
