import '@fontsource-variable/inter';
import './styles/index.css';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom';
import { ErrorBoundary, RouteError } from './app/ErrorBoundary';
import { AppShell } from './components/layout/AppShell';
import { AuthPage } from './features/auth/AuthPage';
import { isFinal } from './lib/api';
import { registerServiceWorker } from './lib/offline';
import { MatchLayout } from './routes/MatchLayout';
import { NotFound } from './routes/NotFound';
import { AskView, ChatView, LeaderboardView, LiveView, PredictView } from './routes/views';
import { AuthProvider } from './stores/auth';

const DesignSystem = lazy(() => import('./routes/DesignSystem'));

const queryClient = new QueryClient({
  // 'always': without a connection a request fails at once with a clear message, instead of waiting silently.
  defaultOptions: {
    queries: { retry: (failures, err) => failures < 2 && !isFinal(err), refetchOnWindowFocus: false, networkMode: 'always', refetchOnReconnect: true },
    mutations: { networkMode: 'always' },
  },
});

const router = createBrowserRouter([
  {
    element: <AppShell />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <Navigate to="/match/demo" replace /> },
      {
        path: 'match/:matchId',
        element: <MatchLayout />,
        children: [
          { index: true, element: <LiveView /> },
          { path: 'predict', element: <PredictView /> },
          { path: 'leaderboard', element: <LeaderboardView /> },
          { path: 'chat', element: <ChatView /> },
          { path: 'ask', element: <AskView /> },
          { path: '*', element: <NotFound /> },
        ],
      },
      { path: 'login', element: <AuthPage mode="login" /> },
      { path: 'signup', element: <AuthPage mode="signup" /> },
      {
        path: 'design-system',
        element: (
          <Suspense fallback={null}>
            <DesignSystem />
          </Suspense>
        ),
      },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

registerServiceWorker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  </StrictMode>,
);
