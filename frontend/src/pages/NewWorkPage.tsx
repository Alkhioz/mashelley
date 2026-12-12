import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeft, ArrowRight, CheckCircle2, Lock, Sparkles, Wand2 } from 'lucide-react';
import { api } from '../api/client';
import { SeedDraftCards, buildCardsFromSeedPlan, type SeedDraftCard, type SeedEntityType } from '../components/SeedDraftCards';
import { SeedOptionsControls } from '../components/SeedOptionsControls';
import { usePreferences } from '../context/PreferencesContext';
import {
  defaultNewWorkSeedOptions,
  type BibleCharacterDraft,
  type BibleLocationDraft,
  type BibleLoreDraft,
  type BibleObjectDraft,
  type SeedOptions,
  type SeedPlan,
  type Work,
  type WorkDraft,
} from '../types';

export function NewWorkPage() {
  const { t } = usePreferences();
  const qc = useQueryClient();
  const navigate = useNavigate();

  // One-Seed generator state
  const [seedPrompt, setSeedPrompt] = useState('');
  const [pregenerateBible, setPregenerateBible] = useState(true);
  const [seedOptions, setSeedOptions] = useState<SeedOptions>(() => defaultNewWorkSeedOptions());
  const [isAutofillingWork, setIsAutofillingWork] = useState(false);
  const [isPlanningSeed, setIsPlanningSeed] = useState(false);
  const [seedError, setSeedError] = useState('');
  const [seedStatus, setSeedStatus] = useState('');
  const [seedPlan, setSeedPlan] = useState<SeedPlan | null>(null);
  const [cards, setCards] = useState<SeedDraftCard[]>([]);
  const [isBatchSaving, setIsBatchSaving] = useState(false);
  const runIdRef = useRef(0);

  // Step 1: Work Metadata state
  const [title, setTitle] = useState('');
  const [genre, setGenre] = useState('');
  const [subgenre, setSubgenre] = useState('');
  const [language, setLanguage] = useState<'en' | 'es'>('en');
  const [status, setStatus] = useState<Work['status']>('ongoing');
  const [synopsis, setSynopsis] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [metaNotes, setMetaNotes] = useState('');

  const [createdWork, setCreatedWork] = useState<Work | null>(null);
  const [updatedBanner, setUpdatedBanner] = useState(false);

  const buildCurrentWorkDraft = (overrides?: Partial<WorkDraft>): WorkDraft => ({
    title: overrides?.title ?? title,
    genre: overrides?.genre ?? genre,
    subgenre: overrides?.subgenre ?? subgenre,
    language: overrides?.language ?? language,
    synopsis: overrides?.synopsis ?? synopsis,
    tags:
      overrides?.tags ??
      tagsRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    notes: overrides?.notes ?? metaNotes,
  });

  const patchCard = (uid: string, patch: Partial<SeedDraftCard>) => {
    setCards((prev) => prev.map((c) => (c.uid === uid ? { ...c, ...patch } : c)));
  };

  const generateSingleDraft = async (
    card: SeedDraftCard,
    currentRunId: number,
    workDraftSnapshot: WorkDraft,
    targetWorkId?: string,
  ) => {
    if (runIdRef.current !== currentRunId) return;
    patchCard(card.uid, { status: 'generating', error: undefined });
    const itemPrompt = card.nameHint ? `${card.nameHint}: ${card.notes}` : card.notes;
    try {
      const res = targetWorkId
        ? await api.autofillBibleEntity(targetWorkId, {
            entity_type: card.entityType,
            prompt: itemPrompt,
            mode: 'create',
          })
        : await api.autofillBibleEntityPreview({
            work: workDraftSnapshot,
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

  const handleGenerateFromSeed = async () => {
    if (!seedPrompt.trim()) return;
    const currentRunId = ++runIdRef.current;
    setSeedError('');
    setSeedStatus('');
    setIsAutofillingWork(true);
    setIsPlanningSeed(false);
    if (!createdWork) {
      setSeedPlan(null);
      setCards([]);
    }

    let nextWorkDraft = buildCurrentWorkDraft();

    try {
      const existingTags = tagsRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const hasExisting = Boolean(title || genre || subgenre || synopsis || tagsRaw || metaNotes);

      const { work } = await api.autofillWork({
        prompt: seedPrompt,
        existing: hasExisting
          ? {
              title,
              genre,
              subgenre,
              language,
              synopsis,
              tags: existingTags,
              notes: metaNotes,
            }
          : undefined,
      });
      if (runIdRef.current !== currentRunId) return;

      const resolvedLang: 'en' | 'es' = work.language === 'es' ? 'es' : 'en';
      const resolvedTitle = work.title || title;
      const resolvedGenre = work.genre || '';
      const resolvedSubgenre = work.subgenre || '';
      const resolvedSynopsis = work.synopsis || '';
      const resolvedTags = work.tags ?? [];
      const resolvedNotes = work.notes || '';

      setTitle(resolvedTitle);
      setGenre(resolvedGenre);
      setSubgenre(resolvedSubgenre);
      setLanguage(resolvedLang);
      setSynopsis(resolvedSynopsis);
      setTagsRaw(resolvedTags.join(', '));
      setMetaNotes(resolvedNotes);
      setIsAutofillingWork(false);

      nextWorkDraft = {
        title: resolvedTitle,
        genre: resolvedGenre,
        subgenre: resolvedSubgenre,
        language: resolvedLang,
        synopsis: resolvedSynopsis,
        tags: resolvedTags,
        notes: resolvedNotes,
      };

      if (!pregenerateBible) {
        setSeedStatus('Work metadata populated — review and accept Step 1.');
        return;
      }

      setIsPlanningSeed(true);
      setSeedStatus('Work metadata populated — planning initial Story Bible...');

      const activeWorkId = createdWork?.id;
      const { seed } = activeWorkId
        ? await api.planBibleSeed(activeWorkId, { prompt: seedPrompt, options: seedOptions })
        : await api.planBibleSeedPreview({
            work: nextWorkDraft,
            prompt: seedPrompt,
            options: seedOptions,
          });
      if (runIdRef.current !== currentRunId) return;

      setSeedPlan(seed);
      setIsPlanningSeed(false);

      const initial = buildCardsFromSeedPlan(seed, currentRunId);
      setCards(initial);
      setSeedStatus(
        createdWork
          ? 'Story Bible drafts generated — review and approve below.'
          : 'Work metadata and Story Bible drafts populated — accept Step 1 to unlock approving entries.',
      );

      for (const card of initial) {
        if (runIdRef.current !== currentRunId) break;
        await generateSingleDraft(card, currentRunId, nextWorkDraft, activeWorkId);
      }
    } catch (err) {
      if (runIdRef.current !== currentRunId) return;
      setIsAutofillingWork(false);
      setIsPlanningSeed(false);
      setSeedStatus('');
      setSeedError(err instanceof Error ? err.message : 'Failed to generate from seed');
    }
  };

  const handleReset = () => {
    runIdRef.current += 1;
    setSeedPrompt('');
    setSeedOptions(defaultNewWorkSeedOptions());
    setIsAutofillingWork(false);
    setIsPlanningSeed(false);
    setSeedError('');
    setSeedStatus('');
    setSeedPlan(null);
    setCards([]);
    if (!createdWork) {
      setTitle('');
      setGenre('');
      setSubgenre('');
      setLanguage('en');
      setStatus('ongoing');
      setSynopsis('');
      setTagsRaw('');
      setMetaNotes('');
    }
  };

  const createWork = useMutation({
    mutationFn: () =>
      api.createWork({
        title,
        genre,
        subgenre,
        language,
        status,
        synopsis,
        tags: tagsRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        metadata: metaNotes.trim() ? { notes: metaNotes.trim() } : {},
      }),
    onSuccess: async ({ work }) => {
      await qc.invalidateQueries({ queryKey: ['works'] });
      if (cards.length === 0 && !isPlanningSeed) {
        void navigate({ to: '/works/$workId/studio', params: { workId: work.id } });
        return;
      }
      setCreatedWork(work);
      setUpdatedBanner(false);
    },
  });

  const updateWork = useMutation({
    mutationFn: () =>
      api.updateWork(createdWork!.id, {
        title,
        genre,
        subgenre,
        language,
        status,
        synopsis,
        tags: tagsRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        metadata: metaNotes.trim() ? { notes: metaNotes.trim() } : {},
      }),
    onSuccess: async ({ work }) => {
      setCreatedWork(work);
      setUpdatedBanner(true);
      await qc.invalidateQueries({ queryKey: ['works'] });
    },
  });

  const saveCard = async (card: SeedDraftCard): Promise<boolean> => {
    if (!createdWork || !card.draft || card.status !== 'ready') return false;
    patchCard(card.uid, { status: 'saving', error: undefined });
    try {
      switch (card.entityType) {
        case 'location': {
          await api.createLocation(createdWork.id, card.draft as BibleLocationDraft);
          break;
        }
        case 'character': {
          await api.createCharacter(createdWork.id, card.draft as BibleCharacterDraft);
          break;
        }
        case 'object': {
          await api.createObject(createdWork.id, card.draft as BibleObjectDraft);
          break;
        }
        case 'lore': {
          await api.createLore(createdWork.id, card.draft as BibleLoreDraft);
          break;
        }
      }
      patchCard(card.uid, { status: 'saved' });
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
    if (!createdWork) return;
    setIsBatchSaving(true);
    const orderedTypes: SeedEntityType[] = ['location', 'character', 'object', 'lore'];
    for (const entityType of orderedTypes) {
      const matching = cards.filter((c) => c.entityType === entityType && c.status === 'ready');
      for (const card of matching) {
        await saveCard(card);
      }
    }
    setIsBatchSaving(false);
  };

  const updateDraftName = (uid: string, name: string) => {
    setCards((prev) =>
      prev.map((c) => (c.uid === uid && c.draft ? { ...c, draft: { ...c.draft, name } } : c)),
    );
  };

  const isSeeding = isAutofillingWork || isPlanningSeed;
  const showBibleSection = isPlanningSeed || Boolean(seedPlan) || cards.length > 0;
  const savedCount = cards.filter((c) => c.status === 'saved').length;

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 space-y-6">
      <div className="border-b border-stone-200 pb-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 hover:text-stone-900 mb-3"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t('newWork.backToWorks')}
        </Link>
        <h1 className="font-serif text-3xl font-semibold text-stone-900">{t('newWork.title')}</h1>
        <p className="mt-1 text-sm text-stone-600 max-w-3xl">{t('newWork.subtitle')}</p>
      </div>

      {/* One-Seed Story Starter */}
      <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-lg font-semibold text-stone-900 flex items-center gap-2">
              <Wand2 className="h-4 w-4 text-amber-700" />
              {t('newWork.seedTitle')}
            </h2>
            <p className="text-xs text-stone-600 mt-0.5">{t('newWork.seedSubtitle')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start shrink-0">
            {(cards.length > 0 || seedPlan || seedPrompt || title || synopsis) && !createdWork && (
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
              disabled={isSeeding || !seedPrompt.trim()}
              onClick={handleGenerateFromSeed}
              className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {isSeeding
                ? t('newWork.generating')
                : pregenerateBible
                ? t('newWork.generateBoth')
                : t('newWork.generateMetaOnly')}
            </button>
          </div>
        </div>

        <textarea
          rows={3}
          value={seedPrompt}
          onChange={(e) => setSeedPrompt(e.target.value)}
          placeholder={t('newWork.seedPlaceholder')}
          className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-sm text-stone-900 focus:border-stone-900 focus:outline-none"
        />

        <label className="inline-flex items-center gap-2 text-xs font-medium text-stone-800 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={pregenerateBible}
            onChange={(e) => setPregenerateBible(e.target.checked)}
            className="h-4 w-4 rounded border-stone-300 text-stone-900 focus:ring-stone-900"
          />
          {t('newWork.pregenerateToggle')}
        </label>

        {pregenerateBible && (
          <SeedOptionsControls value={seedOptions} onChange={setSeedOptions} disabled={isSeeding} />
        )}

        {seedStatus && <div className="text-xs text-emerald-800">{seedStatus}</div>}
        {seedError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{seedError}</div>
        )}
      </div>

      {/* Step 1: Work Metadata */}
      <section className="rounded-2xl border border-stone-200 bg-white p-6 space-y-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-4">
          <div className="flex items-center gap-2.5">
            <span className="rounded-full bg-stone-900 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white">
              {t('newWork.step1Badge')}
            </span>
            <h2 className="font-serif text-xl font-semibold text-stone-900">{t('newWork.step1Title')}</h2>
          </div>
          {createdWork ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {t('newWork.step1Accepted')}
            </span>
          ) : (
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-900">
              {t('newWork.step1Required')}
            </span>
          )}
        </div>

        {createdWork && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-950">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
              <span>{t('newWork.createdBanner', { title: createdWork.title })}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link
                to="/works/$workId"
                params={{ workId: createdWork.id }}
                className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 font-medium text-stone-800 hover:bg-stone-100"
              >
                {t('newWork.viewIndex')}
              </Link>
              <Link
                to="/works/$workId/studio"
                params={{ workId: createdWork.id }}
                className="inline-flex items-center gap-1 rounded-lg bg-stone-900 px-3 py-1.5 font-medium text-white hover:bg-stone-800"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {t('newWork.openStudio')}
              </Link>
            </div>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (createdWork) {
              updateWork.mutate();
            } else {
              createWork.mutate();
            }
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">Title *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
              placeholder="e.g. The Harbor Ledger"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Genre</label>
              <input
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                placeholder="Noir, Sci-Fi, Literary..."
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Subgenre</label>
              <input
                value={subgenre}
                onChange={(e) => setSubgenre(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                placeholder="Procedural, Hard SF..."
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value === 'es' ? 'es' : 'en')}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm bg-white focus:border-stone-900 focus:outline-none"
              >
                <option value="en">English (en)</option>
                <option value="es">Spanish / Español (es — Raya)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as Work['status'])}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm bg-white focus:border-stone-900 focus:outline-none"
              >
                <option value="ongoing">Ongoing</option>
                <option value="completed">Completed</option>
                <option value="hiatus">Hiatus</option>
                <option value="archived">Archived</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">Synopsis</label>
            <textarea
              rows={3}
              value={synopsis}
              onChange={(e) => setSynopsis(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
              placeholder="Premise, stakes, and setting..."
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Tags (comma separated)</label>
              <input
                value={tagsRaw}
                onChange={(e) => setTagsRaw(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                placeholder="maritime, mystery, 1920s"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Tone / World Metadata Notes</label>
              <input
                value={metaNotes}
                onChange={(e) => setMetaNotes(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                placeholder="POV, era, technology constraints..."
              />
            </div>
          </div>

          {(createWork.error || updateWork.error) && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
              {(createWork.error || updateWork.error)?.message}
            </div>
          )}

          {updatedBanner && (
            <div className="text-xs text-emerald-800">Work metadata updated.</div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            {!createdWork && (
              <Link
                to="/"
                className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100"
              >
                {t('common.cancel')}
              </Link>
            )}
            <button
              type="submit"
              disabled={createWork.isPending || updateWork.isPending}
              className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
            >
              {createdWork
                ? updateWork.isPending
                  ? t('newWork.updatingWork')
                  : t('newWork.updateMetadata')
                : createWork.isPending
                ? t('newWork.creatingWork')
                : t('newWork.acceptCreate')}
            </button>
          </div>
        </form>
      </section>

      {/* Step 2: Pre-generated Story Bible */}
      {showBibleSection && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="rounded-full bg-stone-900 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white">
                {t('newWork.step2Badge')}
              </span>
              <h2 className="font-serif text-xl font-semibold text-stone-900">{t('newWork.step2Title')}</h2>
            </div>
            {createdWork ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {t('newWork.step2Unlocked')}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-900">
                <Lock className="h-3 w-3" />
                {t('newWork.step2Locked')}
              </span>
            )}
          </div>

          {isPlanningSeed && cards.length === 0 ? (
            <div className="rounded-2xl border border-stone-200 bg-white p-6 text-xs text-stone-500 animate-pulse">
              Planning initial Story Bible cast, locations, objects, and mythology...
            </div>
          ) : (
            <SeedDraftCards
              seedPlan={seedPlan}
              cards={cards}
              isBatchSaving={isBatchSaving}
              approvalLocked={!createdWork}
              approvalLockedMessage={t('newWork.lockedMessage')}
              onApproveAllReady={handleApproveAllReady}
              onApproveCard={saveCard}
              onRegenerateCard={(card) =>
                generateSingleDraft(card, runIdRef.current, buildCurrentWorkDraft(), createdWork?.id)
              }
              onDiscardCard={(uid) => patchCard(uid, { status: 'discarded' })}
              onUpdateDraftName={updateDraftName}
            />
          )}

          {createdWork && savedCount > 0 && (
            <div className="flex justify-end pt-2">
              <Link
                to="/works/$workId/studio"
                params={{ workId: createdWork.id }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800"
              >
                {t('newWork.continueStudio')}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
