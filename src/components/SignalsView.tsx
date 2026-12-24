import { useEffect, useMemo, useState } from 'react';
import { Bell, BellRing, Clock, Crown, Lock, PauseCircle, PlayCircle, RefreshCw, Sparkles } from 'lucide-react';
import type { TranslationBundle } from '../i18n/translations';
import { SPORT_OPTIONS } from '../types/liveFeed';
import type { DetectedSignal, SignalMarketCategory } from '../types/radarMatch';
import { TeamLogo } from './TeamLogo';

interface SignalsViewProps {
  signals: DetectedSignal[];
  isLoading: boolean;
  error: string | null;
  sports: number;
  onSportsChange: (id: number) => void;
  isVip: boolean;
  isUpdatesPaused: boolean;
  onToggleUpdatesPause: () => void;
  freeQuotaRemaining: number | null;
  freeCycleNextAtMs: number | null;
  vipCycleNextAtMs: number | null;
  notifPermission: NotificationPermission | 'unsupported';
  onRequestNotifPermission: () => void;
  onRefresh: () => void;
  onAnalyzeSignalMatch: (signal: DetectedSignal) => void;
  onOpenPlans: () => void;
  onOpenSettings?: () => void;
  t: TranslationBundle;
}

const MARKET_FILTERS: Array<'ALL' | SignalMarketCategory> = [
  'ALL',
  '1X2',
  'Double Chance (1X/12/2X)',
  'Total Buts (+/-)',
  'BTTS (Oui/Non)',
  'Handicap',
  'Corners (+/-)',
  'Cartons Jaunes (+/-)',
  'Fautes (+/-)',
  '1ère Mi-temps',
  'Score Exact Estimé',
];

