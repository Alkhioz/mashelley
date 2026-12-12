import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Shield, Trash2, UserPlus } from 'lucide-react';
import { api } from '../api/client';
import { usePreferences } from '../context/PreferencesContext';
import type { Role } from '../types';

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
    </div>
  );
}
