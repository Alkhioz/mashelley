import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Coins, RefreshCw } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import type { AIUsageWindowStatus } from '../types';

function formatUSD(amount: number): string {
  if (amount > 0 && amount < 0.01) {
    return `$${amount.toFixed(4)}`;
  }
  return `$${amount.toFixed(2)}`;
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

function pickPrimaryWindow(windows: AIUsageWindowStatus[]): AIUsageWindowStatus | null {
  if (windows.length === 0) return null;
  const sorted = [...windows].sort((a, b) => {
    if (a.exceeded !== b.exceeded) return a.exceeded ? -1 : 1;
    if (b.percent_used !== a.percent_used) return b.percent_used - a.percent_used;
    return a.remaining_usd - b.remaining_usd;
  });
  return sorted[0];
}

export function CreditsWidget() {
  const { canWrite } = useAuth();
  const { t } = usePreferences();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['auth', 'me', 'ai-usage'],
    queryFn: api.getMyAIUsage,
    enabled: canWrite,
    refetchInterval: 30_000,
    staleTime: 10_000,
  });

  useEffect(() => {
    if (!open) return;

    const handleMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (!canWrite) {
    return null;
  }

  const usage = data?.usage;
  const enabledWindows = (usage?.windows ?? []).filter((w) => w.enabled);
  const primaryWindow = pickPrimaryWindow(enabledWindows);

  const isLimited = Boolean(usage?.is_limited || primaryWindow?.exceeded);
  const isLow = !isLimited && primaryWindow != null && primaryWindow.percent_used >= 80;

  const pillColorClass = isLimited
    ? 'border-red-300 bg-red-50 text-red-700 hover:bg-red-100/70 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300'
    : isLow
      ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100/70 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
      : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-100';

  const triggerLabel = isLoading
    ? '...'
    : primaryWindow
      ? isLimited
        ? t('credits.limitReached')
        : t('credits.left', { amount: formatUSD(primaryWindow.remaining_usd) })
      : t('credits.unlimited');

  const handleToggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      void refetch();
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        title={t('credits.tooltip')}
        aria-expanded={open}
        className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70 transition cursor-pointer ${pillColorClass}`}
      >
        {isLimited ? (
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
        ) : (
          <Coins className="h-3.5 w-3.5 shrink-0" />
        )}
        <span className="whitespace-nowrap">{triggerLabel}</span>
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-72 z-40 rounded-xl border border-stone-200 bg-white p-4 shadow-lg text-stone-900">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-stone-100">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-900">
              <Coins className="h-3.5 w-3.5 text-stone-600" />
              <span>{t('credits.title')}</span>
            </div>
            <button
              type="button"
              onClick={() => void refetch()}
              disabled={isFetching}
              title={t('credits.refresh')}
              className="inline-flex items-center gap-1 rounded border border-stone-200 bg-stone-50 px-2 py-0.5 text-[11px] font-medium text-stone-600 hover:bg-stone-100 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${isFetching ? 'animate-spin' : ''}`} />
              <span>{t('credits.refresh')}</span>
            </button>
          </div>

          <div className="py-3 space-y-3">
            {enabledWindows.length === 0 ? (
              <div className="space-y-1.5">
                <span className="inline-flex items-center rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-700">
                  {t('credits.unlimited')}
                </span>
                <p className="text-xs text-stone-500">{t('credits.noLimitsDesc')}</p>
              </div>
            ) : (
              enabledWindows.map((w) => {
                const pct = Math.min(100, Math.max(0, w.percent_used));
                const barClass = w.exceeded
                  ? 'bg-red-500'
                  : w.percent_used >= 80
                    ? 'bg-amber-500'
                    : 'bg-emerald-500';
                const windowLabel = w.label.trim() || formatDuration(w.window_seconds);

                return (
                  <div key={w.limit_id} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-stone-800 truncate">{windowLabel}</span>
                      <span
                        className={`font-semibold whitespace-nowrap ${
                          w.exceeded
                            ? 'text-red-600 dark:text-red-400'
                            : w.percent_used >= 80
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-stone-900'
                        }`}
                      >
                        {w.exceeded
                          ? t('credits.limitReached')
                          : t('credits.left', { amount: formatUSD(w.remaining_usd) })}
                      </span>
                    </div>

                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
                      <div
                        className={`h-full rounded-full transition-all ${barClass}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-stone-500">
                      <span>
                        {t('credits.spentOf', {
                          spent: formatUSD(w.spent_usd),
                          max: formatUSD(w.max_cost_usd),
                        })}
                      </span>
                      <span>{Math.round(pct)}%</span>
                    </div>

                    {w.exceeded && w.retry_after_seconds > 0 && (
                      <div className="text-[11px] text-red-600 dark:text-red-400">
                        {t('credits.retryIn', { duration: formatDuration(w.retry_after_seconds) })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {usage && (
            <div className="border-t border-stone-100 pt-2.5 grid grid-cols-3 gap-2 text-center">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-stone-500">
                  {t('credits.totalSpent')}
                </div>
                <div className="text-xs font-semibold text-stone-900">
                  {formatUSD(usage.total_spent_usd)}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-stone-500">
                  {t('credits.totalRequests')}
                </div>
                <div className="text-xs font-semibold text-stone-900">
                  {usage.total_requests}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-stone-500">
                  {t('credits.totalTokens')}
                </div>
                <div className="text-xs font-semibold text-stone-900">
                  {usage.total_tokens.toLocaleString()}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
