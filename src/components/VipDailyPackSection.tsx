import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Bell,
  BellOff,
  CalendarClock,
  CheckCircle2,
  Flag,
  Flame,
  History,
  Lock,
  MinusCircle,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
  Star,
  Target,
  Trophy,
  XCircle,
} from 'lucide-react';
import {
  getWebPushStatus,
  subscribeToWebPush,
  unsubscribeFromWebPush,
  updateWebPushPrefs,
  type PushClientStatus,
} from '../lib/webPushClient';
import type {
  VipEliteDailyApiResponse,
  VipElitePickItem,
  VipEliteSpecialStatItem,
  VipHistoryApiResponse,
  VipHistoryEntry,
  VipHistoryStatus,
} from '../types/radarMatch';

interface VipDailyPackSectionProps {
  eliteData?: VipEliteDailyApiResponse | null;
  eliteLoading?: boolean;
  eliteRefreshing?: boolean;
  eliteError?: string | null;
  historyData?: VipHistoryApiResponse | null;
  historyLoading?: boolean;
  initialViewMode?: 'daily' | 'history';
  apiHeaders?: Record<string, string>;
  isVip?: boolean;
  isAdmin?: boolean;
  onAdminRefreshElite?: () => void;
  onReloadElite?: () => void;
  onReloadHistory?: (forceFresh?: boolean) => void;
  onUnlockVipScroll?: () => void;
}

const TARGET_COUNTRIES_FALLBACK = [
  'Espagne',
  'Allemagne',
  'Portugal',
  'Pays-Bas',
  'Argentine',
  'Angleterre',
  'États-Unis',
  'Mali',
  'France',
  'Danemark',
  'Norvège',
  'Autriche',
  'Italie',
  'Turquie',
];

function formatKickoff(unix: number | null | undefined): string {
  if (!unix || !Number.isFinite(unix)) return '--:--';
  try {
    return new Date(unix * 1000).toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '--:--';
  }
}

function formatPublishedTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

function formatDateLabel(dateKey: string | null | undefined): string {
  if (!dateKey) return "Aujourd'hui";
  try {
    return new Date(`${dateKey}T12:00:00Z`).toLocaleDateString('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    });
  } catch {
    return dateKey;
  }
}

function TeamBadge({ name, logo }: { name: string; logo: string | null }) {
  const [imgErr, setImgErr] = useState(false);
  if (logo && !imgErr) {
    return (
      <img
        src={logo}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgErr(true)}
        className="w-8 h-8 rounded-full object-contain bg-white dark:bg-[#071124] border border-blue-200 dark:border-blue-500/25 shrink-0"
      />
    );
  }
  return (
    <span className="w-8 h-8 rounded-full bg-blue-600/15 dark:bg-blue-500/20 text-blue-700 dark:text-sky-300 text-[11px] font-bold inline-flex items-center justify-center shrink-0">
      {name.slice(0, 2).toUpperCase()}
    </span>
  );
}

function riskStyle(risk: VipElitePickItem['riskLevel']): {
  label: string;
  cls: string;
} {
  if (risk === 'faible') {
    return {
      label: 'Risque faible',
      cls: 'text-emerald-700 dark:text-emerald-400',
    };
  }
  if (risk === 'élevé') {
    return {
      label: 'Risque élevé',
      cls: 'text-rose-700 dark:text-rose-400',
    };
  }
  return {
    label: 'Risque modéré',
    cls: 'text-amber-700 dark:text-amber-400',
  };
}

function historyStatusMeta(status: VipHistoryStatus): {
  label: string;
  cls: string;
  icon: ReactNode;
} {
  if (status === 'won') {
    return {
      label: 'Gagné',
      cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
      icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
    };
  }
  if (status === 'lost') {
    return {
      label: 'Perdu',
      cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
      icon: <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
    };
  }
  return {
    label: 'Annulé',
    cls: 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30',
    icon: <MinusCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
  };
}

function historyCategoryCls(cat: VipHistoryEntry['category']): string {
  switch (cat) {
    case 'first_half':
      return 'text-blue-600 dark:text-sky-400';
    case 'exact':
      return 'text-amber-600 dark:text-amber-400';
    case 'yellow_cards':
      return 'text-amber-600 dark:text-yellow-400';
    case 'fouls':
      return 'text-sky-600 dark:text-sky-300';
    case 'corners':
      return 'text-emerald-600 dark:text-emerald-400';
    default:
      return 'text-blue-600 dark:text-sky-400';
  }
}

