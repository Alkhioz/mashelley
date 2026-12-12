import { useEffect } from 'react';
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  useNavigate,
  useRouterState,
} from '@tanstack/react-router';
import { useAuth } from './context/AuthContext';
import { usePreferences } from './context/PreferencesContext';
import { AppShell } from './components/AppShell';
import { LoginPage } from './pages/LoginPage';
import { WorksPage } from './pages/WorksPage';
import { WorkIndexPage } from './pages/WorkIndexPage';
import { ReaderPage } from './pages/ReaderPage';
import { StudioPage } from './pages/StudioPage';
import { ModelSettingsPage } from './pages/ModelSettingsPage';
import { AdminUsersPage } from './pages/AdminUsersPage';
import { AdminAIUsagePage } from './pages/AdminAIUsagePage';
import { WriterSettingsPage } from './pages/WriterSettingsPage';

function RootLayout() {
  const { user, isLoading } = useAuth();
  const { t } = usePreferences();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  useEffect(() => {
    if (isLoading) return;
    if (!user && pathname !== '/login') {
      void navigate({ to: '/login', replace: true });
    } else if (user && pathname === '/login') {
      void navigate({ to: '/', replace: true });
    }
  }, [user, isLoading, pathname, navigate]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#faf8f5] text-sm text-stone-500">
        {t('auth.checkingSession')}
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  if (pathname === '/login') {
    return <LoginPage />;
  }

  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}

const rootRoute = createRootRoute({
  component: RootLayout,
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  component: LoginPage,
});

const worksRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: WorksPage,
});

const workIndexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/works/$workId',
  component: WorkIndexPage,
});

const readerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/works/$workId/chapters/$chapterId',
  component: ReaderPage,
});

const studioRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/works/$workId/studio',
  component: function ProtectedStudio() {
    const { canWrite } = useAuth();
    const { t } = usePreferences();
    if (!canWrite) {
      return <div className="p-8 text-sm text-red-700">{t('auth.writerRequired')}</div>;
    }
    return <StudioPage />;
  },
});

const modelSettingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings/models',
  component: function ProtectedModels() {
    const { isAdmin } = useAuth();
    const { t } = usePreferences();
    if (!isAdmin) {
      return <div className="p-8 text-sm text-red-700">{t('auth.adminRequired')}</div>;
    }
    return <ModelSettingsPage />;
  },
});

const adminUsersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin/users',
  component: function ProtectedUsers() {
    const { isAdmin } = useAuth();
    const { t } = usePreferences();
    if (!isAdmin) {
      return <div className="p-8 text-sm text-red-700">{t('auth.adminRequired')}</div>;
    }
    return <AdminUsersPage />;
  },
});

const adminAIUsageRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin/ai-usage',
  component: function ProtectedAIUsage() {
    const { isAdmin } = useAuth();
    const { t } = usePreferences();
    if (!isAdmin) {
      return <div className="p-8 text-sm text-red-700">{t('auth.adminRequired')}</div>;
    }
    return <AdminAIUsagePage />;
  },
});

const writerSettingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings/writer',
  component: function ProtectedWriterSettings() {
    const { canWrite } = useAuth();
    const { t } = usePreferences();
    if (!canWrite) {
      return <div className="p-8 text-sm text-red-700">{t('auth.writerRequired')}</div>;
    }
    return <WriterSettingsPage />;
  },
});

const routeTree = rootRoute.addChildren([
  loginRoute,
  worksRoute,
  workIndexRoute,
  readerRoute,
  studioRoute,
  modelSettingsRoute,
  adminUsersRoute,
  adminAIUsageRoute,
  writerSettingsRoute,
]);

export const router = createRouter({ routeTree });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
