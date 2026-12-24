import { useMemo, useState } from 'react';
import { Sparkles, Star, WifiOff } from 'lucide-react';
import { isOfflineErrorText, OFFLINE_ERROR_MESSAGE } from '../lib/networkError';
import {
  getMatchClock,
  getMatchScore,
  type LiveMatchRaw,
} from '../types/liveFeed';
import { LeagueHeader, parseLeagueMeta } from './LeagueHeader';
import type { LeagueBadgeKind } from '../lib/countryFlags';
import { TeamLogo } from './TeamLogo';

import type { LeagueStandingsTarget } from './LeagueStandingsModal';

interface MatchFeedTableProps {
  matches: LiveMatchRaw[];
  selectedMatchId: number | null;
  favoriteMatchIds?: Set<number>;
  onToggleFavorite?: (matchId: number) => void;
  onSelectMatch: (match: LiveMatchRaw, autoAnalyze?: boolean) => void;
  onOpenLeagueStandings?: (target: LeagueStandingsTarget) => void;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  onResetFilters: () => void;
  hasAnyRawMatches: boolean;
  analyzeLabel: string;
}

interface LeagueGroup {
  key: string;
  title: string;
  country: string;
  flagUrl: string | null;
  badgeKind: LeagueBadgeKind;
  matches: LiveMatchRaw[];
}

