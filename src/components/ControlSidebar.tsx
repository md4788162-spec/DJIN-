import {
  COUNT_OPTIONS,
  FINISHED_DAY_OPTIONS,
  LANG_OPTIONS,
  SPORT_OPTIONS,
  UPCOMING_HORIZON_OPTIONS,
} from '../types/liveFeed';
import type { ActiveTab } from './TopBar';

export interface LeagueSummary {
  id?: number;
  name: string;
  count: number;
}

interface ControlSidebarProps {
  activeMode: ActiveTab;
  sports: number;
  onSportsChange: (id: number) => void;
  count: number;
  onCountChange: (count: number) => void;
  upcomingTf: number;
  onUpcomingTfChange: (tf: number) => void;
  finishedDayOffset: number;
  onFinishedDayOffsetChange: (offset: number) => void;
  lang: string;
  onLangChange: (lang: string) => void;
  autoRefreshSec: number;
  onAutoRefreshChange: (sec: number) => void;
  leagues: LeagueSummary[];
  selectedLeague: string | null;
  selectedChampId: number | null;
  onSelectLeague: (league: string | null, champId?: number | null) => void;
}

const REFRESH_OPTIONS = [
  { sec: 0, label: 'Manuel' },
  { sec: 15, label: '15s' },
  { sec: 30, label: '30s' },
  { sec: 60, label: '60s' },
];

export function ControlSidebar({
  activeMode,
  sports,
  onSportsChange,
  count,
  onCountChange,
  upcomingTf,
  onUpcomingTfChange,
  finishedDayOffset,
  onFinishedDayOffsetChange,
  lang,
  onLangChange,
  autoRefreshSec,
  onAutoRefreshChange,
  leagues,
  selectedLeague,
  selectedChampId,
  onSelectLeague,
}: ControlSidebarProps) {
  const isFinishedMode = activeMode === 'finished';
  const isUpcomingMode = activeMode === 'upcoming';

  return (
    <aside className="w-full lg:w-64 shrink-0 space-y-6">
      <section className="bg-white border border-blue-100 rounded-xl p-4">
        <h2 className="text-xs font-semibold text-blue-700 tracking-wide mb-3">
          Discipline sportive
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-1 gap-1">
          {SPORT_OPTIONS.map((sport) => {
            const active = sports === sport.id;
            return (
              <button
                key={sport.id}
                type="button"
                onClick={() => onSportsChange(sport.id)}
                className={`w-full flex items-center justify-between px-3 py-2 text-sm rounded-lg transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  active
                    ? 'bg-blue-50 text-blue-900 font-semibold'
                    : 'text-slate-600 hover:bg-blue-50/70 font-medium'
                }`}
              >
                <span className="truncate">{sport.label}</span>
                <span className="font-mono text-xs tabular-nums text-slate-400">
                  #{sport.id}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="bg-white border border-blue-100 rounded-xl p-4 space-y-4">
        <h2 className="text-xs font-semibold text-blue-700 tracking-wide">
          Paramètres de requête
        </h2>

        {isFinishedMode ? (
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Journée des résultats
            </label>
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#EFF5FF] rounded-lg">
              {FINISHED_DAY_OPTIONS.map((day) => (
                <button
                  key={day.offset}
                  type="button"
                  onClick={() => onFinishedDayOffsetChange(day.offset)}
                  className={`py-1.5 px-1 text-[11px] font-medium rounded-md transition-colors duration-150 whitespace-nowrap ${
                    finishedDayOffset === day.offset
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {day.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Matchs max (count)
            </label>
            <div className="grid grid-cols-4 gap-1 p-1 bg-[#EFF5FF] rounded-lg">
              {COUNT_OPTIONS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => onCountChange(c)}
                  className={`py-1.5 text-xs font-mono tabular-nums font-medium rounded-md transition-colors duration-150 ${
                    count === c
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
        )}

        {isUpcomingMode && (
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Horizon (tf)
            </label>
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#EFF5FF] rounded-lg">
              {UPCOMING_HORIZON_OPTIONS.map((opt) => (
                <button
                  key={opt.tf}
                  type="button"
                  onClick={() => onUpcomingTfChange(opt.tf)}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap ${
                    upcomingTf === opt.tf
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <label
            htmlFor="api-lang-select"
            className="block text-xs font-medium text-slate-600 mb-1.5"
          >
            Langue du flux (lng)
          </label>
          <select
            id="api-lang-select"
            value={lang}
            onChange={(e) => onLangChange(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-blue-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            {LANG_OPTIONS.map((option) => (
              <option key={option.code} value={option.code}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        {!isFinishedMode && (
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Actualisation automatique
            </label>
            <div className="grid grid-cols-4 gap-1 p-1 bg-[#EFF5FF] rounded-lg">
              {REFRESH_OPTIONS.map((opt) => (
                <button
                  key={opt.sec}
                  type="button"
                  onClick={() => onAutoRefreshChange(opt.sec)}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap ${
                    autoRefreshSec === opt.sec
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="bg-white border border-blue-100 rounded-xl p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xs font-semibold text-blue-700 tracking-wide">
            {isFinishedMode ? 'Compétitions du jour' : 'Ligues actives'}
          </h2>
          {(selectedLeague || selectedChampId) && (
            <button
              type="button"
              onClick={() => onSelectLeague(null, null)}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
            >
              Tout voir
            </button>
          )}
        </div>

        {leagues.length === 0 ? (
          <p className="text-xs text-slate-400">Aucune ligue chargée.</p>
        ) : (
          <div className="max-h-72 overflow-y-auto space-y-0.5 pr-1">
            <button
              type="button"
              onClick={() => onSelectLeague(null, null)}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 text-xs rounded-md transition-colors duration-150 ${
                selectedLeague === null && selectedChampId === null
                  ? 'bg-blue-600 text-white font-medium'
                  : 'text-slate-600 hover:bg-blue-50/70'
              }`}
            >
              <span>
                {isFinishedMode ? 'Principales ligues' : 'Toutes les ligues'}
              </span>
              <span className="font-mono tabular-nums opacity-80">
                {leagues.reduce((sum, l) => sum + l.count, 0)}
              </span>
            </button>
            {leagues.map((league, leagueIdx) => {
              const active = isFinishedMode
                ? selectedChampId === league.id
                : selectedLeague === league.name;
              return (
                <button
                  key={`${league.id ?? ''}-${league.name}-${leagueIdx}`}
                  type="button"
                  onClick={() =>
                    onSelectLeague(
                      active ? null : league.name,
                      active ? null : league.id ?? null
                    )
                  }
                  title={league.name}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs rounded-md transition-colors duration-150 text-left ${
                    active
                      ? 'bg-blue-50 text-blue-900 font-semibold'
                      : 'text-slate-600 hover:bg-blue-50/70 hover:text-slate-950'
                  }`}
                >
                  <span className="truncate">{league.name}</span>
                  <span className="font-mono tabular-nums text-slate-400 shrink-0">
                    {league.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </aside>
  );
}
