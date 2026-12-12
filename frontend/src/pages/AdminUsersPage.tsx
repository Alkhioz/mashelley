import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Link2, RefreshCw, Shield, Trash2, UserPlus } from 'lucide-react';
import { api } from '../api/client';
import { usePreferences } from '../context/PreferencesContext';
import type { InviteLink, Role } from '../types';

export function AdminUsersPage() {
  const qc = useQueryClient();
  const { t } = usePreferences();
  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'users'],
    queryFn: api.listUsers,
  });

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('reader');
  const [errMsg, setErrMsg] = useState('');

  const [inviteRole, setInviteRole] = useState<Role>('reader');
  const [inviteMinutes, setInviteMinutes] = useState<number>(1440);
  const [inviteErrMsg, setInviteErrMsg] = useState('');
  const [latestInvite, setLatestInvite] = useState<InviteLink | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const invitesQuery = useQuery({
    queryKey: ['admin', 'invites'],
    queryFn: api.listInvites,
  });

  const createMut = useMutation({
    mutationFn: () => api.createUser({ username, display_name: displayName, password, role }),
    onSuccess: async () => {
      setErrMsg('');
      setUsername('');
      setDisplayName('');
      setPassword('');
      await qc.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
    onError: (err) => setErrMsg(err.message),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: { role?: string; is_active?: boolean } }) =>
      api.updateUser(id, payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => api.deleteUser(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });

  const createInviteMut = useMutation({
    mutationFn: () =>
      api.createInvite({
        role: inviteRole,
        expires_in_minutes: inviteMinutes,
      }),
    onSuccess: async (res) => {
      setInviteErrMsg('');
      setLatestInvite(res.invite);
      await qc.invalidateQueries({ queryKey: ['admin', 'invites'] });
    },
    onError: (err) => setInviteErrMsg(err instanceof Error ? err.message : 'Failed to create invite'),
  });

  const deleteInviteMut = useMutation({
    mutationFn: (id: string) => api.deleteInvite(id),
    onSuccess: (_res, id) => {
      if (latestInvite?.id === id) {
        setLatestInvite(null);
      }
      void qc.invalidateQueries({ queryKey: ['admin', 'invites'] });
    },
  });

  const buildInviteUrl = (token: string) => `${window.location.origin}/invite/${token}`;

  const copyInviteUrl = async (id: string, token: string) => {
    try {
      await navigator.clipboard.writeText(buildInviteUrl(token));
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2000);
    } catch {
      // ignore clipboard errors in restricted contexts
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createMut.mutate();
  };

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 py-8 space-y-8">
      <div className="border-b border-stone-200 pb-5">
        <div className="flex items-center gap-2 text-stone-900">
          <Shield className="h-6 w-6" />
          <h1 className="font-serif text-3xl font-semibold">{t('users.title')}</h1>
        </div>
        <p className="mt-1 text-sm text-stone-600">{t('users.subtitle')}</p>
      </div>

      <form onSubmit={handleSubmit} className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4">
        <h2 className="text-sm font-semibold text-stone-900 flex items-center gap-1.5">
          <UserPlus className="h-4 w-4" /> {t('users.createAccount')}
        </h2>
        <div className="grid gap-3 sm:grid-cols-4 text-xs">
          <div>
            <label className="block font-medium text-stone-600 mb-1">Username *</label>
            <input
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
              placeholder="author_jane"
            />
          </div>
          <div>
            <label className="block font-medium text-stone-600 mb-1">Display Name</label>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
              placeholder="Jane Doe"
            />
          </div>
          <div>
            <label className="block font-medium text-stone-600 mb-1">Password (min 8 chars) *</label>
            <input
              required
              type="password"
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
            />
          </div>
          <div>
            <label className="block font-medium text-stone-600 mb-1">Role</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
              className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm bg-white"
            >
              <option value="reader">Reader (Read approved index only)</option>
              <option value="writer">Writer (Story Bible + LLM harness)</option>
              <option value="admin">Admin (Full + Users)</option>
            </select>
          </div>
        </div>

        {errMsg && (
          <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">{errMsg}</div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={createMut.isPending}
            className="rounded-lg bg-stone-900 px-4 py-2 text-xs font-medium text-white hover:bg-stone-800 cursor-pointer"
          >
            {createMut.isPending ? t('common.creating') : t('users.createUser')}
          </button>
        </div>
      </form>

      <div className="rounded-2xl border border-stone-200 bg-white overflow-hidden">
        {isLoading ? (
          <div className="p-6 text-sm text-stone-500">{t('common.loading')}</div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-stone-200 bg-stone-50 text-xs uppercase text-stone-500">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {(data?.users ?? []).map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-stone-900">{u.display_name || u.username}</div>
                    <div className="text-xs text-stone-500">@{u.username}</div>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={u.role}
                      onChange={(e) => updateMut.mutate({ id: u.id, payload: { role: e.target.value } })}
                      className="rounded border border-stone-300 px-2 py-1 text-xs bg-white"
                    >
                      <option value="reader">reader</option>
                      <option value="writer">writer</option>
                      <option value="admin">admin</option>
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => updateMut.mutate({ id: u.id, payload: { is_active: !u.is_active } })}
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium cursor-pointer ${
                        u.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-200 text-stone-600'
                      }`}
                    >
                      {u.is_active ? t('users.active') : t('users.disabled')}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => deleteMut.mutate(u.id)}
                      className="text-stone-400 hover:text-red-600 cursor-pointer"
                      title="Delete user"
                    >
                      <Trash2 className="h-4 w-4 inline" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="rounded-2xl border border-stone-200 bg-white p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-stone-900 flex items-center gap-1.5">
              <Link2 className="h-4 w-4" /> {t('invites.title')}
            </h2>
            <p className="mt-0.5 text-xs text-stone-500">{t('invites.subtitle')}</p>
          </div>
          <button
            type="button"
            onClick={() => void invitesQuery.refetch()}
            disabled={invitesQuery.isFetching}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${invitesQuery.isFetching ? 'animate-spin' : ''}`} />
            {t('invites.refresh')}
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            createInviteMut.mutate();
          }}
          className="grid gap-3 sm:grid-cols-3 items-end text-xs"
        >
          <div>
            <label className="block font-medium text-stone-600 mb-1">{t('invites.role')}</label>
            <select
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as Role)}
              className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm bg-white"
            >
              <option value="reader">reader</option>
              <option value="writer">writer</option>
              <option value="admin">admin</option>
            </select>
          </div>

          <div>
            <label className="block font-medium text-stone-600 mb-1">{t('invites.expiration')}</label>
            <select
              value={inviteMinutes}
              onChange={(e) => setInviteMinutes(Number(e.target.value))}
              className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm bg-white"
            >
              <option value={15}>{t('invites.exp15m')}</option>
              <option value={60}>{t('invites.exp1h')}</option>
              <option value={360}>{t('invites.exp6h')}</option>
              <option value={1440}>{t('invites.exp24h')}</option>
              <option value={4320}>{t('invites.exp3d')}</option>
              <option value={10080}>{t('invites.exp7d')}</option>
              <option value={43200}>{t('invites.exp30d')}</option>
            </select>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={createInviteMut.isPending}
              className="w-full sm:w-auto rounded-lg bg-stone-900 px-4 py-2 text-xs font-medium text-white hover:bg-stone-800 cursor-pointer"
            >
              {createInviteMut.isPending ? t('invites.generating') : t('invites.generate')}
            </button>
          </div>
        </form>

        {inviteErrMsg && (
          <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
            {inviteErrMsg}
          </div>
        )}

        {latestInvite && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900 space-y-2">
            <div className="font-semibold">{t('invites.generatedBanner')}</div>
            <div className="flex flex-wrap items-center gap-2">
              <code className="flex-1 truncate rounded-md border border-emerald-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-stone-800">
                {buildInviteUrl(latestInvite.token)}
              </code>
              <button
                type="button"
                onClick={() => void copyInviteUrl(latestInvite.id, latestInvite.token)}
                className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-2.5 py-1.5 font-medium text-emerald-900 hover:bg-emerald-100 cursor-pointer"
              >
                {copiedId === latestInvite.id ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    {t('invites.copied')}
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    {t('invites.copyLink')}
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        <div className="rounded-xl border border-stone-200 overflow-hidden">
          {invitesQuery.isLoading ? (
            <div className="p-4 text-xs text-stone-500">{t('common.loading')}</div>
          ) : (invitesQuery.data?.invites ?? []).length === 0 ? (
            <div className="p-4 text-xs text-stone-500">{t('invites.empty')}</div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-stone-200 bg-stone-50 uppercase text-stone-500">
                <tr>
                  <th className="px-4 py-2.5">{t('invites.linkCol')}</th>
                  <th className="px-4 py-2.5">{t('invites.roleCol')}</th>
                  <th className="px-4 py-2.5">{t('invites.expiresCol')}</th>
                  <th className="px-4 py-2.5">{t('invites.createdByCol')}</th>
                  <th className="px-4 py-2.5 text-right">{t('invites.actionsCol')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {(invitesQuery.data?.invites ?? []).map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-4 py-2.5 max-w-xs">
                      <div className="flex items-center gap-2">
                        <code className="truncate font-mono text-[11px] text-stone-700">
                          /invite/{inv.token}
                        </code>
                        <button
                          type="button"
                          onClick={() => void copyInviteUrl(inv.id, inv.token)}
                          title={t('invites.copyLink')}
                          className="inline-flex items-center gap-1 rounded border border-stone-300 bg-white px-2 py-0.5 text-[11px] font-medium text-stone-700 hover:bg-stone-100 shrink-0 cursor-pointer"
                        >
                          {copiedId === inv.id ? (
                            <>
                              <Check className="h-3 w-3" />
                              {t('invites.copied')}
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              {t('invites.copyLink')}
                            </>
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="rounded-full bg-stone-200 px-2 py-0.5 text-[11px] font-medium uppercase text-stone-800">
                        {inv.role}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-stone-600">
                      {new Date(inv.expires_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 text-stone-600">
                      {inv.created_by_username ? `@${inv.created_by_username}` : inv.created_by}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => deleteInviteMut.mutate(inv.id)}
                        className="text-stone-400 hover:text-red-600 cursor-pointer"
                        title={t('invites.delete')}
                      >
                        <Trash2 className="h-4 w-4 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