export function MatchFeedTable({
  matches,
  selectedMatchId,
  favoriteMatchIds,
  onToggleFavorite,
  onSelectMatch,
  onOpenLeagueStandings,
  isLoading,
  error,
  onRetry,
  onResetFilters,
  hasAnyRawMatches,
  analyzeLabel,
}: MatchFeedTableProps) {
  const [collapsedLeagues, setCollapsedLeagues] = useState<Record<string, boolean>>({});

  const leagueGroups = useMemo<LeagueGroup[]>(() => {
    const map = new Map<string, LeagueGroup>();
    for (const match of matches) {
      const meta = parseLeagueMeta({
        rawLeague: match.L,
        countryName: typeof match.CN === 'string' ? match.CN : undefined,
        countryEnglish: typeof match.CE === 'string' ? match.CE : undefined,
        sportName: match.SN,
        sportId: typeof match.SI === 'number' ? match.SI : undefined,
      });
      let group = map.get(meta.key);
      if (!group) {
        group = {
          key: meta.key,
          title: meta.title,
          country: meta.country,
          flagUrl: meta.flagUrl,
          badgeKind: meta.badgeKind,
          matches: [],
        };
        map.set(meta.key, group);
      }
      group.matches.push(match);
    }
    return Array.from(map.values());
  }, [matches]);

  const toggleLeague = (key: string) => {
    setCollapsedLeagues((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  if (error) {
    const offline = isOfflineErrorText(error);
    return (
      <div className="bg-white dark:bg-[#0B172E] border border-red-200 dark:border-red-900/60 rounded-2xl p-8 text-center">
        {offline ? (
          <div className="inline-flex flex-col items-center gap-2">
            <WifiOff className="w-6 h-6 text-slate-400" aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {OFFLINE_ERROR_MESSAGE}
            </p>
          </div>
        ) : (
          <>
            <p className="text-sm font-semibold text-red-700 dark:text-red-400">
              Erreur lors du chargement du flux en direct
            </p>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 max-w-lg mx-auto">{error}</p>
          </>
        )}
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 dark:bg-blue-500 text-white hover:bg-blue-500 dark:hover:bg-blue-400 transition-colors block mx-auto"
        >
          Réessayer
        </button>
      </div>
    );
  }

  if (isLoading && matches.length === 0) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 3 }).map((_, groupIdx) => (
          <div
            key={groupIdx}
            className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-2xl overflow-hidden divide-y divide-blue-100 dark:divide-white/10 animate-pulse"
          >
            <div className="px-4 py-3 bg-[#EFF5FF] dark:bg-[#0F203D] flex items-center gap-3">
              <div className="w-6 h-6 rounded-full bg-blue-200/70 dark:bg-blue-500/20" />
              <div className="space-y-1.5">
                <div className="w-36 h-3.5 bg-blue-200/70 dark:bg-blue-500/20 rounded" />
                <div className="w-24 h-2.5 bg-blue-100/80 dark:bg-blue-500/15 rounded" />
              </div>
            </div>
            {Array.from({ length: 2 }).map((_, rowIdx) => (
              <div key={rowIdx} className="px-4 py-3.5 flex items-center gap-4">
                <div className="w-10 h-4 bg-blue-200/70 dark:bg-blue-500/20 rounded" />
                <div className="flex-1 space-y-2">
                  <div className="w-44 h-3.5 bg-blue-200/70 dark:bg-blue-500/20 rounded" />
                  <div className="w-40 h-3.5 bg-blue-100/80 dark:bg-blue-500/15 rounded" />
                </div>
                <div className="w-24 h-8 bg-blue-200/70 dark:bg-blue-500/20 rounded-lg" />
              </div>
            ))}
          </div>
        ))}
      </div>
    );
  }

  if (matches.length === 0) {
    return (
      <div className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-2xl p-10 text-center">
        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {hasAnyRawMatches
            ? 'Aucun match ne correspond aux filtres actuels'
            : 'Aucun match en direct disponible pour ce sport actuellement'}
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          {hasAnyRawMatches
            ? 'Modifiez votre recherche, la ligue sélectionnée ou le filtre rapide.'
            : 'Essayez une autre discipline sportive ou cliquez sur Actualiser.'}
        </p>
        <button
          type="button"
          onClick={hasAnyRawMatches ? onResetFilters : onRetry}
          className="mt-4 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 dark:bg-blue-500 text-white hover:bg-blue-500 dark:hover:bg-blue-400 transition-colors"
        >
          {hasAnyRawMatches ? 'Réinitialiser les filtres' : 'Actualiser le flux'}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {leagueGroups.map((group) => {
        const isCollapsed = Boolean(collapsedLeagues[group.key]);

        return (
          <section
            key={group.key}
            className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-2xl overflow-hidden shadow-xs"
          >
            <LeagueHeader
              title={group.title}
              country={group.country}
              matchCount={group.matches.length}
              flagUrl={group.flagUrl}
              badgeKind={group.badgeKind}
              collapsed={isCollapsed}
              onToggle={() => toggleLeague(group.key)}
              onOpenStandings={
                onOpenLeagueStandings
                  ? () =>
                      onOpenLeagueStandings({
                        leagueName: group.title,
                        country: group.country,
                        sport: group.matches[0]?.SN?.trim() || 'Football',
                        teams: Array.from(
                          new Set(
                            group.matches.flatMap((m) =>
                              [m.O1, m.O2].filter((n): n is string => Boolean(n && n.trim()))
                            )
                          )
                        ),
                      })
                  : undefined
              }
            />

            {!isCollapsed && (
              <div className="divide-y divide-blue-100 dark:divide-white/10 border-t border-blue-100 dark:border-blue-500/15">
                {group.matches.map((match, matchIdx) => {
                  const { s1, s2 } = getMatchScore(match);
                  const clock = getMatchClock(match);
                  const isSelected = selectedMatchId === match.I;

                  const isFav = Boolean(favoriteMatchIds?.has(match.I));

                  return (
                    <div
                      key={`${match.I}-${matchIdx}`}
                      onClick={() => onSelectMatch(match, false)}
                      className={`px-3.5 sm:px-4 py-3 flex items-center gap-3 cursor-pointer transition-colors duration-150 ${
                        isSelected
                          ? 'bg-blue-50/80 dark:bg-blue-950/50'
                          : 'hover:bg-[#EFF5FF]/80 dark:hover:bg-[#0F203D]'
                      }`}
                    >
                      <div className="w-12 sm:w-14 shrink-0 text-center">
                        <div className="font-mono text-xs sm:text-sm font-bold tabular-nums text-blue-600 dark:text-sky-400">
                          {clock.minuteText}
                        </div>
                        {clock.periodLabel && (
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {clock.periodLabel}
                          </div>
                        )}
                      </div>

                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <TeamLogo name={match.O1 || 'Équipe 1'} images={match.O1IMG} size="sm" />
                            <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                              {match.O1 || 'Équipe 1'}
                            </span>
                          </div>
                          <span
                            className={`font-mono text-sm font-bold tabular-nums shrink-0 pl-2 ${
                              s1 > s2
                                ? 'text-slate-950 dark:text-white'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {s1}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <TeamLogo name={match.O2 || 'Équipe 2'} images={match.O2IMG} size="sm" />
                            <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                              {match.O2 || 'Équipe 2'}
                            </span>
                          </div>
                          <span
                            className={`font-mono text-sm font-bold tabular-nums shrink-0 pl-2 ${
                              s2 > s1
                                ? 'text-slate-950 dark:text-white'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {s2}
                          </span>
                        </div>

                      </div>

                      <div className="shrink-0 pl-1 flex items-center gap-1.5">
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
                            className={`w-9 h-9 inline-flex items-center justify-center rounded-lg border transition-colors ${
                              isFav
                                ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-300 dark:border-amber-400/50 text-amber-500'
                                : 'bg-white dark:bg-[#0B172E] border-blue-100 dark:border-blue-500/20 text-slate-400 hover:text-amber-500 hover:border-amber-300 dark:hover:border-amber-400/40'
                            }`}
                          >
                            <Star
                              className={`w-4 h-4 ${isFav ? 'fill-amber-400 text-amber-500' : ''}`}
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
                          className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 dark:bg-blue-500 text-white hover:bg-blue-500 dark:hover:bg-blue-400 transition-colors whitespace-nowrap shadow-xs shadow-blue-600/20"
                        >
                          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{analyzeLabel}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
