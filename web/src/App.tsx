import { useEffect } from 'react';
import { FileQuestion } from 'lucide-react';
import { AppShell } from './components/AppShell';
import { EmptyState, Button } from './components/ui';
import { navigate, paths, useRoute } from './lib/router';
import { DashboardPage } from './pages/DashboardPage';
import { NewCasePage } from './pages/NewCasePage';
import { CaseDetailPage } from './pages/CaseDetailPage';

export function App() {
  const route = useRoute();
  useEffect(() => { window.scrollTo({ top: 0 }); }, [route.name, route.name === 'case' ? route.id : null]);

  return (
    <AppShell route={route}>
      {route.name === 'dashboard' && <DashboardPage />}
      {route.name === 'new' && <NewCasePage />}
      {route.name === 'case' && <CaseDetailPage key={route.id} caseId={route.id} runId={route.runId} />}
      {route.name === 'notFound' && (
        <EmptyState
          icon={<FileQuestion className="h-6 w-6" />}
          title="Page not found"
          description="The page you are looking for does not exist."
          action={<Button onClick={() => navigate(paths.dashboard())}>Back to cases</Button>}
        />
      )}
    </AppShell>
  );
}
