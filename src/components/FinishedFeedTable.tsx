import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  RefreshCw,
  Star,
  Trophy,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { isOfflineErrorText, OFFLINE_ERROR_MESSAGE } from '../lib/networkError';
import {
  formatKickoffTime,
  parseScoreBase,
  type FinishedGameRaw,
} from '../types/liveFeed';
import { LeagueHeader, parseLeagueMeta } from './LeagueHeader';
import type { LeagueBadgeKind } from '../lib/countryFlags';
import { TeamLogo } from './TeamLogo';
import {
  getSavedAnalysisSnapshots,
  summarizeVerifiedGames,
} from '../lib/analysisVerification';

interface FinishedFeedTableProps {
  games: FinishedGameRaw[];
  crossSportGames?: FinishedGameRaw[];
  selectedGameId: number | null;
  favoriteMatchIds?: Set<number>;
  onToggleFavorite?: (matchId: number) => void;
  onSelectGame: (game: FinishedGameRaw) => void;
  isLoading: boolean;
  isRefreshing?: boolean;
  isVerifyingAll?: boolean;
  lastUpdatedIso?: string | null;
  refreshTick?: number;
  error: string | null;
  onRetry: () => void;
  onRefresh?: () => void;
  onResetFilters: () => void;
  hasAnyRawGames: boolean;
}

interface FinishedLeagueGroup {
  key: string;
  title: string;
  country: string;
  flagUrl: string | null;
  badgeKind: LeagueBadgeKind;
  games: FinishedGameRaw[];
}

