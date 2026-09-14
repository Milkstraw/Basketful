import { lazy, Suspense } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Route, Routes } from 'react-router';
import { Toaster } from '@/components/ui/sonner';

export const APP_NAME = 'Basketful';

const queryClient = new QueryClient();
const TokensPage = import.meta.env.DEV ? lazy(() => import('./app/TokensPage')) : () => null;

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Suspense>
          <Routes>
            {import.meta.env.DEV && <Route path="/_tokens" element={<TokensPage />} />}
            <Route path="*" element={<h1>{APP_NAME}</h1>} />
          </Routes>
        </Suspense>
        <Toaster />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
