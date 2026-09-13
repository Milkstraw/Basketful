import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Route, Routes } from 'react-router';

export const APP_NAME = 'Basketful';

const queryClient = new QueryClient();

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="*" element={<h1>{APP_NAME}</h1>} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
