import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Cpu, Save } from 'lucide-react';
import { api } from '../api/client';
import type { ModelConfig, ModelRole } from '../types';

const ROLE_DESCRIPTIONS: Record<ModelRole, { label: string; desc: string }> = {
  beat_planner: {
    label: 'Beat Planner (JSON)',
    desc: 'Plans concrete scene beats from Story Bible & prompt. Strongly recommended with Force JSON enabled.',
  },
  prose_drafter: {
    label: 'Prose Drafter',
    desc: 'Writes final narrative prose enforcing Novel Storyteller anti-slop discipline & typography.',
  },
  validator: {
    label: 'Deterministic & Continuity Reviewer (JSON)',
    desc: 'Cross-checks characters, objects, locations, timeline events, and anti-slop rules.',
  },
  summarizer: {
    label: 'Chapter Summarizer & Canon Extractor (JSON)',
    desc: 'Generates factual chapter summaries, timeline events, and entity state updates on approval.',
  },
  editor_critique: {
    label: 'Peer Editor Critique',
    desc: 'Provides blunt structural, pacing, and causality feedback.',
  },
  embeddings: {
    label: 'Embeddings (Vector Memory)',
    desc: 'Generates semantic vectors stored in SQLite for long-range story recall.',
  },
  bible_assistant: {
    label: 'Story Bible Assistant (JSON)',
    desc: 'Small fast model that converts rough writer notes into structured JSON for characters, objects, locations, and timeline events.',
  },
  cover_generator: {
    label: 'Cover Image Generator',
    desc: 'Generates vertical 2:3 book cover art from selected Story Bible entities, synopsis, and visual style notes.',
  },
  prompt_guard: {
    label: 'Writer Config Safety Guard (JSON)',
    desc: 'Validates per-writer LLM flavor settings for prompt injections, instruction overrides, or unsafe payloads before saving.',
  },
};

export function ModelSettingsPage() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['llm', 'models'],
    queryFn: api.listModels,
  });

  const [drafts, setDrafts] = useState<Record<string, ModelConfig & { api_key_input?: string }>>({});
  const [savedRole, setSavedRole] = useState<string>('');

  useEffect(() => {
    if (data?.models) {
      const next: Record<string, ModelConfig & { api_key_input?: string }> = {};
      for (const m of data.models) {
        next[m.role] = { ...m, api_key_input: '' };
      }
      setDrafts(next);
    }
  }, [data]);

  const updateMut = useMutation({
    mutationFn: (m: ModelConfig & { api_key_input?: string }) =>
      api.updateModel(m.role, {
        provider_url: m.provider_url,
        model_id: m.model_id,
        temperature: Number(m.temperature),
        max_tokens: Number(m.max_tokens),
        force_json: m.force_json,
        api_key_override: m.api_key_input ? m.api_key_input : undefined,
      }),
    onSuccess: async (_, vars) => {
      setSavedRole(vars.role);
      await qc.invalidateQueries({ queryKey: ['llm', 'models'] });
      setTimeout(() => setSavedRole(''), 2500);
    },
  });

  const patchDraft = (role: string, patch: Partial<ModelConfig & { api_key_input?: string }>) => {
    setDrafts((prev) => ({
      ...prev,
      [role]: { ...prev[role], ...patch },
    }));
  };

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 py-8">
      <div className="border-b border-stone-200 pb-5 mb-8">
        <div className="flex items-center gap-2 text-stone-900">
          <Cpu className="h-6 w-6" />
          <h1 className="font-serif text-3xl font-semibold">LLM Role Configuration</h1>
        </div>
        <p className="mt-1 text-sm text-stone-600">
          Assign specialized OpenAI-compatible / OpenRouter models per pipeline stage. Toggle{' '}
          <span className="font-semibold">Force JSON</span> for structured planner, validator, and summarizer stages.
        </p>
      </div>

      {isLoading ? (
        <div className="text-sm text-stone-500">Loading model configurations...</div>
      ) : (
        <div className="space-y-4">
          {(data?.models ?? []).map((orig) => {
            const m = drafts[orig.role] || orig;
            const info = ROLE_DESCRIPTIONS[m.role];
            return (
              <div key={m.role} className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="font-semibold text-stone-900">{info?.label || m.role}</h2>
                    <p className="text-xs text-stone-500">{info?.desc}</p>
                  </div>
                  <button
                    onClick={() => updateMut.mutate(m)}
                    disabled={updateMut.isPending}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-stone-800 cursor-pointer self-start"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savedRole === m.role ? 'Saved' : 'Save Role'}
                  </button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
                  <div>
                    <label className="block font-medium text-stone-600 mb-1">Provider Base URL</label>
                    <input
                      value={m.provider_url}
                      onChange={(e) => patchDraft(m.role, { provider_url: e.target.value })}
                      className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-stone-600 mb-1">Model ID</label>
                    <input
                      value={m.model_id}
                      onChange={(e) => patchDraft(m.role, { model_id: e.target.value })}
                      className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-stone-600 mb-1">Temperature</label>
                    <input
                      type="number"
                      step="0.05"
                      min="0"
                      max="2"
                      value={m.temperature}
                      onChange={(e) => patchDraft(m.role, { temperature: parseFloat(e.target.value) || 0 })}
                      className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-stone-600 mb-1">Max Tokens</label>
                    <input
                      type="number"
                      min="128"
                      value={m.max_tokens}
                      onChange={(e) => patchDraft(m.role, { max_tokens: parseInt(e.target.value, 10) || 2048 })}
                      className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-stone-100 pt-3 text-xs">
                  <label className="inline-flex items-center gap-2 font-medium text-stone-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={m.force_json}
                      onChange={(e) => patchDraft(m.role, { force_json: e.target.checked })}
                    />
                    Force JSON output (<code className="font-mono">response_format: json_object</code>)
                  </label>

                  <div className="flex items-center gap-2">
                    <label className="text-stone-500">
                      API Key Override {m.has_api_key_override ? '(configured)' : '(uses OPENROUTER_API_KEY)'}:
                    </label>
                    <input
                      type="password"
                      placeholder="Leave blank to keep existing"
                      value={m.api_key_input || ''}
                      onChange={(e) => patchDraft(m.role, { api_key_input: e.target.value })}
                      className="rounded-lg border border-stone-300 px-2.5 py-1 text-xs w-56"
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
