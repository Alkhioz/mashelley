import React, { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Feather, Globe, Lock, Moon, Sun } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';

export function LoginPage() {
  const { refreshUser } = useAuth();
  const { lang, setLang, theme, toggleTheme, t } = usePreferences();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await api.login(username, password);
      await refreshUser();
      await navigate({ to: '/' });
    } catch (err) {
      setError(err instanceof Error ? err.message : t('auth.signInFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#faf8f5] px-4">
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

        <div className="flex flex-col items-center text-center mb-8">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-stone-900 text-amber-50">
            <Feather className="h-5 w-5" />
          </div>
          <h1 className="font-serif text-2xl font-semibold text-stone-900">Mashelley</h1>
          <p className="mt-1 text-sm text-stone-500">{t('app.tagline')}</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-stone-600 mb-1.5">
              {t('auth.username')}
            </label>
            <input
              type="text"
              required
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-lg border border-stone-300 bg-stone-50/50 px-3 py-2 text-sm text-stone-900 focus:border-stone-900 focus:bg-white focus:outline-none"
              placeholder={t('auth.usernamePlaceholder')}
            />
          </div>

          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-stone-600 mb-1.5">
              {t('auth.password')}
            </label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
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
            <Lock className="h-4 w-4" />
            {submitting ? t('auth.signingIn') : t('auth.signIn')}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-stone-400">
          {t('auth.privateWorkspace')}
        </p>
      </div>
    </div>
  );
}
