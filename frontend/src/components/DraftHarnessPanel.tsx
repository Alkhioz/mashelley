import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  EyeOff,
  FileText,
  ListChecks,
  MessageSquareWarning,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { MarkdownContent } from './MarkdownContent';
import { CharacterRPGStateEditor } from './CharacterRPGStateEditor';
import {
  clearChapterCharacterStates,
  loadChapterCharacterStates,
  rpgStatesEqual,
  saveChapterCharacterStates,
  seedCharacterRPGState,
} from '../lib/characterStateDb';
import type {
  BeatOutline,
  Chapter,
  Character,
  CharacterRPGState,
  ProposedEvent,
  ProposedStateUpdate,
  SceneEntities,
  ValidationReport,
} from '../types';

export function DraftHarnessPanel({ workId }: { workId: string }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const { t } = usePreferences();

  const { data: chaptersData } = useQuery({
    queryKey: ['chapters', workId],
    queryFn: () => api.listChapters(workId),
  });
  const { data: charsData } = useQuery({
    queryKey: ['characters', workId],
    queryFn: () => api.listCharacters(workId),
  });
  const { data: objsData } = useQuery({
    queryKey: ['objects', workId],
    queryFn: () => api.listObjects(workId),
  });
  const { data: locsData } = useQuery({
    queryKey: ['locations', workId],
    queryFn: () => api.listLocations(workId),
  });
  const { data: truthsData } = useQuery({
    queryKey: ['truths', workId],
    queryFn: () => api.listTruths(workId),
  });

  const chapters = chaptersData?.chapters ?? [];
  const characters = charsData?.characters ?? [];
  const objects = objsData?.objects ?? [];
  const locations = locsData?.locations ?? [];
  const truths = truthsData?.truths ?? [];

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [chapterNumber, setChapterNumber] = useState(1);
  const [title, setTitle] = useState('');
  const [scenePrompt, setScenePrompt] = useState('');
  const [targetWords, setTargetWords] = useState<number>(2000);
  const [content, setContent] = useState('');
  const [sceneEntities, setSceneEntities] = useState<SceneEntities>({
    character_ids: [],
    object_ids: [],
    location_ids: [],
  });
  const [beatOutline, setBeatOutline] = useState<BeatOutline | null>(null);
  const [validationReport, setValidationReport] = useState<ValidationReport | null>(null);
  const [critique, setCritique] = useState<string>('');
  const [summary, setSummary] = useState('');
  const [proposedEvents, setProposedEvents] = useState<ProposedEvent[]>([]);
  const [proposedUpdates, setProposedUpdates] = useState<ProposedStateUpdate[]>([]);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // In-progress RPG states stored in IndexedDB per (workId, chapterId)
  const [draftRPGStates, setDraftRPGStates] = useState<Record<string, CharacterRPGState>>({});
  const [rpgPanelOpen, setRpgPanelOpen] = useState(false);
  const [showAllRpgChars, setShowAllRpgChars] = useState(false);
  const [selectedRpgCharId, setSelectedRpgCharId] = useState<string | null>(null);
  const [commitRpgCharIds, setCommitRpgCharIds] = useState<Record<string, boolean>>({});
  const [truthsPreviewOpen, setTruthsPreviewOpen] = useState(false);

  useEffect(() => {
    if (!selectedId && chapters.length > 0) {
      loadChapter(chapters[chapters.length - 1]);
    }
  }, [chapters.length]);

  useEffect(() => {
    let active = true;
    if (!selectedId) {
      setDraftRPGStates({});
      return;
    }
    loadChapterCharacterStates(workId, selectedId).then((loaded) => {
      if (active) {
        setDraftRPGStates(loaded);
      }
    });
    return () => {
      active = false;
    };
  }, [workId, selectedId]);

  const persistedRPGByChar = useMemo(() => {
    const map: Record<string, CharacterRPGState> = {};
    for (const c of characters) {
      map[c.id] = seedCharacterRPGState(c);
    }
    return map;
  }, [characters]);

  const modifiedCharStates = useMemo(() => {
    const out: Record<string, CharacterRPGState> = {};
    for (const c of characters) {
      const draft = draftRPGStates[c.id];
      const persisted = persistedRPGByChar[c.id];
      if (draft && persisted && !rpgStatesEqual(draft, persisted)) {
        out[c.id] = draft;
      }
    }
    return out;
  }, [characters, draftRPGStates, persistedRPGByChar]);

  const modifiedCharIds = useMemo(() => Object.keys(modifiedCharStates), [modifiedCharStates]);

  useEffect(() => {
    setCommitRpgCharIds((prev) => {
      const next: Record<string, boolean> = {};
      for (const cid of modifiedCharIds) {
        next[cid] = prev[cid] ?? true;
      }
      return next;
    });
  }, [modifiedCharIds.join(',')]);

  const getEffectiveRPGState = (char: Character): CharacterRPGState => {
    return draftRPGStates[char.id] || persistedRPGByChar[char.id] || seedCharacterRPGState(char);
  };

  const updateDraftCharacterRPG = (charId: string, nextState: CharacterRPGState) => {
    if (!selectedId) return;
    setDraftRPGStates((prev) => {
      const next = { ...prev, [charId]: nextState };
      void saveChapterCharacterStates(workId, selectedId, next);
      return next;
    });
  };

  const resetCharacterRPGToDB = (charId: string) => {
    if (!selectedId) return;
    setDraftRPGStates((prev) => {
      const next = { ...prev };
      delete next[charId];
      void saveChapterCharacterStates(workId, selectedId, next);
      return next;
    });
  };

  const resetAllRPGToDB = () => {
    if (!selectedId) return;
    setDraftRPGStates({});
    void clearChapterCharacterStates(workId, selectedId);
  };

  const loadChapter = (ch: Chapter) => {
    setSelectedId(ch.id);
    setChapterNumber(ch.chapter_number);
    setTitle(ch.title);
    setContent(ch.content);
    setSceneEntities(
      ch.scene_entities || { character_ids: [], object_ids: [], location_ids: [] },
    );
    setBeatOutline(ch.beat_outline || null);
    setValidationReport(ch.validation_report || null);
    setSummary(ch.summary || '');
    setProposedEvents(ch.proposed_events || []);
    setProposedUpdates(ch.proposed_state_updates || []);
    setCritique('');
    setStatusMsg('');
    setErrorMsg('');
  };

  const invalidateAll = async () => {
    await qc.invalidateQueries({ queryKey: ['chapters', workId] });
    await qc.invalidateQueries({ queryKey: ['work', workId] });
    await qc.invalidateQueries({ queryKey: ['characters', workId] });
    await qc.invalidateQueries({ queryKey: ['objects', workId] });
    await qc.invalidateQueries({ queryKey: ['locations', workId] });
    await qc.invalidateQueries({ queryKey: ['events', workId] });
    await qc.invalidateQueries({ queryKey: ['truths', workId] });
  };

  const createDraftMut = useMutation({
    mutationFn: () =>
      api.createChapter(workId, {
        chapter_number: chapters.length + 1,
        title: `Chapter ${chapters.length + 1} Draft`,
        content: '',
        scene_entities: { character_ids: [], object_ids: [], location_ids: [] },
      }),
    onSuccess: async (res) => {
      await invalidateAll();
      loadChapter(res.chapter);
    },
  });

  const saveMut = useMutation({
    mutationFn: async () => {
      if (!selectedId) throw new Error('Create or select a chapter first');
      return api.updateChapter(workId, selectedId, {
        chapter_number: chapterNumber,
        title,
        content,
        scene_entities: sceneEntities,
        beat_outline: beatOutline,
        summary,
        proposed_events: proposedEvents,
        proposed_state_updates: proposedUpdates,
      });
    },
    onSuccess: async () => {
      setErrorMsg('');
      setStatusMsg('Draft saved.');
      await invalidateAll();
    },
    onError: (err) => setErrorMsg(err.message),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => api.deleteChapter(workId, id),
    onSuccess: async () => {
      setSelectedId(null);
      setTitle('');
      setContent('');
      await invalidateAll();
    },
  });

  const planBeatMut = useMutation({
    mutationFn: () =>
      api.planBeat(workId, {
        chapter_id: selectedId || undefined,
        chapter_title: title,
        scene_prompt: scenePrompt,
        scene_entities: sceneEntities,
        target_words: targetWords,
        character_state_overrides: modifiedCharStates,
      }),
    onSuccess: async (res) => {
      setErrorMsg('');
      setBeatOutline(res.beat_outline);
      setStatusMsg('Beat outline generated.');
      await invalidateAll();
    },
    onError: (err) => setErrorMsg(err.message),
  });

  const draftMut = useMutation({
    mutationFn: () =>
      api.draftProse(workId, {
        chapter_id: selectedId || undefined,
        chapter_title: title,
        scene_prompt: scenePrompt,
        scene_entities: sceneEntities,
        beat_outline: beatOutline,
        existing_prose: content,
        target_words: targetWords,
        character_state_overrides: modifiedCharStates,
      }),
    onSuccess: async (res) => {
      setErrorMsg('');
      setContent(res.content);
      if (res.beat_outline) {
        setBeatOutline(res.beat_outline);
      }
      setStatusMsg(
        res.segments && res.segments > 1
          ? t('draft.draftedMultiSegment', { segments: res.segments })
          : t('draft.draftedSingle'),
      );
      await invalidateAll();
    },
    onError: (err) => setErrorMsg(err.message),
  });

  const validateMut = useMutation({
    mutationFn: (useLLM: boolean) =>
      api.validateProse(workId, {
        chapter_id: selectedId || undefined,
        scene_entities: sceneEntities,
        content,
        use_llm: useLLM,
        character_state_overrides: modifiedCharStates,
      }),
    onSuccess: async (res) => {
      setErrorMsg('');
      setValidationReport(res.validation_report);
      setStatusMsg(
        res.validation_report.overall_pass
          ? 'Validation passed.'
          : 'Validation flagged issues — review report below.',
      );
      await invalidateAll();
    },
    onError: (err) => setErrorMsg(err.message),
  });

  const critiqueMut = useMutation({
    mutationFn: () =>
      api.critiqueChapter(workId, {
        chapter_title: title,
        scene_entities: sceneEntities,
        content,
        character_state_overrides: modifiedCharStates,
      }),
    onSuccess: (res) => {
      setErrorMsg('');
      setCritique(res.critique);
      setStatusMsg('Peer editor critique ready.');
    },
    onError: (err) => setErrorMsg(err.message),
  });

  const summarizeMut = useMutation({
    mutationFn: () =>
      api.summarizeChapter(workId, {
        chapter_id: selectedId || undefined,
        chapter_number: chapterNumber,
        chapter_title: title,
        scene_entities: sceneEntities,
        content,
        character_state_overrides: modifiedCharStates,
      }),
    onSuccess: async (res) => {
      setErrorMsg('');
      setSummary(res.summary_result.summary);
      setProposedEvents(res.summary_result.proposed_events || []);
      setProposedUpdates(res.summary_result.proposed_state_updates || []);
      setStatusMsg('Summary and canon proposals extracted. Review before approving.');
      await invalidateAll();
    },
    onError: (err) => setErrorMsg(err.message),
  });

  const approveMut = useMutation({
    mutationFn: async () => {
      if (!selectedId) throw new Error('No chapter selected');
      await api.updateChapter(workId, selectedId, {
        chapter_number: chapterNumber,
        title,
        content,
        scene_entities: sceneEntities,
      });
      const commits: Record<string, CharacterRPGState> = {};
      for (const cid of modifiedCharIds) {
        if (commitRpgCharIds[cid] !== false) {
          commits[cid] = modifiedCharStates[cid];
        }
      }
      return api.approveChapter(workId, selectedId, {
        summary,
        proposed_events: proposedEvents,
        proposed_state_updates: proposedUpdates,
        character_rpg_state_commits: Object.keys(commits).length > 0 ? commits : undefined,
      });
    },
    onSuccess: async (res) => {
      setErrorMsg('');
      if (selectedId) {
        await clearChapterCharacterStates(workId, selectedId);
      }
      setDraftRPGStates({});
      setStatusMsg('Chapter approved, RPG character states persisted, and published to the reader index!');
      await invalidateAll();
      loadChapter(res.chapter);
    },
    onError: (err) => setErrorMsg(err.message),
  });

  const unpublishMut = useMutation({
    mutationFn: () => {
      if (!selectedId) throw new Error('No chapter selected');
      return api.unpublishChapter(workId, selectedId);
    },
    onSuccess: async (res) => {
      setStatusMsg('Chapter reverted to draft.');
      await invalidateAll();
      loadChapter(res.chapter);
    },
  });

  const toggleEntity = (key: keyof SceneEntities, id: string) => {
    setSceneEntities((prev) => {
      const exists = prev[key].includes(id);
      return {
        ...prev,
        [key]: exists ? prev[key].filter((x) => x !== id) : [...prev[key], id],
      };
    });
  };

  const selectedChapter = chapters.find((c) => c.id === selectedId);
  const activeHiddenTruths = truths.filter((t) => t.status === 'hidden');
  const writerCfg = user?.writer_config;
  const hasWriterFlavor = Boolean(
    writerCfg &&
      (writerCfg.style_instructions?.trim() ||
        writerCfg.pov_preference?.trim() ||
        writerCfg.tone_notes?.trim() ||
        writerCfg.avoid_notes?.trim()),
  );
  const rpgCharsToDisplay = showAllRpgChars
    ? characters
    : characters.filter(
        (c) => sceneEntities.character_ids.includes(c.id) || Boolean(modifiedCharStates[c.id]),
      );
  const activeRpgChar =
    rpgCharsToDisplay.find((c) => c.id === selectedRpgCharId) || rpgCharsToDisplay[0] || null;
  const busy =
    planBeatMut.isPending ||
    draftMut.isPending ||
    validateMut.isPending ||
    critiqueMut.isPending ||
    summarizeMut.isPending ||
    approveMut.isPending;

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: Chapters & Drafts List */}
      <div className="lg:col-span-3 space-y-3">
        <button
          onClick={() => createDraftMut.mutate()}
          disabled={createDraftMut.isPending}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-stone-900 px-3 py-2 text-xs font-medium text-white hover:bg-stone-800 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          {t('draft.newDraft')}
        </button>

        <div className="space-y-2">
          {chapters.map((ch) => (
            <div
              key={ch.id}
              onClick={() => loadChapter(ch)}
              className={`rounded-xl border p-3 cursor-pointer transition ${
                selectedId === ch.id
                  ? 'border-stone-900 bg-amber-50/50'
                  : 'border-stone-200 bg-white hover:border-stone-400'
              }`}
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono text-stone-500">Ch. {ch.chapter_number}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                    ch.status === 'approved'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {ch.status}
                </span>
              </div>
              <div className="mt-1 font-medium text-sm text-stone-900 truncate">{ch.title}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Right: Workbench */}
      <div className="lg:col-span-9 space-y-6">
        {!selectedId ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-12 text-center text-sm text-stone-500">
            {t('draft.selectOrCreate')}
          </div>
        ) : (
          <>
            {/* Header + Scene Entity Selector */}
            <div className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3">
                <div className="flex items-center gap-3 flex-1 min-w-[240px]">
                  <input
                    type="number"
                    min={1}
                    value={chapterNumber}
                    onChange={(e) => setChapterNumber(Number(e.target.value) || 1)}
                    className="w-16 rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm font-mono"
                  />
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={t('draft.titlePlaceholder')}
                    className="flex-1 rounded-lg border border-stone-300 px-3 py-1.5 text-sm font-medium"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => saveMut.mutate()}
                    disabled={saveMut.isPending}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {t('draft.saveDraft')}
                  </button>
                  <button
                    onClick={() => deleteMut.mutate(selectedId)}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Deterministic Scene Entity Validation Pickers */}
              <div className="grid gap-4 md:grid-cols-3 text-xs">
                <EntityChecklist
                  title={t('draft.sceneCharacters')}
                  emptyText={t('draft.noneInBible')}
                  items={characters.map((c) => ({ id: c.id, label: `${c.name} (${c.status})` }))}
                  selected={sceneEntities.character_ids}
                  onToggle={(id) => toggleEntity('character_ids', id)}
                />
                <EntityChecklist
                  title={t('draft.sceneObjects')}
                  emptyText={t('draft.noneInBible')}
                  items={objects.map((o) => ({ id: o.id, label: `${o.name} (${o.state})` }))}
                  selected={sceneEntities.object_ids}
                  onToggle={(id) => toggleEntity('object_ids', id)}
                />
                <EntityChecklist
                  title={t('draft.sceneLocations')}
                  emptyText={t('draft.noneInBible')}
                  items={locations.map((l) => ({ id: l.id, label: l.name }))}
                  selected={sceneEntities.location_ids}
                  onToggle={(id) => toggleEntity('location_ids', id)}
                />
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <label className="text-xs font-medium text-stone-600">
                    {t('draft.sceneDirection')}
                  </label>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <label className="inline-flex items-center gap-1.5 text-stone-600">
                      <span>{t('draft.targetLength')}</span>
                      <select
                        value={targetWords}
                        onChange={(e) => setTargetWords(Number(e.target.value))}
                        className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-xs font-medium text-stone-800"
                      >
                        <option value={1200}>{t('draft.lenShort')}</option>
                        <option value={2000}>{t('draft.lenWebNovel')}</option>
                        <option value={3000}>{t('draft.lenDetailed')}</option>
                        <option value={4000}>{t('draft.lenLong')}</option>
                      </select>
                    </label>
                  </div>
                </div>
                <textarea
                  rows={2}
                  value={scenePrompt}
                  onChange={(e) => setScenePrompt(e.target.value)}
                  placeholder={t('draft.scenePromptPlaceholder')}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-stone-900 focus:outline-none"
                />
              </div>

              {/* Guardrail & Writer Flavor Status Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50/70 px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setTruthsPreviewOpen((o) => !o)}
                    className="inline-flex items-center gap-1.5 font-medium text-amber-900 hover:underline cursor-pointer"
                  >
                    <EyeOff className="h-3.5 w-3.5" />
                    {t('draft.hiddenTruthsGuarded', { count: activeHiddenTruths.length })}
                  </button>
                  <Link
                    to="/settings/writer"
                    className="inline-flex items-center gap-1.5 font-medium text-stone-700 hover:text-stone-900 hover:underline"
                  >
                    <Sliders className="h-3.5 w-3.5" />
                    {t('draft.writerStyle')} {hasWriterFlavor ? t('draft.writerStyleCustom') : t('draft.writerStyleDefault')}
                  </Link>
                </div>
                <span className="text-[11px] text-stone-500">
                  {modifiedCharIds.length > 0
                    ? t('draft.usingDraftRPG', { count: modifiedCharIds.length })
                    : t('draft.usingPersistedRPG')}
                </span>
              </div>

              {truthsPreviewOpen && activeHiddenTruths.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 text-xs space-y-1.5">
                  <div className="font-semibold text-amber-950">
                    {t('draft.hiddenTruthsGuarded', { count: activeHiddenTruths.length })}
                  </div>
                  {activeHiddenTruths.map((tItem) => (
                    <div key={tItem.id} className="text-amber-900">
                      • <span className="font-medium">{tItem.title}</span>
                      {tItem.foreshadowing_hints ? ` — Hint: ${tItem.foreshadowing_hints}` : ''}
                    </div>
                  ))}
                </div>
              )}

              {/* Collapsible In-Progress Character RPG State Panel (IndexedDB) */}
              <div className="rounded-xl border border-stone-200 bg-stone-50/40">
                <button
                  type="button"
                  onClick={() => setRpgPanelOpen((o) => !o)}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-stone-800 hover:bg-stone-100/70 rounded-xl cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    {rpgPanelOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    <Activity className="h-3.5 w-3.5 text-amber-700" />
                    {t('draft.rpgHeader')}
                    {modifiedCharIds.length > 0 && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                        {modifiedCharIds.length}
                      </span>
                    )}
                  </span>
                  <span className="text-[11px] font-normal text-stone-500">
                    {t('draft.rpgSubtext')}
                  </span>
                </button>

                {rpgPanelOpen && (
                  <div className="border-t border-stone-200 p-3.5 space-y-3 bg-white rounded-b-xl">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <label className="inline-flex items-center gap-1.5 text-stone-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={showAllRpgChars}
                          onChange={(e) => setShowAllRpgChars(e.target.checked)}
                        />
                        {t('draft.rpgShowAll', { count: characters.length })}
                      </label>
                      {modifiedCharIds.length > 0 && (
                        <button
                          type="button"
                          onClick={resetAllRPGToDB}
                          className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100 cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" />
                          {t('draft.rpgResetAll')}
                        </button>
                      )}
                    </div>

                    {rpgCharsToDisplay.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-stone-200 p-4 text-center text-xs text-stone-500">
                        {t('draft.rpgEmpty')}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="flex flex-wrap gap-1.5">
                          {rpgCharsToDisplay.map((c) => {
                            const isDirty = Boolean(modifiedCharStates[c.id]);
                            const isSelected = activeRpgChar?.id === c.id;
                            return (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => setSelectedRpgCharId(c.id)}
                                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                                  isSelected
                                    ? 'border-stone-900 bg-stone-900 text-white'
                                    : 'border-stone-200 bg-stone-50 text-stone-800 hover:border-stone-400'
                                }`}
                              >
                                <span>{c.name}</span>
                                <span
                                  className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                                    isDirty
                                      ? isSelected
                                        ? 'bg-amber-400 text-stone-950'
                                        : 'bg-amber-100 text-amber-900'
                                      : isSelected
                                      ? 'bg-stone-700 text-stone-200'
                                      : 'bg-stone-200 text-stone-600'
                                  }`}
                                >
                                  {isDirty ? 'Modified' : 'DB'}
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        {activeRpgChar && (
                          <div className="rounded-xl border border-stone-200 p-3.5 space-y-3">
                            <div className="flex items-center justify-between border-b border-stone-100 pb-2 text-xs">
                              <div>
                                <span className="font-semibold text-stone-900">{activeRpgChar.name}</span>
                                <span className="ml-2 text-stone-500">
                                  {modifiedCharStates[activeRpgChar.id]
                                    ? 'Modified in Draft (IndexedDB)'
                                    : 'Persisted (DB)'}
                                </span>
                              </div>
                              {modifiedCharStates[activeRpgChar.id] && (
                                <button
                                  type="button"
                                  onClick={() => resetCharacterRPGToDB(activeRpgChar.id)}
                                  className="inline-flex items-center gap-1 text-xs text-stone-600 hover:text-stone-900 cursor-pointer"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                  {t('draft.rpgResetOne')}
                                </button>
                              )}
                            </div>

                            <CharacterRPGStateEditor
                              value={getEffectiveRPGState(activeRpgChar)}
                              onChange={(next) => updateDraftCharacterRPG(activeRpgChar.id, next)}
                              locations={locations}
                              showStatusAndLocation={true}
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Harness Action Bar */}
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  onClick={() => planBeatMut.mutate()}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-stone-50 px-3 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-100 disabled:opacity-50 cursor-pointer"
                >
                  <ClipboardList className="h-3.5 w-3.5" />
                  {planBeatMut.isPending ? t('draft.planning') : t('draft.planBeat')}
                </button>
                <button
                  onClick={() => draftMut.mutate()}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {draftMut.isPending ? t('draft.drafting') : t('draft.draftProse')}
                </button>
                <button
                  onClick={() => validateMut.mutate(true)}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {validateMut.isPending ? t('draft.validating') : t('draft.validateFull')}
                </button>
                <button
                  onClick={() => validateMut.mutate(false)}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50 cursor-pointer"
                >
                  <ListChecks className="h-3.5 w-3.5" />
                  {t('draft.validateDet')}
                </button>
                <button
                  onClick={() => critiqueMut.mutate()}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50 cursor-pointer"
                >
                  <MessageSquareWarning className="h-3.5 w-3.5" />
                  {critiqueMut.isPending ? t('draft.critiquing') : t('draft.critique')}
                </button>
                <button
                  onClick={() => summarizeMut.mutate()}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50 cursor-pointer"
                >
                  <FileText className="h-3.5 w-3.5" />
                  {summarizeMut.isPending ? t('draft.summarizing') : t('draft.summarize')}
                </button>
              </div>

              {statusMsg && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                  {statusMsg}
                </div>
              )}
              {errorMsg && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {errorMsg}
                </div>
              )}
            </div>

            {/* Beat Outline Preview */}
            {beatOutline && (
              <div className="rounded-2xl border border-stone-200 bg-white p-5 space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                  Beat Outline ({beatOutline.beats?.length || 0} beats)
                </h3>
                <p className="text-sm text-stone-800">
                  <span className="font-semibold">Goal:</span> {beatOutline.scene_goal}
                </p>
                {beatOutline.setting_notes && (
                  <p className="text-xs text-stone-600">{beatOutline.setting_notes}</p>
                )}
                <div className="space-y-2">
                  {(beatOutline.beats || []).map((b, i) => (
                    <div key={i} className="rounded-lg border border-stone-200 bg-stone-50/70 p-3 text-xs space-y-1">
                      <div className="font-semibold text-stone-900">
                        Beat {b.order}: {b.focus_actor}
                      </div>
                      <div className="text-stone-700">{b.action}</div>
                      {b.physical_mechanics && (
                        <div className="text-stone-500">Mechanics: {b.physical_mechanics}</div>
                      )}
                      {b.dialogue_subtext && (
                        <div className="text-amber-900">Subtext: {b.dialogue_subtext}</div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Prose Editor */}
            <div className="rounded-2xl border border-stone-200 bg-white p-5 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                  {t('draft.proseHeader')}
                </label>
                <span className="text-xs text-stone-400">
                  {content.trim() ? content.trim().split(/\s+/).length : 0} {t('common.words')}
                </span>
              </div>
              <textarea
                rows={16}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder={t('draft.prosePlaceholder')}
                className="w-full rounded-xl border border-stone-200 bg-[#faf8f5] p-4 font-serif text-base leading-7 text-stone-900 focus:border-stone-900 focus:bg-white focus:outline-none"
              />
            </div>

            {/* Critique Output */}
            {critique && (
              <div className="rounded-2xl border border-stone-200 bg-white p-5 space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                  {t('draft.critiqueHeader')}
                </h3>
                <MarkdownContent content={critique} />
              </div>
            )}

            {/* Validation Report */}
            {validationReport && (
              <div className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                    {t('draft.validationHeader')}
                  </h3>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      validationReport.overall_pass
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-red-100 text-red-800'
                    }`}
                  >
                    {validationReport.overall_pass ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" /> PASS
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="h-3.5 w-3.5" /> ISSUES FOUND
                      </>
                    )}
                  </span>
                </div>

                {validationReport.entity_validations?.length > 0 && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {validationReport.entity_validations.map((ev, i) => (
                      <div
                        key={i}
                        className={`rounded-lg border p-2.5 text-xs ${
                          ev.valid ? 'border-emerald-200 bg-emerald-50/40' : 'border-red-200 bg-red-50/40'
                        }`}
                      >
                        <div className="flex items-center justify-between font-medium">
                          <span>
                            [{ev.entity_type}] {ev.name}
                          </span>
                          <span>{ev.valid ? 'Valid' : 'Invalid'}</span>
                        </div>
                        <div className="text-stone-600 mt-1">{ev.notes}</div>
                      </div>
                    ))}
                  </div>
                )}

                {[...(validationReport.deterministic_checks || []), ...(validationReport.continuity_issues || [])].map(
                  (ci, i) => (
                    <div key={i} className="rounded-lg border border-amber-200 bg-amber-50/50 p-3 text-xs">
                      <div className="font-semibold uppercase text-amber-900">
                        [{ci.severity}] {ci.category}
                      </div>
                      <div className="text-stone-800 mt-0.5">{ci.description}</div>
                      {ci.excerpt && <div className="mt-1 italic text-stone-500">"{ci.excerpt}"</div>}
                    </div>
                  ),
                )}

                {(validationReport.anti_slop_issues || []).map((ai, i) => (
                  <div key={i} className="rounded-lg border border-stone-200 bg-stone-50 p-3 text-xs">
                    <div className="font-semibold text-stone-900">
                      [{ai.severity}] {ai.rule}
                    </div>
                    <div className="text-stone-700 mt-0.5">{ai.description}</div>
                    {ai.excerpt && <div className="mt-1 italic text-stone-500">"{ai.excerpt}"</div>}
                  </div>
                ))}
              </div>
            )}

            {/* Summary, Proposed Canon Updates & Approval */}
            <div className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                {t('draft.summaryApprovalHeader')}
              </h3>

              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">
                  {t('draft.canonSummaryLabel')}
                </label>
                <textarea
                  rows={3}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder={t('draft.canonSummaryPlaceholder')}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
              </div>

              {proposedEvents.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-medium text-stone-700">Proposed Timeline Events</div>
                  {proposedEvents.map((ev, idx) => (
                    <label
                      key={idx}
                      className="flex items-start gap-2.5 rounded-lg border border-stone-200 p-2.5 text-xs cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={ev.accepted}
                        onChange={(e) =>
                          setProposedEvents((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, accepted: e.target.checked } : item)),
                          )
                        }
                        className="mt-0.5"
                      />
                      <div>
                        <div className="font-semibold text-stone-900">
                          {ev.title} {ev.in_world_time ? `(${ev.in_world_time})` : ''}
                        </div>
                        <div className="text-stone-600">{ev.description}</div>
                        {ev.consequences && <div className="text-amber-800 mt-0.5">Consequence: {ev.consequences}</div>}
                      </div>
                    </label>
                  ))}
                </div>
              )}

              {proposedUpdates.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-medium text-stone-700">Proposed Story Bible State Updates</div>
                  {proposedUpdates.map((su, idx) => (
                    <label
                      key={idx}
                      className="flex items-start gap-2.5 rounded-lg border border-stone-200 p-2.5 text-xs cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={su.accepted}
                        onChange={(e) =>
                          setProposedUpdates((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, accepted: e.target.checked } : item)),
                          )
                        }
                        className="mt-0.5"
                      />
                      <div>
                        <div className="font-semibold text-stone-900">
                          [{su.entity_type}] {su.entity_name} · <span className="font-mono">{su.field}</span> →{' '}
                          {su.new_value}
                        </div>
                        <div className="text-stone-600">{su.reason}</div>
                      </div>
                    </label>
                  ))}
                </div>
              )}

              {modifiedCharIds.length > 0 && (
                <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/40 p-3">
                  <div className="text-xs font-semibold text-amber-950">
                    In-Progress RPG Character State Changes to Commit on Publish ({modifiedCharIds.length})
                  </div>
                  <p className="text-[11px] text-amber-900">
                    Checked characters will have their local IndexedDB RPG state persisted to the database when this chapter is approved.
                  </p>
                  {modifiedCharIds.map((cid) => {
                    const ch = characters.find((c) => c.id === cid);
                    const st = modifiedCharStates[cid];
                    if (!ch || !st) return null;
                    return (
                      <label
                        key={cid}
                        className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-white p-2.5 text-xs cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={commitRpgCharIds[cid] !== false}
                          onChange={(e) =>
                            setCommitRpgCharIds((prev) => ({ ...prev, [cid]: e.target.checked }))
                          }
                          className="mt-0.5"
                        />
                        <div className="space-y-0.5">
                          <div className="font-semibold text-stone-900">
                            {ch.name} ({st.status || ch.status}) — {st.health_status || 'Unspecified health'}
                          </div>
                          <div className="text-stone-600">
                            Conditions: {st.conditions.length > 0 ? st.conditions.map((c) => c.name).join(', ') : 'none'}
                            {st.emotional_state ? ` · Mood: ${st.emotional_state}` : ''}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-4">
                <div className="text-xs text-stone-500">
                  {t('draft.statusLabel')}{' '}
                  <span className="font-semibold uppercase text-stone-800">{selectedChapter?.status || 'draft'}</span>
                </div>
                <div className="flex items-center gap-2">
                  {selectedChapter?.status === 'approved' && (
                    <button
                      onClick={() => unpublishMut.mutate()}
                      disabled={unpublishMut.isPending}
                      className="rounded-lg border border-stone-300 px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-100 cursor-pointer"
                    >
                      {t('draft.revertToDraft')}
                    </button>
                  )}
                  <button
                    onClick={() => approveMut.mutate()}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {approveMut.isPending ? t('draft.approving') : t('draft.approvePublish')}
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function EntityChecklist({
  title,
  emptyText,
  items,
  selected,
  onToggle,
}: {
  title: string;
  emptyText: string;
  items: { id: string; label: string }[];
  selected: string[];
  onToggle: (id: string) => void;
}) {
  return (
    <div className="rounded-xl border border-stone-200 p-3">
      <div className="font-semibold text-stone-700 mb-2">{title}</div>
      {items.length === 0 ? (
        <div className="text-stone-400 italic">{emptyText}</div>
      ) : (
        <div className="space-y-1 max-h-32 overflow-y-auto">
          {items.map((it) => (
            <label key={it.id} className="flex items-center gap-2 cursor-pointer text-stone-700">
              <input
                type="checkbox"
                checked={selected.includes(it.id)}
                onChange={() => onToggle(it.id)}
              />
              <span className="truncate">{it.label}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
