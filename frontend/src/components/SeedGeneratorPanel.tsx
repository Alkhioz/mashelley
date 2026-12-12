import { useEffect, useRef, useState } from 'react';
import { Sparkles, Wand2 } from 'lucide-react';
import { api } from '../api/client';
import {
  emptySeedOptions,
  type BibleCharacterDraft,
  type BibleLocationDraft,
  type BibleLoreDraft,
  type BibleObjectDraft,
  type SeedOptions,
  type SeedPlan,
  type Work,
} from '../types';
import { SeedOptionsControls } from './SeedOptionsControls';
import {
  buildCardsFromSeedPlan,
  SeedDraftCards,
  type SeedDraftCard,
  type SeedEntityType,
} from './SeedDraftCards';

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
  const [seedOptions, setSeedOptions] = useState<SeedOptions>(() => emptySeedOptions());
  const [seedPlan, setSeedPlan] = useState<SeedPlan | null>(null);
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
    setSeedOptions(emptySeedOptions());
    setSeedPlan(null);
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
      const { seed } = await api.planBibleSeed(workId, {
        prompt: seedPrompt,
        options: seedOptions,
      });
      if (runIdRef.current !== currentRunId) return;
      setSeedPlan(seed);
      setIsPlanning(false);

      const initial = buildCardsFromSeedPlan(seed, currentRunId);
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

        <SeedOptionsControls value={seedOptions} onChange={setSeedOptions} disabled={isPlanning} />

        {planError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{planError}</div>
        )}
      </div>

      <SeedDraftCards
        seedPlan={seedPlan}
        cards={cards}
        isBatchSaving={isBatchSaving}
        onApproveAllReady={handleApproveAllReady}
        onApproveCard={saveCard}
        onRegenerateCard={(card) => generateSingleDraft(card, runIdRef.current)}
        onDiscardCard={(uid) => patchCard(uid, { status: 'discarded' })}
        onUpdateDraftName={updateDraftName}
      />
    </div>
  );
}
