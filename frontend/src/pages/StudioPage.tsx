import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { ArrowLeft, BookOpen, Eye, EyeOff, Feather, HeartHandshake, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { StoryBiblePanel } from '../components/StoryBiblePanel';
import { DraftHarnessPanel } from '../components/DraftHarnessPanel';
import { RelationshipsPanel } from '../components/RelationshipsPanel';
import { HiddenTruthsPanel } from '../components/HiddenTruthsPanel';

export function StudioPage() {
  const { workId } = useParams({ from: '/works/$workId/studio' });
  const [activeTab, setActiveTab] = useState<'drafts' | 'bible' | 'relationships' | 'truths'>('drafts');
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t } = usePreferences();

  const { data: workData } = useQuery({
    queryKey: ['work', workId],
    queryFn: () => api.getWork(workId),
  });

  const work = workData?.work;
  const canEditWork = Boolean(work && user && (user.role === 'admin' || work.author_id === user.id));

  const togglePubMut = useMutation({
    mutationFn: () => api.updateWork(workId, { is_published: !work?.is_published }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['work', workId] });
      await qc.invalidateQueries({ queryKey: ['works'] });
    },
  });

  const deleteWorkMut = useMutation({
    mutationFn: () => api.deleteWork(workId),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['works'] });
      navigate({ to: '/' });
    },
  });

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-6">
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-200 pb-4">
        <div>
          <Link
            to="/works/$workId"
            params={{ workId }}
            className="inline-flex items-center gap-1.5 text-xs text-stone-500 hover:text-stone-900 mb-1"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t('studio.backToIndex')}
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-stone-900">
              {work?.title || 'Storyteller Studio'}
            </h1>
            {work && !work.is_published && (
              <span className="inline-flex items-center gap-1 rounded-full bg-stone-800 px-2.5 py-0.5 text-[11px] font-medium text-white">
                <EyeOff className="h-3 w-3" />
                {t('works.unpublished')}
              </span>
            )}
          </div>
          {work && (
            <div className="text-xs text-stone-500 mt-0.5">
              Author: {work.author_name || work.author_username}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          {canEditWork && (
            <>
              <button
                type="button"
                disabled={togglePubMut.isPending}
                onClick={() => togglePubMut.mutate()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 cursor-pointer"
              >
                {work?.is_published ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {work?.is_published ? t('works.unpublish') : t('works.publish')}
              </button>
              <button
                type="button"
                disabled={deleteWorkMut.isPending}
                onClick={() => {
                  if (window.confirm(t('works.deleteConfirm', { title: work?.title || '' }))) {
                    deleteWorkMut.mutate();
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {t('studio.deleteWork')}
              </button>
            </>
          )}

          <div className="inline-flex flex-wrap rounded-xl border border-stone-200 bg-white p-1">
            <button
              onClick={() => setActiveTab('drafts')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                activeTab === 'drafts' ? 'bg-stone-900 text-white' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Feather className="h-3.5 w-3.5" />
              {t('studio.tab.drafts')}
            </button>
            <button
              onClick={() => setActiveTab('bible')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                activeTab === 'bible' ? 'bg-stone-900 text-white' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              {t('studio.tab.bible')}
            </button>
            <button
              onClick={() => setActiveTab('relationships')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                activeTab === 'relationships' ? 'bg-stone-900 text-white' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <HeartHandshake className="h-3.5 w-3.5" />
              {t('studio.tab.relationships')}
            </button>
            <button
              onClick={() => setActiveTab('truths')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                activeTab === 'truths' ? 'bg-stone-900 text-white' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <EyeOff className="h-3.5 w-3.5" />
              {t('studio.tab.truths')}
            </button>
          </div>
        </div>
      </div>

      {activeTab === 'drafts' && <DraftHarnessPanel workId={workId} />}
      {activeTab === 'bible' && <StoryBiblePanel workId={workId} />}
      {activeTab === 'relationships' && <RelationshipsPanel workId={workId} />}
      {activeTab === 'truths' && <HiddenTruthsPanel workId={workId} />}
    </div>
  );
}
