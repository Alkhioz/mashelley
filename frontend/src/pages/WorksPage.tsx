import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { BookOpen, Eye, EyeOff, Globe, Plus, Sparkles, Tag, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import type { Work } from '../types';

export function WorksPage() {
  const { user, canWrite } = useAuth();
  const { t } = usePreferences();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['works'],
    queryFn: api.listWorks,
  });

  const togglePubMut = useMutation({
    mutationFn: ({ id, is_published }: { id: string; is_published: boolean }) =>
      api.updateWork(id, { is_published }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['works'] }),
  });

  const deleteWorkMut = useMutation({
    mutationFn: (id: string) => api.deleteWork(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['works'] }),
  });

  const works = data?.works ?? [];

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-stone-200 pb-6 mb-8">
        <div>
          <h1 className="font-serif text-3xl font-semibold text-stone-900">{t('works.title')}</h1>
          <p className="mt-1 text-sm text-stone-600">{t('works.subtitle')}</p>
        </div>

        {canWrite && (
          <Link
            to="/works/new"
            className="inline-flex items-center gap-2 rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 transition self-start sm:self-auto"
          >
            <Plus className="h-4 w-4" />
            {t('works.newWork')}
          </Link>
        )}
      </div>

      {isLoading ? (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-56 rounded-xl border border-stone-200 bg-white/60 animate-pulse" />
          ))}
        </div>
      ) : works.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white/60 p-12 text-center">
          <BookOpen className="mx-auto h-10 w-10 text-stone-400" />
          <h2 className="mt-3 font-serif text-xl font-medium text-stone-800">{t('works.empty')}</h2>
          <p className="mt-1 text-sm text-stone-500">
            {canWrite ? 'Create your first novel to start building its Story Bible and chapters.' : 'No published works are available yet.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {works.map((w: Work) => {
            const canEditWork = Boolean(user && (user.role === 'admin' || w.author_id === user.id));
            return (
              <div
                key={w.id}
                className="group flex flex-col justify-between rounded-xl border border-stone-200 bg-white overflow-hidden shadow-xs hover:border-stone-400 transition"
              >
                <div>
                  {w.has_cover && w.cover_url && (
                    <Link to="/works/$workId" params={{ workId: w.id }} className="block bg-stone-100">
                      <img
                        src={w.cover_url}
                        alt={`${w.title} cover`}
                        className="w-full h-48 object-cover"
                      />
                    </Link>
                  )}

                  <div className="p-6 pb-0">
                    <div className="flex items-center justify-between gap-2 text-xs mb-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100/80 px-2.5 py-0.5 font-medium text-amber-900">
                          <Globe className="h-3 w-3" />
                          {w.language.toUpperCase()}
                        </span>
                        {w.genre && (
                          <span className="rounded-full bg-stone-100 px-2.5 py-0.5 font-medium text-stone-700">
                            {w.genre}
                            {w.subgenre ? ` · ${w.subgenre}` : ''}
                          </span>
                        )}
                        {!w.is_published && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-stone-800 px-2 py-0.5 text-[11px] font-medium text-white">
                            <EyeOff className="h-2.5 w-2.5" />
                            {t('works.unpublished')}
                          </span>
                        )}
                      </div>
                      <span className="uppercase tracking-wider text-[11px] font-medium text-stone-500 shrink-0">{w.status}</span>
                    </div>

                    <Link to="/works/$workId" params={{ workId: w.id }} className="block">
                      <h2 className="font-serif text-2xl font-semibold text-stone-900 group-hover:text-amber-900 transition">
                        {w.title}
                      </h2>
                    </Link>
                    <div className="mt-1 text-xs text-stone-500">
                      {t('works.by')} <span className="font-medium text-stone-700">{w.author_name || w.author_username || 'Unknown'}</span>
                    </div>

                    <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-stone-600">
                      {w.synopsis || 'No synopsis provided yet.'}
                    </p>

                    {w.tags && w.tags.length > 0 && (
                      <div className="mt-4 flex flex-wrap gap-1.5">
                        {w.tags.map((t) => (
                          <span
                            key={t}
                            className="inline-flex items-center gap-1 rounded border border-stone-200 bg-stone-50 px-2 py-0.5 text-[11px] text-stone-600"
                          >
                            <Tag className="h-2.5 w-2.5" />
                            {t}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 px-6 py-4 text-xs">
                  <div className="text-stone-500">
                    <span className="font-semibold text-stone-800">{w.approved_chapter_count}</span> approved chapter
                    {w.approved_chapter_count === 1 ? '' : 's'}
                    {canEditWork && typeof w.draft_chapter_count === 'number' && w.draft_chapter_count > 0 && (
                      <span className="ml-2 text-amber-700">· {w.draft_chapter_count} draft</span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Link
                      to="/works/$workId"
                      params={{ workId: w.id }}
                      className="rounded-md border border-stone-300 px-2.5 py-1 font-medium text-stone-700 hover:bg-stone-100 transition"
                    >
                      {t('works.read')}
                    </Link>
                    {canEditWork && (
                      <>
                        <Link
                          to="/works/$workId/studio"
                          params={{ workId: w.id }}
                          className="inline-flex items-center gap-1 rounded-md bg-stone-900 px-2.5 py-1 font-medium text-white hover:bg-stone-800 transition"
                        >
                          <Sparkles className="h-3 w-3" />
                          {t('works.openStudio')}
                        </Link>
                        <button
                          type="button"
                          title={w.is_published ? 'Unpublish (hide from other users)' : 'Publish work'}
                          disabled={togglePubMut.isPending}
                          onClick={() => togglePubMut.mutate({ id: w.id, is_published: !w.is_published })}
                          className="rounded-md border border-stone-300 p-1.5 text-stone-600 hover:bg-stone-100 cursor-pointer"
                        >
                          {w.is_published ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          title="Delete work"
                          disabled={deleteWorkMut.isPending}
                          onClick={() => {
                            if (window.confirm(`Delete "${w.title}" permanently? This removes all chapters and Story Bible data.`)) {
                              deleteWorkMut.mutate(w.id);
                            }
                          }}
                          className="rounded-md border border-stone-300 p-1.5 text-stone-500 hover:border-red-300 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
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
