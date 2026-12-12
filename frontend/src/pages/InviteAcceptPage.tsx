import React, { useState } from 'react';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, Feather, Globe, LogOut, Moon, Sun, UserPlus } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';

export function InviteAcceptPage() {
  const { token } = useParams({ from: '/invite/$token' });
  const { user, refreshUser, logout } = useAuth();
  const { lang, setLang, theme, toggleTheme, t } = usePreferences();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const inviteQuery = useQuery({
    queryKey: ['public', 'invite', token],
    queryFn: () => api.getInvite(token),
    enabled: !user && Boolean(token),
    retry: false,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) {
      setError(t('inviteAccept.passwordTooShort'));
      return;
    }
    if (password !== confirmPassword) {
      setError(t('inviteAccept.passwordMismatch'));
      return;
    }
    setSubmitting(true);
    try {
      await api.acceptInvite(token, {
        username,
        display_name: displayName,
        password,
      });
      await refreshUser();
      await navigate({ to: '/' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to accept invite');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#faf8f5] px-4 py-8">
      <div className="w-full max-w-sm rounded-2xl border border-stone-200 bg-white p-8 shadow-sm">
        <div className="flex justify-end gap-1.5 mb-3">
          <button
            type="button"
            onClick={() => setLang(lang === 'en' ? 'es' : 'en')}
            title={t('prefs.language')}
            className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2 py-1 text-xs font-semibold uppercase text-stone-700 hover:bg-stone-100 cursor-pointer"
          >
            <Globe className="h-3 w-3" />
            {lang}
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            title={theme === 'dark' ? t('prefs.themeLight') : t('prefs.themeDark')}
            className="inline-flex items-center justify-center rounded-md border border-stone-300 bg-white p-1 text-stone-700 hover:bg-stone-100 cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
        </div>

        <div className="flex flex-col items-center text-center mb-6">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-stone-900 text-amber-50">
            <Feather className="h-5 w-5" />
          </div>
          <h1 className="font-serif text-2xl font-semibold text-stone-900">Mashelley</h1>
          <p className="mt-1 text-sm text-stone-500">{t('inviteAccept.title')}</p>
        </div>

        {user ? (
          <div className="space-y-4 text-center">
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-xs text-stone-700 space-y-1.5">
              <div className="font-semibold text-stone-900">{t('inviteAccept.alreadySignedInTitle')}</div>
              <p>{t('inviteAccept.alreadySignedInDesc', { username: user.username })}</p>
            </div>
            <div className="flex flex-col gap-2">
              <Link
                to="/"
                className="w-full inline-flex items-center justify-center rounded-lg bg-stone-900 px-4 py-2 text-xs font-medium text-white hover:bg-stone-800 transition"
              >
                {t('inviteAccept.goHome')}
              </Link>
              <button
                type="button"
                onClick={() => void logout()}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-100 transition cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                {t('inviteAccept.signOutToUse')}
              </button>
            </div>
          </div>
        ) : inviteQuery.isLoading ? (
          <div className="py-6 text-center text-sm text-stone-500">{t('inviteAccept.checking')}</div>
        ) : inviteQuery.isError || !inviteQuery.data ? (
          <div className="space-y-4 text-center">
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700 space-y-1.5">
              <div className="flex items-center justify-center gap-1.5 font-semibold">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {t('inviteAccept.invalidTitle')}
              </div>
              <p>{inviteQuery.error instanceof Error ? inviteQuery.error.message : t('inviteAccept.invalidDesc')}</p>
            </div>
            <Link
              to="/login"
              className="inline-flex items-center justify-center rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-100 transition"
            >
              {t('inviteAccept.backToLogin')}
            </Link>
          </div>
        ) : (
          <>
            <div className="mb-5 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-700 space-y-1">
              <p className="text-stone-600">{t('inviteAccept.subtitle')}</p>
              <div className="flex items-center justify-between pt-1">
                <span>
                  {t('inviteAccept.assignedRole')}{' '}
                  <span className="inline-block rounded-full bg-stone-200 px-2 py-0.5 text-[11px] font-semibold uppercase text-stone-800">
                    {inviteQuery.data.invite.role}
                  </span>
                </span>
                <span className="text-[11px] text-stone-500">
                  {t('inviteAccept.expiresAt')} {new Date(inviteQuery.data.invite.expires_at).toLocaleString()}
                </span>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-stone-600 mb-1">
                  {t('auth.username')} *
                </label>
                <input
                  type="text"
                  required
                  maxLength={64}
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 bg-stone-50/50 px-3 py-2 text-sm text-stone-900 focus:border-stone-900 focus:bg-white focus:outline-none"
                  placeholder={t('auth.usernamePlaceholder')}
                />
              </div>

              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-stone-600 mb-1">
                  {t('inviteAccept.displayName')}
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 bg-stone-50/50 px-3 py-2 text-sm text-stone-900 focus:border-stone-900 focus:bg-white focus:outline-none"
                  placeholder={t('inviteAccept.displayNamePlaceholder')}
                />
              </div>

              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-stone-600 mb-1">
                  {t('auth.password')} *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 bg-stone-50/50 px-3 py-2 text-sm text-stone-900 focus:border-stone-900 focus:bg-white focus:outline-none"
                  placeholder={t('auth.passwordPlaceholder')}
                />
              </div>

              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-stone-600 mb-1">
                  {t('inviteAccept.confirmPassword')} *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 bg-stone-50/50 px-3 py-2 text-sm text-stone-900 focus:border-stone-900 focus:bg-white focus:outline-none"
                  placeholder={t('auth.passwordPlaceholder')}
                />
              </div>

              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-stone-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50 transition cursor-pointer"
              >
                <UserPlus className="h-4 w-4" />
                {submitting ? t('inviteAccept.submitting') : t('inviteAccept.submit')}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
