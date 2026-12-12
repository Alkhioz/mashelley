import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, RefreshCw, Sparkles, Trash2, Wand2 } from 'lucide-react';
import { api } from '../api/client';
import type {
  BibleCharacterDraft,
  BibleLocationDraft,
  BibleLoreDraft,
  BibleObjectDraft,
  SeedPlan,
  Work,
} from '../types';

type SeedEntityType = 'location' | 'character' | 'object' | 'lore';
type CardStatus = 'queued' | 'generating' | 'ready' | 'saving' | 'saved' | 'discarded' | 'error';

interface SeedDraftCard {
  uid: string;
  entityType: SeedEntityType;
  nameHint: string;
  notes: string;
  status: CardStatus;
  error?: string;
  draft?: BibleLocationDraft | BibleCharacterDraft | BibleObjectDraft | BibleLoreDraft;
}

const SECTION_META: { type: SeedEntityType; title: string; emptyLabel: string }[] = [
  { type: 'location', title: 'Locations', emptyLabel: 'No locations in seed.' },
  { type: 'character', title: 'Characters', emptyLabel: 'No characters in seed.' },
  { type: 'object', title: 'Objects', emptyLabel: 'No objects in seed.' },
  { type: 'lore', title: 'Mythology & Folklore', emptyLabel: 'No mythology or folklore entries in seed.' },
];

function buildDefaultSeedPrompt(work?: Work): string {
  if (!work) return '';
  const lines: string[] = [];
  if (work.genre || work.subgenre) {
    lines.push(`Genre: ${[work.genre, work.subgenre].filter(Boolean).join(' · ')}`);
  }
  if (work.language) {
    lines.push(`Language: ${work.language}`);
  }
  if (work.metadata?.notes) {
    lines.push(`Tone & World Notes: ${work.metadata.notes}`);
  }
  if (work.tags && work.tags.length > 0) {
    lines.push(`Tags: ${work.tags.join(', ')}`);
  }
  if (work.synopsis) {
    lines.push(`Synopsis: ${work.synopsis}`);
  }
  return lines.join('\n');
}

