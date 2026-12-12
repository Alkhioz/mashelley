import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CheckCircle2, RotateCcw, Save, ShieldAlert, ShieldCheck, Sliders } from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { emptyWriterLLMConfig, type WriterConfigSafetyResult, type WriterLLMConfig } from '../types';

export function WriterSettingsPage() {
  const { refreshUser } = useAuth();
  const { data, isLoading } = useQuery({
    queryKey: ['auth', 'writer-config'],
    queryFn: api.getMyWriterConfig,
  });

  const [cfg, setCfg] = useState<WriterLLMConfig>(emptyWriterLLMConfig());
  const [safetyResult, setSafetyResult] = useState<WriterConfigSafetyResult | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (data?.writer_config) {
      setCfg({
        ...emptyWriterLLMConfig(),
        ...data.writer_config,
      });
    }
  }, [data]);

  const saveMut = useMutation({
    mutationFn: (payload: WriterLLMConfig) => api.updateMyWriterConfig(payload),
    onSuccess: async (res) => {
      setErrorMsg('');
      setSafetyResult(res.safety_check);
      setStatusMsg('Personal LLM style configuration verified and saved.');
      setCfg({ ...emptyWriterLLMConfig(), ...res.writer_config });
      await refreshUser();
    },
    onError: (err) => {
      setStatusMsg('');
      if (err instanceof ApiError && err.data && typeof err.data === 'object' && 'safety_check' in err.data) {
        const sc = (err.data as { safety_check?: WriterConfigSafetyResult }).safety_check;
        if (sc) setSafetyResult(sc);
      } else {
        setSafetyResult(null);
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save writer configuration');
    },
  });

  const handleClear = () => {
    const empty = emptyWriterLLMConfig();
    setCfg(empty);
    saveMut.mutate(empty);
  };

  const styleLen = cfg.style_instructions.length;

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-8 space-y-6">
      <div className="border-b border-stone-200 pb-5">
        <div className="flex items-center gap-2 text-stone-900">
          <Sliders className="h-6 w-6" />
          <h1 className="font-serif text-3xl font-semibold">Writer LLM Flavor &amp; Style Config</h1>
        </div>
        <p className="mt-1 text-sm text-stone-600">
          Customize how the Beat Planner, Prose Drafter, and Peer Editor Critique write for you across all your works.
        </p>
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5">
        <ShieldCheck className="h-4 w-4 text-amber-800 shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold">Automated Prompt Safety Validation:</span> Every update is screened by a
          dedicated LLM safety guard before saving. Creative literary preferences (POV, tone, cadence, imagery) are
          welcome; prompt injections, rule overrides, or attempts to leak hidden truths are automatically rejected.
        </div>
      </div>

      {isLoading ? (
        <div className="text-sm text-stone-500">Loading your writer configuration...</div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMut.mutate(cfg);
          }}
          className="rounded-2xl border border-stone-200 bg-white p-6 space-y-5"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                POV Preference <span className="text-stone-400">({cfg.pov_preference.length}/200)</span>
              </label>
              <input
                maxLength={200}
                value={cfg.pov_preference}
                onChange={(e) => setCfg((prev) => ({ ...prev, pov_preference: e.target.value }))}
                placeholder="e.g., Close third-person limited, present tense"
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Tone &amp; Atmosphere <span className="text-stone-400">({cfg.tone_notes.length}/400)</span>
              </label>
              <input
                maxLength={400}
                value={cfg.tone_notes}
                onChange={(e) => setCfg((prev) => ({ ...prev, tone_notes: e.target.value }))}
                placeholder="e.g., Dry, rain-soaked noir with restrained melancholy"
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-stone-700">
                Style &amp; Voice Instructions
              </label>
              <span className={`text-xs ${styleLen > 1900 ? 'text-amber-700 font-medium' : 'text-stone-400'}`}>
                {styleLen} / 2000
              </span>
            </div>
            <textarea
              rows={5}
              maxLength={2000}
              value={cfg.style_instructions}
              onChange={(e) => setCfg((prev) => ({ ...prev, style_instructions: e.target.value }))}
              placeholder="Describe your preferred sentence rhythm, sensory focus, dialogue pacing, or literary influences..."
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">
              Elements to Avoid <span className="text-stone-400">({cfg.avoid_notes.length}/400)</span>
            </label>
            <textarea
              rows={2}
              maxLength={400}
              value={cfg.avoid_notes}
              onChange={(e) => setCfg((prev) => ({ ...prev, avoid_notes: e.target.value }))}
              placeholder="e.g., Avoid melodramatic monologues, excessive weather metaphors, or snappy quips..."
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
            />
          </div>

          {statusMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="h-4 w-4" />
                {statusMsg}
              </div>
              {safetyResult && (
                <div className="text-emerald-800">
                  Safety Guard: {safetyResult.reason} (risk: {safetyResult.risk_level})
                </div>
              )}
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                {errorMsg}
              </div>
              {safetyResult && !safetyResult.safe && (
                <div className="text-red-700">
                  Risk level: <span className="font-mono uppercase">{safetyResult.risk_level}</span>
                  {safetyResult.categories?.length > 0 && (
                    <> · Flagged: {safetyResult.categories.join(', ')}</>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-4">
            <button
              type="button"
              onClick={handleClear}
              disabled={saveMut.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-100 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Clear Config
            </button>

            <button
              type="submit"
              disabled={saveMut.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-5 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
            >
              <Save className="h-4 w-4" />
              {saveMut.isPending ? 'Validating & Saving...' : 'Validate & Save Style'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
