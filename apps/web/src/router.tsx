/**
 * The pages of the web app and their URLs:
 *   /         Dashboard
 *   /repos    Repos & Sync
 *   /search   Search  (/search?q=bloom+filter&mode=hybrid)
 * Every page is shown inside AppLayout (sidebar + content).
 */
import { createBrowserRouter } from 'react-router';
import { AppLayout } from './layouts/AppLayout';
import { DashboardPage } from './pages/DashboardPage';
import { ReposPage } from './pages/ReposPage';
import { SearchPage } from './pages/SearchPage';

/** The URL -> page table, shared by the real app and the tests. */
export const routes = [
  {
    element: <AppLayout />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'repos', element: <ReposPage /> },
      { path: 'search', element: <SearchPage /> },
    ],
  },
];

/** The browser router used by the real app (tests use an in-memory one). */
export const router = createBrowserRouter(routes);
