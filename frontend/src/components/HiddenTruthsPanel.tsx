import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, Lock, Plus, Trash2, Unlock } from 'lucide-react';
import { api } from '../api/client';
import type { HiddenTruth } from '../types';

export function HiddenTruthsPanel({ workId }: { workId: string }) {
  const qc = useQueryClient();
  const { data: truthsData, isLoading } = useQuery({
    queryKey: ['truths', workId],
    queryFn: () => api.listTruths(workId),
  });
  const { data: charsData } = useQuery({
    queryKey: ['characters', workId],
    queryFn: () => api.listCharacters(workId),
  });
  const { data: locsData } = useQuery({
    queryKey: ['locations', workId],
    queryFn: () => api.listLocations(workId),
  });

  const truths = truthsData?.truths ?? [];
  const characters = charsData?.characters ?? [];
  const locations = locsData?.locations ?? [];
  const charNameById = Object.fromEntries(characters.map((c) => [c.id, c.name]));

  const [filterStatus, setFilterStatus] = useState<'all' | 'hidden' | 'discovered'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [truthContent, setTruthContent] = useState('');
  const [status, setStatus] = useState<'hidden' | 'discovered'>('hidden');
  const [revealConditions, setRevealConditions] = useState('');
  const [foreshadowingHints, setForeshadowingHints] = useState('');
  const [knownByIds, setKnownByIds] = useState<string[]>([]);
  const [relatedCharIds, setRelatedCharIds] = useState<string[]>([]);
  const [relatedLocIds, setRelatedLocIds] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState('');

  const resetForm = () => {
    setSelectedId(null);
    setTitle('');
    setTruthContent('');
    setStatus('hidden');
    setRevealConditions('');
    setForeshadowingHints('');
    setKnownByIds([]);
    setRelatedCharIds([]);
    setRelatedLocIds([]);
    setErrorMsg('');
  };

  const loadTruth = (t: HiddenTruth) => {
    setSelectedId(t.id);
    setTitle(t.title);
    setTruthContent(t.truth_content || '');
    setStatus(t.status || 'hidden');
    setRevealConditions(t.reveal_conditions || '');
    setForeshadowingHints(t.foreshadowing_hints || '');
    setKnownByIds(t.known_by_character_ids || []);
    setRelatedCharIds(t.related_character_ids || []);
    setRelatedLocIds(t.related_location_ids || []);
    setErrorMsg('');
  };

  const toggleID = (setter: React.Dispatch<React.SetStateAction<string[]>>, id: string) => {
    setter((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const saveMut = useMutation({
    mutationFn: () => {
      const payload = {
        title,
        truth_content: truthContent,
        status,
        reveal_conditions: revealConditions,
        foreshadowing_hints: foreshadowingHints,
        known_by_character_ids: knownByIds,
        related_character_ids: relatedCharIds,
        related_location_ids: relatedLocIds,
      };
      return selectedId ? api.updateTruth(workId, selectedId, payload) : api.createTruth(workId, payload);
    },
    onSuccess: async (res) => {
      setErrorMsg('');
      await qc.invalidateQueries({ queryKey: ['truths', workId] });
      if (!selectedId) {
        loadTruth(res.truth);
      }
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Failed to save hidden truth'),
  });

  const toggleStatusMut = useMutation({
    mutationFn: (t: HiddenTruth) =>
      api.updateTruth(workId, t.id, {
        ...t,
        status: t.status === 'hidden' ? 'discovered' : 'hidden',
      }),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: ['truths', workId] });
      if (selectedId === res.truth.id) {
        loadTruth(res.truth);
      }
    },
  });

  const delMut = useMutation({
    mutationFn: (id: string) => api.deleteTruth(workId, id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['truths', workId] });
      resetForm();
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Failed to delete hidden truth'),
  });

  const hiddenCount = truths.filter((t) => t.status === 'hidden').length;
  const discoveredCount = truths.filter((t) => t.status === 'discovered').length;
  const filteredTruths =
    filterStatus === 'all' ? truths : truths.filter((t) => t.status === filterStatus);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-stone-200 bg-white px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-900 text-amber-50 shrink-0">
            <EyeOff className="h-4 w-4" />
          </span>
          <div>
            <h2 className="font-serif text-lg font-semibold text-stone-900">Hidden Truths &amp; Author Canon</h2>
            <p className="text-xs text-stone-600">
              Author-only secrets the AI writer knows for causal consistency and subtle foreshadowing, but must{' '}
              <span className="font-semibold text-stone-800">never reveal to the audience</span> while status is{' '}
              <span className="font-mono">hidden</span> unless your scene direction explicitly asks for a reveal.
            </p>
          </div>
        </div>

        <div className="inline-flex rounded-lg border border-stone-200 bg-stone-50 p-1 text-xs shrink-0">
          {(
            [
              { id: 'all', label: `All (${truths.length})` },
              { id: 'hidden', label: `Hidden (${hiddenCount})` },
              { id: 'discovered', label: `Discovered (${discoveredCount})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterStatus(f.id)}
              className={`rounded-md px-2.5 py-1 font-medium transition cursor-pointer ${
                filterStatus === f.id ? 'bg-stone-900 text-white' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 space-y-2">
          <button
            type="button"
            onClick={resetForm}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            New Hidden Truth
          </button>

          {isLoading ? (
            <div className="text-xs text-stone-500 py-4 text-center">Loading hidden truths...</div>
          ) : filteredTruths.length === 0 ? (
            <div className="rounded-xl border border-stone-200 bg-white p-6 text-center text-xs text-stone-500">
              No truths in this view yet.
            </div>
          ) : (
            <div className="space-y-2 max-h-[600px] overflow-y-auto pr-1">
              {filteredTruths.map((t) => {
                const isHidden = t.status === 'hidden';
                return (
                  <div
                    key={t.id}
                    onClick={() => loadTruth(t)}
                    className={`rounded-xl border p-3.5 cursor-pointer transition space-y-2 ${
                      selectedId === t.id
                        ? 'border-stone-900 bg-amber-50/50'
                        : 'border-stone-200 bg-white hover:border-stone-400'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-medium text-sm text-stone-900">{t.title}</div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            isHidden
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {isHidden ? <Lock className="h-2.5 w-2.5" /> : <Eye className="h-2.5 w-2.5" />}
                          {t.status}
                        </span>
                        <button
                          type="button"
                          title={isHidden ? 'Mark as Discovered' : 'Revert to Hidden'}
                          disabled={toggleStatusMut.isPending}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleStatusMut.mutate(t);
                          }}
                          className="rounded border border-stone-200 bg-white p-1 text-stone-600 hover:bg-stone-100 hover:text-stone-900 cursor-pointer"
                        >
                          {isHidden ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                        </button>
                      </div>
                    </div>

                    {t.truth_content && (
                      <p className="text-xs text-stone-600 line-clamp-2">{t.truth_content}</p>
                    )}

                    {t.known_by_character_ids?.length > 0 && (
                      <div className="text-[11px] text-stone-500">
                        Known by:{' '}
                        {t.known_by_character_ids.map((id) => charNameById[id] || id).join(', ')}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMut.mutate();
          }}
          className="lg:col-span-7 rounded-2xl border border-stone-200 bg-white p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-stone-100 pb-3">
            <h3 className="font-serif text-lg font-semibold text-stone-900">
              {selectedId ? `Edit Truth: ${title}` : 'Create Hidden Truth'}
            </h3>
            {selectedId && (
              <button
                type="button"
                onClick={() => delMut.mutate(selectedId)}
                disabled={delMut.isPending}
                className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs text-red-600 hover:bg-red-50 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-stone-600 mb-1">Title *</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., The harbor master forged the manifest"
                className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">Visibility State</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'hidden' | 'discovered')}
                className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm bg-white"
              >
                <option value="hidden">Hidden (Secret to Audience)</option>
                <option value="discovered">Discovered (Revealed in Canon)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-600 mb-1">Author-Only Truth Content</label>
            <textarea
              rows={3}
              value={truthContent}
              onChange={(e) => setTruthContent(e.target.value)}
              placeholder="The objective underlying fact the AI writer must keep in mind without exposing..."
              className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">Allowed Foreshadowing Hints</label>
              <textarea
                rows={2}
                value={foreshadowingHints}
                onChange={(e) => setForeshadowingHints(e.target.value)}
                placeholder="Subtle tells, inconsistencies, or physical clues the AI may drop without giving it away..."
                className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">Reveal Conditions</label>
              <textarea
                rows={2}
                value={revealConditions}
                onChange={(e) => setRevealConditions(e.target.value)}
                placeholder="What must happen in the plot before this truth may become discovered..."
                className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3 text-xs">
            <div className="rounded-xl border border-stone-200 p-3">
              <div className="font-semibold text-stone-700 mb-2">Who Knows This</div>
              {characters.length === 0 ? (
                <div className="text-stone-400 italic">No characters yet</div>
              ) : (
                <div className="space-y-1 max-h-28 overflow-y-auto">
                  {characters.map((c) => (
                    <label key={c.id} className="flex items-center gap-2 cursor-pointer text-stone-700">
                      <input
                        type="checkbox"
                        checked={knownByIds.includes(c.id)}
                        onChange={() => toggleID(setKnownByIds, c.id)}
                      />
                      <span className="truncate">{c.name}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-stone-200 p-3">
              <div className="font-semibold text-stone-700 mb-2">Related Characters</div>
              {characters.length === 0 ? (
                <div className="text-stone-400 italic">No characters yet</div>
              ) : (
                <div className="space-y-1 max-h-28 overflow-y-auto">
                  {characters.map((c) => (
                    <label key={c.id} className="flex items-center gap-2 cursor-pointer text-stone-700">
                      <input
                        type="checkbox"
                        checked={relatedCharIds.includes(c.id)}
                        onChange={() => toggleID(setRelatedCharIds, c.id)}
                      />
                      <span className="truncate">{c.name}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-stone-200 p-3">
              <div className="font-semibold text-stone-700 mb-2">Related Locations</div>
              {locations.length === 0 ? (
                <div className="text-stone-400 italic">No locations yet</div>
              ) : (
                <div className="space-y-1 max-h-28 overflow-y-auto">
                  {locations.map((l) => (
                    <label key={l.id} className="flex items-center gap-2 cursor-pointer text-stone-700">
                      <input
                        type="checkbox"
                        checked={relatedLocIds.includes(l.id)}
                        onChange={() => toggleID(setRelatedLocIds, l.id)}
                      />
                      <span className="truncate">{l.name}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {errorMsg}
            </div>
          )}

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saveMut.isPending}
              className="rounded-lg bg-stone-900 px-5 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
            >
              {saveMut.isPending ? 'Saving...' : selectedId ? 'Update Truth' : 'Save Truth'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
