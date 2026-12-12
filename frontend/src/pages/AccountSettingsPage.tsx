import React, { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, KeyRound, Save, User as UserIcon } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';

export function AccountSettingsPage() {
  const { user, refreshUser } = useAuth();
  const { t } = usePreferences();

  const [username, setUsername] = useState(user?.username ?? '');
  const [displayName, setDisplayName] = useState(user?.display_name ?? '');
  const [profileStatus, setProfileStatus] = useState('');
  const [profileError, setProfileError] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwStatus, setPwStatus] = useState('');
  const [pwError, setPwError] = useState('');

  useEffect(() => {
    if (user) {
      setUsername(user.username);
      setDisplayName(user.display_name);
    }
  }, [user]);

  const profileMut = useMutation({
    mutationFn: () =>
      api.updateMyProfile({
        username,
        display_name: displayName,
      }),
    onSuccess: async () => {
      setProfileError('');
      setProfileStatus(t('account.profileSaved'));
      await refreshUser();
    },
    onError: (err) => {
      setProfileStatus('');
      setProfileError(err instanceof Error ? err.message : 'Failed to update profile');
    },
  });

  const passwordMut = useMutation({
    mutationFn: () =>
      api.updateMyProfile({
        current_password: currentPassword,
        new_password: newPassword,
      }),
    onSuccess: async () => {
      setPwError('');
      setPwStatus(t('account.passwordSaved'));
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      await refreshUser();
    },
    onError: (err) => {
      setPwStatus('');
      setPwError(err instanceof Error ? err.message : 'Failed to update password');
    },
  });

  const handleProfileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setProfileStatus('');
    setProfileError('');
    profileMut.mutate();
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPwStatus('');
    setPwError('');
    if (newPassword.length < 8) {
      setPwError(t('account.passwordTooShort'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError(t('account.passwordMismatch'));
      return;
    }
    passwordMut.mutate();
  };

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-8 space-y-6">
      <div className="border-b border-stone-200 pb-5">
        <div className="flex items-center gap-2 text-stone-900">
          <UserIcon className="h-6 w-6" />
          <h1 className="font-serif text-3xl font-semibold">{t('account.title')}</h1>
        </div>
        <p className="mt-1 text-sm text-stone-600">{t('account.subtitle')}</p>
      </div>

      <form onSubmit={handleProfileSubmit} className="rounded-2xl border border-stone-200 bg-white p-6 space-y-4">
        <h2 className="text-sm font-semibold text-stone-900 flex items-center gap-1.5">
          <UserIcon className="h-4 w-4" /> {t('account.profileTitle')}
        </h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">
              {t('account.username')} *
            </label>
            <input
              required
              maxLength={64}
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">
              {t('account.displayName')}
            </label>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder={t('account.displayNamePlaceholder')}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
            />
          </div>
        </div>

        {profileStatus && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {profileStatus}
          </div>
        )}
        {profileError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {profileError}
          </div>
        )}

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={profileMut.isPending}
            className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-4 py-2 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            {profileMut.isPending ? t('common.saving') : t('account.saveProfile')}
          </button>
        </div>
      </form>

      <form onSubmit={handlePasswordSubmit} className="rounded-2xl border border-stone-200 bg-white p-6 space-y-4">
        <h2 className="text-sm font-semibold text-stone-900 flex items-center gap-1.5">
          <KeyRound className="h-4 w-4" /> {t('account.passwordTitle')}
        </h2>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">
              {t('account.currentPassword')} *
            </label>
            <input
              required
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                {t('account.newPassword')} *
              </label>
              <input
                required
                type="password"
                minLength={8}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                {t('account.confirmPassword')} *
              </label>
              <input
                required
                type="password"
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {pwStatus && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {pwStatus}
          </div>
        )}
        {pwError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {pwError}
          </div>
        )}

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={passwordMut.isPending}
            className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-4 py-2 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
          >
            <KeyRound className="h-3.5 w-3.5" />
            {passwordMut.isPending ? t('common.saving') : t('account.changePassword')}
          </button>
        </div>
      </form>
    </div>
  );
}
