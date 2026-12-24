import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  MinusCircle,
  RefreshCw,
  Sparkles,
  Star,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';
import {
  formatKickoffTime,
  parseScoreBase,
  type FinishedGameRaw,
} from '../types/liveFeed';
import {
  evaluateAnalysisAgainstResult,
  findMatchingAnalysisSnapshot,
} from '../lib/analysisVerification';
import { TeamLogo } from './TeamLogo';

interface FinishedDetailPanelProps {
  game: FinishedGameRaw | null;
  isFavorite?: boolean;
  isRefreshing?: boolean;
  refreshTick?: number;
  onRefresh?: () => void;
  onToggleFavorite?: (matchId: number) => void;
  onClose: () => void;
}

export function FinishedDetailPanel({
  game,
  isFavorite,
  isRefreshing,
  refreshTick = 0,
  onRefresh,
  onToggleFavorite,
  onClose,
}: FinishedDetailPanelProps) {
  const [narrativeExpanded, setNarrativeExpanded] = useState(false);

  useEffect(() => {
    setNarrativeExpanded(false);
  }, [game?.id]);

  useEffect(() => {
    if (!game) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [game, onClose]);

  const verification = useMemo(() => {
    if (!game) return null;
    const snapshot = findMatchingAnalysisSnapshot(game);
    if (!snapshot) return null;
    return evaluateAnalysisAgainstResult(snapshot, game);
  }, [game, refreshTick]);

  if (!game) return null;

  const { s1, s2 } = parseScoreBase(game.scoreBase);
  const kickoff = formatKickoffTime(game.dateStart);
  const subGames = Array.isArray(game.subGame) ? game.subGame : [];
  const infoItems: Array<{ label: string; value: string }> = [];

  if (game.matchInfos) {
    if (game.matchInfos['1']) infoItems.push({ label: 'Tour', value: game.matchInfos['1'] });
    if (game.matchInfos['7']) infoItems.push({ label: 'Ville', value: game.matchInfos['7'] });
    if (game.matchInfos['11']) infoItems.push({ label: 'Pays', value: game.matchInfos['11'] });
    if (game.matchInfos['9']) infoItems.push({ label: 'Température', value: game.matchInfos['9'] });
    if (game.matchInfos['21']) infoItems.push({ label: 'Météo', value: game.matchInfos['21'] });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/70 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Résultat du match ${game.opp1} contre ${game.opp2}`}
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-[#0B172E] h-full border-l border-blue-100 dark:border-blue-500/15 flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-blue-100 dark:border-blue-500/15 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{game.champName}</p>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
              {game.opp1} vs {game.opp2}
            </h2>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={Boolean(isRefreshing)}
                aria-label="Actualiser le résultat et les pronostics"
                title="Actualiser le résultat et les pronostics"
                className="p-2 rounded-lg border border-transparent text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-sky-400 hover:bg-blue-50 dark:hover:bg-blue-500/15 disabled:opacity-50 transition-colors"
              >
                <RefreshCw
                  className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
              </button>
            )}
            {onToggleFavorite && (
              <button
                type="button"
                onClick={() => onToggleFavorite(game.id)}
                aria-label={isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                aria-pressed={Boolean(isFavorite)}
                title={isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                className={`p-2 rounded-lg border transition-colors ${
                  isFavorite
                    ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-300 dark:border-amber-400/50 text-amber-500'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-500/15'
                }`}
              >
                <Star
                  className={`w-4 h-4 ${isFavorite ? 'fill-amber-400 text-amber-500' : ''}`}
                  aria-hidden="true"
                />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer le panneau"
              className="p-2 text-slate-500 dark:text-slate-400 hover:text-blue-700 dark:hover:text-sky-300 hover:bg-blue-50 dark:hover:bg-blue-500/15 rounded-lg transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Scoreboard */}
          <div className="border border-blue-100 dark:border-blue-500/15 rounded-2xl p-4 bg-[#F4F8FF] dark:bg-[#071124]">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-3">
              <span className="font-mono tabular-nums">ID #{game.id}</span>
              <span className="font-mono tabular-nums font-semibold text-blue-600 dark:text-sky-400">
                Terminé · {kickoff.dateLabel} {kickoff.timeLabel}
              </span>
            </div>

            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
              <div className="flex flex-col items-center gap-1.5 text-center">
                <TeamLogo name={game.opp1} images={game.opp1Images} size="lg" />
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-tight">
                  {game.opp1}
                </div>
              </div>
              <div className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 px-3.5 py-1.5 bg-white dark:bg-[#0F203D] border border-blue-200 dark:border-blue-500/25 rounded-xl">
                {s2 ? `${s1} – ${s2}` : s1}
              </div>
              <div className="flex flex-col items-center gap-1.5 text-center">
                <TeamLogo name={game.opp2} images={game.opp2Images} size="lg" />
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-tight">
                  {game.opp2}
                </div>
              </div>
            </div>

            {(game.scoreAdd || game.dopInfo) && (
              <div className="mt-3 pt-3 border-t border-blue-100 dark:border-blue-500/15 text-center text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                Périodes : {game.scoreAdd || '—'}
                {game.dopInfo ? ` · ${game.dopInfo}` : ''}
              </div>
            )}
          </div>

          {/* Vérification de l'analyse IA (style Previscore) */}
          {verification ? (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-amber-500" aria-hidden="true" />
                  <span>Verdict de l&apos;IA</span>
                  <span className="text-amber-600 dark:text-amber-400 font-semibold">
                    · {verification.snapshot.mode === 'live' ? `à la ${verification.snapshot.minuteLabel}` : 'Avant le match'}
                  </span>
                </h3>
                {verification.snapshot.aiEngineLabel && (
                  <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                    {verification.snapshot.aiEngineLabel}
                  </span>
                )}
              </div>

              {/* Scores prédits (1er & 2e) */}
              <div className="px-4 py-3 rounded-2xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/20 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <Cpu className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
                    <span>{verification.predictedScore2 ? 'Score prédit #1' : 'Score prédit'}</span>
                    <span className="font-mono text-base font-extrabold tabular-nums text-slate-950 dark:text-white">
                      {verification.predictedScore}
                    </span>
                    {verification.predictedScore2 &&
                      (verification.exactScoreHit1 ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" aria-label="Validé" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 text-rose-400/90 shrink-0" aria-label="Manqué" />
                      ))}
                  </div>
                  <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 text-right">
                    {verification.snapshot.scoreAtAnalysis && verification.snapshot.mode === 'live'
                      ? `Pris à ${verification.snapshot.scoreAtAnalysis}`
                      : verification.predictabilityLabel}
                  </span>
                </div>

                {verification.predictedScore2 && (
                  <div className="flex items-center justify-between gap-3 pt-2 border-t border-blue-100 dark:border-blue-500/15">
                    <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 pl-6">
                      <span>2e score prédit</span>
                      <span className="font-mono text-base font-extrabold tabular-nums text-slate-950 dark:text-white">
                        {verification.predictedScore2}
                      </span>
                      {verification.exactScoreHit2 ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" aria-label="Validé" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 text-rose-400/90 shrink-0" aria-label="Manqué" />
                      )}
                    </div>
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wide ${
                        verification.exactScoreHit2
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {verification.exactScoreHit2 ? 'Validé' : 'Manqué'}
                    </span>
                  </div>
                )}
              </div>

              {/* Bannière Score Exact */}
              <div
                className={`flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-2xl border ${
                  verification.exactScoreHit
                    ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-400/60 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-300'
                    : 'bg-rose-50 dark:bg-rose-500/10 border-rose-300 dark:border-rose-500/30 text-rose-800 dark:text-rose-300'
                }`}
              >
                <div className="flex items-center gap-2.5 text-sm font-bold">
                  {verification.exactScoreHit ? (
                    <Trophy className="w-4 h-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {verification.exactScoreHit1
                      ? verification.predictedScore2
                        ? 'Score Exact #1 validé'
                        : 'Score Exact validé'
                      : verification.exactScoreHit2
                        ? 'Score Exact #2 validé'
                        : 'Score Exact manqué'}
                  </span>
                </div>
                <span className="font-mono text-xs sm:text-sm font-extrabold tabular-nums">
                  {verification.exactScoreHit
                    ? verification.actualScore
                    : `${verification.predictedScore}${
                        verification.predictedScore2 ? ` / ${verification.predictedScore2}` : ''
                      } ≠ ${verification.actualScore}`}
                </span>
              </div>

              {/* 3 colonnes : Résultat probable / Confiance / Réussite */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl border border-blue-100 dark:border-white/10 bg-[#F4F8FF] dark:bg-[#071124] py-2.5 px-2">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                    Résultat probable
                  </div>
                  <div className="font-mono text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                    {verification.probableResultCode}
                  </div>
                </div>
                <div className="rounded-xl border border-blue-100 dark:border-white/10 bg-[#F4F8FF] dark:bg-[#071124] py-2.5 px-2">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                    Confiance
                  </div>
                  <div className="font-mono text-base font-extrabold tabular-nums text-slate-900 dark:text-white mt-0.5">
                    {verification.confidence}%
                  </div>
                </div>
                <div className="rounded-xl border border-blue-100 dark:border-white/10 bg-[#F4F8FF] dark:bg-[#071124] py-2.5 px-2">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                    Vérifié
                  </div>
                  <div
                    className={`font-mono text-sm font-extrabold tabular-nums mt-0.5 ${
                      verification.accuracyPct >= 70
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : verification.accuracyPct >= 50
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {verification.wonCount}/{verification.evaluatedCount} ({verification.accuracyPct}%)
                  </div>
                </div>
              </div>

              {/* Pari sûr pour combiné */}
              {verification.safePick && (
                <div className="rounded-2xl border border-amber-300/70 dark:border-amber-500/30 bg-amber-50/60 dark:bg-amber-500/5 p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs font-bold text-amber-800 dark:text-amber-300">
                    <span>Pari sûr pour combiné</span>
                    <span className="font-mono text-[10px] text-amber-700/80 dark:text-amber-400/80">% · S</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-bold text-slate-900 dark:text-white min-w-0 truncate">
                      {verification.safePick.pick}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {verification.safePick.confidence}%
                      </span>
                      {verification.safePick.odds && (
                        <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                          {verification.safePick.odds.toFixed(2)}
                        </span>
                      )}
                      {verification.safePick.status === 'won' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500" aria-label="Validé" />
                      ) : verification.safePick.status === 'lost' ? (
                        <XCircle className="w-4 h-4 text-rose-500" aria-label="Manqué" />
                      ) : (
                        <MinusCircle className="w-4 h-4 text-slate-400" aria-label="Non vérifiable" />
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Analyse narrative */}
              {verification.snapshot.analysis.summary && (
                <div className="rounded-2xl border border-blue-100 dark:border-white/10 bg-[#F4F8FF] dark:bg-[#071124] p-4 space-y-2">
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    Analyse enregistrée
                  </div>
                  <p
                    className={`text-xs leading-relaxed text-slate-700 dark:text-slate-300 ${
                      narrativeExpanded ? '' : 'line-clamp-3'
                    }`}
                  >
                    {verification.snapshot.analysis.summary}
                  </p>
                  <button
                    type="button"
                    onClick={() => setNarrativeExpanded((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-sky-400 hover:underline"
                  >
                    <span>{narrativeExpanded ? 'Réduire' : 'Lire la suite'}</span>
                    {narrativeExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>
              )}

              {/* Top Predictions vérifiées */}
              <div className="rounded-2xl border border-blue-100 dark:border-white/10 bg-white dark:bg-[#071124] overflow-hidden">
                <div className="px-4 py-3 border-b border-blue-100 dark:border-white/10 flex items-center justify-between text-xs font-bold text-slate-900 dark:text-white">
                  <span>Top Predictions</span>
                  <div className="flex items-center gap-5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                    <span>%</span>
                    <span>S</span>
                  </div>
                </div>
                <div className="divide-y divide-blue-100 dark:divide-white/10">
                  {verification.topPredictions.map((row, rowIdx) => (
                    <div
                      key={`${row.id}-${rowIdx}`}
                      className="px-4 py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {row.category}
                        </div>
                        <div className="text-slate-600 dark:text-slate-300 truncate mt-0.5">
                          {row.pick}
                          {row.actualNote ? ` · (${row.actualNote})` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-4 shrink-0">
                        <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100 w-9 text-right">
                          {row.confidence}%
                        </span>
                        <span className="w-5 flex justify-center">
                          {row.status === 'won' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-500" aria-label="Validé" />
                          ) : row.status === 'lost' ? (
                            <XCircle className="w-4 h-4 text-rose-500" aria-label="Manqué" />
                          ) : (
                            <MinusCircle className="w-4 h-4 text-slate-400" aria-label="Non vérifiable" />
                          )}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          ) : (
            <section className="rounded-2xl border border-blue-100 dark:border-blue-500/20 bg-[#F4F8FF] dark:bg-[#071124] p-4 space-y-1.5">
              <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
                <span>Vérification de l&apos;analyse IA</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Aucune analyse enregistrée avant la fin de ce match. Lancez une analyse sur un match <strong>En direct</strong> ou <strong>À venir</strong> : elle sera sauvegardée automatiquement pour vérifier ici le score exact et chaque prédiction dès que le match sera terminé.
              </p>
            </section>
          )}

          {infoItems.length > 0 && (
            <section>
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 tracking-wide mb-2.5">
                Informations de rencontre
              </h3>
              <div className="border border-blue-100 dark:border-blue-500/15 rounded-2xl divide-y divide-blue-100 dark:divide-white/10 bg-white dark:bg-[#071124]">
                {infoItems.map((item, itemIdx) => (
                  <div
                    key={`${item.label}-${itemIdx}`}
                    className="px-3.5 py-2 flex items-center justify-between text-xs"
                  >
                    <span className="text-slate-500 dark:text-slate-400">{item.label}</span>
                    <span className="font-medium text-slate-900 dark:text-slate-100">{item.value}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section>
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 tracking-wide mb-2.5">
              Statistiques détaillées ({subGames.length})
            </h3>
            {subGames.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 border border-blue-100 dark:border-blue-500/15 rounded-2xl p-4">
                Aucune statistique secondaire disponible pour ce match terminé.
              </p>
            ) : (
              <div className="border border-blue-100 dark:border-blue-500/15 rounded-2xl divide-y divide-blue-100 dark:divide-white/10 bg-white dark:bg-[#071124]">
                {subGames.map((sg, sgIdx) => (
                  <div
                    key={`${sg.title}-${sgIdx}`}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-4 text-xs"
                  >
                    <span className="text-slate-600 dark:text-slate-300 font-medium">{sg.title}</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 shrink-0">
                      {sg.score}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