export function SeedGeneratorPanel({
  workId,
  work,
  onSaved,
}: {
  workId: string;
  work?: Work;
  onSaved: () => void;
}) {
  const [seedPrompt, setSeedPrompt] = useState(() => buildDefaultSeedPrompt(work));
  const [seedPlan, setSeedPlan] = useState<SeedPlan | null>(null);
  const [showPlanJson, setShowPlanJson] = useState(false);
  const [isPlanning, setIsPlanning] = useState(false);
  const [isBatchSaving, setIsBatchSaving] = useState(false);
  const [planError, setPlanError] = useState('');
  const [cards, setCards] = useState<SeedDraftCard[]>([]);
  const runIdRef = useRef(0);
  const prefilledRef = useRef(Boolean(work));

  useEffect(() => {
    if (work && !prefilledRef.current && !seedPrompt.trim()) {
      const def = buildDefaultSeedPrompt(work);
      if (def) {
        setSeedPrompt(def);
      }
      prefilledRef.current = true;
    }
  }, [work, seedPrompt]);

  const patchCard = (uid: string, patch: Partial<SeedDraftCard>) => {
    setCards((prev) => prev.map((c) => (c.uid === uid ? { ...c, ...patch } : c)));
  };

  const handleReset = () => {
    runIdRef.current += 1;
    setSeedPrompt('');
    setSeedPlan(null);
    setShowPlanJson(false);
    setIsPlanning(false);
    setIsBatchSaving(false);
    setPlanError('');
    setCards([]);
  };

  const generateSingleDraft = async (card: SeedDraftCard, currentRunId: number) => {
    if (runIdRef.current !== currentRunId) return;
    patchCard(card.uid, { status: 'generating', error: undefined });
    const itemPrompt = card.nameHint ? `${card.nameHint}: ${card.notes}` : card.notes;
    try {
      const res = await api.autofillBibleEntity(workId, {
        entity_type: card.entityType,
        prompt: itemPrompt,
        mode: 'create',
      });
      if (runIdRef.current !== currentRunId) return;
      patchCard(card.uid, { status: 'ready', draft: res.data, error: undefined });
    } catch (err) {
      if (runIdRef.current !== currentRunId) return;
      patchCard(card.uid, {
        status: 'error',
        error: err instanceof Error ? err.message : 'Failed to generate draft',
      });
    }
  };

  const handleGenerateSeed = async () => {
    if (!seedPrompt.trim()) return;
    const currentRunId = ++runIdRef.current;
    setIsPlanning(true);
    setPlanError('');
    setSeedPlan(null);
    setCards([]);

    try {
      const { seed } = await api.planBibleSeed(workId, { prompt: seedPrompt });
      if (runIdRef.current !== currentRunId) return;
      setSeedPlan(seed);
      setIsPlanning(false);

      const initial: SeedDraftCard[] = [
        ...(seed.locations ?? []).map((item, idx) => ({
          uid: `location-${idx}-${currentRunId}`,
          entityType: 'location' as const,
          nameHint: item.name_hint,
          notes: item.notes,
          status: 'queued' as const,
        })),
        ...(seed.characters ?? []).map((item, idx) => ({
          uid: `character-${idx}-${currentRunId}`,
          entityType: 'character' as const,
          nameHint: item.name_hint,
          notes: item.notes,
          status: 'queued' as const,
        })),
        ...(seed.objects ?? []).map((item, idx) => ({
          uid: `object-${idx}-${currentRunId}`,
          entityType: 'object' as const,
          nameHint: item.name_hint,
          notes: item.notes,
          status: 'queued' as const,
        })),
        ...(seed.lore ?? []).map((item, idx) => ({
          uid: `lore-${idx}-${currentRunId}`,
          entityType: 'lore' as const,
          nameHint: item.name_hint,
          notes: item.notes,
          status: 'queued' as const,
        })),
      ];
      setCards(initial);

      for (const card of initial) {
        if (runIdRef.current !== currentRunId) break;
        await generateSingleDraft(card, currentRunId);
      }
    } catch (err) {
      if (runIdRef.current !== currentRunId) return;
      setIsPlanning(false);
      setPlanError(err instanceof Error ? err.message : 'Failed to plan story seed');
    }
  };

  const saveCard = async (card: SeedDraftCard): Promise<boolean> => {
    if (!card.draft || card.status !== 'ready') return false;
    patchCard(card.uid, { status: 'saving', error: undefined });
    try {
      switch (card.entityType) {
        case 'location': {
          const d = card.draft as BibleLocationDraft;
          await api.createLocation(workId, d);
          break;
        }
        case 'character': {
          const d = card.draft as BibleCharacterDraft;
          await api.createCharacter(workId, d);
          break;
        }
        case 'object': {
          const d = card.draft as BibleObjectDraft;
          await api.createObject(workId, d);
          break;
        }
        case 'lore': {
          const d = card.draft as BibleLoreDraft;
          await api.createLore(workId, d);
          break;
        }
      }
      patchCard(card.uid, { status: 'saved' });
      onSaved();
      return true;
    } catch (err) {
      patchCard(card.uid, {
        status: 'error',
        error: err instanceof Error ? err.message : 'Failed to save entry',
      });
      return false;
    }
  };

  const handleApproveAllReady = async () => {
    setIsBatchSaving(true);
    const orderedTypes: SeedEntityType[] = ['location', 'character', 'object', 'lore'];
    for (const t of orderedTypes) {
      const matching = cards.filter((c) => c.entityType === t && c.status === 'ready');
      for (const c of matching) {
        await saveCard(c);
      }
    }
    setIsBatchSaving(false);
  };

  const updateDraftName = (uid: string, name: string) => {
    setCards((prev) =>
      prev.map((c) => (c.uid === uid && c.draft ? { ...c, draft: { ...c.draft, name } } : c)),
    );
  };

  const readyCount = cards.filter((c) => c.status === 'ready').length;
  const savedCount = cards.filter((c) => c.status === 'saved').length;
  const generatingCount = cards.filter((c) => c.status === 'generating' || c.status === 'queued').length;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-serif text-lg font-semibold text-stone-900 flex items-center gap-2">
              <Wand2 className="h-4 w-4 text-amber-700" />
              Story Seed Generator
            </h3>
            <p className="text-xs text-stone-600 mt-0.5">
              Describe your world, characters, objects, and folklore in one pitch. The planner builds a JSON seed and
              routes each entity to its Quick Fill assistant for your review and approval.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start">
            {work && (
              <button
                type="button"
                onClick={() => setSeedPrompt(buildDefaultSeedPrompt(work))}
                className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 cursor-pointer"
              >
                Prefill from Work
              </button>
            )}
            {(cards.length > 0 || seedPlan || seedPrompt) && (
              <button
                type="button"
                onClick={handleReset}
                className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 cursor-pointer"
              >
                Reset / Clear
              </button>
            )}
            <button
              type="button"
              disabled={isPlanning || !seedPrompt.trim()}
              onClick={handleGenerateSeed}
              className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {isPlanning ? 'Planning Seed...' : 'Generate Seed & Drafts'}
            </button>
          </div>
        </div>

        <textarea
          rows={4}
          value={seedPrompt}
          onChange={(e) => setSeedPrompt(e.target.value)}
          placeholder="e.g., This is a Latin American gothic sci-fi adventure set in San Marcos, a foggy mining town built over an abandoned subterranean observatory. Characters: Jesús, a 27-year-old mechanic; his missing 25-year-old cousin Valeria, a nurse with brown hair and blue eyes. Objects: a cracked brass astrolabe Jesús carries. Folklore: The Fog Choir, a local superstition about voices heard before someone is forgotten..."
          className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-sm text-stone-900 focus:border-stone-900 focus:outline-none"
        />

        {planError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{planError}</div>
        )}
      </div>

      {seedPlan && (
        <div className="rounded-2xl border border-stone-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs text-stone-600">
              <button
                type="button"
                onClick={() => setShowPlanJson((v) => !v)}
                className="inline-flex items-center gap-1 font-medium text-stone-800 hover:underline cursor-pointer"
              >
                {showPlanJson ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                View Seed Plan JSON
              </button>
              <span>· {cards.length} planned</span>
              {generatingCount > 0 && <span className="text-amber-700">· {generatingCount} generating</span>}
              {readyCount > 0 && <span className="text-emerald-700 font-medium">· {readyCount} ready to approve</span>}
              {savedCount > 0 && <span className="text-stone-900 font-medium">· {savedCount} saved</span>}
            </div>

            {readyCount > 0 && (
              <button
                type="button"
                disabled={isBatchSaving || generatingCount > 0}
                onClick={handleApproveAllReady}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
                {isBatchSaving ? 'Saving...' : `Approve All Ready (${readyCount})`}
              </button>
            )}
          </div>

          {showPlanJson && (
            <pre className="max-h-64 overflow-auto rounded-lg bg-stone-950 p-3 text-[11px] text-stone-100">
              {JSON.stringify(seedPlan, null, 2)}
            </pre>
          )}
        </div>
      )}

      {cards.length > 0 && (
        <div className="space-y-6">
          {SECTION_META.map((sec) => {
            const group = cards.filter((c) => c.entityType === sec.type);
            if (group.length === 0) return null;
            return (
              <div key={sec.type} className="space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                  {sec.title} ({group.length})
                </h4>
                <div className="grid gap-4 md:grid-cols-2">
                  {group.map((card) => (
                    <div
                      key={card.uid}
                      className={`rounded-2xl border p-4 space-y-3 transition ${
                        card.status === 'saved'
                          ? 'border-emerald-300 bg-emerald-50/40'
                          : card.status === 'discarded'
                          ? 'border-stone-200 bg-stone-50 opacity-60'
                          : 'border-stone-200 bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-stone-800 truncate">
                            {card.nameHint || 'Untitled entry'}
                          </div>
                          <p className="mt-0.5 text-xs text-stone-500">{card.notes}</p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            card.status === 'saved'
                              ? 'bg-emerald-100 text-emerald-800'
                              : card.status === 'ready'
                              ? 'bg-sky-100 text-sky-800'
                              : card.status === 'generating' || card.status === 'saving'
                              ? 'bg-amber-100 text-amber-800'
                              : card.status === 'error'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-stone-100 text-stone-600'
                          }`}
                        >
                          {card.status}
                        </span>
                      </div>

                      {card.error && <div className="text-xs text-red-700">{card.error}</div>}

                      {card.draft && card.status !== 'discarded' && (
                        <div className="rounded-xl border border-stone-100 bg-stone-50/70 p-3 space-y-2 text-xs">
                          <div>
                            <label className="block text-[11px] font-medium text-stone-500 mb-0.5">Name</label>
                            <input
                              value={card.draft.name || ''}
                              disabled={card.status === 'saved'}
                              onChange={(e) => updateDraftName(card.uid, e.target.value)}
                              className="w-full rounded-md border border-stone-300 bg-white px-2 py-1 text-xs font-medium text-stone-900 disabled:bg-stone-100"
                            />
                          </div>
                          <DraftPreview entityType={card.entityType} draft={card.draft} />
                        </div>
                      )}

                      {card.status !== 'saved' && card.status !== 'discarded' && (
                        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            disabled={card.status === 'generating' || card.status === 'saving'}
                            onClick={() => patchCard(card.uid, { status: 'discarded' })}
                            className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs text-stone-500 hover:bg-stone-100 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                            Discard
                          </button>
                          <button
                            type="button"
                            disabled={card.status === 'generating' || card.status === 'saving'}
                            onClick={() => generateSingleDraft(card, runIdRef.current)}
                            className="inline-flex items-center gap-1 rounded-md border border-stone-300 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-50 cursor-pointer"
                          >
                            <RefreshCw className="h-3 w-3" />
                            Regenerate
                          </button>
                          <button
                            type="button"
                            disabled={card.status !== 'ready'}
                            onClick={() => saveCard(card)}
                            className="inline-flex items-center gap-1 rounded-md bg-stone-900 px-3 py-1 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
                          >
                            <Check className="h-3 w-3" />
                            Approve &amp; Save
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function DraftPreview({
  entityType,
  draft,
}: {
  entityType: SeedEntityType;
  draft: BibleLocationDraft | BibleCharacterDraft | BibleObjectDraft | BibleLoreDraft;
}) {
  if (entityType === 'character') {
    const d = draft as BibleCharacterDraft;
    const p = d.character_profile;
    return (
      <div className="space-y-1 text-stone-700">
        <div>
          <span className="font-medium">Role:</span> {d.role_in_story || '—'} ·{' '}
          <span className="font-medium">Status:</span> {d.status}
        </div>
        {(p?.identity?.age || p?.identity?.occupation) && (
          <div>
            <span className="font-medium">Identity:</span>{' '}
            {[p.identity.age && `Age ${p.identity.age}`, p.identity.occupation].filter(Boolean).join(' · ')}
          </div>
        )}
        {p?.identity?.appearance && (
          <div>
            <span className="font-medium">Appearance:</span> {p.identity.appearance}
          </div>
        )}
        {p?.social_history?.upbringing && (
          <div>
            <span className="font-medium">Background:</span> {p.social_history.upbringing}
          </div>
        )}
      </div>
    );
  }
  if (entityType === 'location') {
    const d = draft as BibleLocationDraft;
    return (
      <div className="space-y-1 text-stone-700">
        <div>
          <span className="font-medium">State:</span> {d.state || 'intact'}
        </div>
        {d.description && <div>{d.description}</div>}
        {d.sensory_details && (
          <div>
            <span className="font-medium">Sensory:</span> {d.sensory_details}
          </div>
        )}
      </div>
    );
  }
  if (entityType === 'object') {
    const d = draft as BibleObjectDraft;
    return (
      <div className="space-y-1 text-stone-700">
        <div>
          <span className="font-medium">State:</span> {d.state || 'intact'}
          {d.owner_character_id ? ' · Assigned to character inventory' : d.location_id ? ' · Placed at location' : ''}
        </div>
        {d.description && <div>{d.description}</div>}
      </div>
    );
  }
  const d = draft as BibleLoreDraft;
  return (
    <div className="space-y-1 text-stone-700">
      <div>
        <span className="font-medium">Category:</span> {d.category || 'folklore'}
      </div>
      {d.summary && <div>{d.summary}</div>}
      {d.rules_and_limits && (
        <div>
          <span className="font-medium">Rules/Limits:</span> {d.rules_and_limits}
        </div>
      )}
    </div>
  );
}
