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
import { NewWorkPage } from './pages/NewWorkPage';
import { WorkIndexPage } from './pages/WorkIndexPage';
import { ReaderPage } from './pages/ReaderPage';
import { StudioPage } from './pages/StudioPage';
import { ModelSettingsPage } from './pages/ModelSettingsPage';
import { AdminUsersPage } from './pages/AdminUsersPage';
import { AdminAIUsagePage } from './pages/AdminAIUsagePage';
import { WriterSettingsPage } from './pages/WriterSettingsPage';
import { AccountSettingsPage } from './pages/AccountSettingsPage';
import { InviteAcceptPage } from './pages/InviteAcceptPage';

function RootLayout() {
  const { user, isLoading } = useAuth();
  const { t } = usePreferences();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isInviteRoute = pathname.startsWith('/invite/');
  const isPublicRoute = pathname === '/login' || isInviteRoute;

  useEffect(() => {
    if (isLoading) return;
    if (!user && !isPublicRoute) {
      void navigate({ to: '/login', replace: true });
    } else if (user && pathname === '/login') {
      void navigate({ to: '/', replace: true });
    }
  }, [user, isLoading, pathname, isPublicRoute, navigate]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#faf8f5] text-sm text-stone-500">
        {t('auth.checkingSession')}
      </div>
    );
  }

  if (!user) {
    return isPublicRoute ? <Outlet /> : <LoginPage />;
  }

  if (isPublicRoute) {
    return <Outlet />;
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

const newWorkRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/works/new',
  component: function ProtectedNewWork() {
    const { canWrite } = useAuth();
    const { t } = usePreferences();
    if (!canWrite) {
      return <div className="p-8 text-sm text-red-700">{t('auth.writerRequired')}</div>;
    }
    return <NewWorkPage />;
  },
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

const accountSettingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings/account',
  component: AccountSettingsPage,
});

const inviteAcceptRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/invite/$token',
  component: InviteAcceptPage,
});

const routeTree = rootRoute.addChildren([
  loginRoute,
  inviteAcceptRoute,
  worksRoute,
  newWorkRoute,
  workIndexRoute,
  readerRoute,
  studioRoute,
  modelSettingsRoute,
  adminUsersRoute,
  adminAIUsageRoute,
  writerSettingsRoute,
  accountSettingsRoute,
]);

export const router = createRouter({ routeTree });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
