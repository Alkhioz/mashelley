import { useState } from 'react';
import { Check, ChevronDown, ChevronRight, Lock, RefreshCw, Trash2 } from 'lucide-react';
import type {
  BibleCharacterDraft,
  BibleLocationDraft,
  BibleLoreDraft,
  BibleObjectDraft,
  SeedPlan,
} from '../types';

export type SeedEntityType = 'location' | 'character' | 'object' | 'lore';
export type CardStatus = 'queued' | 'generating' | 'ready' | 'saving' | 'saved' | 'discarded' | 'error';

export interface SeedDraftCard {
  uid: string;
  entityType: SeedEntityType;
  nameHint: string;
  notes: string;
  status: CardStatus;
  error?: string;
  draft?: BibleLocationDraft | BibleCharacterDraft | BibleObjectDraft | BibleLoreDraft;
}

export const SECTION_META: { type: SeedEntityType; title: string; emptyLabel: string }[] = [
  { type: 'location', title: 'Locations', emptyLabel: 'No locations in seed.' },
  { type: 'character', title: 'Characters', emptyLabel: 'No characters in seed.' },
  { type: 'object', title: 'Objects', emptyLabel: 'No objects in seed.' },
  { type: 'lore', title: 'Mythology & Folklore', emptyLabel: 'No mythology or folklore entries in seed.' },
];

export function buildCardsFromSeedPlan(seed: SeedPlan, runId: number): SeedDraftCard[] {
  return [
    ...(seed.locations ?? []).map((item, idx) => ({
      uid: `location-${idx}-${runId}`,
      entityType: 'location' as const,
      nameHint: item.name_hint,
      notes: item.notes,
      status: 'queued' as const,
    })),
    ...(seed.characters ?? []).map((item, idx) => ({
      uid: `character-${idx}-${runId}`,
      entityType: 'character' as const,
      nameHint: item.name_hint,
      notes: item.notes,
      status: 'queued' as const,
    })),
    ...(seed.objects ?? []).map((item, idx) => ({
      uid: `object-${idx}-${runId}`,
      entityType: 'object' as const,
      nameHint: item.name_hint,
      notes: item.notes,
      status: 'queued' as const,
    })),
    ...(seed.lore ?? []).map((item, idx) => ({
      uid: `lore-${idx}-${runId}`,
      entityType: 'lore' as const,
      nameHint: item.name_hint,
      notes: item.notes,
      status: 'queued' as const,
    })),
  ];
}

export function SeedDraftCards({
  seedPlan,
  cards,
  isBatchSaving,
  approvalLocked = false,
  approvalLockedMessage,
  onApproveAllReady,
  onApproveCard,
  onRegenerateCard,
  onDiscardCard,
  onUpdateDraftName,
}: {
  seedPlan: SeedPlan | null;
  cards: SeedDraftCard[];
  isBatchSaving: boolean;
  approvalLocked?: boolean;
  approvalLockedMessage?: string;
  onApproveAllReady: () => void;
  onApproveCard: (card: SeedDraftCard) => void;
  onRegenerateCard: (card: SeedDraftCard) => void;
  onDiscardCard: (uid: string) => void;
  onUpdateDraftName: (uid: string, name: string) => void;
}) {
  const [showPlanJson, setShowPlanJson] = useState(false);

  const readyCount = cards.filter((c) => c.status === 'ready').length;
  const savedCount = cards.filter((c) => c.status === 'saved').length;
  const generatingCount = cards.filter((c) => c.status === 'generating' || c.status === 'queued').length;

  return (
    <div className="space-y-6">
      {approvalLocked && approvalLockedMessage && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50/70 px-4 py-3 text-xs text-amber-950">
          <Lock className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
          <span>{approvalLockedMessage}</span>
        </div>
      )}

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
                disabled={approvalLocked || isBatchSaving || generatingCount > 0}
                onClick={onApproveAllReady}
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
                              onChange={(e) => onUpdateDraftName(card.uid, e.target.value)}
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
                            onClick={() => onDiscardCard(card.uid)}
                            className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs text-stone-500 hover:bg-stone-100 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                            Discard
                          </button>
                          <button
                            type="button"
                            disabled={card.status === 'generating' || card.status === 'saving'}
                            onClick={() => onRegenerateCard(card)}
                            className="inline-flex items-center gap-1 rounded-md border border-stone-300 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-50 cursor-pointer"
                          >
                            <RefreshCw className="h-3 w-3" />
                            Regenerate
                          </button>
                          <button
                            type="button"
                            disabled={approvalLocked || card.status !== 'ready'}
                            onClick={() => onApproveCard(card)}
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
