import { lazy, Suspense } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { Toaster } from '@/components/ui/sonner';
import { AuthGate } from '@/features/auth/AuthGate';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { NewRecipePage } from '@/features/recipes/NewRecipePage';
import { AppShell } from './app/AppShell';
import { ErrorBoundary } from './app/ErrorBoundary';
import { PlanPage, RecipesPage, SettingsPage, ShopPage } from './app/pages';

const queryClient = new QueryClient();
const TokensPage = import.meta.env.DEV ? lazy(() => import('./app/TokensPage')) : () => null;

export function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
            <Suspense>
              <Routes>
                {import.meta.env.DEV && <Route path="/_tokens" element={<TokensPage />} />}
                <Route element={<AuthGate />}>
                  <Route element={<AppShell />}>
                    <Route path="/recipes" element={<RecipesPage />} />
                    <Route path="/recipes/new" element={<NewRecipePage />} />
                    <Route path="/plan" element={<PlanPage />} />
                    <Route path="/shop" element={<ShopPage />} />
                    <Route path="/settings" element={<SettingsPage />} />
                  </Route>
                </Route>
                <Route path="*" element={<Navigate to="/recipes" replace />} />
              </Routes>
            </Suspense>
            <Toaster />
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
