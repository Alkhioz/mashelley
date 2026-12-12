import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { ArrowLeft, ChevronLeft, ChevronRight, Type } from 'lucide-react';
import { api } from '../api/client';
import { usePreferences } from '../context/PreferencesContext';

export function ReaderPage() {
  const { workId, chapterId } = useParams({ from: '/works/$workId/chapters/$chapterId' });
  const { t } = usePreferences();
  const [fontSize, setFontSize] = useState<'base' | 'lg' | 'xl'>('lg');

  const { data: workData } = useQuery({
    queryKey: ['work', workId],
    queryFn: () => api.getWork(workId),
  });

  const { data: chaptersData } = useQuery({
    queryKey: ['chapters', workId],
    queryFn: () => api.listChapters(workId),
  });

  const { data: chapterData, isLoading, error } = useQuery({
    queryKey: ['chapter', workId, chapterId],
    queryFn: () => api.getChapter(workId, chapterId),
  });

  const approved = (chaptersData?.chapters ?? []).filter((c) => c.status === 'approved');
  const idx = approved.findIndex((c) => c.id === chapterId);
  const prevChapter = idx > 0 ? approved[idx - 1] : null;
  const nextChapter = idx >= 0 && idx < approved.length - 1 ? approved[idx + 1] : null;

  const sizeClass =
    fontSize === 'base' ? 'text-base leading-7' : fontSize === 'xl' ? 'text-xl leading-9' : 'text-lg leading-8';

  if (isLoading) {
    return <div className="mx-auto max-w-3xl px-4 py-12 text-sm text-stone-500">{t('reader.loading')}</div>;
  }

  if (error || !chapterData?.chapter) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-sm text-red-700">
        {error instanceof Error ? error.message : t('reader.notAvailable')}
      </div>
    );
  }

  const ch = chapterData.chapter;
  const paragraphs = ch.content.split(/\n\s*\n/).filter((p) => p.trim() !== '');

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-8">
      <div className="mb-8 flex items-center justify-between border-b border-stone-200 pb-4">
        <Link
          to="/works/$workId"
          params={{ workId }}
          className="inline-flex items-center gap-1.5 text-sm text-stone-600 hover:text-stone-900"
        >
          <ArrowLeft className="h-4 w-4" />
          {workData?.work.title || 'Index'}
        </Link>

        <div className="flex items-center gap-1 rounded-lg border border-stone-200 bg-white p-1 text-xs">
          <Type className="h-3.5 w-3.5 text-stone-400 mx-1" />
          {(['base', 'lg', 'xl'] as const).map((sz) => (
            <button
              key={sz}
              onClick={() => setFontSize(sz)}
              className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
                fontSize === sz ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-100'
              }`}
            >
              {sz === 'base' ? 'S' : sz === 'lg' ? 'M' : 'L'}
            </button>
          ))}
        </div>
      </div>

      <article className="py-4">
        <div className="text-xs font-semibold uppercase tracking-widest text-stone-400">
          {t('reader.chapter')} {ch.chapter_number}
          {ch.status === 'draft' && (
            <span className="ml-2 rounded bg-amber-100 px-2 py-0.5 text-amber-800">{t('reader.draftPreview')}</span>
          )}
        </div>
        <h1 className="mt-2 font-serif text-3xl sm:text-4xl font-semibold text-stone-900">{ch.title}</h1>

        <div className={`mt-8 font-serif text-stone-800 space-y-5 ${sizeClass}`}>
          {paragraphs.length === 0 ? (
            <p className="italic text-stone-400">{t('reader.emptyProse')}</p>
          ) : (
            paragraphs.map((p, i) => (
              <p key={i} className="whitespace-pre-line">
                {p}
              </p>
            ))
          )}
        </div>
      </article>

      <nav className="mt-14 flex items-center justify-between border-t border-stone-200 pt-6 text-sm">
        {prevChapter ? (
          <Link
            to="/works/$workId/chapters/$chapterId"
            params={{ workId, chapterId: prevChapter.id }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-4 py-2 font-medium text-stone-700 hover:bg-stone-50"
          >
            <ChevronLeft className="h-4 w-4" />
            Ch. {prevChapter.chapter_number}: {prevChapter.title}
          </Link>
        ) : (
          <span />
        )}

        {nextChapter ? (
          <Link
            to="/works/$workId/chapters/$chapterId"
            params={{ workId, chapterId: nextChapter.id }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-4 py-2 font-medium text-white hover:bg-stone-800"
          >
            Ch. {nextChapter.chapter_number}: {nextChapter.title}
            <ChevronRight className="h-4 w-4" />
          </Link>
        ) : (
          <Link
            to="/works/$workId"
            params={{ workId }}
            className="rounded-lg border border-stone-300 bg-white px-4 py-2 font-medium text-stone-700 hover:bg-stone-50"
          >
            {t('reader.backToIndex')}
          </Link>
        )}
      </nav>
    </div>
  );
}
