import { useCallback, useEffect, useState } from 'react';
import { ProjectListPage } from './pages/ProjectListPage';
import { ProjectWorkspacePage } from './pages/ProjectWorkspacePage';
import type { WorkspaceTab } from './types';

interface RouteState {
  projectId: number | null;
  tab: WorkspaceTab;
}

const VALID_TABS: WorkspaceTab[] = ['command', 'field', 'setup', 'props', 'report'];

function parseRouteFromLocation(): RouteState {
  const match = window.location.pathname.match(/^\/projects\/(\d+)/);
  if (!match) {
    return { projectId: null, tab: 'command' };
  }
  const projectId = Number(match[1]);
  const params = new URLSearchParams(window.location.search);
  const rawView = params.get('view') as WorkspaceTab | null;
  const tab = rawView && VALID_TABS.includes(rawView) ? rawView : 'command';
  return { projectId, tab };
}

export default function App() {
  const [route, setRoute] = useState<RouteState>(() => parseRouteFromLocation());

  useEffect(() => {
    const onPopState = () => setRoute(parseRouteFromLocation());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateToProject = useCallback((projectId: number, tab: WorkspaceTab) => {
    const nextUrl = `/projects/${projectId}?view=${tab}`;
    window.history.pushState({}, '', nextUrl);
    setRoute({ projectId, tab });
  }, []);

  const updateTab = useCallback(
    (tab: WorkspaceTab) => {
      if (!route.projectId) return;
      const nextUrl = `/projects/${route.projectId}?view=${tab}`;
      window.history.replaceState({}, '', nextUrl);
      setRoute({ projectId: route.projectId, tab });
    },
    [route.projectId]
  );

  const navigateHome = useCallback(() => {
    window.history.pushState({}, '', '/');
    setRoute({ projectId: null, tab: 'command' });
  }, []);

  if (route.projectId !== null) {
    return (
      <ProjectWorkspacePage
        projectId={route.projectId}
        initialTab={route.tab}
        onTabChange={updateTab}
        onBackHome={navigateHome}
      />
    );
  }

  return <ProjectListPage onOpenProject={navigateToProject} />;
}
