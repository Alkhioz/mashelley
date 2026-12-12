import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Coins,
  Gauge,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client';
import { usePreferences } from '../context/PreferencesContext';
import type { AIUsageLimit, AIUsageLimitRuleInput, UserAIUsageSummary } from '../types';

type TimeUnit = 'minutes' | 'hours' | 'days';

interface EditableRule {
  label: string;
  max_cost_usd: string;
  window_value: string;
  window_unit: TimeUnit;
  enabled: boolean;
}

const PRESETS: Array<{ label: string; maxCost: number; value: number; unit: TimeUnit }> = [
  { label: '$0.50 / 1h', maxCost: 0.5, value: 1, unit: 'hours' },
  { label: '$1 / 4h', maxCost: 1, value: 4, unit: 'hours' },
  { label: '$2 / 24h', maxCost: 2, value: 24, unit: 'hours' },
  { label: '$5 / 30d', maxCost: 5, value: 30, unit: 'days' },
];

function secondsToEditable(seconds: number): { value: string; unit: TimeUnit } {
  if (seconds % 86400 === 0 && seconds >= 86400) {
    return { value: String(seconds / 86400), unit: 'days' };
  }
  if (seconds % 3600 === 0 && seconds >= 3600) {
    return { value: String(seconds / 3600), unit: 'hours' };
  }
  return { value: String(Math.max(1, Math.round(seconds / 60))), unit: 'minutes' };
}

function editableToSeconds(value: string, unit: TimeUnit): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  if (unit === 'days') return Math.round(num * 86400);
  if (unit === 'hours') return Math.round(num * 3600);
  return Math.round(num * 60);
}

function toEditableRules(limits: AIUsageLimit[]): EditableRule[] {
  return limits.map((l) => {
    const parsed = secondsToEditable(l.window_seconds);
    return {
      label: l.label,
      max_cost_usd: String(l.max_cost_usd),
      window_value: parsed.value,
      window_unit: parsed.unit,
      enabled: l.enabled,
    };
  });
}

function formatDuration(seconds: number): string {
  if (seconds <= 0) return '0s';
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const parts: string[] = [];
  if (d > 0) parts.push(`${d}d`);
  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  if (parts.length === 0) parts.push(`${s}s`);
  return parts.join(' ');
}

function formatUSD(amount: number): string {
  if (amount > 0 && amount < 0.01) {
    return `$${amount.toFixed(4)}`;
  }
  return `$${amount.toFixed(2)}`;
}

