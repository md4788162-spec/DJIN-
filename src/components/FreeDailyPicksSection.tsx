import { RefreshCw } from 'lucide-react';
import { formatKickoffTime } from '../types/liveFeed';
import type { FreeDailyPickItem, FreeDailyPicksApiResponse } from '../types/radarMatch';
import { TeamLogo } from './TeamLogo';

interface FreeDailyPicksSectionProps {
  data: FreeDailyPicksApiResponse | null;
  loading: boolean;
  onRefresh: () => void;
  onOpenPick: (pick: FreeDailyPickItem, autoAnalyze: boolean) => void;
}

function formatTimeOrLive(pick: FreeDailyPickItem): string {
  if (pick.isLive) {
    const scorePart = pick.currentScore ? ` (${pick.currentScore})` : '';
    const minPart = pick.minuteText || 'En direct';
    return `${minPart}${scorePart}`;
  }
  const { timeLabel, relativeLabel } = formatKickoffTime(pick.kickoffUnix ?? undefined);
  if (relativeLabel && timeLabel !== '—') {
    return `${relativeLabel} · ${timeLabel}`;
  }
  return timeLabel !== '—' ? timeLabel : 'Aujourd’hui';
}

export function FreeDailyPicksSection({
  data,
  loading,
  onRefresh,
  onOpenPick,
}: FreeDailyPicksSectionProps) {
  const picks: FreeDailyPickItem[] = [
    ...(data?.footballPicks ?? []),
    ...(data?.basketballPick ? [data.basketballPick] : []),
  ];

  return (
    <section
      aria-labelledby="free-daily-heading"
      className="rounded-2xl border border-blue-200 dark:border-blue-500/30 bg-white dark:bg-[#0B172E] p-4 sm:p-5 shadow-xs space-y-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-baseline gap-2.5 flex-wrap">
            <h2
              id="free-daily-heading"
              className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white"
            >
              Gratuit
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              2 Football · 1 Basket · 3 matchs gratuits/jour
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          aria-label="Actualiser la sélection gratuite"
          className="min-h-[40px] px-3 py-2 text-xs font-semibold rounded-xl bg-[#EFF5FF] dark:bg-[#0F203D] border border-blue-200 dark:border-blue-500/25 text-blue-700 dark:text-sky-300 hover:bg-blue-100 dark:hover:bg-blue-500/20 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Actualiser</span>
        </button>
      </div>

      {loading && picks.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-blue-100 dark:border-blue-500/20 bg-[#F8FBFF] dark:bg-[#071124] p-3.5 space-y-3 animate-pulse"
            >
              <div className="h-3 w-32 rounded bg-blue-200/70 dark:bg-blue-500/20" />
              <div className="space-y-2">
                <div className="h-4 w-44 rounded bg-blue-200/70 dark:bg-blue-500/20" />
                <div className="h-4 w-40 rounded bg-blue-100/80 dark:bg-blue-500/15" />
              </div>
              <div className="h-12 w-full rounded-lg bg-blue-100/80 dark:bg-blue-500/15" />
            </div>
          ))}
        </div>
      ) : picks.length === 0 ? (
        <div className="rounded-xl border border-blue-100 dark:border-blue-500/20 bg-[#F8FBFF] dark:bg-[#071124] px-4 py-5 text-center text-xs text-slate-600 dark:text-slate-300">
          Sélection gratuite en cours de préparation pour aujourd’hui.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {picks.map((pick) => (
            <button
              key={`${pick.sportId}:${pick.matchId}`}
              type="button"
              onClick={() => onOpenPick(pick, false)}
              className="rounded-xl border border-blue-100 dark:border-blue-500/25 bg-[#F8FBFF] dark:bg-[#071124] p-3.5 flex flex-col justify-between gap-2.5 text-left transition-colors hover:border-blue-400 dark:hover:border-sky-400/50 focus-visible:outline-2 focus-visible:outline-blue-600 cursor-pointer"
            >
              <div className="w-full space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <div className="truncate">
                    <span className="font-semibold text-blue-700 dark:text-sky-300">
                      {pick.sportLabel}
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span>{pick.league}</span>
                  </div>
                  <span className="font-mono tabular-nums whitespace-nowrap shrink-0 text-slate-600 dark:text-slate-300">
                    {formatTimeOrLive(pick)}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <TeamLogo
                      name={pick.homeTeam}
                      images={pick.homeImages}
                      directUrl={pick.homeLogo}
                      size="sm"
                    />
                    <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {pick.homeTeam}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 min-w-0">
                    <TeamLogo
                      name={pick.awayTeam}
                      images={pick.awayImages}
                      directUrl={pick.awayLogo}
                      size="sm"
                    />
                    <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {pick.awayTeam}
                    </span>
                  </div>
                </div>

                <div className="rounded-lg border border-blue-200/80 dark:border-blue-500/25 bg-white dark:bg-[#0B172E] px-3 py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {pick.marketCategory}
                    </div>
                    <div className="text-xs sm:text-sm font-bold text-blue-700 dark:text-sky-300 truncate">
                      {pick.selection}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      Cote · <span className="font-mono tabular-nums">{pick.confidence}%</span>
                    </div>
                    <div className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                      {pick.odds.toFixed(2)}
                    </div>
                  </div>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