export function FinishedFeedTable({
  games,
  crossSportGames = [],
  selectedGameId,
  favoriteMatchIds,
  onToggleFavorite,
  onSelectGame,
  isLoading,
  isRefreshing,
  isVerifyingAll,
  lastUpdatedIso,
  refreshTick = 0,
  error,
  onRetry,
  onRefresh,
  onResetFilters,
  hasAnyRawGames,
}: FinishedFeedTableProps) {
  const [collapsedLeagues, setCollapsedLeagues] = useState<Record<string, boolean>>({});
  const [showPendingList, setShowPendingList] = useState(false);

  const mergedGamesForVerification = useMemo(() => {
    const byId = new Map<number, FinishedGameRaw>();
    for (const g of games) byId.set(g.id, g);
    for (const g of crossSportGames) {
      if (!byId.has(g.id)) byId.set(g.id, g);
    }
    return Array.from(byId.values());
  }, [games, crossSportGames]);

  const verificationSummary = useMemo(
    () => summarizeVerifiedGames(mergedGamesForVerification),
    [mergedGamesForVerification, refreshTick]
  );

  const pendingSnapshots = useMemo(() => {
    const matchedSnapshotIds = new Set<number>();
    for (const v of verificationSummary.byGameId.values()) {
      matchedSnapshotIds.add(v.snapshot.matchId);
    }
    return getSavedAnalysisSnapshots().filter((s) => !matchedSnapshotIds.has(s.matchId));
  }, [verificationSummary, refreshTick]);

  // Only show matches that were explicitly analyzed by the user
  const visibleGames = useMemo(
    () => mergedGamesForVerification.filter((g) => verificationSummary.byGameId.has(g.id)),
    [mergedGamesForVerification, verificationSummary]
  );

  const busyRefreshing = Boolean(isLoading || isRefreshing || isVerifyingAll);

  const lastUpdatedLabel = useMemo(() => {
    if (!lastUpdatedIso) return null;
    const d = new Date(lastUpdatedIso);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }, [lastUpdatedIso]);

  const leagueGroups = useMemo<FinishedLeagueGroup[]>(() => {
    const map = new Map<string, FinishedLeagueGroup>();
    for (const game of visibleGames) {
      const meta = parseLeagueMeta({
        rawLeague: game.champName,
        sportId: game.sportId,
      });
      let group = map.get(meta.key);
      if (!group) {
        group = {
          key: meta.key,
          title: meta.title,
          country: meta.country,
          flagUrl: meta.flagUrl,
          badgeKind: meta.badgeKind,
          games: [],
        };
        map.set(meta.key, group);
      }
      group.games.push(game);
    }
    return Array.from(map.values());
  }, [visibleGames]);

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
              Erreur lors du chargement des matchs terminés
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

  return (
    <div className="space-y-3">
      {/* Instant refresh & automatic prediction verification bar */}
      <div className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 shadow-xs">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs">
            <span className="font-bold text-slate-900 dark:text-slate-100">
              {visibleGames.length} terminé{visibleGames.length > 1 ? 's' : ''} vérifié{visibleGames.length > 1 ? 's' : ''}
            </span>
            {pendingSnapshots.length > 0 && (
              <span className="text-amber-600 dark:text-amber-300 font-semibold">
                · {pendingSnapshots.length} en attente
              </span>
            )}
            {verificationSummary.totalSavedSnapshots > 0 && (
              <span className="text-slate-500 dark:text-slate-400">
                · {verificationSummary.totalSavedSnapshots} enregistrée{verificationSummary.totalSavedSnapshots > 1 ? 's' : ''}
              </span>
            )}
            {lastUpdatedLabel && (
              <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                · Maj {lastUpdatedLabel}
              </span>
            )}
          </div>
          {verificationSummary.matchedCount > 0 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums">
              <span className="inline-flex items-center gap-1 font-bold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                {verificationSummary.totalWon}/{verificationSummary.totalEvaluated} validés ({verificationSummary.accuracyPct}%)
              </span>
              {verificationSummary.exactScoreHits > 0 && (
                <span className="inline-flex items-center gap-1 font-bold text-amber-600 dark:text-amber-300">
                  <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
                  {verificationSummary.exactScoreHits} score{verificationSummary.exactScoreHits > 1 ? 's' : ''} exact{verificationSummary.exactScoreHits > 1 ? 's' : ''}
                </span>
              )}
              <span className="font-sans text-slate-500 dark:text-slate-400">
                (Matchs analysés uniquement · Tous sports)
              </span>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => (onRefresh ? onRefresh() : onRetry())}
            disabled={busyRefreshing}
            aria-label="Actualisation instantanée des matchs terminés et vérification automatique des pronostics sur tous les sports"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-xl bg-blue-600 hover:bg-blue-500 dark:bg-blue-500 dark:hover:bg-blue-400 text-white disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${busyRefreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{busyRefreshing ? 'Vérification…' : 'Actualiser & vérifier'}</span>
          </button>
        </div>
      </div>

      {busyRefreshing && visibleGames.length === 0 ? (
        <div className="space-y-3">
          {Array.from({ length: 2 }).map((_, groupIdx) => (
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
              <div className="px-4 py-3.5 flex items-center gap-4">
                <div className="w-12 h-4 bg-blue-200/70 dark:bg-blue-500/20 rounded" />
                <div className="flex-1 space-y-2">
                  <div className="w-44 h-3.5 bg-blue-200/70 dark:bg-blue-500/20 rounded" />
                  <div className="w-40 h-3.5 bg-blue-100/80 dark:bg-blue-500/15 rounded" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : visibleGames.length === 0 ? (
        <div className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-2xl p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {verificationSummary.totalSavedSnapshots === 0
              ? 'Aucun match analysé pour le moment'
              : "Aucun de vos matchs analysés n'est encore terminé"}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
            {verificationSummary.totalSavedSnapshots === 0
              ? 'Les matchs non analysés ne sont plus enregistrés ici. Lancez une analyse IA sur un match En direct ou À venir pour vérifier automatiquement son résultat final dès la fin du match.'
              : `${verificationSummary.totalSavedSnapshots} analyse${verificationSummary.totalSavedSnapshots > 1 ? 's' : ''} suivie${verificationSummary.totalSavedSnapshots > 1 ? 's' : ''} en attente de résultat final. Cliquez sur « Actualiser & vérifier » dès la fin d'un match.`}
          </p>
          {hasAnyRawGames && verificationSummary.totalSavedSnapshots > 0 && (
            <button
              type="button"
              onClick={onResetFilters}
              className="mt-2 px-4 py-1.5 text-xs font-semibold rounded-lg border border-blue-200 dark:border-blue-500/30 text-blue-600 dark:text-sky-400 hover:bg-blue-50 dark:hover:bg-blue-500/10 transition-colors"
            >
              Réinitialiser les filtres
            </button>
          )}
        </div>
      ) : (
        leagueGroups.map((group) => {
        const isCollapsed = Boolean(collapsedLeagues[group.key]);

        return (
          <section
            key={group.key}
            className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-2xl overflow-hidden shadow-xs"
          >
            <LeagueHeader
              title={group.title}
              country={group.country}
              matchCount={group.games.length}
              flagUrl={group.flagUrl}
              badgeKind={group.badgeKind}
              collapsed={isCollapsed}
              onToggle={() => toggleLeague(group.key)}
            />

            {!isCollapsed && (
              <div className="divide-y divide-blue-100 dark:divide-white/10 border-t border-blue-100 dark:border-blue-500/15">
                {group.games.map((game, gameIdx) => {
                  const kickoff = formatKickoffTime(game.dateStart);
                  const { s1, s2 } = parseScoreBase(game.scoreBase);
                  const isSelected = selectedGameId === game.id;
                  const n1 = Number(s1);
                  const n2 = Number(s2);
                  const isFav = Boolean(favoriteMatchIds?.has(game.id));
                  const verification = verificationSummary.byGameId.get(game.id) ?? null;

                  return (
                    <div
                      key={`${game.id}-${gameIdx}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectGame(game)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectGame(game);
                        }
                      }}
                      className={`w-full text-left px-3.5 sm:px-4 py-3 flex items-center gap-3 cursor-pointer transition-colors duration-150 ${
                        isSelected
                          ? 'bg-blue-50/80 dark:bg-blue-950/50'
                          : 'hover:bg-[#EFF5FF]/80 dark:hover:bg-[#0F203D]'
                      }`}
                    >
                      <div className="w-12 sm:w-14 shrink-0 text-center">
                        <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                          FT
                        </div>
                        <div className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                          {kickoff.timeLabel}
                        </div>
                      </div>

                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <TeamLogo name={game.opp1} images={game.opp1Images} size="sm" />
                            <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                              {game.opp1}
                            </span>
                          </div>
                          <span
                            className={`font-mono text-sm font-bold tabular-nums shrink-0 pl-2 ${
                              Number.isFinite(n1) && Number.isFinite(n2) && n1 > n2
                                ? 'text-slate-950 dark:text-white'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {s1}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <TeamLogo name={game.opp2} images={game.opp2Images} size="sm" />
                            <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                              {game.opp2}
                            </span>
                          </div>
                          <span
                            className={`font-mono text-sm font-bold tabular-nums shrink-0 pl-2 ${
                              Number.isFinite(n1) && Number.isFinite(n2) && n2 > n1
                                ? 'text-slate-950 dark:text-white'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {s2 || '0'}
                          </span>
                        </div>

                        {verification && (
                          <div className="pt-0.5 flex items-center text-[11px]">
                            {verification.exactScoreHit ? (
                              <span className="inline-flex items-center gap-1 font-sans font-bold text-emerald-600 dark:text-emerald-400">
                                <Trophy className="w-3 h-3" aria-hidden="true" />
                                Score exact
                              </span>
                            ) : verification.safePick?.status === 'won' ? (
                              <span className="inline-flex items-center gap-1 font-sans font-bold text-emerald-600 dark:text-emerald-400">
                                <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                                Validé {verification.wonCount}/{verification.evaluatedCount}
                              </span>
                            ) : verification.safePick?.status === 'lost' ? (
                              <span className="inline-flex items-center gap-1 font-sans font-bold text-rose-600 dark:text-rose-400">
                                <XCircle className="w-3 h-3" aria-hidden="true" />
                                Manqué {verification.wonCount}/{verification.evaluatedCount}
                              </span>
                            ) : (
                              <span className="font-sans font-bold text-blue-600 dark:text-sky-400">
                                IA {verification.wonCount}/{verification.evaluatedCount}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="shrink-0 pl-1 flex items-center gap-1.5">
                        {onToggleFavorite && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleFavorite(game.id);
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
                        <ChevronRight
                          className="w-4 h-4 text-slate-500 dark:text-slate-400"
                          aria-hidden="true"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      }))}

      {pendingSnapshots.length > 0 && (
        <section className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-2xl overflow-hidden shadow-xs">
          <button
            type="button"
            onClick={() => setShowPendingList((prev) => !prev)}
            className="w-full px-4 py-3 flex items-center justify-between gap-3 bg-[#EFF5FF]/70 dark:bg-[#0F203D] hover:bg-[#EFF5FF] dark:hover:bg-[#13284A] transition-colors text-left"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Clock className="w-4 h-4 text-amber-500 shrink-0" aria-hidden="true" />
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                En attente de score final ({pendingSnapshots.length})
              </span>
            </div>
            {showPendingList ? (
              <ChevronUp className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
            )}
          </button>

          {showPendingList && (
            <div className="divide-y divide-blue-100 dark:divide-white/10 border-t border-blue-100 dark:border-blue-500/15">
              {pendingSnapshots.map((snap) => {
                const savedDate = new Date(snap.savedAtIso);
                const savedLabel = Number.isNaN(savedDate.getTime())
                  ? ''
                  : savedDate.toLocaleString('fr-FR', {
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    });
                return (
                  <div
                    key={snap.matchId}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {snap.homeTeam} vs {snap.awayTeam}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {[snap.sportName, snap.league].filter(Boolean).join(' · ') || 'Match analysé'}
                        {savedLabel ? ` · ${savedLabel}` : ''}
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono tabular-nums">
                      <div className="text-[11px] font-bold text-blue-600 dark:text-sky-400">
                        Prédit {snap.analysis.finalExactScore || '—'}
                      </div>
                      <div className="text-[10px] text-amber-600 dark:text-amber-300">
                        {isVerifyingAll ? 'Vérification…' : 'En cours / attente'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
