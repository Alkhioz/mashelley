import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, ArrowRight, HeartHandshake, Plus, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import type { CharacterRelationship } from '../types';

const RELATIONSHIP_TYPES = [
  'ally',
  'friend',
  'family',
  'romantic',
  'mentor',
  'rival',
  'enemy',
  'acquaintance',
  'accomplice',
  'dependent',
  'stranger',
];

const RELATIONSHIP_STATUSES = ['active', 'strained', 'broken', 'secret', 'evolving', 'deceased'];

export function RelationshipsPanel({ workId }: { workId: string }) {
  const qc = useQueryClient();
  const { data: charsData } = useQuery({
    queryKey: ['characters', workId],
    queryFn: () => api.listCharacters(workId),
  });
  const { data: relsData, isLoading } = useQuery({
    queryKey: ['relationships', workId],
    queryFn: () => api.listRelationships(workId),
  });

  const characters = charsData?.characters ?? [];
  const relationships = relsData?.relationships ?? [];
  const charById = Object.fromEntries(characters.map((c) => [c.id, c]));

  const [filterCharId, setFilterCharId] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sourceCharId, setSourceCharId] = useState('');
  const [targetCharId, setTargetCharId] = useState('');
  const [relationshipType, setRelationshipType] = useState('ally');
  const [customType, setCustomType] = useState('');
  const [label, setLabel] = useState('');
  const [trustLevel, setTrustLevel] = useState(0);
  const [status, setStatus] = useState('active');
  const [isBidirectional, setIsBidirectional] = useState(true);
  const [dynamicNotes, setDynamicNotes] = useState('');
  const [sharedHistory, setSharedHistory] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const resetForm = () => {
    setSelectedId(null);
    setSourceCharId('');
    setTargetCharId('');
    setRelationshipType('ally');
    setCustomType('');
    setLabel('');
    setTrustLevel(0);
    setStatus('active');
    setIsBidirectional(true);
    setDynamicNotes('');
    setSharedHistory('');
    setErrorMsg('');
  };

  const loadRel = (r: CharacterRelationship) => {
    setSelectedId(r.id);
    setSourceCharId(r.source_character_id);
    setTargetCharId(r.target_character_id);
    if (RELATIONSHIP_TYPES.includes(r.relationship_type)) {
      setRelationshipType(r.relationship_type);
      setCustomType('');
    } else {
      setRelationshipType('custom');
      setCustomType(r.relationship_type);
    }
    setLabel(r.label || '');
    setTrustLevel(r.trust_level ?? 0);
    setStatus(r.status || 'active');
    setIsBidirectional(Boolean(r.is_bidirectional));
    setDynamicNotes(r.dynamic_notes || '');
    setSharedHistory(r.shared_history || '');
    setErrorMsg('');
  };

  const saveMut = useMutation({
    mutationFn: () => {
      const resolvedType = relationshipType === 'custom' ? customType.trim() || 'acquaintance' : relationshipType;
      const payload = {
        source_character_id: sourceCharId,
        target_character_id: targetCharId,
        relationship_type: resolvedType,
        label,
        trust_level: trustLevel,
        status,
        is_bidirectional: isBidirectional,
        dynamic_notes: dynamicNotes,
        shared_history: sharedHistory,
      };
      return selectedId
        ? api.updateRelationship(workId, selectedId, payload)
        : api.createRelationship(workId, payload);
    },
    onSuccess: async (res) => {
      setErrorMsg('');
      await qc.invalidateQueries({ queryKey: ['relationships', workId] });
      if (!selectedId) {
        loadRel(res.relationship);
      }
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Failed to save relationship'),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => api.deleteRelationship(workId, id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['relationships', workId] });
      resetForm();
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Failed to delete relationship'),
  });

  const filteredRels = filterCharId
    ? relationships.filter((r) => r.source_character_id === filterCharId || r.target_character_id === filterCharId)
    : relationships;

  const affinityColor = (trust: number) => {
    if (trust >= 4) return 'bg-emerald-500';
    if (trust >= 1) return 'bg-teal-400';
    if (trust === 0) return 'bg-stone-400';
    if (trust >= -4) return 'bg-amber-500';
    return 'bg-red-500';
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-stone-200 bg-white px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-stone-900 text-amber-50 shrink-0">
            <HeartHandshake className="h-4 w-4" />
          </span>
          <div>
            <h2 className="font-serif text-lg font-semibold text-stone-900">Character Relationships</h2>
            <p className="text-xs text-stone-600">
              Track dynamic bonds, rivalries, trust scores, and shared history. Active relationships are fed directly to the Beat Planner, Drafter, and Continuity Validator.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={filterCharId}
            onChange={(e) => setFilterCharId(e.target.value)}
            className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-700"
          >
            <option value="">All characters ({relationships.length})</option>
            {characters.map((c) => (
              <option key={c.id} value={c.id}>
                Filter: {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {characters.length < 2 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          Add at least two characters in the Story Bible tab to create relationships between them.
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 space-y-2">
          <button
            type="button"
            onClick={resetForm}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            New Relationship
          </button>

          {isLoading ? (
            <div className="text-xs text-stone-500 py-4 text-center">Loading relationships...</div>
          ) : filteredRels.length === 0 ? (
            <div className="rounded-xl border border-stone-200 bg-white p-6 text-center text-xs text-stone-500">
              No relationships recorded yet.
            </div>
          ) : (
            <div className="space-y-2 max-h-[600px] overflow-y-auto pr-1">
              {filteredRels.map((r) => {
                const src = charById[r.source_character_id]?.name || r.source_character_id;
                const tgt = charById[r.target_character_id]?.name || r.target_character_id;
                const pct = Math.round(((r.trust_level + 10) / 20) * 100);
                return (
                  <div
                    key={r.id}
                    onClick={() => loadRel(r)}
                    className={`rounded-xl border p-3.5 cursor-pointer transition space-y-2 ${
                      selectedId === r.id
                        ? 'border-stone-900 bg-amber-50/50'
                        : 'border-stone-200 bg-white hover:border-stone-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-medium text-sm text-stone-900 min-w-0">
                        <span className="truncate">{src}</span>
                        {r.is_bidirectional ? (
                          <ArrowLeftRight className="h-3.5 w-3.5 text-stone-400 shrink-0" />
                        ) : (
                          <ArrowRight className="h-3.5 w-3.5 text-stone-400 shrink-0" />
                        )}
                        <span className="truncate">{tgt}</span>
                      </div>
                      <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-stone-700 shrink-0">
                        {r.status}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded bg-amber-100/80 px-1.5 py-0.5 text-[11px] font-medium text-amber-950 capitalize">
                        {r.relationship_type}
                      </span>
                      {r.label && <span className="text-stone-700 font-medium">{r.label}</span>}
                      <span className="ml-auto font-mono text-[11px] text-stone-500">
                        Affinity {r.trust_level > 0 ? `+${r.trust_level}` : r.trust_level}/10
                      </span>
                    </div>

                    <div className="h-1.5 w-full rounded-full bg-stone-100 overflow-hidden">
                      <div className={`h-full ${affinityColor(r.trust_level)}`} style={{ width: `${pct}%` }} />
                    </div>

                    {r.dynamic_notes && <p className="text-xs text-stone-600 line-clamp-2">{r.dynamic_notes}</p>}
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
              {selectedId ? 'Edit Relationship' : 'Create Relationship'}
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

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">Character A (Source) *</label>
              <select
                required
                value={sourceCharId}
                onChange={(e) => setSourceCharId(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm bg-white"
              >
                <option value="">Select character...</option>
                {characters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">Character B (Target) *</label>
              <select
                required
                value={targetCharId}
                onChange={(e) => setTargetCharId(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm bg-white"
              >
                <option value="">Select character...</option>
                {characters
                  .filter((c) => c.id !== sourceCharId)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">Relationship Type</label>
              <select
                value={relationshipType}
                onChange={(e) => setRelationshipType(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm bg-white capitalize"
              >
                {RELATIONSHIP_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
                <option value="custom">Custom...</option>
              </select>
            </div>

            {relationshipType === 'custom' ? (
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">Custom Type</label>
                <input
                  value={customType}
                  onChange={(e) => setCustomType(e.target.value)}
                  placeholder="e.g., handler, blackmailer, ward"
                  className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm bg-white capitalize"
                >
                  {RELATIONSHIP_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {relationshipType === 'custom' && (
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm bg-white capitalize"
                >
                  {RELATIONSHIP_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-stone-600 mb-1">
                Specific Role / Label
              </label>
              <input
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g., Estranged younger sister, Unpaid smuggling debt, Former mentor"
                className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label className="font-medium text-stone-600">Trust / Affinity Level</label>
                <span className="font-mono font-semibold text-stone-800">
                  {trustLevel > 0 ? `+${trustLevel}` : trustLevel} / 10
                </span>
              </div>
              <input
                type="range"
                min={-10}
                max={10}
                step={1}
                value={trustLevel}
                onChange={(e) => setTrustLevel(Number(e.target.value))}
                className="w-full accent-stone-900"
              />
              <div className="flex justify-between text-[10px] text-stone-400">
                <span>-10 (Hostile / Betrayal)</span>
                <span>0 (Neutral)</span>
                <span>+10 (Absolute Trust)</span>
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isBidirectional}
                  onChange={(e) => setIsBidirectional(e.target.checked)}
                />
                Mutual / Bidirectional relationship (uncheck if one-way, e.g. A secretly suspects B)
              </label>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-stone-600 mb-1">Current Dynamic &amp; Friction</label>
              <textarea
                rows={2}
                value={dynamicNotes}
                onChange={(e) => setDynamicNotes(e.target.value)}
                placeholder="How do they behave around each other right now? What leverage, tension, or unspoken rules apply?"
                className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-stone-600 mb-1">Shared History</label>
              <textarea
                rows={2}
                value={sharedHistory}
                onChange={(e) => setSharedHistory(e.target.value)}
                placeholder="Key shared past events or debts shaping this relationship..."
                className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
              />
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
              {saveMut.isPending ? 'Saving...' : selectedId ? 'Update Relationship' : 'Save Relationship'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