export function VipDailyPackSection({
  eliteData,
  eliteLoading = false,
  eliteRefreshing = false,
  eliteError = null,
  historyData = null,
  historyLoading = false,
  initialViewMode = 'daily',
  apiHeaders = {},
  isVip = false,
  isAdmin = false,
  onAdminRefreshElite,
  onReloadElite,
  onReloadHistory,
  onUnlockVipScroll,
}: VipDailyPackSectionProps) {
  const [viewMode, setViewMode] = useState<'daily' | 'history'>(initialViewMode);
  const [filter, setFilter] = useState<'all' | 'priority' | 'fallback'>('all');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'won' | 'lost' | 'cancelled'>('all');
  const [pushStatus, setPushStatus] = useState<PushClientStatus>({
    supported: false,
    permission: 'unsupported',
    subscribed: false,
    notifyDailyPicks: true,
    notifyResults: true,
    endpoint: null,
  });
  const [pushBusy, setPushBusy] = useState(false);
  const [pushFeedback, setPushFeedback] = useState<{
    tone: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [adminPushBusy, setAdminPushBusy] = useState<'daily' | 'results' | 'test' | null>(null);

  useEffect(() => {
    setViewMode(initialViewMode);
  }, [initialViewMode]);

  useEffect(() => {
    setFilter('all');
  }, [eliteData?.dateKey]);

  const headersSignature = `${apiHeaders['x-admin-token'] || ''}|${apiHeaders['x-vip-token'] || ''}|${apiHeaders['x-phone-token'] || ''}|${isAdmin ? '1' : '0'}`;

  useEffect(() => {
    let active = true;
    void getWebPushStatus(apiHeaders).then((status) => {
      if (active) setPushStatus(status);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [headersSignature]);

  const handleEnablePush = async () => {
    setPushBusy(true);
    setPushFeedback(null);
    try {
      const next = await subscribeToWebPush({
        headers: apiHeaders,
        notifyDailyPicks: true,
        notifyResults: true,
      });
      setPushStatus(next);
      setPushFeedback({ tone: 'ok', text: 'Alertes push activées.' });
    } catch (err) {
      setPushFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Activation impossible.',
      });
    } finally {
      setPushBusy(false);
    }
  };

  const handleDisablePush = async () => {
    setPushBusy(true);
    setPushFeedback(null);
    try {
      const next = await unsubscribeFromWebPush(apiHeaders);
      setPushStatus(next);
      setPushFeedback({ tone: 'ok', text: 'Alertes push désactivées.' });
    } finally {
      setPushBusy(false);
    }
  };

  const handleTogglePushPref = async (key: 'notifyDailyPicks' | 'notifyResults') => {
    setPushBusy(true);
    setPushFeedback(null);
    try {
      const next = await updateWebPushPrefs({
        headers: apiHeaders,
        notifyDailyPicks:
          key === 'notifyDailyPicks' ? !pushStatus.notifyDailyPicks : pushStatus.notifyDailyPicks,
        notifyResults:
          key === 'notifyResults' ? !pushStatus.notifyResults : pushStatus.notifyResults,
      });
      setPushStatus(next);
    } catch (err) {
      setPushFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Mise à jour impossible.',
      });
    } finally {
      setPushBusy(false);
    }
  };

  const handleAdminSendPush = async (mode: 'daily' | 'results' | 'test') => {
    setAdminPushBusy(mode);
    setPushFeedback(null);
    try {
      const res = await fetch('/api/admin/push/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...apiHeaders,
        },
        body: JSON.stringify({ mode }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        sent?: number;
        totalTargets?: number;
        failed?: number;
      };
      if (!res.ok) {
        setPushFeedback({ tone: 'err', text: json.error || 'Échec de l’envoi push.' });
        return;
      }
      if ((json.totalTargets ?? 0) === 0) {
        setPushFeedback({ tone: 'err', text: 'Aucun appareil abonné aux alertes push.' });
      } else {
        setPushFeedback({
          tone: 'ok',
          text: `${json.sent ?? 0} notification${(json.sent ?? 0) > 1 ? 's' : ''} envoyée${
            (json.sent ?? 0) > 1 ? 's' : ''
          }${json.failed ? ` · ${json.failed} échec` : ''}.`,
        });
      }
      const next = await getWebPushStatus(apiHeaders);
      setPushStatus(next);
    } catch {
      setPushFeedback({ tone: 'err', text: 'Erreur réseau lors de l’envoi push.' });
    } finally {
      setAdminPushBusy(null);
    }
  };

  const unlocked = Boolean(isVip || isAdmin || (eliteData && !eliteData.isLocked));
  const picks = eliteData?.picks ?? [];
  const firstHalfZeroZeroPicks = eliteData?.firstHalfZeroZeroPicks ?? [];
  const highExactScorePicks = eliteData?.highExactScorePicks ?? [];
  const yellowCardsSpecialPicks = eliteData?.yellowCardsSpecialPicks ?? [];
  const foulsSpecialPicks = eliteData?.foulsSpecialPicks ?? [];
  const cornersSpecialPicks = eliteData?.cornersSpecialPicks ?? [];
  const specialStatTotal =
    yellowCardsSpecialPicks.length + foulsSpecialPicks.length + cornersSpecialPicks.length;
  const countries =
    eliteData?.priorityCountries && eliteData.priorityCountries.length > 0
      ? eliteData.priorityCountries
      : TARGET_COUNTRIES_FALLBACK;

  const historyItems = historyData?.items ?? [];
  const historyStats = historyData?.stats ?? {
    total: 0,
    settled: 0,
    won: 0,
    lost: 0,
    cancelled: 0,
    pending: 0,
    winRate: 0,
  };
  const filteredHistoryItems = useMemo(() => {
    if (historyFilter === 'all') return historyItems;
    return historyItems.filter((item) => item.status === historyFilter);
  }, [historyItems, historyFilter]);

  const filteredPicks = useMemo(() => {
    if (filter === 'priority') return picks.filter((p) => p.isPriorityLeague);
    if (filter === 'fallback') return picks.filter((p) => !p.isPriorityLeague);
    return picks;
  }, [picks, filter]);

  const priorityCount = picks.filter((p) => p.isPriorityLeague).length;
  const fallbackCount = picks.length - priorityCount;
  const busy = eliteLoading || eliteRefreshing || Boolean(eliteData?.generating);
  const displayError = eliteError || eliteData?.error || null;

  return (
    <section className="bg-white dark:bg-[#0B172E] border border-blue-200 dark:border-blue-500/30 rounded-2xl p-4 sm:p-6 space-y-5 shadow-xs">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <Star
              className="w-5 h-5 text-amber-500 dark:text-amber-400 shrink-0"
              aria-hidden="true"
            />
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white tracking-tight">
              VIP Élite
            </h1>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 capitalize">
            Pronostic du jour · {formatDateLabel(eliteData?.dateKey)}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isAdmin && onAdminRefreshElite && (
            <button
              type="button"
              onClick={onAdminRefreshElite}
              disabled={busy}
              className="min-h-[38px] px-3.5 py-2 text-xs font-semibold rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{busy ? 'Analyse…' : 'Régénérer'}</span>
            </button>
          )}
        </div>
      </div>

      {/* View Switcher: Pronostics du jour / Historique */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setViewMode('daily')}
          className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
            viewMode === 'daily'
              ? 'bg-blue-600 dark:bg-blue-500 text-white'
              : 'bg-[#EFF5FF] dark:bg-[#071124] border border-blue-200 dark:border-blue-500/20 text-slate-700 dark:text-slate-300 hover:border-blue-500/50'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">Pronostics du jour</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setViewMode('history');
            onReloadHistory?.(false);
          }}
          className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
            viewMode === 'history'
              ? 'bg-blue-600 dark:bg-blue-500 text-white'
              : 'bg-[#EFF5FF] dark:bg-[#071124] border border-blue-200 dark:border-blue-500/20 text-slate-700 dark:text-slate-300 hover:border-blue-500/50'
          }`}
        >
          <History className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">
            Historique ({historyStats.total})
          </span>
        </button>
      </div>

      {/* Compact Web Push Notification Bar */}
      {(pushStatus.supported || isAdmin) && (
        <div className="rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/20 px-3 py-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {pushStatus.subscribed ? (
                <Bell className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              ) : (
                <BellOff className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
              )}
              <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {pushStatus.subscribed ? 'Alertes push actives' : 'Alertes push VIP Élite'}
                {isAdmin && typeof pushStatus.subscriberCount === 'number' && (
                  <span className="ml-1.5 font-mono text-[10px] font-medium text-slate-500 dark:text-slate-400">
                    ({pushStatus.subscriberCount} {pushStatus.subscriberCount > 1 ? 'appareils' : 'appareil'})
                  </span>
                )}
              </span>
            </div>

            {pushStatus.supported && (
              <div className="flex items-center gap-1.5 shrink-0">
                {pushStatus.subscribed ? (
                  <>
                    <button
                      type="button"
                      disabled={pushBusy}
                      onClick={() => void handleTogglePushPref('notifyDailyPicks')}
                      className={`min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors disabled:opacity-60 ${
                        pushStatus.notifyDailyPicks
                          ? 'bg-blue-600 dark:bg-blue-500 text-white'
                          : 'bg-white dark:bg-[#0B172E] border border-blue-200 dark:border-blue-500/25 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      Pronos
                    </button>
                    <button
                      type="button"
                      disabled={pushBusy}
                      onClick={() => void handleTogglePushPref('notifyResults')}
                      className={`min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors disabled:opacity-60 ${
                        pushStatus.notifyResults
                          ? 'bg-emerald-600 dark:bg-emerald-500 text-white'
                          : 'bg-white dark:bg-[#0B172E] border border-blue-200 dark:border-blue-500/25 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      Résultats
                    </button>
                    <button
                      type="button"
                      disabled={pushBusy}
                      onClick={() => void handleDisablePush()}
                      className="min-h-[30px] px-2 py-1 rounded-lg text-[11px] font-semibold bg-white dark:bg-[#0B172E] border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-60"
                      aria-label="Désactiver les notifications push"
                    >
                      <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={pushBusy}
                    onClick={() => void handleEnablePush()}
                    className="min-h-[34px] px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                  >
                    <Bell className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{pushBusy ? 'Activation…' : 'Activer'}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {isAdmin && (
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-blue-100 dark:border-blue-500/15">
              <button
                type="button"
                disabled={adminPushBusy !== null}
                onClick={() => void handleAdminSendPush('daily')}
                className="min-h-[32px] px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-60"
              >
                <Send className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>{adminPushBusy === 'daily' ? 'Envoi…' : 'Envoyer pronos'}</span>
              </button>
              <button
                type="button"
                disabled={adminPushBusy !== null}
                onClick={() => void handleAdminSendPush('results')}
                className="min-h-[32px] px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-60"
              >
                <Send className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>{adminPushBusy === 'results' ? 'Envoi…' : 'Envoyer résultats'}</span>
              </button>
              <button
                type="button"
                disabled={adminPushBusy !== null}
                onClick={() => void handleAdminSendPush('test')}
                className="min-h-[32px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#0B172E] border border-blue-200 dark:border-blue-500/25 text-slate-700 dark:text-slate-300 text-[11px] font-semibold disabled:opacity-60"
              >
                {adminPushBusy === 'test' ? 'Test…' : 'Test'}
              </button>
            </div>
          )}

          {pushFeedback && (
            <p
              className={`text-[11px] font-medium ${
                pushFeedback.tone === 'ok'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {pushFeedback.text}
            </p>
          )}
        </div>
      )}

      {viewMode === 'history' ? (
        <div className="space-y-4">
          {/* Summary KPI strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/20 p-3">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Réussite
              </div>
              <div className="font-mono text-lg font-bold tabular-nums text-blue-600 dark:text-sky-400 mt-0.5">
                {historyStats.winRate}%
              </div>
            </div>
            <div className="rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-emerald-200/70 dark:border-emerald-500/25 p-3">
              <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                Gagnés
              </div>
              <div className="font-mono text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                {historyStats.won}
              </div>
            </div>
            <div className="rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-rose-200/70 dark:border-rose-500/25 p-3">
              <div className="text-[11px] font-medium text-rose-700 dark:text-rose-400">
                Perdus
              </div>
              <div className="font-mono text-lg font-bold tabular-nums text-rose-600 dark:text-rose-400 mt-0.5">
                {historyStats.lost}
              </div>
            </div>
            <div className="rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/20 p-3">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Terminés
              </div>
              <div className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
                {historyStats.total}
              </div>
            </div>
          </div>

          {/* Filter pills + refresh button */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {(
                [
                  { id: 'all', label: `Tout (${historyStats.total})` },
                  { id: 'won', label: `Gagnés (${historyStats.won})` },
                  { id: 'lost', label: `Perdus (${historyStats.lost})` },
                  { id: 'cancelled', label: `Annulés (${historyStats.cancelled})` },
                ] as const
              ).map((tab) => {
                const active = historyFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setHistoryFilter(tab.id)}
                    className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-blue-600 dark:bg-blue-500 text-white'
                        : 'bg-[#EFF5FF] dark:bg-[#071124] border border-blue-200 dark:border-blue-500/20 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {onReloadHistory && (
              <button
                type="button"
                onClick={() => onReloadHistory(true)}
                disabled={historyLoading}
                className="min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-xl bg-[#EFF5FF] dark:bg-[#071124] border border-blue-200 dark:border-blue-500/25 text-blue-700 dark:text-sky-300 inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${historyLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Actualiser</span>
              </button>
            )}
          </div>

          {/* Finished matches list */}
          {historyLoading && historyItems.length === 0 ? (
            <div className="rounded-2xl border border-blue-100 dark:border-blue-500/20 bg-[#F8FAFF] dark:bg-[#071124] p-8 text-center">
              <RefreshCw className="w-5 h-5 animate-spin text-blue-500 mx-auto mb-2" aria-hidden="true" />
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Vérification des matchs terminés…
              </p>
            </div>
          ) : filteredHistoryItems.length === 0 ? (
            <div className="rounded-2xl border border-blue-100 dark:border-blue-500/20 bg-[#F8FAFF] dark:bg-[#071124] p-8 text-center space-y-1.5">
              <History className="w-6 h-6 text-slate-400 mx-auto" aria-hidden="true" />
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Aucun match terminé enregistré
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                Dès qu&apos;un match VIP Élite se termine, son résultat s&apos;enregistre automatiquement ici en Gagné ou Perdu.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {filteredHistoryItems.map((entry) => {
                const st = historyStatusMeta(entry.status);
                return (
                  <article
                    key={entry.id}
                    className="rounded-2xl border border-blue-100 dark:border-blue-500/20 bg-[#F8FAFF] dark:bg-[#071124] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className={`font-semibold shrink-0 ${historyCategoryCls(entry.category)}`}>
                          {entry.categoryLabel}
                        </span>
                        <span className="text-slate-400 shrink-0">·</span>
                        <span className="text-slate-500 dark:text-slate-400 truncate">
                          {entry.league}
                        </span>
                      </div>
                      <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                        {entry.dateKey}
                      </span>
                    </div>

                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <TeamBadge name={entry.homeTeam} logo={entry.homeLogo} />
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {entry.homeTeam}
                        </span>
                      </div>
                      <div className="text-center shrink-0 px-2 py-0.5 rounded-lg bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20">
                        <div className="font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-white whitespace-nowrap">
                          {entry.finalScore || '—'}
                        </div>
                        {entry.halfTimeScore && (
                          <div className="font-mono text-[9px] text-slate-400 tabular-nums whitespace-nowrap">
                            MT {entry.halfTimeScore}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center justify-end gap-2 min-w-0 text-right">
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {entry.awayTeam}
                        </span>
                        <TeamBadge name={entry.awayTeam} logo={entry.awayLogo} />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-blue-100 dark:border-blue-500/15">
                      <div className="min-w-0">
                        <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400 truncate">
                          {entry.marketCategory}
                        </div>
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {entry.selection}
                          {entry.secondarySelection ? ` / ${entry.secondarySelection}` : ''}
                          {typeof entry.odds === 'number' && entry.odds > 0 ? (
                            <span className="ml-1.5 font-mono text-amber-600 dark:text-amber-400 tabular-nums">
                              @{entry.odds.toFixed(2)}
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold shrink-0 ${st.cls}`}
                      >
                        {st.icon}
                        <span>{st.label}</span>
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : (
      <>
      {/* Compact Daily Info Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/20 p-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Pronostics du jour
          </div>
          <div className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
            {picks.length}
            <span className="text-xs font-medium text-slate-400">
              {' '}
              / {eliteData?.maxPicks ?? 15}
            </span>
          </div>
        </div>
        <div className="rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/20 p-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Championnats cibles
          </div>
          <div className="font-mono text-lg font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
            {priorityCount}
          </div>
        </div>
        <div className="rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/20 p-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Matchs complémentaires
          </div>
          <div className="font-mono text-lg font-bold tabular-nums text-blue-600 dark:text-sky-400 mt-0.5">
            {fallbackCount}
          </div>
        </div>
        <div className="rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/20 p-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
            <CalendarClock className="w-3 h-3" aria-hidden="true" />
            <span>1x / jour</span>
          </div>
          <div className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
            {formatPublishedTime(eliteData?.publishedAt)}
          </div>
        </div>
      </div>

      {/* Priority Championships Summary */}
      <div className="rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/20 px-3.5 py-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
        <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400 shrink-0">
          <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Ligue 1 &amp; Ligue 2 :</span>
        </span>
        <span className="leading-relaxed">
          {countries.join(' · ')}
        </span>
      </div>

      {/* Error State */}
      {displayError && !busy && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-medium text-rose-700 dark:text-rose-300">
            {displayError}
          </p>
          {onReloadElite && (
            <button
              type="button"
              onClick={onReloadElite}
              className="min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-500 text-white transition-colors"
            >
              Réessayer
            </button>
          )}
        </div>
      )}

      {/* Loading State */}
      {busy && picks.length === 0 && (
        <div className="rounded-2xl border border-blue-100 dark:border-blue-500/20 bg-[#F4F8FF] dark:bg-[#071124] py-12 px-4 text-center space-y-2.5">
          <Sparkles
            className="w-6 h-6 text-amber-500 dark:text-amber-400 animate-pulse mx-auto"
            aria-hidden="true"
          />
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Analyse automatique des matchs du jour…
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
            Vérification des championnats cibles, des marchés 1xBet disponibles et sélection IA (1 à 15 matchs uniques).
          </p>
        </div>
      )}

      {/* Empty State: No Matches Available Today */}
      {!busy && !displayError && picks.length === 0 && (
        <div className="rounded-2xl border border-blue-100 dark:border-blue-500/20 bg-[#F4F8FF] dark:bg-[#071124] py-12 px-4 text-center space-y-2">
          <CalendarClock
            className="w-6 h-6 text-slate-400 mx-auto"
            aria-hidden="true"
          />
          <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Aucun match disponible aujourd&apos;hui
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
            Aucun match de football à venir avec des marchés 1xBet vérifiés n&apos;est disponible pour la journée en cours.
          </p>
        </div>
      )}

      {/* Section 1: 3 Matchs — Score Exact 1ère Mi-Temps 0 - 0 */}
      {firstHalfZeroZeroPicks.length > 0 && (
        <div className="space-y-3 pt-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Target
                className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0"
                aria-hidden="true"
              />
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                Score Exact · 1ère Mi-Temps
              </h2>
            </div>
            <span className="font-mono text-xs font-bold text-blue-600 dark:text-sky-400 shrink-0">
              {firstHalfZeroZeroPicks.length} matchs
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {firstHalfZeroZeroPicks.map((item, idx) => {
              const prob = typeof item.probability === 'number' ? item.probability : 0;
              return (
                <article
                  key={`ht00-${item.matchId}`}
                  className="rounded-2xl border border-blue-200 dark:border-blue-500/30 bg-[#F4F8FF] dark:bg-[#071124] p-3.5 space-y-3 flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono font-bold text-slate-400 shrink-0">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span
                        className={`font-semibold truncate ${
                          item.isTurkey
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-blue-600 dark:text-sky-400'
                        }`}
                      >
                        {item.league}
                      </span>
                    </div>
                    <span className="font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums shrink-0">
                      {formatKickoff(item.kickoffUnix)}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <TeamBadge name={item.homeTeam} logo={item.homeLogo} />
                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {item.homeTeam}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 min-w-0">
                      <TeamBadge name={item.awayTeam} logo={item.awayLogo} />
                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {item.awayTeam}
                      </span>
                    </div>
                  </div>

                  {unlocked && item.score ? (
                    <div className="pt-2.5 border-t border-blue-200/70 dark:border-blue-500/20 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-blue-600 dark:text-sky-400">
                            1ère MT
                          </div>
                          <div className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                            {item.score}
                          </div>
                        </div>
                        <div className="text-right rounded-xl bg-white dark:bg-[#0B172E] border border-blue-200 dark:border-blue-500/30 px-2.5 py-1">
                          <div className="text-[9px] font-semibold uppercase text-slate-400">
                            Cote 1xBet
                          </div>
                          <div className="font-mono text-base font-bold tabular-nums text-amber-600 dark:text-amber-400">
                            {typeof item.odds === 'number' ? item.odds.toFixed(2) : '—'}
                          </div>
                        </div>
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-600 dark:text-slate-300">Probabilité</span>
                          <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                            {prob}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-blue-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-blue-500 to-sky-400"
                            style={{ width: `${Math.max(12, Math.min(100, prob))}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onUnlockVipScroll?.()}
                      className="w-full min-h-[40px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-[#0B172E] border border-amber-300/60 dark:border-amber-500/30 text-xs font-semibold text-amber-600 dark:text-amber-400"
                    >
                      <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>VIP Élite</span>
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* Section 2: 2 Matchs — Score Exact (2 Scores Élevés / match) */}
      {highExactScorePicks.length > 0 && (
        <div className="space-y-3 pt-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Flame
                className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0"
                aria-hidden="true"
              />
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                Score Exact · 2 Scores Élevés
              </h2>
            </div>
            <span className="font-mono text-xs font-bold text-amber-600 dark:text-amber-400 shrink-0">
              {highExactScorePicks.length} matchs
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {highExactScorePicks.map((item, idx) => (
              <article
                key={`high-${item.matchId}`}
                className="rounded-2xl border border-amber-200 dark:border-amber-500/30 bg-[#FFFBF2] dark:bg-[#071124] p-4 space-y-3 flex flex-col justify-between"
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-mono font-bold text-slate-400 shrink-0">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span
                      className={`font-semibold truncate ${
                        item.isTurkey
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {item.league}
                    </span>
                  </div>
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums shrink-0">
                    {formatKickoff(item.kickoffUnix)}
                  </span>
                </div>

                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <TeamBadge name={item.homeTeam} logo={item.homeLogo} />
                    <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                      {item.homeTeam}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono font-bold text-slate-400 uppercase px-1.5 py-0.5 rounded bg-slate-200/60 dark:bg-slate-800/80">
                    vs
                  </span>
                  <div className="flex items-center justify-end gap-2 min-w-0 text-right">
                    <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                      {item.awayTeam}
                    </span>
                    <TeamBadge name={item.awayTeam} logo={item.awayLogo} />
                  </div>
                </div>

                {unlocked && item.scores.length > 0 ? (
                  <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-amber-200/60 dark:border-amber-500/20">
                    {item.scores.slice(0, 2).map((sc, sIdx) => (
                      <div
                        key={sc.score}
                        className="rounded-xl bg-white dark:bg-[#0B172E] border border-amber-200 dark:border-amber-500/30 p-3 text-center space-y-1"
                      >
                        <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                          Score Exact {sIdx + 1}
                        </div>
                        <div className="font-mono text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
                          {sc.score}
                        </div>
                        <div className="flex items-center justify-center gap-2 text-[11px] font-mono tabular-nums">
                          <span className="text-slate-700 dark:text-slate-200 font-semibold">
                            Cote {sc.odds.toFixed(2)}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="text-blue-600 dark:text-sky-400 font-semibold">
                            {sc.probability}%
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => onUnlockVipScroll?.()}
                    className="w-full min-h-[42px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-[#0B172E] border border-amber-300/60 dark:border-amber-500/30 text-xs font-semibold text-amber-600 dark:text-amber-400"
                  >
                    <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Débloquer VIP Élite</span>
                  </button>
                )}
              </article>
            ))}
          </div>
        </div>
      )}

      {/* Section 3: 2 Cartons Jaunes · 1 Fautes · 2 Corners */}
      {specialStatTotal > 0 && (
        <div className="space-y-4 pt-1">
          {(
            [
              {
                key: 'yellowCards',
                title: 'Cartons jaunes',
                items: yellowCardsSpecialPicks,
                border: 'border-amber-200 dark:border-amber-500/30',
                bg: 'bg-[#FFFDF5] dark:bg-[#071124]',
                accent: 'text-amber-600 dark:text-amber-400',
                bar: 'from-amber-500 to-yellow-300',
                icon: <Square className="w-3.5 h-3.5 fill-amber-400 text-amber-500 shrink-0" aria-hidden="true" />,
              },
              {
                key: 'fouls',
                title: 'Fautes',
                items: foulsSpecialPicks,
                border: 'border-sky-200 dark:border-sky-500/30',
                bg: 'bg-[#F4FAFF] dark:bg-[#071124]',
                accent: 'text-sky-600 dark:text-sky-400',
                bar: 'from-sky-500 to-blue-400',
                icon: <ShieldAlert className="w-4 h-4 text-sky-500 dark:text-sky-400 shrink-0" aria-hidden="true" />,
              },
              {
                key: 'corners',
                title: 'Corners',
                items: cornersSpecialPicks,
                border: 'border-emerald-200 dark:border-emerald-500/30',
                bg: 'bg-[#F3FCF8] dark:bg-[#071124]',
                accent: 'text-emerald-600 dark:text-emerald-400',
                bar: 'from-emerald-500 to-teal-400',
                icon: <Flag className="w-4 h-4 text-emerald-500 dark:text-emerald-400 shrink-0" aria-hidden="true" />,
              },
            ] as Array<{
              key: string;
              title: string;
              items: VipEliteSpecialStatItem[];
              border: string;
              bg: string;
              accent: string;
              bar: string;
              icon: ReactNode;
            }>
          )
            .filter((g) => g.items.length > 0)
            .map((group) => (
              <div key={group.key} className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {group.icon}
                    <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                      {group.title} · Plus / Moins
                    </h2>
                  </div>
                  <span className={`font-mono text-xs font-bold shrink-0 ${group.accent}`}>
                    {group.items.length} {group.items.length > 1 ? 'matchs' : 'match'}
                  </span>
                </div>

                <div
                  className={`grid grid-cols-1 ${
                    group.items.length > 1 ? 'md:grid-cols-2' : ''
                  } gap-3`}
                >
                  {group.items.map((item, idx) => {
                    const prob = typeof item.probability === 'number' ? item.probability : 0;
                    return (
                      <article
                        key={`${group.key}-${item.matchId}`}
                        className={`rounded-2xl border ${group.border} ${group.bg} p-3.5 space-y-2.5 flex flex-col justify-between`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-mono font-bold text-slate-400 shrink-0">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <span
                              className={`font-semibold truncate ${
                                item.isTurkey ? 'text-rose-600 dark:text-rose-400' : group.accent
                              }`}
                            >
                              {item.league}
                            </span>
                          </div>
                          <span className="font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums shrink-0">
                            {formatKickoff(item.kickoffUnix)}
                          </span>
                        </div>

                        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <TeamBadge name={item.homeTeam} logo={item.homeLogo} />
                            <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                              {item.homeTeam}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono font-bold text-slate-400 uppercase px-1.5 py-0.5 rounded bg-slate-200/60 dark:bg-slate-800/80">
                            vs
                          </span>
                          <div className="flex items-center justify-end gap-2 min-w-0 text-right">
                            <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                              {item.awayTeam}
                            </span>
                            <TeamBadge name={item.awayTeam} logo={item.awayLogo} />
                          </div>
                        </div>

                        {unlocked && item.direction && typeof item.line === 'number' ? (
                          <div className="space-y-2 pt-2 border-t border-blue-100 dark:border-blue-500/15">
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <div className={`text-[10px] font-semibold uppercase tracking-wide ${group.accent}`}>
                                  {group.title}
                                  {typeof item.avgExpected === 'number' && item.avgExpected > 0
                                    ? ` · Ø${item.avgExpected}`
                                    : ''}
                                </div>
                                <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-tight">
                                  {item.direction === 'over' ? 'Plus de' : 'Moins de'} {item.line}
                                </div>
                              </div>
                              <div className="text-right rounded-xl bg-white dark:bg-[#0B172E] border border-blue-200 dark:border-blue-500/30 px-2.5 py-1 shrink-0">
                                <div className="text-[9px] font-semibold uppercase text-slate-400">
                                  Cote 1xBet
                                </div>
                                <div className="font-mono text-base font-bold tabular-nums text-amber-600 dark:text-amber-400 leading-tight">
                                  {typeof item.odds === 'number' ? item.odds.toFixed(2) : '—'}
                                </div>
                              </div>
                            </div>

                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="text-slate-600 dark:text-slate-300">Probabilité</span>
                                <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                                  {prob}%
                                </span>
                              </div>
                              <div className="h-1.5 w-full rounded-full bg-blue-100 dark:bg-slate-800 overflow-hidden">
                                <div
                                  className={`h-full rounded-full bg-gradient-to-r ${group.bar}`}
                                  style={{ width: `${Math.max(12, Math.min(100, prob))}%` }}
                                />
                              </div>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onUnlockVipScroll?.()}
                            className="w-full min-h-[40px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-[#0B172E] border border-amber-300/60 dark:border-amber-500/30 text-xs font-semibold text-amber-600 dark:text-amber-400"
                          >
                            <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Débloquer VIP Élite</span>
                          </button>
                        )}
                      </article>
                    );
                  })}
                </div>
              </div>
            ))}
        </div>
      )}

      {/* Filters (only when both priority & fallback exist) */}
      {picks.length > 0 && priorityCount > 0 && fallbackCount > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {(
            [
              { id: 'all', label: `Tout (${picks.length})` },
              { id: 'priority', label: `Championnats cibles (${priorityCount})` },
              { id: 'fallback', label: `Compléments (${fallbackCount})` },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-blue-600 dark:bg-blue-500 text-white'
                    : 'bg-[#EFF5FF] dark:bg-[#071124] border border-blue-200 dark:border-blue-500/20 text-slate-700 dark:text-slate-300 hover:border-blue-500/50'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Daily Unique Match Cards */}
      {filteredPicks.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {filteredPicks.map((item, idx) => {
            const risk = riskStyle(item.riskLevel);
            const prob = typeof item.probability === 'number' ? item.probability : 0;
            return (
              <article
                key={item.matchId}
                className="rounded-2xl border border-blue-100 dark:border-blue-500/25 bg-[#F8FAFF] dark:bg-[#071124] p-4 space-y-3.5 flex flex-col justify-between"
              >
                {/* Top Meta Row */}
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-mono font-bold text-slate-400 dark:text-slate-500 shrink-0">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span
                      className={`font-semibold truncate ${
                        item.isPriorityLeague
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-blue-600 dark:text-sky-400'
                      }`}
                    >
                      {item.countryLabel}
                    </span>
                    <span className="text-slate-400 shrink-0">·</span>
                    <span className="text-slate-500 dark:text-slate-400 truncate">
                      {item.league}
                    </span>
                  </div>
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums shrink-0">
                    {formatKickoff(item.kickoffUnix)}
                  </span>
                </div>

                {/* Teams Row */}
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <TeamBadge name={item.homeTeam} logo={item.homeLogo} />
                    <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-tight truncate">
                      {item.homeTeam}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono font-bold text-slate-400 dark:text-slate-500 uppercase px-1.5 py-0.5 rounded bg-slate-200/60 dark:bg-slate-800/80">
                    vs
                  </span>
                  <div className="flex items-center justify-end gap-2 min-w-0 text-right">
                    <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-tight truncate">
                      {item.awayTeam}
                    </span>
                    <TeamBadge name={item.awayTeam} logo={item.awayLogo} />
                  </div>
                </div>

                {/* Prediction Area */}
                {unlocked && item.selection ? (
                  <div className="space-y-2.5 pt-2.5 border-t border-blue-100 dark:border-blue-500/15">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-[10px] font-semibold uppercase tracking-wide text-blue-600 dark:text-sky-400">
                          {item.marketCategory || 'Marché 1xBet'}
                        </div>
                        <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                          {item.selection}
                        </div>
                      </div>

                      <div className="text-right shrink-0 rounded-xl bg-white dark:bg-[#0B172E] border border-blue-200 dark:border-blue-500/30 px-2.5 py-1.5">
                        <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">
                          Cote 1xBet
                        </div>
                        <div className="font-mono text-base font-bold tabular-nums text-amber-600 dark:text-amber-400 leading-tight">
                          {typeof item.odds === 'number' ? item.odds.toFixed(2) : '—'}
                        </div>
                      </div>
                    </div>

                    {/* Probability Bar */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-medium text-slate-600 dark:text-slate-300">
                          Probabilité IA :{' '}
                          <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                            {prob}%
                          </strong>
                        </span>
                        <span className={`font-semibold ${risk.cls}`}>
                          {risk.label}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-blue-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-blue-500 to-amber-400 transition-all duration-300"
                          style={{ width: `${Math.max(10, Math.min(100, prob))}%` }}
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => onUnlockVipScroll?.()}
                    className="w-full min-h-[44px] flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0B172E] border border-amber-300/60 dark:border-amber-500/30 hover:border-amber-500 transition-colors"
                  >
                    <span
                      aria-hidden="true"
                      className="h-3.5 w-24 rounded-full bg-slate-400/50 dark:bg-amber-300/25 blur-[5px] select-none pointer-events-none shrink-0"
                    />
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                      <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Débloquer VIP Élite</span>
                    </span>
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Discreet footer note */}
      {picks.length > 0 && (
        <p className="text-[11px] text-center text-slate-500 dark:text-slate-400 pt-1">
          Sélection unique générée une fois par jour par {eliteData?.aiLabel ?? 'Intelligence Artificielle Gemini'} · Options vérifiées sur 1xBet · Aucun doublon de match.
        </p>
      )}
      </>
      )}
    </section>
  );
}
