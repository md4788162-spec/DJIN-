import {
  AlertTriangle,
  ArrowUpRight,
  Layers,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
  Target,
  TrendingUp,
  X,
} from 'lucide-react';
import type { FavoritesConsolidatedSummary } from '../types/radarMatch';

interface FavoritesSummaryPanelProps {
  open: boolean;
  matchCount: number;
  loading: boolean;
  error: string | null;
  summary: FavoritesConsolidatedSummary | null;
  generatedAt: string | null;
  onRefresh: () => void;
  onClose: () => void;
  onInspectMatch?: (matchId: number) => void;
}

function getRiskTierClass(tier: 'faible' | 'modéré' | 'élevé'): string {
  if (tier === 'faible') {
    return 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30';
  }
  if (tier === 'élevé') {
    return 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30';
  }
  return 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30';
}

export function FavoritesSummaryPanel({
  open,
  matchCount,
  loading,
  error,
  summary,
  generatedAt,
  onRefresh,
  onClose,
  onInspectMatch,
}: FavoritesSummaryPanelProps) {
  if (!open) return null;

  const formattedTime = generatedAt
    ? new Date(generatedAt).toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <section
      aria-label="Résumé IA consolidé des matchs favoris"
      className="bg-white dark:bg-[#0B172E] border border-blue-200 dark:border-blue-500/30 rounded-2xl overflow-hidden shadow-sm"
    >
      {/* Header */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-blue-100 dark:border-blue-500/20 bg-gradient-to-r from-[#EFF5FF] via-white to-amber-50/60 dark:from-[#0F203D] dark:via-[#0B172E] dark:to-[#13203A] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs">
            <Star className="w-4 h-4 fill-white" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Résumé IA consolidé · Favoris ({matchCount})
              </h2>
              {formattedTime && !loading && (
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  Synthèse à {formattedTime}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
              Analyse simultanée de tous vos matchs marqués d’une étoile
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading || matchCount === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 dark:bg-blue-500 text-white hover:bg-blue-500 dark:hover:bg-blue-400 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{loading ? 'Analyse…' : 'Actualiser'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le résumé IA des favoris"
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-blue-50 dark:hover:bg-blue-500/15 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="p-4 sm:p-5 space-y-4">
        {loading && (
          <div className="py-6 flex flex-col items-center justify-center text-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-sky-400 flex items-center justify-center">
              <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
            </div>
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Analyse simultanée de {matchCount} match{matchCount > 1 ? 's' : ''} favori{matchCount > 1 ? 's' : ''} en cours…
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
              L’IA croise les cotes, scores en direct et dynamiques statistiques de chaque rencontre sélectionnée.
            </p>
          </div>
        )}

        {!loading && error && (
          <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50/70 dark:bg-red-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-red-700 dark:text-red-300">
                Impossible de générer le résumé consolidé
              </p>
              <p className="text-xs text-red-600/90 dark:text-red-300/85">{error}</p>
            </div>
            <button
              type="button"
              onClick={onRefresh}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-500 transition-colors shrink-0 self-start sm:self-auto"
            >
              Réessayer
            </button>
          </div>
        )}

        {!loading && !error && summary && (
          <div className="space-y-4">
            {/* Global Verdict + Best Opportunity */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
              <div className="lg:col-span-2 rounded-xl border border-blue-100 dark:border-blue-500/20 bg-[#F4F8FF] dark:bg-[#071124] p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 dark:text-sky-400">
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{summary.dominantTrend}</span>
                  </div>
                  <span className="font-mono text-xs font-bold tabular-nums px-2.5 py-0.5 rounded-md bg-blue-600 text-white">
                    Confiance globale {summary.overallConfidence}%
                  </span>
                </div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white leading-snug">
                  {summary.headline}
                </h3>
                <p className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed">
                  {summary.globalVerdict}
                </p>
              </div>

              <div className="rounded-xl border border-amber-200 dark:border-amber-500/35 bg-amber-50/70 dark:bg-amber-950/20 p-4 flex flex-col justify-between gap-2.5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                      <Target className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Meilleur signal</span>
                    </span>
                    <span className="font-mono text-xs font-bold tabular-nums text-amber-700 dark:text-amber-300">
                      {summary.bestOpportunity.confidence}%
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    {summary.bestOpportunity.matchLabel}
                  </p>
                  <p className="text-sm font-bold text-blue-700 dark:text-sky-300">
                    {summary.bestOpportunity.pick}{' '}
                    <span className="font-mono text-xs text-slate-600 dark:text-slate-300">
                      ({summary.bestOpportunity.oddsLabel})
                    </span>
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug">
                    {summary.bestOpportunity.reason}
                  </p>
                </div>
                {onInspectMatch && (
                  <button
                    type="button"
                    onClick={() => onInspectMatch(summary.bestOpportunity.matchId)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-sky-400 hover:underline self-start"
                  >
                    <span>Ouvrir le match</span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            {/* Individual Match Digests */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                <TrendingUp className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" aria-hidden="true" />
                <span>Lecture comparée par match ({summary.matchSummaries.length})</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {summary.matchSummaries.map((item, itemIdx) => (
                  <div
                    key={`${item.matchId}-${itemIdx}`}
                    className="rounded-xl border border-blue-100 dark:border-blue-500/20 bg-white dark:bg-[#081327] p-3 flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                          {item.statusLabel}
                        </p>
                        <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                          {item.matchLabel}
                        </p>
                      </div>
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-md border shrink-0 ${getRiskTierClass(
                          item.riskTier
                        )}`}
                      >
                        Risque {item.riskTier}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-blue-50 dark:border-white/5">
                      <span className="text-xs font-bold text-blue-700 dark:text-sky-300">
                        {item.recommendedPick}
                      </span>
                      <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
                        <span className="px-1.5 py-0.5 rounded bg-[#EFF5FF] dark:bg-[#0F203D] text-slate-700 dark:text-slate-200 font-semibold">
                          Score {item.exactScore}
                        </span>
                        <span className="font-bold text-blue-700 dark:text-sky-400">
                          {item.confidence}%
                        </span>
                      </div>
                    </div>

                    <div className="flex items-end justify-between gap-2">
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug">
                        {item.keyInsight}
                      </p>
                      {onInspectMatch && (
                        <button
                          type="button"
                          onClick={() => onInspectMatch(item.matchId)}
                          className="text-[11px] font-semibold text-blue-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
                        >
                          Détails →
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Suggested Combo + Cross Risks */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {summary.suggestedCombo && summary.suggestedCombo.legs.length > 0 && (
                <div className="rounded-xl border border-blue-100 dark:border-blue-500/20 bg-[#F4F8FF]/70 dark:bg-[#071124] p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                      <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" aria-hidden="true" />
                      <span>{summary.suggestedCombo.title}</span>
                    </span>
                    <span className="font-mono text-xs font-bold tabular-nums px-2 py-0.5 rounded bg-blue-600 text-white">
                      Cote ~{summary.suggestedCombo.combinedOddsEstimate}
                    </span>
                  </div>
                  <ul className="space-y-1.5">
                    {summary.suggestedCombo.legs.map((leg, legIdx) => (
                      <li
                        key={`${leg.matchId}-${leg.pick}-${legIdx}`}
                        className="text-xs flex items-center justify-between gap-2 text-slate-700 dark:text-slate-200"
                      >
                        <span className="truncate font-medium">{leg.matchLabel}</span>
                        <span className="font-semibold text-blue-700 dark:text-sky-300 whitespace-nowrap shrink-0">
                          {leg.pick}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 pt-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                    <span>{summary.suggestedCombo.safetyNote}</span>
                  </p>
                </div>
              )}

              <div className="rounded-xl border border-blue-100 dark:border-blue-500/20 bg-[#F4F8FF]/70 dark:bg-[#071124] p-3.5 space-y-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
                  <span>Points de vigilance croisés</span>
                </div>
                <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
                  {summary.crossRisks.map((risk, idx) => (
                    <li key={idx}>{risk}</li>
                  ))}
                </ul>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-blue-100/70 dark:border-white/5">
                  {summary.disclaimer}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
