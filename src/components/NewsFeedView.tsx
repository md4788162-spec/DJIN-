import { useState } from 'react';
import { ArrowUpRight, Newspaper, RefreshCw, WifiOff } from 'lucide-react';
import { isOfflineErrorText, OFFLINE_ERROR_MESSAGE } from '../lib/networkError';
import type { NewsArticle } from '../types/radarMatch';

interface NewsFeedViewProps {
  articles: NewsArticle[];
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
  fetchedAt?: string | null;
}

function formatNewsDate(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  const diffMin = Math.round((Date.now() - ts) / 60000);
  const shortDate = new Date(ts).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
  });
  if (diffMin >= 0 && diffMin < 60) {
    return `${shortDate} · ${diffMin <= 1 ? "À l'instant" : `Il y a ${diffMin} min`}`;
  }
  const diffHr = Math.round(diffMin / 60);
  if (diffHr >= 1 && diffHr < 12) {
    return `${shortDate} · Il y a ${diffHr} h`;
  }
  return shortDate;
}

export function NewsFeedView({
  articles,
  isLoading,
  error,
  onRefresh,
  fetchedAt,
}: NewsFeedViewProps) {
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [selectedSource, setSelectedSource] = useState<'all' | 'flashscore'>('all');

  const filteredArticles =
    selectedSource === 'flashscore'
      ? articles.filter((a) => a.source.toLowerCase().includes('flashscore'))
      : articles;

  const flashscoreCount = articles.filter((a) =>
    a.source.toLowerCase().includes('flashscore')
  ).length;

  return (
    <div className="space-y-5">
      {/* Header matching model layout */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Actualités
            </h1>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold text-blue-700 dark:text-sky-400">
              <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" aria-hidden="true" />
              <span>TEMPS RÉEL</span>
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Flux Flashscore en direct · {articles.length} dépêches sportives
            {fetchedAt
              ? ` · MàJ ${new Date(fetchedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
              : ''}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {flashscoreCount > 0 && (
            <div className="inline-flex items-center p-1 bg-[#EFF5FF] dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-xl">
              <button
                type="button"
                onClick={() => setSelectedSource('all')}
                className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors ${
                  selectedSource === 'all'
                    ? 'bg-blue-600 text-white dark:bg-blue-500'
                    : 'text-slate-600 dark:text-slate-400 hover:text-blue-700 dark:hover:text-white'
                }`}
              >
                Tout ({articles.length})
              </button>
              <button
                type="button"
                onClick={() => setSelectedSource('flashscore')}
                className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors ${
                  selectedSource === 'flashscore'
                    ? 'bg-blue-600 text-white dark:bg-blue-500'
                    : 'text-slate-600 dark:text-slate-400 hover:text-blue-700 dark:hover:text-white'
                }`}
              >
                Flashscore ({flashscoreCount})
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-blue-200 dark:border-blue-500/20 bg-white dark:bg-[#0B172E] text-slate-700 dark:text-slate-200 hover:border-blue-500/45 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Actualiser</span>
          </button>
        </div>
      </div>

      {error && articles.length === 0 ? (
        <div className="bg-white dark:bg-[#0B172E] border border-red-200 dark:border-red-900/60 rounded-2xl p-8 text-center">
          {isOfflineErrorText(error) ? (
            <div className="inline-flex flex-col items-center gap-2">
              <WifiOff className="w-6 h-6 text-slate-400" aria-hidden="true" />
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {OFFLINE_ERROR_MESSAGE}
              </p>
            </div>
          ) : (
            <>
              <p className="text-sm font-semibold text-red-700 dark:text-red-400">
                Impossible de charger les actualités Flashscore
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{error}</p>
            </>
          )}
          <button
            type="button"
            onClick={onRefresh}
            className="mt-4 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 dark:bg-blue-500 text-white hover:bg-blue-500 dark:hover:bg-blue-400"
          >
            Réessayer
          </button>
        </div>
      ) : isLoading && articles.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="bg-white dark:bg-[#0D131C] border border-slate-200 dark:border-white/10 rounded-2xl overflow-hidden animate-pulse"
            >
              <div className="aspect-video w-full bg-slate-200 dark:bg-white/5" />
              <div className="p-4 space-y-2.5">
                <div className="h-4 w-5/6 bg-slate-200 dark:bg-white/10 rounded" />
                <div className="h-3 w-full bg-slate-100 dark:bg-white/5 rounded" />
                <div className="h-3 w-16 bg-slate-100 dark:bg-white/5 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredArticles.map((article) => {
            const hasImage = Boolean(article.imageUrl) && !failedImages[article.id];

            return (
              <a
                key={article.id}
                href={article.link}
                target="_blank"
                rel="noopener noreferrer"
                className="group bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 hover:border-blue-500/50 dark:hover:border-sky-400/40 rounded-2xl overflow-hidden flex flex-col transition-all duration-200 shadow-sm hover:shadow-md"
              >
                {/* Clean 16:9 image header with bottom-left source pill matching model screenshot */}
                <div className="relative aspect-video w-full bg-slate-900 overflow-hidden shrink-0">
                  {hasImage ? (
                    <img
                      src={article.imageUrl!}
                      alt={article.title}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [article.id]: true }))
                      }
                      className="w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-[#1D4ED8] via-[#0F2A5C] to-[#060E1E] flex items-center justify-center">
                      <Newspaper className="w-9 h-9 text-sky-300/60" aria-hidden="true" />
                    </div>
                  )}

                  {/* Subtle bottom scrim for badge contrast */}
                  <div
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/65 via-black/20 to-transparent"
                    aria-hidden="true"
                  />

                  <span className="absolute left-3 bottom-2.5 inline-flex items-center px-2.5 py-1 rounded-full bg-black/65 backdrop-blur-md text-white text-[10px] font-bold uppercase tracking-wider border border-white/15">
                    {article.source}
                  </span>
                </div>

                {/* Editorial card content matching model screenshot */}
                <div className="p-4 flex flex-col justify-between flex-1 gap-3">
                  <div className="space-y-1.5">
                    <h3 className="font-display text-[15px] sm:text-base font-bold text-slate-900 dark:text-white leading-snug line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-sky-400 transition-colors">
                      {article.title}
                    </h3>
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400 line-clamp-2">
                      {article.summary}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono tabular-nums">
                      {formatNewsDate(article.publishedAt)}
                    </span>
                    <ArrowUpRight
                      className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-sky-400 transition-colors shrink-0"
                      aria-hidden="true"
                    />
                  </div>
                </div>
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}
