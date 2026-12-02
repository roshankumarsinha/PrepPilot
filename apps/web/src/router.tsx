/**
 * The pages of the web app and their URLs:
 *   /         Dashboard
 *   /repos    Repos & Sync
 *   /search   Search  (/search?q=bloom+filter&mode=hybrid)
 *   /ask      Ask (the in-app agent, or how to use Claude Code)
 *   /activity Activity (Claude's tool calls, live)
 *   /interview     Interview (mock interviews, live; /interview/7 opens interview 7)
 *   /progress      Progress (scores per topic, heatmap, what is due for review)
 *   /evals         Evals (search quality per mode; /evals/4 opens run 4's questions)
 * Every page is shown inside AppLayout (sidebar + content).
 */
import { createBrowserRouter } from 'react-router';
import { AppLayout } from './layouts/AppLayout';
import { ActivityPage } from './pages/ActivityPage';
import { AskPage } from './pages/AskPage';
import { DashboardPage } from './pages/DashboardPage';
import { EvalsPage } from './pages/EvalsPage';
import { InterviewPage } from './pages/InterviewPage';
import { ProgressPage } from './pages/ProgressPage';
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
      { path: 'ask', element: <AskPage /> },
      { path: 'activity', element: <ActivityPage /> },
      { path: 'interview', element: <InterviewPage /> },
      { path: 'interview/:id', element: <InterviewPage /> },
      { path: 'progress', element: <ProgressPage /> },
      { path: 'evals', element: <EvalsPage /> },
      { path: 'evals/:id', element: <EvalsPage /> },
    ],
  },
];

/** The browser router used by the real app (tests use an in-memory one). */
export const router = createBrowserRouter(routes);
