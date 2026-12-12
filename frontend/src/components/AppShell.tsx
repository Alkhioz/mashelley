import React from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { BookOpen, Cpu, Gauge, Globe, LogOut, Moon, Shield, Feather, Sliders, Sun, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { CreditsWidget } from './CreditsWidget';

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, canWrite, isAdmin, logout } = useAuth();
  const { lang, setLang, theme, toggleTheme, t } = usePreferences();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    await navigate({ to: '/login' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#faf8f5] text-[#1c1917]">
      <header className="sticky top-0 z-30 border-b border-stone-200/90 bg-[#faf8f5]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 sm:px-6 h-14">
          <div className="flex items-center gap-6">
            <Link to="/" className="flex items-center gap-2.5 text-stone-900 hover:opacity-85 transition">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-stone-900 text-amber-50">
                <Feather className="h-4 w-4" />
              </span>
              <span className="font-serif text-xl font-semibold tracking-tight">Mashelley</span>
            </Link>

            <nav className="hidden sm:flex items-center gap-1 text-sm font-medium">
              <Link
                to="/"
                className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-stone-600 hover:bg-stone-200/60 hover:text-stone-900 [&.active]:bg-stone-200/80 [&.active]:text-stone-900 dark:text-[#d6d3d1] dark:hover:bg-[#322d29] dark:hover:text-white dark:[&.active]:bg-[#3d3732] dark:[&.active]:text-[#fcd34d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
              >
                <BookOpen className="h-4 w-4" />
                {t('nav.works')}
              </Link>
              {canWrite && (
                <Link
                  to="/settings/writer"
                  className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-stone-600 hover:bg-stone-200/60 hover:text-stone-900 [&.active]:bg-stone-200/80 [&.active]:text-stone-900 dark:text-[#d6d3d1] dark:hover:bg-[#322d29] dark:hover:text-white dark:[&.active]:bg-[#3d3732] dark:[&.active]:text-[#fcd34d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
                >
                  <Sliders className="h-4 w-4" />
                  {t('nav.writerStyle')}
                </Link>
              )}
              {isAdmin && (
                <Link
                  to="/settings/models"
                  className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-stone-600 hover:bg-stone-200/60 hover:text-stone-900 [&.active]:bg-stone-200/80 [&.active]:text-stone-900 dark:text-[#d6d3d1] dark:hover:bg-[#322d29] dark:hover:text-white dark:[&.active]:bg-[#3d3732] dark:[&.active]:text-[#fcd34d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
                >
                  <Cpu className="h-4 w-4" />
                  {t('nav.models')}
                </Link>
              )}
              {isAdmin && (
                <Link
                  to="/admin/users"
                  className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-stone-600 hover:bg-stone-200/60 hover:text-stone-900 [&.active]:bg-stone-200/80 [&.active]:text-stone-900 dark:text-[#d6d3d1] dark:hover:bg-[#322d29] dark:hover:text-white dark:[&.active]:bg-[#3d3732] dark:[&.active]:text-[#fcd34d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
                >
                  <Shield className="h-4 w-4" />
                  {t('nav.users')}
                </Link>
              )}
              {isAdmin && (
                <Link
                  to="/admin/ai-usage"
                  className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-stone-600 hover:bg-stone-200/60 hover:text-stone-900 [&.active]:bg-stone-200/80 [&.active]:text-stone-900 dark:text-[#d6d3d1] dark:hover:bg-[#322d29] dark:hover:text-white dark:[&.active]:bg-[#3d3732] dark:[&.active]:text-[#fcd34d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
                >
                  <Gauge className="h-4 w-4" />
                  {t('nav.aiUsage')}
                </Link>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <CreditsWidget />

            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'es' : 'en')}
              title={t('prefs.language')}
              className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2 py-1.5 text-xs font-semibold uppercase text-stone-700 hover:bg-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70 transition cursor-pointer"
            >
              <Globe className="h-3.5 w-3.5" />
              {lang}
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'dark' ? t('prefs.themeLight') : t('prefs.themeDark')}
              className="inline-flex items-center justify-center rounded-md border border-stone-300 bg-white p-1.5 text-stone-700 hover:bg-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70 transition cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>

            {user && (
              <div className="flex items-center gap-2.5 pl-1">
                <Link
                  to="/settings/account"
                  title={t('nav.account')}
                  className="flex items-center gap-2 rounded-md px-2 py-1 text-right hover:bg-stone-200/60 [&.active]:bg-stone-200/80 dark:hover:bg-[#322d29] dark:[&.active]:bg-[#3d3732] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70 transition"
                >
                  <User className="h-4 w-4 text-stone-600" />
                  <div className="hidden sm:block">
                    <div className="text-xs font-medium text-stone-900">{user.display_name || user.username}</div>
                    <div className="text-[11px] uppercase tracking-wider text-stone-500">{user.role}</div>
                  </div>
                  <span className="sm:hidden rounded-full bg-stone-200 px-2 py-0.5 text-xs font-medium uppercase text-stone-700">
                    {user.role}
                  </span>
                </Link>
                <button
                  onClick={handleLogout}
                  title={t('nav.signOut')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70 transition cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{t('nav.signOut')}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">{children}</main>
    </div>
  );
}
