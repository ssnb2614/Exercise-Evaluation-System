import { useCallback, useEffect, useState } from 'react';
import { FirebaseSetupPage } from './components/FirebaseSetupPage';
import { getSavedFirebaseConfig } from './firebaseConfig';
import { ProjectListPage } from './pages/ProjectListPage';
import { ProjectWorkspacePage } from './pages/ProjectWorkspacePage';
import type { WorkspaceTab } from './types';

interface RouteState {
  projectId: number | null;
  tab: WorkspaceTab;
}

const VALID_TABS: WorkspaceTab[] = ['command', 'field', 'setup', 'props', 'report'];

function parseRouteFromLocation(): RouteState {
  // Support hash routes (#/projects/123?view=field) for GitHub Pages and pathname routes (/projects/123)
  const hash = window.location.hash;
  if (hash && hash.startsWith('#/projects/')) {
    const [hashPath, hashQuery = ''] = hash.slice(1).split('?');
    const match = hashPath.match(/^\/projects\/(\d+)/);
    if (match) {
      const params = new URLSearchParams(hashQuery);
      const rawView = params.get('view') as WorkspaceTab | null;
      return {
        projectId: Number(match[1]),
        tab: rawView && VALID_TABS.includes(rawView) ? rawView : 'command',
      };
    }
  }

  const pathMatch = window.location.pathname.match(/\/projects\/(\d+)/);
  if (pathMatch) {
    const params = new URLSearchParams(window.location.search);
    const rawView = params.get('view') as WorkspaceTab | null;
    return {
      projectId: Number(pathMatch[1]),
      tab: rawView && VALID_TABS.includes(rawView) ? rawView : 'command',
    };
  }

  return { projectId: null, tab: 'command' };
}

function isHostedOnGithubPages(): boolean {
  return window.location.hostname.endsWith('github.io');
}

export default function App() {
  const [route, setRoute] = useState<RouteState>(() => parseRouteFromLocation());
  const [hasFirebase, setHasFirebase] = useState<boolean>(() => getSavedFirebaseConfig() !== null);

  useEffect(() => {
    const onRouteChange = () => setRoute(parseRouteFromLocation());
    window.addEventListener('popstate', onRouteChange);
    window.addEventListener('hashchange', onRouteChange);
    return () => {
      window.removeEventListener('popstate', onRouteChange);
      window.removeEventListener('hashchange', onRouteChange);
    };
  }, []);

  const navigateToProject = useCallback((projectId: number, tab: WorkspaceTab) => {
    window.location.hash = `#/projects/${projectId}?view=${tab}`;
    setRoute({ projectId, tab });
  }, []);

  const updateTab = useCallback(
    (tab: WorkspaceTab) => {
      if (!route.projectId) return;
      window.location.hash = `#/projects/${route.projectId}?view=${tab}`;
      setRoute({ projectId: route.projectId, tab });
    },
    [route.projectId]
  );

  const navigateHome = useCallback(() => {
    window.location.hash = '#/';
    setRoute({ projectId: null, tab: 'command' });
  }, []);

  // On GitHub Pages (static host without FastAPI), require Firebase connection first
  if (isHostedOnGithubPages() && !hasFirebase) {
    return <FirebaseSetupPage onConfigured={() => setHasFirebase(true)} />;
  }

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
