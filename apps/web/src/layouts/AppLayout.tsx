/**
 * The frame around every page: a sidebar with the navigation and a live-connection dot,
 * and the current page on the right. On small screens the sidebar becomes a top bar.
 */
import {
  Activity,
  FlaskConical,
  FolderGit2,
  GraduationCap,
  LayoutDashboard,
  MessageSquare,
  Search,
  TrendingUp,
} from 'lucide-react';
import { NavLink, Outlet } from 'react-router';
import { cn } from '@/lib/utils';
import { useLiveEvents } from '../live/live-events-context';

/** Sidebar links, in order. */
const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/repos', label: 'Repos & Sync', icon: FolderGit2 },
  { to: '/search', label: 'Search', icon: Search },
  { to: '/ask', label: 'Ask', icon: MessageSquare },
  { to: '/interview', label: 'Interview', icon: GraduationCap },
  { to: '/progress', label: 'Progress', icon: TrendingUp },
  { to: '/evals', label: 'Evals', icon: FlaskConical },
  { to: '/activity', label: 'Activity', icon: Activity },
];

/** Sidebar plus the current page (`<Outlet />` is where the page appears). */
export function AppLayout() {
  const { connected } = useLiveEvents();
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="border-b md:w-56 md:shrink-0 md:border-r md:border-b-0">
        <div className="flex items-center gap-3 px-4 py-4">
          <img src="/favicon.svg" alt="" className="size-8" />
          <div>
            <p className="font-semibold">PrepPilot</p>
            <p className="text-muted-foreground text-xs">Interview prep co-pilot</p>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-2 pb-3 md:flex-col md:pb-0" aria-label="Main">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2 rounded-md px-3 py-2 text-sm whitespace-nowrap',
                  isActive ? 'bg-muted font-medium' : 'text-muted-foreground hover:bg-muted/60',
                )
              }
            >
              <Icon aria-hidden className="size-4" />
              {label}
            </NavLink>
          ))}
        </nav>
        <p className="text-muted-foreground hidden items-center gap-2 px-5 py-4 text-xs md:flex">
          <span
            aria-hidden
            className={cn(
              'size-2 rounded-full',
              connected ? 'bg-emerald-500' : 'bg-muted-foreground/40',
            )}
          />
          {connected ? 'Live updates on' : 'Live updates off'}
        </p>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 md:px-8">
        <div className="mx-auto max-w-5xl">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
