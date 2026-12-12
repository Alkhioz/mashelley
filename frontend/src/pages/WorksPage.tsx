import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { BookOpen, Eye, EyeOff, Globe, Plus, Sparkles, Tag, Trash2, X } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import type { Work } from '../types';

export function WorksPage() {
  const { user, canWrite } = useAuth();
  const { t } = usePreferences();
  const qc = useQueryClient();
  const [showModal, setShowModal] = useState(false);

  const [title, setTitle] = useState('');
  const [genre, setGenre] = useState('');
  const [subgenre, setSubgenre] = useState('');
  const [language, setLanguage] = useState('en');
  const [status, setStatus] = useState<'ongoing' | 'completed' | 'hiatus' | 'archived'>('ongoing');
  const [synopsis, setSynopsis] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [metaNotes, setMetaNotes] = useState('');
  const [quickPrompt, setQuickPrompt] = useState('');
  const [quickStatus, setQuickStatus] = useState('');
  const [quickError, setQuickError] = useState('');

  const clearQuickFill = () => {
    setQuickPrompt('');
    setQuickStatus('');
    setQuickError('');
  };

  const closeModal = () => {
    setShowModal(false);
    clearQuickFill();
  };

  const { data, isLoading } = useQuery({
    queryKey: ['works'],
    queryFn: api.listWorks,
  });

  const quickFillWork = useMutation({
    mutationFn: () =>
      api.autofillWork({
        prompt: quickPrompt,
        existing:
          title || genre || subgenre || synopsis || tagsRaw || metaNotes
            ? {
                title,
                genre,
                subgenre,
                language,
                synopsis,
                tags: tagsRaw
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean),
                notes: metaNotes,
              }
            : undefined,
      }),
    onSuccess: ({ work }) => {
      setQuickError('');
      setTitle(work.title || title);
      setGenre(work.genre || '');
      setSubgenre(work.subgenre || '');
      setLanguage(work.language === 'es' ? 'es' : 'en');
      setSynopsis(work.synopsis || '');
      setTagsRaw((work.tags ?? []).join(', '));
      setMetaNotes(work.notes || '');
      setQuickStatus('Form populated — review and create.');
    },
    onError: (err) => {
      setQuickStatus('');
      setQuickError(err instanceof Error ? err.message : 'Failed to generate work details');
    },
  });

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
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['works'] });
      setShowModal(false);
      setTitle('');
      setGenre('');
      setSubgenre('');
      setSynopsis('');
      setTagsRaw('');
      setMetaNotes('');
      clearQuickFill();
    },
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
          <button
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 transition cursor-pointer self-start sm:self-auto"
          >
            <Plus className="h-4 w-4" />
            {t('works.newWork')}
          </button>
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

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl border border-stone-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-serif text-xl font-semibold text-stone-900">New Work</h2>
              <button
                onClick={closeModal}
                className="rounded-md p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-950">
                  <Sparkles className="h-3.5 w-3.5 text-amber-700" />
                  Quick Fill with AI (Story Bible Assistant)
                </div>
                <button
                  type="button"
                  disabled={quickFillWork.isPending || !quickPrompt.trim()}
                  onClick={() => quickFillWork.mutate()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-3 py-1 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles className="h-3 w-3" />
                  {quickFillWork.isPending ? 'Generating...' : 'Generate & Fill'}
                </button>
              </div>
              <textarea
                rows={2}
                value={quickPrompt}
                onChange={(e) => setQuickPrompt(e.target.value)}
                placeholder="Describe your novel pitch vaguely (e.g., 'Latin American gothic sci-fi mystery about missing townsfolk in a foggy mountain valley')..."
                className="w-full rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs text-stone-900 focus:border-stone-900 focus:outline-none"
              />
              {quickStatus && <div className="text-xs text-emerald-800">{quickStatus}</div>}
              {quickError && <div className="text-xs text-red-700">{quickError}</div>}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                createWork.mutate();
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

              <div className="grid grid-cols-2 gap-3">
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
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">Language</label>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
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

              {createWork.error && (
                <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                  {createWork.error.message}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeModal}
                  className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createWork.isPending}
                  className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
                >
                  {createWork.isPending ? 'Creating...' : 'Create Work'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