function formatCountdown(targetMs: number | null, nowMs: number): string {
  if (!targetMs || targetMs <= nowMs) return '00:00';
  const totalSec = Math.floor((targetMs - nowMs) / 1000);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function SignalsView({
  signals,
  isLoading,
  error,
  sports,
  onSportsChange,
  isVip,
  isUpdatesPaused,
  onToggleUpdatesPause,
  freeQuotaRemaining,
  freeCycleNextAtMs,
  vipCycleNextAtMs,
  notifPermission,
  onRequestNotifPermission,
  onRefresh,
  onAnalyzeSignalMatch,
  onOpenPlans,
  onOpenSettings,
  t,
}: SignalsViewProps) {
  const [tierFilter, setTierFilter] = useState<'ALL' | 'vip' | 'free'>('ALL');
  const [marketFilter, setMarketFilter] = useState<'ALL' | SignalMarketCategory>('ALL');
  const [highConfidenceOnly, setHighConfidenceOnly] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const filtered = useMemo(() => {
    return signals
      .filter((s) => (tierFilter === 'ALL' ? true : s.tier === tierFilter))
      .filter((s) => (marketFilter === 'ALL' ? true : s.marketCategory === marketFilter))
      .filter((s) => (highConfidenceOnly ? s.confidence > 80 : true))
      .sort((a, b) => {
        if (a.tier !== b.tier) return a.tier === 'vip' ? -1 : 1;
        return b.confidence - a.confidence;
      });
  }, [signals, tierFilter, marketFilter, highConfidenceOnly]);

  const freeCountdown = formatCountdown(freeCycleNextAtMs, nowMs);
  const vipCountdown = formatCountdown(vipCycleNextAtMs, nowMs);
  const vipCount = useMemo(() => signals.filter((s) => s.tier === 'vip').length, [signals]);
  const highConfidenceCount = useMemo(
    () => signals.filter((s) => s.confidence > 80).length,
    [signals]
  );

  return (
    <div className="space-y-5">
      <div className="bg-gradient-to-br from-[#EFF5FF] via-white to-amber-50/70 dark:from-[#0F203D] dark:to-[#0B172E] border border-blue-200 dark:border-blue-500/35 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
              {t.signalsTitle}
            </h1>
            <span className="px-2 py-0.5 text-[11px] font-bold tracking-wider uppercase rounded-md bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/35">
              GOLD
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            {isVip ? t.signalsSubtitleVip : t.signalsSubtitleFree}
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-300 font-semibold">
              <Crown className="w-3.5 h-3.5" aria-hidden="true" />
              <span>VIP GOLD (1 match / 2 h) : {vipCountdown}</span>
            </span>
            <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Découverte (1 match / 1 h) : {freeCountdown}</span>
            </span>
            {!isVip && freeQuotaRemaining !== null && (
              <>
                <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
                <span>Gratuit/jour : {freeQuotaRemaining}/3</span>
              </>
            )}
            {isUpdatesPaused && (
              <>
                <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
                <span className="px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30 font-semibold">
                  Mises à jour arrêtées
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!isVip && (
            <button
              type="button"
              onClick={onOpenPlans}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg bg-amber-400 text-[#120E04] hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0"
            >
              <Crown className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Activer VIP GOLD</span>
            </button>
          )}

          {notifPermission !== 'unsupported' && (
            <button
              type="button"
              onClick={onRequestNotifPermission}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                notifPermission === 'granted'
                  ? 'bg-blue-600/10 dark:bg-blue-500/15 text-blue-700 dark:text-sky-400 border-blue-500/40'
                  : 'bg-white dark:bg-[#0B172E] text-slate-700 dark:text-slate-200 border-blue-200 dark:border-amber-500/25 hover:border-amber-500/45'
              }`}
            >
              {notifPermission === 'granted' ? (
                <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Bell className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>
                {notifPermission === 'granted' ? t.notificationsEnabled : t.enableNotifications}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleUpdatesPause}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              isUpdatesPaused
                ? 'bg-blue-600/10 dark:bg-blue-500/15 text-blue-700 dark:text-sky-400 border-blue-500/40 hover:bg-blue-500/25'
                : 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/35 hover:bg-rose-500/20'
            }`}
          >
            {isUpdatesPaused ? (
              <PlayCircle className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <PauseCircle className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{isUpdatesPaused ? 'Reprendre MÀJ' : 'Arrêter MÀJ'}</span>
          </button>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading || isUpdatesPaused}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-600 dark:bg-blue-500 text-white hover:bg-blue-500 dark:hover:bg-blue-400 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Actualiser</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/15">
          <button
            type="button"
            onClick={() => setTierFilter('ALL')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
              tierFilter === 'ALL'
                ? 'bg-blue-600 dark:bg-blue-500 text-white font-semibold'
                : 'text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-sky-300'
            }`}
          >
            Tous ({signals.length})
          </button>
          <button
            type="button"
            onClick={() => setTierFilter('vip')}
            className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
              tierFilter === 'vip'
                ? 'bg-amber-400 text-[#120E04] font-bold'
                : 'text-amber-700 dark:text-amber-300 hover:bg-amber-500/10'
            }`}
          >
            <Crown className="w-3 h-3" aria-hidden="true" />
            <span>VIP GOLD ({vipCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setTierFilter('free')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
              tierFilter === 'free'
                ? 'bg-blue-600 dark:bg-blue-500 text-white font-semibold'
                : 'text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-sky-300'
            }`}
          >
            Découverte ({Math.max(0, signals.length - vipCount)})
          </button>
        </div>

        <button
          type="button"
          onClick={() => setHighConfidenceOnly((prev) => !prev)}
          aria-pressed={highConfidenceOnly}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border whitespace-nowrap shrink-0 transition-colors ${
            highConfidenceOnly
              ? 'bg-emerald-600 dark:bg-emerald-500 text-white border-emerald-600 dark:border-emerald-500'
              : 'bg-white dark:bg-[#0B172E] border-emerald-300/70 dark:border-emerald-500/35 text-emerald-700 dark:text-emerald-300 hover:border-emerald-500/60'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Confiance &gt; 80% ({highConfidenceCount})</span>
        </button>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {SPORT_OPTIONS.slice(0, 8).map((sp) => (
          <button
            key={sp.id}
            type="button"
            onClick={() => onSportsChange(sp.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
              sports === sp.id
                ? 'bg-blue-600 dark:bg-blue-500 text-white font-semibold'
                : 'bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/15 text-slate-600 dark:text-slate-300 hover:border-blue-500/45'
            }`}
          >
            {sp.label}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {MARKET_FILTERS.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setMarketFilter(cat)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
              marketFilter === cat
                ? 'bg-blue-600 dark:bg-blue-500 text-white border border-blue-600 dark:border-blue-500 font-semibold'
                : 'bg-[#EFF5FF] dark:bg-[#0B172E] text-slate-600 dark:text-slate-400 border border-blue-100/70 dark:border-transparent hover:text-blue-700 dark:hover:text-sky-300'
            }`}
          >
            {cat === 'ALL' ? 'Tous les marchés' : cat}
          </button>
        ))}
      </div>

      {error && (
        <div className="bg-white dark:bg-[#0B172E] border border-red-200 dark:border-red-900/60 rounded-2xl p-6 text-center space-y-2">
          <p className="text-sm font-semibold text-red-700 dark:text-red-400">{error}</p>
          <button
            type="button"
            onClick={onRefresh}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 dark:bg-blue-500 text-white"
          >
            Réessayer
          </button>
        </div>
      )}

      {!error && isLoading && filtered.length === 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/15 rounded-2xl p-5 h-44 animate-pulse"
            />
          ))}
        </div>
      )}

      {!error && !isLoading && filtered.length === 0 && (
        <div className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/15 rounded-2xl p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {highConfidenceOnly
              ? 'Aucun signal avec une confiance supérieure à 80% pour ce filtre.'
              : 'Aucune sélection VIP GOLD détectée pour ce marché actuellement.'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {highConfidenceOnly
              ? 'Désactivez le filtre « Confiance > 80% » pour afficher tous les signaux.'
              : 'Sélectionnez « Tous les marchés » ou changez de discipline sportive.'}
          </p>
          {highConfidenceOnly && (
            <button
              type="button"
              onClick={() => setHighConfidenceOnly(false)}
              className="mt-2 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 dark:bg-blue-500 text-white"
            >
              Afficher tous les signaux
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filtered.map((signal) => (
          <div
            key={signal.id}
            className={`rounded-2xl p-4 flex flex-col justify-between gap-4 border ${
              signal.tier === 'vip'
                ? 'bg-white dark:bg-[#0B172E] border-amber-400/55 dark:border-amber-400/40'
                : 'bg-white dark:bg-[#0B172E] border-blue-100 dark:border-blue-500/15'
            }`}
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="truncate">
                  {signal.sportLabel} · {signal.league}
                </span>
                <span
                  className={`font-mono tabular-nums font-semibold shrink-0 ${
                    signal.tier === 'vip'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-blue-700 dark:text-sky-400'
                  }`}
                >
                  {signal.minuteText} {signal.isLive ? `(${signal.currentScore})` : ''} · {signal.tier === 'vip' ? 'VIP GOLD' : 'Découverte'}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <TeamLogo name={signal.homeTeam} directUrl={signal.homeLogo} size="md" />
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {signal.homeTeam}
                  </span>
                </div>
                <span className="text-xs text-slate-400 dark:text-slate-500 shrink-0">vs</span>
                <div className="flex items-center gap-2 min-w-0 justify-end">
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate text-right">
                    {signal.awayTeam}
                  </span>
                  <TeamLogo name={signal.awayTeam} directUrl={signal.awayLogo} size="md" />
                </div>
              </div>

              <div
                className={`p-3 rounded-xl border space-y-1.5 ${
                  signal.tier === 'vip'
                    ? 'bg-amber-50/70 dark:bg-[#071124] border-amber-400/45 dark:border-amber-400/35'
                    : 'bg-[#F4F8FF] dark:bg-[#071124] border-blue-100 dark:border-blue-500/15'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {signal.marketCategory}
                  </span>
                  <span className="font-mono text-xs font-bold tabular-nums text-blue-700 dark:text-sky-400">
                    Cote {signal.odds.toFixed(2)} · Confiance {signal.confidence}%
                  </span>
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {signal.locked ? (
                    <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                      <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{signal.marketSelection}</span>
                    </span>
                  ) : (
                    signal.marketSelection
                  )}
                </div>
                {!signal.locked && (
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    1ère MT : {signal.firstHalfEstimation} · Score estimé : {signal.exactScoreEstimation}
                  </div>
                )}
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {signal.reason}
              </p>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-blue-100 dark:border-blue-500/15">
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Cadence : {signal.cadenceLabel} · Edge {signal.impliedEdge > 0 ? `+${signal.impliedEdge}%` : `${signal.impliedEdge}%`}
              </span>

              {signal.locked ? (
                <button
                  type="button"
                  onClick={isVip && onOpenSettings ? onOpenSettings : onOpenPlans}
                  className="px-3 py-1.5 text-xs font-bold rounded-lg bg-amber-400 text-[#120E04] hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0"
                >
                  {isVip ? 'Synchroniser VIP GOLD' : 'Débloquer VIP GOLD'}
                </button>
              ) : signal.tier === 'vip' ? (
                <button
                  type="button"
                  onClick={() => onAnalyzeSignalMatch(signal)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-amber-400 text-[#120E04] hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.analyzeAiBtn}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onAnalyzeSignalMatch(signal)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600/10 dark:bg-blue-500/15 text-blue-700 dark:text-sky-400 border border-blue-500/35 hover:bg-blue-600 dark:hover:bg-blue-500 hover:text-white transition-colors whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.analyzeAiBtn}</span>
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
