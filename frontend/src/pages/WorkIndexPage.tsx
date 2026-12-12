import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { ArrowLeft, BookOpen, ChevronRight, EyeOff, Globe, Sparkles, Tag } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';

export function WorkIndexPage() {
  const { workId } = useParams({ from: '/works/$workId' });
  const { user } = useAuth();
  const { t } = usePreferences();

  const { data: workData, isLoading: workLoading } = useQuery({
    queryKey: ['work', workId],
    queryFn: () => api.getWork(workId),
  });

  const { data: chaptersData, isLoading: chaptersLoading } = useQuery({
    queryKey: ['chapters', workId],
    queryFn: () => api.listChapters(workId),
  });

  if (workLoading) {
    return <div className="mx-auto max-w-4xl px-4 py-12 text-sm text-stone-500">{t('workIndex.loading')}</div>;
  }

  const work = workData?.work;
  if (!work) {
    return <div className="mx-auto max-w-4xl px-4 py-12 text-sm text-stone-600">{t('workIndex.notFound')}</div>;
  }

  const canEditWork = Boolean(user && (user.role === 'admin' || work.author_id === user.id));
  const allChapters = chaptersData?.chapters ?? [];
  const approvedChapters = allChapters.filter((c) => c.status === 'approved');
  const draftCount = allChapters.filter((c) => c.status === 'draft').length;

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 py-8">
      <div className="mb-6 flex items-center justify-between">
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-stone-600 hover:text-stone-900">
          <ArrowLeft className="h-4 w-4" />
          {t('workIndex.allWorks')}
        </Link>

        {canEditWork && (
          <Link
            to="/works/$workId/studio"
            params={{ workId: work.id }}
            className="inline-flex items-center gap-2 rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white dark:text-[#1c1917] hover:bg-stone-800 transition"
          >
            <Sparkles className="h-4 w-4" />
            {t('workIndex.openStudio')}
            {draftCount > 0 && (
              <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-xs text-amber-200 dark:bg-stone-900/15 dark:text-[#1c1917]">
                {draftCount} draft{draftCount === 1 ? '' : 's'}
              </span>
            )}
          </Link>
        )}
      </div>

      <section className="rounded-2xl border border-stone-200 bg-white p-6 sm:p-8 shadow-xs mb-8">
        <div className="flex flex-col sm:flex-row gap-6">
          {work.has_cover && work.cover_url && (
            <img
              src={work.cover_url}
              alt={`${work.title} cover`}
              className="w-40 aspect-[2/3] object-cover rounded-xl border border-stone-200 shrink-0 self-start"
            />
          )}
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs mb-3">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 font-medium text-amber-900">
                <Globe className="h-3 w-3" />
                {work.language.toUpperCase()}
              </span>
              {work.genre && (
                <span className="rounded-full bg-stone-100 px-2.5 py-0.5 font-medium text-stone-700">
                  {work.genre}
                  {work.subgenre ? ` · ${work.subgenre}` : ''}
                </span>
              )}
              <span className="rounded-full border border-stone-200 px-2.5 py-0.5 uppercase tracking-wider text-stone-600">
                {work.status}
              </span>
              {!work.is_published && (
                <span className="inline-flex items-center gap-1 rounded-full bg-stone-800 px-2.5 py-0.5 font-medium text-white">
                  <EyeOff className="h-3 w-3" />
                  Unpublished
                </span>
              )}
            </div>

            <h1 className="font-serif text-4xl font-semibold text-stone-900">{work.title}</h1>
            <div className="mt-1.5 text-xs text-stone-500">
              By <span className="font-medium text-stone-700">{work.author_name || work.author_username || 'Unknown'}</span>
            </div>

            {work.synopsis && (
              <p className="mt-4 font-serif text-lg leading-relaxed text-stone-700">{work.synopsis}</p>
            )}

            {work.tags && work.tags.length > 0 && (
              <div className="mt-5 flex flex-wrap gap-2">
                {work.tags.map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs text-stone-600"
                  >
                    <Tag className="h-3 w-3" />
                    {t}
                  </span>
                ))}
              </div>
            )}

            {work.metadata && Object.keys(work.metadata).length > 0 && (
              <div className="mt-5 border-t border-stone-100 pt-4 grid gap-2 sm:grid-cols-2 text-xs text-stone-600">
                {Object.entries(work.metadata).map(([k, v]) => (
                  <div key={k}>
                    <span className="font-semibold uppercase tracking-wider text-stone-400">{k}: </span>
                    <span>{v}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-serif text-2xl font-semibold text-stone-900">{t('workIndex.chapters')}</h2>
          <span className="text-xs text-stone-500">
            {approvedChapters.length}
          </span>
        </div>

        {chaptersLoading ? (
          <div className="text-sm text-stone-500">{t('common.loading')}</div>
        ) : approvedChapters.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-300 bg-white/60 p-10 text-center">
            <BookOpen className="mx-auto h-8 w-8 text-stone-400" />
            <p className="mt-2 text-sm text-stone-600">{t('workIndex.noApprovedChapters')}</p>
          </div>
        ) : (
          <div className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white overflow-hidden">
            {approvedChapters.map((ch) => (
              <Link
                key={ch.id}
                to="/works/$workId/chapters/$chapterId"
                params={{ workId: work.id, chapterId: ch.id }}
                className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-amber-50/40 transition group"
              >
                <div>
                  <div className="text-xs font-medium uppercase tracking-wider text-stone-400">
                    Chapter {ch.chapter_number}
                  </div>
                  <div className="font-serif text-lg font-medium text-stone-900 group-hover:text-amber-900">
                    {ch.title}
                  </div>
                  {ch.summary && (
                    <p className="mt-1 line-clamp-2 text-xs text-stone-500">{ch.summary}</p>
                  )}
                </div>
                <ChevronRight className="h-4 w-4 text-stone-400 group-hover:text-stone-700 shrink-0" />
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
