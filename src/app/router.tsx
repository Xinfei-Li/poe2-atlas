import { createBrowserRouter } from 'react-router';
import { RouteError, RouteLoading, RouteNotFound } from './route-feedback';

const loadAtlasDirectory = async () => ({
  Component: (await import('../pages/AtlasDirectory')).default,
});

export const router = createBrowserRouter([
  {
    ErrorBoundary: RouteError,
    HydrateFallback: RouteLoading,
    children: [
      { path: '/', lazy: loadAtlasDirectory },
      { path: '/atlas', lazy: loadAtlasDirectory },
      { path: '*', Component: RouteNotFound },
    ],
  },
]);
