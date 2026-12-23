import { RefreshCw, Search, X } from 'lucide-react';
import type { ActiveTab } from './TopBar';

export type QuickFilter = 'all' | 'goals' | 'goalless' | 'withStats';
export type ViewLayout = 'table' | 'leagues';

interface SummaryMetric {
  label: string;
  value: number | string;
  accent?: boolean;
}

interface FeedToolbarProps {
  activeTab: ActiveTab;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  quickFilter: QuickFilter;
  onQuickFilterChange: (filter: QuickFilter) => void;
  viewLayout: ViewLayout;
  onViewLayoutChange: (layout: ViewLayout) => void;
  onRefresh: () => void;
  isLoading: boolean;
  fetchedAt: string | null;
  sportLabel: string;
  subtitleSuffix?: string;
  metrics: SummaryMetric[];
}

const LIVE_FILTER_OPTIONS: Array<{ id: QuickFilter; label: string }> = [
  { id: 'all', label: 'Tous' },
  { id: 'goals', label: 'Avec buts' },
  { id: 'goalless', label: '0 - 0' },
  { id: 'withStats', label: 'Stats ST' },
];

const FINISHED_FILTER_OPTIONS: Array<{ id: QuickFilter; label: string }> = [
  { id: 'all', label: 'Tous' },
  { id: 'goals', label: 'Avec buts' },
  { id: 'goalless', label: '0 - 0' },
];

const TAB_TITLES: Record<ActiveTab, string> = {
  live: 'Matchs en direct',
  upcoming: 'Matchs à venir',
  finished: 'Matchs terminés',
  stats: 'Télémétrie et statistiques',
  json: 'Inspecteur JSON brut',
};

export function FeedToolbar({
  activeTab,
  searchQuery,
  onSearchChange,
  quickFilter,
  onQuickFilterChange,
  viewLayout,
  onViewLayoutChange,
  onRefresh,
  isLoading,
  fetchedAt,
  sportLabel,
  subtitleSuffix,
  metrics,
}: FeedToolbarProps) {
  const formattedTime = fetchedAt
    ? new Date(fetchedAt).toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : '—';

  const showSearchAndLayout = activeTab === 'live' || activeTab === 'upcoming' || activeTab === 'finished';
  const filterOptions =
    activeTab === 'live'
      ? LIVE_FILTER_OPTIONS
      : activeTab === 'finished'
        ? FINISHED_FILTER_OPTIONS
        : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-blue-700">
            Flux 1xBet · {sportLabel}
            {subtitleSuffix ? ` · ${subtitleSuffix}` : ''}
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 mt-0.5">
            {TAB_TITLES[activeTab]}
          </h1>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-blue-700 font-mono tabular-nums whitespace-nowrap">
            Dernière sync : {formattedTime}
          </span>
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-600 bg-white border border-blue-200 rounded-lg hover:bg-blue-50 disabled:opacity-60 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Actualiser
          </button>
        </div>
      </div>

      <div className="bg-white border border-blue-100 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-blue-100">
        {metrics.map((m) => (
          <div key={m.label} className="px-4 py-3.5">
            <p className="text-xs text-blue-700">{m.label}</p>
            <p
              className={`mt-1 font-mono text-xl font-semibold tabular-nums ${
                m.accent ? 'text-blue-700' : 'text-slate-900'
              }`}
            >
              {m.value}
            </p>
          </div>
        ))}
      </div>

      {showSearchAndLayout && (
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Filtrer par équipe ou ligue..."
              className="w-full pl-9 pr-8 py-2 text-sm bg-white border border-blue-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Effacer la recherche"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {filterOptions.length > 0 && (
              <div className="flex items-center gap-1 p-1 bg-[#EFF5FF] rounded-lg">
                {filterOptions.map((opt) => {
                  const active = quickFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onQuickFilterChange(opt.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-white text-blue-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-950'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            )}

            {(activeTab === 'live' || activeTab === 'upcoming') && (
              <div className="flex items-center gap-1 p-1 bg-[#EFF5FF] rounded-lg">
                <button
                  type="button"
                  onClick={() => onViewLayoutChange('table')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 ${
                    viewLayout === 'table'
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  Liste
                </button>
                <button
                  type="button"
                  onClick={() => onViewLayoutChange('leagues')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 ${
                    viewLayout === 'leagues'
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  Par ligues
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