export function AdminAIUsagePage() {
  const qc = useQueryClient();
  const { t } = usePreferences();

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['admin', 'ai-usage'],
    queryFn: api.getAdminAIUsage,
    refetchInterval: 15000,
  });

  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [draftRules, setDraftRules] = useState<Record<string, EditableRule[]>>({});
  const [savedUserId, setSavedUserId] = useState<string | null>(null);
  const [errorByUser, setErrorByUser] = useState<Record<string, string>>({});
  const [expandedEventsUserId, setExpandedEventsUserId] = useState<string | null>(null);

  const eventsQuery = useQuery({
    queryKey: ['admin', 'ai-usage', 'events', expandedEventsUserId],
    queryFn: () => api.getUserAIEvents(expandedEventsUserId!),
    enabled: Boolean(expandedEventsUserId),
  });

  const saveLimitsMut = useMutation({
    mutationFn: ({ userId, rules }: { userId: string; rules: AIUsageLimitRuleInput[] }) =>
      api.updateUserAILimits(userId, rules),
    onSuccess: async (_, vars) => {
      setErrorByUser((prev) => ({ ...prev, [vars.userId]: '' }));
      setSavedUserId(vars.userId);
      setTimeout(() => setSavedUserId((cur) => (cur === vars.userId ? null : cur)), 2500);
      await qc.invalidateQueries({ queryKey: ['admin', 'ai-usage'] });
    },
    onError: (err, vars) => {
      setErrorByUser((prev) => ({ ...prev, [vars.userId]: err.message }));
    },
  });

  const resetMut = useMutation({
    mutationFn: (userId: string) => api.resetUserAIUsage(userId),
    onSuccess: async (_, userId) => {
      await qc.invalidateQueries({ queryKey: ['admin', 'ai-usage'] });
      if (expandedEventsUserId === userId) {
        await qc.invalidateQueries({ queryKey: ['admin', 'ai-usage', 'events', userId] });
      }
    },
  });

  const openEditor = (u: UserAIUsageSummary) => {
    if (editingUserId === u.user.id) {
      setEditingUserId(null);
      return;
    }
    setDraftRules((prev) => ({
      ...prev,
      [u.user.id]: toEditableRules(u.limits),
    }));
    setErrorByUser((prev) => ({ ...prev, [u.user.id]: '' }));
    setEditingUserId(u.user.id);
  };

  const addRuleRow = (userId: string, preset?: (typeof PRESETS)[number]) => {
    setDraftRules((prev) => {
      const cur = prev[userId] ?? [];
      const next: EditableRule = preset
        ? {
            label: preset.label,
            max_cost_usd: String(preset.maxCost),
            window_value: String(preset.value),
            window_unit: preset.unit,
            enabled: true,
          }
        : {
            label: 'Usage Cap',
            max_cost_usd: '1.00',
            window_value: '4',
            window_unit: 'hours',
            enabled: true,
          };
      return { ...prev, [userId]: [...cur, next] };
    });
  };

  const patchRuleRow = (userId: string, index: number, patch: Partial<EditableRule>) => {
    setDraftRules((prev) => {
      const cur = [...(prev[userId] ?? [])];
      cur[index] = { ...cur[index], ...patch };
      return { ...prev, [userId]: cur };
    });
  };

  const removeRuleRow = (userId: string, index: number) => {
    setDraftRules((prev) => {
      const cur = [...(prev[userId] ?? [])];
      cur.splice(index, 1);
      return { ...prev, [userId]: cur };
    });
  };

  const handleSaveLimits = (userId: string) => {
    const rows = draftRules[userId] ?? [];
    const payload: AIUsageLimitRuleInput[] = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const maxCost = Number(r.max_cost_usd);
      const winSecs = editableToSeconds(r.window_value, r.window_unit);
      if (!Number.isFinite(maxCost) || maxCost <= 0) {
        setErrorByUser((prev) => ({
          ...prev,
          [userId]: `Rule ${i + 1}: USD limit must be greater than 0.`,
        }));
        return;
      }
      if (winSecs < 60) {
        setErrorByUser((prev) => ({
          ...prev,
          [userId]: `Rule ${i + 1}: Window must be at least 1 minute.`,
        }));
        return;
      }
      payload.push({
        label: r.label.trim() || formatDuration(winSecs),
        max_cost_usd: maxCost,
        window_seconds: winSecs,
        enabled: r.enabled,
      });
    }
    saveLimitsMut.mutate({ userId, rules: payload });
  };

  const totals = data?.totals;

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-200 pb-5">
        <div>
          <div className="flex items-center gap-2 text-stone-900">
            <Gauge className="h-6 w-6" />
            <h1 className="font-serif text-3xl font-semibold">{t('aiUsage.title')}</h1>
          </div>
          <p className="mt-1 text-sm text-stone-600">{t('aiUsage.subtitle')}</p>
        </div>
        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 cursor-pointer self-start"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 flex items-start gap-2.5">
        <Activity className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
        <span>{t('aiUsage.ephemeralNotice')}</span>
      </div>

      {totals && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <div className="text-xs font-medium text-stone-500 flex items-center gap-1.5">
              <Coins className="h-3.5 w-3.5" /> {t('aiUsage.totalSpend')}
            </div>
            <div className="mt-2 font-serif text-2xl font-semibold text-stone-900">
              {formatUSD(totals.total_spent_usd)}
            </div>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <div className="text-xs font-medium text-stone-500">{t('aiUsage.totalTokens')}</div>
            <div className="mt-2 font-serif text-2xl font-semibold text-stone-900">
              {totals.total_tokens.toLocaleString()}
            </div>
            <div className="mt-0.5 text-[11px] text-stone-500">
              {totals.total_prompt_tokens.toLocaleString()} in / {totals.total_completion_tokens.toLocaleString()} out
            </div>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <div className="text-xs font-medium text-stone-500">{t('aiUsage.totalRequests')}</div>
            <div className="mt-2 font-serif text-2xl font-semibold text-stone-900">
              {totals.total_requests.toLocaleString()}
            </div>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <div className="text-xs font-medium text-stone-500">{t('aiUsage.limitedUsers')}</div>
            <div className="mt-2 font-serif text-2xl font-semibold text-stone-900">
              {totals.limited_users}
            </div>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="rounded-2xl border border-stone-200 bg-white p-6 text-sm text-stone-500">
          {t('common.loading')}
        </div>
      ) : (
        <div className="space-y-4">
          {(data?.users ?? []).map((u) => {
            const isEditing = editingUserId === u.user.id;
            const isShowingEvents = expandedEventsUserId === u.user.id;
            const userDraft = draftRules[u.user.id] ?? [];
            const userErr = errorByUser[u.user.id];

            return (
              <div key={u.user.id} className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-stone-900">
                        {u.user.display_name || u.user.username}
                      </h2>
                      <span className="text-xs text-stone-500">@{u.user.username}</span>
                      <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium uppercase text-stone-700">
                        {u.user.role}
                      </span>
                      {u.is_limited ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-medium text-red-800">
                          <AlertTriangle className="h-3 w-3" /> {t('aiUsage.limitedBadge')}
                        </span>
                      ) : u.limits.length > 0 ? (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800">
                          {t('aiUsage.withinLimitsBadge')}
                        </span>
                      ) : (
                        <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-medium text-stone-500">
                          {t('aiUsage.unlimitedBadge')}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-stone-600 flex flex-wrap gap-x-4 gap-y-1">
                      <span>
                        Spend: <strong className="text-stone-900">{formatUSD(u.total_spent_usd)}</strong>
                      </span>
                      <span>
                        Tokens: <strong className="text-stone-900">{u.total_tokens.toLocaleString()}</strong>{' '}
                        <span className="text-stone-400">
                          ({u.total_prompt_tokens.toLocaleString()} in / {u.total_completion_tokens.toLocaleString()} out)
                        </span>
                      </span>
                      <span>
                        Requests: <strong className="text-stone-900">{u.total_requests}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditor(u)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 cursor-pointer"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      {isEditing ? t('aiUsage.hideLimits') : t('aiUsage.editLimits')}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedEventsUserId((cur) => (cur === u.user.id ? null : u.user.id))
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 cursor-pointer"
                    >
                      {isShowingEvents ? (
                        <>
                          <ChevronUp className="h-3.5 w-3.5" /> {t('aiUsage.hideRequests')}
                        </>
                      ) : (
                        <>
                          <ChevronDown className="h-3.5 w-3.5" /> {t('aiUsage.recentRequests')}
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => resetMut.mutate(u.user.id)}
                      disabled={resetMut.isPending || u.total_requests === 0}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-40 cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      {t('aiUsage.resetUsage')}
                    </button>
                  </div>
                </div>

                {/* Active Rolling Window Bars */}
                {u.windows.length === 0 ? (
                  <div className="text-xs text-stone-400 italic">{t('aiUsage.noLimits')}</div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {u.windows.map((win) => {
                      const barColor = !win.enabled
                        ? 'bg-stone-300'
                        : win.exceeded || win.percent_used >= 100
                        ? 'bg-red-600'
                        : win.percent_used >= 75
                        ? 'bg-amber-500'
                        : 'bg-emerald-600';
                      return (
                        <div
                          key={win.limit_id}
                          className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                            win.exceeded
                              ? 'border-red-200 bg-red-50/40'
                              : 'border-stone-200 bg-stone-50/50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-stone-800">
                              {win.label || formatDuration(win.window_seconds)}{' '}
                              <span className="text-stone-400 font-normal">
                                ({formatDuration(win.window_seconds)})
                              </span>
                              {!win.enabled && (
                                <span className="ml-1.5 text-[10px] uppercase text-stone-400">(disabled)</span>
                              )}
                            </span>
                            <span className="font-mono font-medium text-stone-900">
                              {formatUSD(win.spent_usd)} / {formatUSD(win.max_cost_usd)}
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-stone-200 overflow-hidden">
                            <div
                              className={`h-full transition-all ${barColor}`}
                              style={{ width: `${Math.min(100, Math.max(0, win.percent_used))}%` }}
                            />
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-stone-500">
                            <span>
                              {win.request_count} reqs · {win.total_tokens.toLocaleString()} tokens
                            </span>
                            {win.exceeded ? (
                              <span className="font-medium text-red-700">
                                Retry in {formatDuration(win.retry_after_seconds)}
                              </span>
                            ) : (
                              <span>Remaining: {formatUSD(win.remaining_usd)}</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Limits Editor */}
                {isEditing && (
                  <div className="border-t border-stone-200 pt-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-stone-800">
                        Configure Rolling Spend Caps
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {PRESETS.map((p) => (
                          <button
                            key={p.label}
                            type="button"
                            onClick={() => addRuleRow(u.user.id, p)}
                            className="rounded-md border border-stone-300 bg-stone-50 px-2 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-100 cursor-pointer"
                          >
                            + {p.label}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => addRuleRow(u.user.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-100 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" /> {t('aiUsage.addRule')}
                        </button>
                      </div>
                    </div>

                    {userDraft.length === 0 ? (
                      <div className="text-xs text-stone-500">
                        No rules in draft. Save empty list to remove all caps for this user, or add a rule above.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {userDraft.map((rule, idx) => (
                          <div
                            key={idx}
                            className="grid gap-2 sm:grid-cols-12 items-center rounded-xl border border-stone-200 bg-stone-50/40 p-2.5 text-xs"
                          >
                            <div className="sm:col-span-4">
                              <label className="block text-[10px] font-medium text-stone-500 mb-0.5">
                                Label
                              </label>
                              <input
                                value={rule.label}
                                onChange={(e) => patchRuleRow(u.user.id, idx, { label: e.target.value })}
                                placeholder="e.g. 4h burst cap"
                                className="w-full rounded-md border border-stone-300 bg-white px-2 py-1 text-xs"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className="block text-[10px] font-medium text-stone-500 mb-0.5">
                                Max USD ($)
                              </label>
                              <input
                                type="number"
                                step="0.01"
                                min="0.0001"
                                value={rule.max_cost_usd}
                                onChange={(e) =>
                                  patchRuleRow(u.user.id, idx, { max_cost_usd: e.target.value })
                                }
                                className="w-full rounded-md border border-stone-300 bg-white px-2 py-1 text-xs"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className="block text-[10px] font-medium text-stone-500 mb-0.5">
                                Every
                              </label>
                              <input
                                type="number"
                                min="1"
                                step="1"
                                value={rule.window_value}
                                onChange={(e) =>
                                  patchRuleRow(u.user.id, idx, { window_value: e.target.value })
                                }
                                className="w-full rounded-md border border-stone-300 bg-white px-2 py-1 text-xs"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className="block text-[10px] font-medium text-stone-500 mb-0.5">
                                Unit
                              </label>
                              <select
                                value={rule.window_unit}
                                onChange={(e) =>
                                  patchRuleRow(u.user.id, idx, {
                                    window_unit: e.target.value as TimeUnit,
                                  })
                                }
                                className="w-full rounded-md border border-stone-300 bg-white px-2 py-1 text-xs"
                              >
                                <option value="minutes">Minutes</option>
                                <option value="hours">Hours</option>
                                <option value="days">Days</option>
                              </select>
                            </div>
                            <div className="sm:col-span-2 flex items-center justify-between sm:justify-end gap-3 pt-3 sm:pt-4">
                              <label className="inline-flex items-center gap-1.5 cursor-pointer text-stone-700">
                                <input
                                  type="checkbox"
                                  checked={rule.enabled}
                                  onChange={(e) =>
                                    patchRuleRow(u.user.id, idx, { enabled: e.target.checked })
                                  }
                                />
                                Active
                              </label>
                              <button
                                type="button"
                                onClick={() => removeRuleRow(u.user.id, idx)}
                                className="text-stone-400 hover:text-red-600 cursor-pointer"
                                title="Remove rule"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {userErr && (
                      <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                        {userErr}
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-3">
                      {savedUserId === u.user.id && (
                        <span className="text-xs font-medium text-emerald-700">
                          {t('aiUsage.savedLimits')}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => handleSaveLimits(u.user.id)}
                        disabled={saveLimitsMut.isPending}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-stone-800 cursor-pointer"
                      >
                        <Save className="h-3.5 w-3.5" />
                        {saveLimitsMut.isPending ? t('common.saving') : t('aiUsage.saveLimits')}
                      </button>
                    </div>
                  </div>
                )}

                {/* Recent Requests Table */}
                {isShowingEvents && (
                  <div className="border-t border-stone-200 pt-4">
                    {eventsQuery.isLoading ? (
                      <div className="text-xs text-stone-500">{t('common.loading')}</div>
                    ) : (eventsQuery.data?.events ?? []).length === 0 ? (
                      <div className="text-xs text-stone-500">{t('aiUsage.noEvents')}</div>
                    ) : (
                      <div className="overflow-x-auto rounded-xl border border-stone-200">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-stone-50 text-[11px] uppercase text-stone-500 border-b border-stone-200">
                            <tr>
                              <th className="px-3 py-2">Time (UTC)</th>
                              <th className="px-3 py-2">Role</th>
                              <th className="px-3 py-2">Model</th>
                              <th className="px-3 py-2 text-right">Prompt</th>
                              <th className="px-3 py-2 text-right">Completion</th>
                              <th className="px-3 py-2 text-right">Total</th>
                              <th className="px-3 py-2 text-right">Cost (USD)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-stone-100">
                            {(eventsQuery.data?.events ?? []).map((ev) => (
                              <tr key={ev.id}>
                                <td className="px-3 py-2 whitespace-nowrap text-stone-500 font-mono">
                                  {ev.created_at.replace('T', ' ').replace('Z', '')}
                                </td>
                                <td className="px-3 py-2 font-medium text-stone-800">{ev.role}</td>
                                <td className="px-3 py-2 font-mono text-stone-600">{ev.model_id}</td>
                                <td className="px-3 py-2 text-right tabular-nums">
                                  {ev.prompt_tokens.toLocaleString()}
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums">
                                  {ev.completion_tokens.toLocaleString()}
                                </td>
                                <td className="px-3 py-2 text-right font-medium tabular-nums">
                                  {ev.total_tokens.toLocaleString()}
                                </td>
                                <td className="px-3 py-2 text-right font-mono tabular-nums">
                                  ${ev.cost_usd.toFixed(6)}{' '}
                                  <span className="text-[10px] text-stone-400">({ev.cost_source})</span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
