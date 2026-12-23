import { Sparkles, Star } from 'lucide-react';
import {
  formatKickoffTime,
  getMatchClock,
  getMatchScore,
  type LiveMatchRaw,
} from '../types/liveFeed';
import { LeagueHeader, parseLeagueMeta } from './LeagueHeader';
import { TeamLogo } from './TeamLogo';

import type { LeagueStandingsTarget } from './LeagueStandingsModal';

interface LeaguesViewProps {
  matches: LiveMatchRaw[];
  mode: 'live' | 'upcoming';
  liveMatchIds?: Set<number>;
  selectedMatchId: number | null;
  favoriteMatchIds?: Set<number>;
  onToggleFavorite?: (matchId: number) => void;
  onSelectMatch: (match: LiveMatchRaw, autoAnalyze?: boolean) => void;
  onOpenLeagueStandings?: (target: LeagueStandingsTarget) => void;
  analyzeLabel: string;
}

export function LeaguesView({
  matches,
  mode,
  liveMatchIds,
  selectedMatchId,
  favoriteMatchIds,
  onToggleFavorite,
  onSelectMatch,
  onOpenLeagueStandings,
  analyzeLabel,
}: LeaguesViewProps) {
  const grouped = new Map<string, LiveMatchRaw[]>();
  for (const match of matches) {
    const leagueName = match.L || 'Autres compétitions';
    const list = grouped.get(leagueName) ?? [];
    list.push(match);
    grouped.set(leagueName, list);
  }

  const entries = Array.from(grouped.entries()).sort((a, b) =>
    a[0].localeCompare(b[0], 'fr')
  );

  if (entries.length === 0) {
    return (
      <div className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/15 rounded-2xl p-10 text-center">
        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Aucune ligue à afficher
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Modifiez vos filtres ou actualisez le flux pour afficher les compétitions.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {entries.map(([leagueName, leagueMatches]) => {
        const first = leagueMatches[0];
        const meta = parseLeagueMeta({
          rawLeague: leagueName,
          countryName: typeof first?.CN === 'string' ? first.CN : undefined,
          countryEnglish: typeof first?.CE === 'string' ? first.CE : undefined,
          sportName: first?.SN,
          sportId: typeof first?.SI === 'number' ? first.SI : undefined,
        });
        const leagueTeams = Array.from(
          new Set(
            leagueMatches.flatMap((m) => [m.O1, m.O2].filter((n): n is string => Boolean(n && n.trim())))
          )
        );
        return (
        <section
          key={leagueName}
          className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/15 rounded-2xl overflow-hidden"
        >
          <LeagueHeader
            title={meta.title}
            country={meta.country}
            matchCount={leagueMatches.length}
            flagUrl={meta.flagUrl}
            badgeKind={meta.badgeKind}
            onOpenStandings={
              onOpenLeagueStandings
                ? () =>
                    onOpenLeagueStandings({
                      leagueName: meta.title || leagueName,
                      country: meta.country,
                      sport: first?.SN?.trim() || 'Football',
                      teams: leagueTeams,
                    })
                : undefined
            }
          />

          <div className="divide-y divide-blue-100/80 dark:divide-white/10 border-t border-blue-100 dark:border-blue-500/15">
            {leagueMatches.map((match, matchIdx) => {
              const { s1, s2 } = getMatchScore(match);
              const clock = getMatchClock(match);
              const kickoff = formatKickoffTime(match.S);
              const isMatchLive = mode === 'live' || Boolean(liveMatchIds?.has(match.I));
              const isSelected = selectedMatchId === match.I;
              const isFav = Boolean(favoriteMatchIds?.has(match.I));

              return (
                <div
                  key={`${match.I}-${matchIdx}`}
                  onClick={() => onSelectMatch(match, false)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectMatch(match, false);
                    }
                  }}
                    className={`w-full px-4 py-3 flex items-center justify-between gap-4 text-left cursor-pointer transition-colors duration-150 ${
                      isSelected
                        ? 'bg-blue-50 dark:bg-blue-950/35'
                        : 'hover:bg-blue-50/70 dark:hover:bg-[#0F203D]'
                    }`}
                  >
                    <div className="flex items-center gap-4 min-w-0 flex-1">
                      <div className="w-20 shrink-0">
                        <div
                          className={`font-mono text-xs font-semibold tabular-nums ${
                            isMatchLive
                              ? 'text-red-600 dark:text-sky-400'
                              : 'text-blue-700 dark:text-sky-300'
                          }`}
                      >
                        {isMatchLive ? clock.minuteText : kickoff.timeLabel}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {isMatchLive
                          ? clock.periodLabel || 'En cours'
                          : kickoff.relativeLabel}
                      </div>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="inline-flex items-center gap-1.5">
                          <TeamLogo name={match.O1 || 'Équipe 1'} images={match.O1IMG} size="sm" />
                          <span>{match.O1 || 'Équipe 1'}</span>
                        </span>
                        <span className="text-slate-500 dark:text-slate-400 font-normal">vs</span>
                        <span className="inline-flex items-center gap-1.5">
                          <TeamLogo name={match.O2 || 'Équipe 2'} images={match.O2IMG} size="sm" />
                          <span>{match.O2 || 'Équipe 2'}</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isMatchLive && (
                      <div className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100 w-12 text-right mr-1">
                        {s1} – {s2}
                      </div>
                    )}

                    {onToggleFavorite && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(match.I);
                        }}
                        aria-label={isFav ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                        aria-pressed={isFav}
                        title={isFav ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                        className={`w-8 h-8 inline-flex items-center justify-center rounded-lg border transition-colors ${
                          isFav
                            ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-300 dark:border-amber-400/50 text-amber-500'
                            : 'bg-white dark:bg-[#0B172E] border-blue-100 dark:border-blue-500/20 text-slate-400 hover:text-amber-500 hover:border-amber-300 dark:hover:border-amber-400/40'
                        }`}
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-400 text-amber-500' : ''}`}
                          aria-hidden="true"
                        />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectMatch(match, true);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 dark:bg-blue-500 text-white hover:bg-blue-500 dark:hover:bg-blue-400 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{analyzeLabel}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
        );
      })}
    </div>
  );
}
