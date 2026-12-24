import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  CalendarDays,
  Check,
  Clock,
  Copy,
  Crown,
  Download,
  Flame,
  Lock,
  Radio,
  RefreshCw,
  Scale,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Ticket,
  Trash2,
  Zap,
} from 'lucide-react';
import type { AppLanguage, TranslationBundle } from '../i18n/translations';
import { buildVipExportFilename, downloadJsonFile } from '../lib/exportVipJson';
import {
  fetchWithProxyRecovery,
  parseJsonSafe,
  parseResponseTextSafe,
} from '../lib/safeFetchJson';
import { SPORT_OPTIONS } from '../types/liveFeed';
import type {
  CouponLeg,
  CouponMarketKey,
  CouponMatchTiming,
  CouponOddsLevel,
  FreeCouponQuota,
  GeneratedCoupon,
} from '../types/radarMatch';
import { TeamLogo } from './TeamLogo';

interface CouponGeneratorViewProps {
  sports: number;
  onSportsChange: (id: number) => void;
  lang: AppLanguage;
  isVip: boolean;
  authToken: string | null;
  adminToken?: string | null;
  vipToken: string | null;
  phoneToken?: string | null;
  accountPhone?: string | null;
  clientId: string;
  onRefreshAuthToken?: () => Promise<string | null>;
  onOpenPlans: () => void;
  onExportVipJson?: () => Promise<void> | void;
  t: TranslationBundle;
}

const MARKET_OPTIONS: Array<{
  key: CouponMarketKey;
  label: string;
  hint: string;
}> = [
  { key: 'ALL', label: 'Tous les marchés', hint: 'Mix IA complet' },
  { key: '1X2', label: '1X2', hint: '1 / X / 2' },
  { key: 'DOUBLE_CHANCE', label: 'Double Chance', hint: '1X / 12 / 2X' },
  { key: 'TOTAL_GOALS', label: 'Total Buts', hint: '-1.5 buts / +2.5 Élevé' },
  { key: 'BTTS', label: '2 Équipes Marquent', hint: 'Oui ou Non' },
  { key: 'FIRST_HALF', label: '1ère Mi-temps', hint: '+0.5 / -1.5 MT' },
  { key: 'HOME_GOALS', label: 'Équipe 1 Buts', hint: '0.5 ou 1.5 buts' },
  { key: 'AWAY_GOALS', label: 'Équipe 2 Buts', hint: '0.5 / 1.5 / Moins' },
  { key: 'BTTS_TOTAL', label: 'BTTS & Total Buts', hint: 'Oui & 1.5 / 2.5 ou Non' },
  { key: 'CORNERS', label: 'Corners', hint: '+/- Corners' },
  { key: 'YELLOW_CARDS', label: 'Cartons jaunes', hint: '+/- Cartons' },
];

const LEG_COUNTS = [1, 2, 3, 4, 5, 6, 7] as const;

const ODDS_LEVELS: Array<{
  id: CouponOddsLevel;
  label: string;
  range: string;
  icon: typeof Shield;
  accentClass: string;
}> = [
  {
    id: 'low',
    label: 'Faible',
    range: '×1.3 – 2.0',
    icon: Shield,
    accentClass: 'border-sky-500/60 bg-sky-500/10 text-sky-700 dark:text-sky-300',
  },
  {
    id: 'medium',
    label: 'Moyenne',
    range: '×1.5 – 2.8',
    icon: Scale,
    accentClass: 'border-blue-600/60 bg-blue-600/10 text-blue-700 dark:text-sky-400',
  },
  {
    id: 'high',
    label: 'Élevée',
    range: '×1.7 – 3.5+',
    icon: Flame,
    accentClass: 'border-indigo-500/60 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300',
  },
];

const MATCH_TIMING_OPTIONS: Array<{
  id: CouponMatchTiming;
  label: string;
  hint: string;
  icon: typeof Radio;
}> = [
  {
    id: 'live',
    label: 'En direct',
    hint: 'Matchs en cours',
    icon: Radio,
  },
  {
    id: 'upcoming',
    label: 'À venir',
    hint: 'Matchs programmés',
    icon: Clock,
  },
];

function formatLegTiming(leg: CouponLeg): string {
  if (leg.isLive) {
    return `Direct ${leg.minuteText} (${leg.currentScore})`;
  }
  if (leg.kickoffUnix && Number.isFinite(leg.kickoffUnix)) {
    const dt = new Date(leg.kickoffUnix * 1000);
    const datePart = dt.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
    const timePart = dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    return `À venir · ${datePart} ${timePart}`;
  }
  return 'À venir';
}

function getTimingLabel(timing?: CouponMatchTiming): string {
  if (timing === 'live') return 'En direct';
  if (timing === 'both') return 'À venir & En direct';
  return 'À venir';
}

const MONTHS_FR = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'];
const DAYS_FR = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];

function buildUpcomingDays() {
  const result: Array<{ iso: string; topLabel: string; dayNum: string; monthLabel: string }> = [];
  const now = new Date();
  for (let i = 0; i < 4; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const topLabel = i === 0 ? "Aujourd'hui" : i === 1 ? 'Demain' : DAYS_FR[d.getDay()];
    result.push({
      iso: `${y}-${m}-${day}`,
      topLabel,
      dayNum: String(d.getDate()),
      monthLabel: MONTHS_FR[d.getMonth()],
    });
  }
  return result;
}

export function CouponGeneratorView({
  sports,
  onSportsChange,
  lang,
  isVip,
  authToken,
  adminToken,
  vipToken,
  phoneToken,
  accountPhone,
  clientId,
  onRefreshAuthToken,
  onOpenPlans,
  onExportVipJson,
  t,
}: CouponGeneratorViewProps) {
  const dayOptions = useMemo(() => buildUpcomingDays(), []);
  const [tier, setTier] = useState<'vip' | 'free'>(() => (isVip ? 'vip' : 'free'));
  const [matchTiming, setMatchTiming] = useState<CouponMatchTiming>('upcoming');
  const [selectedDays, setSelectedDays] = useState<string[]>(() => [dayOptions[0].iso]);
  const [legCount, setLegCount] = useState<number>(5);
  const [oddsLevel, setOddsLevel] = useState<CouponOddsLevel>('low');
  const [selectedMarkets, setSelectedMarkets] = useState<CouponMarketKey[]>([
    '1X2',
    'DOUBLE_CHANCE',
    'TOTAL_GOALS',
    'BTTS',
    'FIRST_HALF',
  ]);
  const [coupons, setCoupons] = useState<GeneratedCoupon[]>([]);
  const [activeCouponId, setActiveCouponId] = useState<string | null>(null);
  const [quota, setQuota] = useState<FreeCouponQuota>({
    remaining: 2,
    used: 0,
    limit: 2,
    dateKey: '',
  });
  const [loadingInitial, setLoadingInitial] = useState<boolean>(true);
  const [generating, setGenerating] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deletingLast, setDeletingLast] = useState<boolean>(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteLast, setConfirmDeleteLast] = useState<boolean>(false);
  const [exportingJson, setExportingJson] = useState<boolean>(false);
  const [exportedJson, setExportedJson] = useState<boolean>(false);

  useEffect(() => {
    if (isVip) {
      setTier('vip');
    }
  }, [isVip]);

  const buildHeaders = useCallback(
    (withJson = false, overrideToken?: string | null): Record<string, string> => {
      const headers: Record<string, string> = { 'x-client-id': clientId };
      if (withJson) headers['Content-Type'] = 'application/json';
      const tokenToUse = overrideToken !== undefined ? overrideToken : authToken;
      if (tokenToUse) headers['x-auth-token'] = tokenToUse;
      if (adminToken) headers['x-admin-token'] = adminToken;
      if (vipToken) headers['x-vip-token'] = vipToken;
      if (phoneToken) headers['x-phone-token'] = phoneToken;
      if (accountPhone) headers['x-phone-account'] = accountPhone;
      return headers;
    },
    [clientId, authToken, adminToken, vipToken, phoneToken, accountPhone]
  );

  const loadCouponsState = useCallback(async () => {
    setLoadingInitial(true);
    try {
      const res = await fetch('/api/coupons', { headers: buildHeaders() });
      if (!res.ok) return;
      const json = await parseJsonSafe<{
        isVip?: boolean;
        freeCouponQuota?: FreeCouponQuota;
        coupons?: GeneratedCoupon[];
      }>(res);
      if (json.freeCouponQuota) {
        setQuota(json.freeCouponQuota);
      }
      if (Array.isArray(json.coupons)) {
        setCoupons(json.coupons);
        if (json.coupons.length > 0) {
          setActiveCouponId((prev) =>
            prev && json.coupons!.some((c) => c.id === prev) ? prev : json.coupons![0].id
          );
        } else {
          setActiveCouponId(null);
        }
      }
    } catch {
      // Silent retry on next action
    } finally {
      setLoadingInitial(false);
    }
  }, [buildHeaders]);

  useEffect(() => {
    void loadCouponsState();
  }, [loadCouponsState]);

  const handleToggleDay = (iso: string) => {
    setSelectedDays((prev) => {
      if (prev.includes(iso)) {
        return prev.length > 1 ? prev.filter((d) => d !== iso) : prev;
      }
      return [...prev, iso];
    });
  };

  const handleToggleMarket = (key: CouponMarketKey) => {
    if (key === 'ALL') {
      setSelectedMarkets(['ALL']);
      return;
    }
    setSelectedMarkets((prev) => {
      const withoutAll = prev.filter((k) => k !== 'ALL');
      if (withoutAll.includes(key)) {
        const next = withoutAll.filter((k) => k !== key);
        return next.length > 0 ? next : ['ALL'];
      }
      return [...withoutAll, key];
    });
  };

  const handleGenerate = async () => {
    if (tier === 'vip' && !isVip) {
      onOpenPlans();
      return;
    }
    if (!isVip && tier === 'free' && quota.remaining <= 0) {
      setError('Limite quotidienne atteinte : 2 coupons gratuits par jour. Activez VIP GOLD pour générer sans limite.');
      return;
    }

    setGenerating(true);
    setError(null);
    try {
      const freshToken = onRefreshAuthToken ? await onRefreshAuthToken() : authToken;
      const { res, rawText } = await fetchWithProxyRecovery('/api/coupons/generate', {
        method: 'POST',
        credentials: 'same-origin',
        headers: buildHeaders(true, freshToken),
        body: JSON.stringify({
          tier,
          sportId: sports,
          legCount,
          matchTiming,
          oddsLevel,
          selectedDays,
          markets: selectedMarkets,
          lang,
        }),
      });
      const json = await parseResponseTextSafe<{
        ok?: boolean;
        coupon?: GeneratedCoupon;
        coupons?: GeneratedCoupon[];
        freeCouponQuota?: FreeCouponQuota;
        error?: string;
      }>(res, rawText);

      if (json.freeCouponQuota) {
        setQuota(json.freeCouponQuota);
      }

      if (!res.ok) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }

      if (Array.isArray(json.coupons)) {
        setCoupons(json.coupons);
      } else if (json.coupon) {
        setCoupons((prev) => [json.coupon!, ...prev]);
      }

      if (json.coupon?.id) {
        setActiveCouponId(json.coupon.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de génération du coupon');
    } finally {
      setGenerating(false);
    }
  };

  const activeCoupon = useMemo(() => {
    if (coupons.length === 0) return null;
    return coupons.find((c) => c.id === activeCouponId) ?? coupons[0];
  }, [coupons, activeCouponId]);

  const handleCopyCoupon = async (coupon: GeneratedCoupon) => {
    const lines = [
      `RADAR MATCH · ${coupon.analysisLabel}`,
      `Sport : ${coupon.sportLabel} · ${getTimingLabel(coupon.matchTiming)} · Cote totale : ${coupon.totalOdds.toFixed(2)}`,
      '',
      ...coupon.legs.map(
        (leg, idx) =>
          `${idx + 1}. ${leg.homeTeam} vs ${leg.awayTeam} (${leg.league} · ${formatLegTiming(leg)})\n   ${leg.marketCategory} : ${leg.selection} @ ${leg.odds.toFixed(2)} (${leg.confidence}%)`
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedId(coupon.id);
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === coupon.id ? null : cur));
      }, 2200);
    } catch {
      // Ignore clipboard restriction
    }
  };

  useEffect(() => {
    if (!confirmDeleteId && !confirmDeleteLast) return;
    const timer = window.setTimeout(() => {
      setConfirmDeleteId(null);
      setConfirmDeleteLast(false);
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [confirmDeleteId, confirmDeleteLast]);

  const handleDeleteCoupon = async (couponId: string) => {
    if (confirmDeleteId !== couponId) {
      setConfirmDeleteLast(false);
      setConfirmDeleteId(couponId);
      return;
    }
    setConfirmDeleteId(null);
    setDeletingId(couponId);
    setError(null);
    try {
      const freshToken = onRefreshAuthToken ? await onRefreshAuthToken() : authToken;
      const { res, rawText } = await fetchWithProxyRecovery(
        `/api/coupons/${encodeURIComponent(couponId)}`,
        {
          method: 'DELETE',
          credentials: 'same-origin',
          headers: buildHeaders(false, freshToken),
        }
      );
      const json = await parseResponseTextSafe<{
        ok?: boolean;
        coupons?: GeneratedCoupon[];
        error?: string;
      }>(res, rawText);
      if (!res.ok) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }
      const nextCoupons = Array.isArray(json.coupons)
        ? json.coupons
        : coupons.filter((c) => c.id !== couponId);
      setCoupons(nextCoupons);
      setActiveCouponId((prev) => {
        if (prev && prev !== couponId && nextCoupons.some((c) => c.id === prev)) {
          return prev;
        }
        return nextCoupons[0]?.id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la suppression du coupon');
    } finally {
      setDeletingId(null);
    }
  };

  const handleDeleteLastCoupon = async () => {
    if (!confirmDeleteLast) {
      setConfirmDeleteId(null);
      setConfirmDeleteLast(true);
      return;
    }
    setConfirmDeleteLast(false);
    setDeletingLast(true);
    setError(null);
    try {
      const freshToken = onRefreshAuthToken ? await onRefreshAuthToken() : authToken;
      const { res, rawText } = await fetchWithProxyRecovery('/api/coupons/last', {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: buildHeaders(false, freshToken),
      });
      const json = await parseResponseTextSafe<{
        ok?: boolean;
        deletedId?: string | null;
        coupons?: GeneratedCoupon[];
        error?: string;
      }>(res, rawText);
      if (!res.ok) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }
      const nextCoupons = Array.isArray(json.coupons)
        ? json.coupons
        : coupons.slice(1);
      setCoupons(nextCoupons);
      setActiveCouponId((prev) => {
        if (prev && prev !== json.deletedId && nextCoupons.some((c) => c.id === prev)) {
          return prev;
        }
        return nextCoupons[0]?.id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la suppression du dernier coupon');
    } finally {
      setDeletingLast(false);
    }
  };

  const handleExportJson = async () => {
    if (exportingJson) return;
    setExportingJson(true);
    try {
      if (onExportVipJson) {
        await onExportVipJson();
      } else {
        const vipCoupons = coupons.filter((c) => c.tier === 'vip');
        downloadJsonFile(buildVipExportFilename('radar-match-coupons'), {
          exportedAt: new Date().toISOString(),
          app: 'Radar Match',
          isVip,
          vipCoupons: { total: vipCoupons.length, items: vipCoupons },
          allCoupons: { total: coupons.length, items: coupons },
        });
      }
      setExportedJson(true);
      window.setTimeout(() => setExportedJson(false), 2200);
    } finally {
      setExportingJson(false);
    }
  };

  const freeLimitReached = !isVip && tier === 'free' && quota.remaining <= 0;
  const activeOddsLabel = ODDS_LEVELS.find((o) => o.id === oddsLevel)?.label ?? 'Moyenne';

  return (
    <div className="space-y-5">
      {/* Header */}
      <section className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-blue-600 dark:bg-blue-500 text-white flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Générateur de Ticket IA · {t.generateCouponBtn}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              <span>Analyse d&apos;edge quantitative · Value Bet</span>
              <span aria-hidden="true">·</span>
              <span className="text-blue-700 dark:text-sky-300 font-semibold">
                VIP 98% (Illimité)
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {isVip
                  ? 'VIP Actif'
                  : `Gratuit 88% : ${quota.remaining}/${quota.limit} restants aujourd’hui`}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleExportJson()}
            disabled={exportingJson}
            className="px-4 py-2.5 text-xs font-semibold rounded-xl border border-blue-200 dark:border-blue-500/30 bg-[#F4F8FF] dark:bg-[#0F203D] text-blue-700 dark:text-sky-300 hover:border-blue-500/60 whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
          >
            {exportedJson ? (
              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            ) : (
              <Download className={`w-3.5 h-3.5 ${exportingJson ? 'animate-pulse' : ''}`} aria-hidden="true" />
            )}
            <span>
              {exportingJson ? 'Export…' : exportedJson ? 'JSON exporté' : 'Exporter JSON'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleGenerate()}
            disabled={generating}
            className="px-5 py-2.5 text-xs sm:text-sm font-bold rounded-xl bg-blue-600 dark:bg-blue-500 text-white hover:bg-blue-500 dark:hover:bg-blue-400 whitespace-nowrap shrink-0 inline-flex items-center gap-2 transition-colors disabled:opacity-60"
          >
            <Zap className={`w-4 h-4 ${generating ? 'animate-pulse' : ''}`} aria-hidden="true" />
            <span>
              {generating
                ? 'Génération en cours…'
                : freeLimitReached
                  ? 'Limite 2/jour atteinte · Passer VIP'
                  : `${t.generateCouponBtn} · ${activeOddsLabel} · ${legCount} match${legCount > 1 ? 's' : ''}`}
            </span>
          </button>
        </div>
      </section>

      {/* Tier Choice: VIP 98% vs Gratuit 88% */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <button
          type="button"
          onClick={() => setTier('vip')}
          className={`text-left rounded-2xl p-4 border transition-colors ${
            tier === 'vip'
              ? 'bg-[#EFF5FF] dark:bg-[#0F203D] border-blue-600 dark:border-sky-400'
              : 'bg-white dark:bg-[#0B172E] border-blue-100 dark:border-blue-500/20 hover:border-blue-500/45'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 text-sm font-bold text-blue-700 dark:text-sky-300">
              <Crown className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Coupon VIP · Très bien analysé</span>
            </div>
            <span className="font-mono text-base font-bold tabular-nums text-blue-700 dark:text-sky-300">
              98%
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">
            Sélections haute précision basées sur les cotes réelles, la forme et le momentum · Génération illimitée.
          </p>
          {!isVip && (
            <div className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-semibold text-blue-700 dark:text-sky-300">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Réservé aux membres VIP GOLD</span>
            </div>
          )}
        </button>

        <button
          type="button"
          onClick={() => setTier('free')}
          className={`text-left rounded-2xl p-4 border transition-colors ${
            tier === 'free'
              ? 'bg-[#EFF5FF] dark:bg-[#0F203D] border-blue-600 dark:border-sky-400'
              : 'bg-white dark:bg-[#0B172E] border-blue-100 dark:border-blue-500/20 hover:border-blue-500/45'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 text-sm font-bold text-blue-700 dark:text-sky-400">
              <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Coupon Gratuit · Analyse Standard</span>
            </div>
            <span className="font-mono text-base font-bold tabular-nums text-blue-700 dark:text-sky-400">
              88%
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
            {isVip
              ? 'Disponible en mode découverte 88%'
              : `Limite : 2 fois par jour · ${quota.remaining} / ${quota.limit} restants aujourd’hui`}
          </p>
        </button>
      </section>

      {/* Match Timing Selector */}
      <section className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-2xl p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Clock className="w-4 h-4 text-blue-600 dark:text-sky-400" aria-hidden="true" />
            <span>Type de matchs</span>
          </div>
          <span className="text-xs font-mono text-blue-600 dark:text-sky-400">
            {getTimingLabel(matchTiming)}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {MATCH_TIMING_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = matchTiming === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMatchTiming(opt.id)}
                className={`rounded-xl p-3.5 text-left border transition-colors flex items-center gap-3 ${
                  active
                    ? 'bg-[#EFF5FF] dark:bg-[#0F203D] border-blue-600 dark:border-sky-400 text-slate-950 dark:text-white'
                    : 'bg-[#F4F8FF] dark:bg-[#071124] border-blue-100 dark:border-blue-500/15 text-slate-700 dark:text-slate-300 hover:border-blue-500/40'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-blue-600 dark:text-sky-400' : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold whitespace-nowrap truncate">
                    {opt.label}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {opt.hint}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Block 1: Sélectionner les jours */}
      <section className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-2xl p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <CalendarDays className="w-4 h-4 text-blue-600 dark:text-sky-400" aria-hidden="true" />
            <span>Sélectionner les jours</span>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {matchTiming === 'live'
              ? 'En direct maintenant'
              : `${selectedDays.length} sélectionné${selectedDays.length > 1 ? 's' : ''}`}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {dayOptions.map((d) => {
            const active = selectedDays.includes(d.iso);
            return (
              <button
                key={d.iso}
                type="button"
                onClick={() => handleToggleDay(d.iso)}
                className={`rounded-xl py-3 px-3 text-center border transition-colors ${
                  active
                    ? 'bg-[#EFF5FF] dark:bg-[#0F203D] border-blue-600 dark:border-sky-400'
                    : 'bg-[#F4F8FF] dark:bg-[#071124] border-blue-100 dark:border-blue-500/15 hover:border-blue-500/40'
                }`}
              >
                <div
                  className={`text-xs font-semibold ${
                    active ? 'text-blue-700 dark:text-sky-400' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {d.topLabel}
                </div>
                <div className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {d.dayNum}
                </div>
                <div
                  className={`text-xs ${
                    active ? 'text-blue-600 dark:text-sky-300' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {d.monthLabel}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Block 2: Nombre de sélections */}
      <section className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-2xl p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <BarChart3 className="w-4 h-4 text-blue-600 dark:text-sky-400" aria-hidden="true" />
            <span>Nombre de sélections</span>
          </div>
          <span className="text-xs font-mono tabular-nums font-bold text-blue-600 dark:text-sky-400">
            {legCount} match{legCount > 1 ? 's' : ''}
          </span>
        </div>

        <div className="grid grid-cols-7 gap-2">
          {LEG_COUNTS.map((cnt) => {
            const active = legCount === cnt;
            return (
              <button
                key={cnt}
                type="button"
                onClick={() => setLegCount(cnt)}
                className={`py-2.5 rounded-xl font-mono text-sm font-bold tabular-nums border transition-colors ${
                  active
                    ? 'bg-blue-600 dark:bg-blue-500 border-blue-600 dark:border-blue-500 text-white'
                    : 'bg-[#F4F8FF] dark:bg-[#071124] border-blue-100 dark:border-blue-500/15 text-slate-700 dark:text-slate-300 hover:border-blue-500/40'
                }`}
              >
                {cnt}
              </button>
            );
          })}
        </div>
      </section>

      {/* Block 3: Niveau de cotes */}
      <section className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-2xl p-5 space-y-3.5">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <SlidersHorizontal className="w-4 h-4 text-blue-600 dark:text-sky-400" aria-hidden="true" />
          <span>Niveau de cotes</span>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {ODDS_LEVELS.map((lvl) => {
            const Icon = lvl.icon;
            const active = oddsLevel === lvl.id;
            return (
              <button
                key={lvl.id}
                type="button"
                onClick={() => setOddsLevel(lvl.id)}
                className={`rounded-xl p-3.5 text-center border transition-colors ${
                  active
                    ? lvl.accentClass
                    : 'bg-[#F4F8FF] dark:bg-[#071124] border-blue-100 dark:border-blue-500/15 text-slate-700 dark:text-slate-300 hover:border-blue-500/40'
                }`}
              >
                <Icon className="w-5 h-5 mx-auto mb-1.5" aria-hidden="true" />
                <div className="text-xs sm:text-sm font-bold">{lvl.label}</div>
                <div className="font-mono text-[11px] tabular-nums opacity-85 mt-0.5">
                  {lvl.range}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Block 4: Sport & Sélection des Championnats / Ligues */}
      <section className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-2xl p-5 space-y-4 shadow-sm">
        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Sport analysé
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
                    : 'bg-[#EFF5FF] dark:bg-[#0F203D] text-slate-700 dark:text-slate-300 hover:text-blue-700 dark:hover:text-sky-300'
                }`}
              >
                {sp.label}
              </button>
            ))}
          </div>
        </div>

        {/* Block 5: Marchés à inclure dans le coupon */}
        <div className="space-y-2 pt-3 border-t border-blue-100 dark:border-blue-500/15">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              Marchés à inclure dans le coupon
            </span>
            <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {selectedMarkets.includes('ALL')
                ? 'Tous les marchés actifs'
                : `${selectedMarkets.length} sélectionné(s)`}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            {MARKET_OPTIONS.map((m) => {
              const active = selectedMarkets.includes(m.key);
              return (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => handleToggleMarket(m.key)}
                  className={`px-3 py-2 text-left rounded-xl border transition-colors ${
                    active
                      ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-600/70 dark:border-sky-400/60 text-blue-950 dark:text-sky-100'
                      : 'bg-[#F4F8FF] dark:bg-[#071124] border-blue-100 dark:border-blue-500/15 text-slate-600 dark:text-slate-300 hover:border-blue-500/40'
                  }`}
                >
                  <div className="text-xs font-semibold truncate">{m.label}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {m.hint}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Main Generate Footer CTA */}
        <div className="pt-2">
          {freeLimitReached ? (
            <button
              type="button"
              onClick={onOpenPlans}
              className="w-full py-3.5 px-5 text-sm font-bold rounded-xl bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors"
            >
              Limite 2/jour atteinte · Activer VIP GOLD (Illimité 98%)
            </button>
          ) : tier === 'vip' && !isVip ? (
            <button
              type="button"
              onClick={onOpenPlans}
              className="w-full py-3.5 px-5 text-sm font-bold rounded-xl bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors"
            >
              Activer VIP GOLD pour générer ce coupon (Analyse 98%)
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleGenerate()}
              disabled={generating}
              className="w-full py-3.5 px-5 text-sm font-bold rounded-xl bg-blue-600 dark:bg-blue-500 text-white hover:bg-blue-500 dark:hover:bg-blue-400 transition-colors flex items-center justify-center gap-2 disabled:opacity-60 shadow-sm shadow-blue-600/20"
            >
              <RefreshCw className={`w-4 h-4 ${generating ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>
                {generating
                  ? 'Composition du ticket IA en cours…'
                  : `${t.generateCouponBtn} · ${activeOddsLabel} · ${legCount} match${legCount > 1 ? 's' : ''}`}
              </span>
            </button>
          )}
        </div>
      </section>

      {error && (
        <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-300 flex flex-wrap items-center justify-between gap-3">
          <span>{error}</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleGenerate()}
              disabled={generating}
              className="px-3 py-1.5 rounded-lg bg-blue-600 dark:bg-blue-500 text-white font-semibold whitespace-nowrap"
            >
              Réessayer
            </button>
            {!isVip && (
              <button
                type="button"
                onClick={onOpenPlans}
                className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-semibold whitespace-nowrap"
              >
                Activer VIP
              </button>
            )}
          </div>
        </div>
      )}

      {/* Generated Coupon Display */}
      {loadingInitial && coupons.length === 0 ? (
        <div className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-2xl p-6 space-y-3">
          <div className="h-5 w-48 rounded bg-blue-100 dark:bg-blue-950/60 animate-pulse" />
          <div className="h-16 rounded-xl bg-[#EFF5FF] dark:bg-blue-950/35 animate-pulse" />
          <div className="h-16 rounded-xl bg-[#EFF5FF] dark:bg-blue-950/35 animate-pulse" />
        </div>
      ) : activeCoupon ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {coupons.length > 0 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1 min-w-0 flex-1">
                {coupons.map((cpn, idx) => (
                  <button
                    key={cpn.id}
                    type="button"
                    onClick={() => {
                      setActiveCouponId(cpn.id);
                      setConfirmDeleteId(null);
                    }}
                    className={`px-3.5 py-2 text-xs font-mono tabular-nums rounded-xl border whitespace-nowrap shrink-0 transition-colors ${
                      activeCoupon.id === cpn.id
                        ? 'bg-blue-600 dark:bg-blue-500 text-white border-blue-600 dark:border-blue-500 font-semibold'
                        : 'bg-white dark:bg-[#0B172E] border-blue-100 dark:border-blue-500/20 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {idx === 0 ? 'Dernier ticket' : `Ticket #${idx + 1}`} · {cpn.tier === 'vip' ? 'VIP 98%' : 'Gratuit 88%'} · Cote {cpn.totalOdds.toFixed(2)}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleDeleteLastCoupon()}
              disabled={deletingLast || deletingId !== null}
              className={`px-3 py-2 text-xs font-semibold rounded-xl border whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors disabled:opacity-60 ${
                confirmDeleteLast
                  ? 'bg-rose-600 border-rose-600 text-white hover:bg-rose-500'
                  : 'bg-white dark:bg-[#0B172E] border-rose-500/35 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
              }`}
              title="Supprimer le dernier coupon généré"
            >
              <Trash2 className={`w-3.5 h-3.5 ${deletingLast ? 'animate-pulse' : ''}`} aria-hidden="true" />
              <span>
                {deletingLast
                  ? 'Suppression…'
                  : confirmDeleteLast
                    ? 'Confirmer ?'
                    : 'Supprimer dernier'}
              </span>
            </button>
          </div>

          <section
            className={`rounded-2xl border overflow-hidden shadow-sm ${
              activeCoupon.tier === 'vip'
                ? 'bg-amber-50/40 dark:bg-[#131009] border-amber-400/50 dark:border-amber-500/35'
                : 'bg-white dark:bg-[#0B172E] border-blue-100 dark:border-blue-500/25'
            }`}
          >
            <div className="px-5 py-4 border-b border-blue-100 dark:border-blue-500/20 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                    {activeCoupon.tier === 'vip' ? (
                      <Crown className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" aria-hidden="true" />
                    ) : (
                      <Ticket className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
                    )}
                    <span>{activeCoupon.analysisLabel}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    <span>{activeCoupon.sportLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{getTimingLabel(activeCoupon.matchTiming)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeCoupon.legs.length} sélection{activeCoupon.legs.length > 1 ? 's' : ''}</span>
                    {activeCoupon.oddsLevel && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          Cotes {activeCoupon.oddsLevel === 'low' ? 'Faibles' : activeCoupon.oddsLevel === 'high' ? 'Élevées' : 'Moyennes'}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{new Date(activeCoupon.createdAt).toLocaleString('fr-FR')}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleDeleteCoupon(activeCoupon.id)}
                  disabled={deletingId === activeCoupon.id || deletingLast}
                  aria-label={confirmDeleteId === activeCoupon.id ? 'Confirmer la suppression du coupon' : 'Supprimer ce coupon'}
                  title="Supprimer ce coupon"
                  className={`px-3 py-2 text-xs font-semibold rounded-xl border whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors disabled:opacity-60 ${
                    confirmDeleteId === activeCoupon.id
                      ? 'bg-rose-600 border-rose-600 text-white hover:bg-rose-500'
                      : 'bg-rose-500/10 border-rose-500/35 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20'
                  }`}
                >
                  <Trash2 className={`w-3.5 h-3.5 ${deletingId === activeCoupon.id ? 'animate-pulse' : ''}`} aria-hidden="true" />
                  <span>
                    {deletingId === activeCoupon.id
                      ? 'Suppression…'
                      : confirmDeleteId === activeCoupon.id
                        ? 'Confirmer ?'
                        : 'Supprimer'}
                  </span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="text-left sm:text-right font-mono tabular-nums">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Cote totale</div>
                  <div className="text-lg font-bold text-blue-700 dark:text-sky-400">
                    {activeCoupon.totalOdds.toFixed(2)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyCoupon(activeCoupon)}
                  className="px-3.5 py-2 text-xs font-semibold rounded-xl border border-blue-200 dark:border-blue-500/30 bg-[#F4F8FF] dark:bg-[#0F203D] text-slate-700 dark:text-slate-200 hover:border-blue-500/50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  {copiedId === activeCoupon.id ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" aria-hidden="true" />
                      <span>Copié</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copier le coupon</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="divide-y divide-blue-100 dark:divide-blue-500/15">
              {activeCoupon.legs.map((leg, index) => (
                <div
                  key={`${leg.matchId}_${index}`}
                  className="px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      <span>#{index + 1}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate max-w-[260px]">{leg.league}</span>
                      <span aria-hidden="true">·</span>
                      <span className={leg.isLive ? 'text-blue-600 dark:text-sky-400 font-semibold' : 'text-sky-600 dark:text-sky-300 font-medium'}>
                        {formatLegTiming(leg)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      <span className="inline-flex items-center gap-2">
                        <TeamLogo directUrl={leg.homeLogo} name={leg.homeTeam} size="sm" />
                        <span>{leg.homeTeam}</span>
                      </span>
                      <span className="text-xs font-normal text-slate-400">vs</span>
                      <span className="inline-flex items-center gap-2">
                        <TeamLogo directUrl={leg.awayLogo} name={leg.awayTeam} size="sm" />
                        <span>{leg.awayTeam}</span>
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between md:justify-end shrink-0">
                    <div className="space-y-0.5 text-left md:text-right">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {leg.marketCategory}
                      </div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {leg.selection}
                      </div>
                      <div className="text-xs font-mono tabular-nums text-blue-700 dark:text-sky-400">
                        Cote {leg.odds.toFixed(2)} · Confiance {leg.confidence}%
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Footer Cote totale */}
            <div className="px-5 py-4 border-t border-blue-100 dark:border-blue-500/20 bg-[#F4F8FF] dark:bg-[#071124]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Cote réelle totale
                </span>
                <span className="font-mono text-lg font-bold tabular-nums text-blue-700 dark:text-sky-400">
                  {activeCoupon.totalOdds.toFixed(2)}
                </span>
              </div>
            </div>
          </section>
        </div>
      ) : (
        <div className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-2xl p-8 text-center space-y-3">
          <Ticket className="w-8 h-8 text-blue-600 dark:text-sky-400 mx-auto" aria-hidden="true" />
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
            Aucun coupon généré pour le moment
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Sélectionnez les jours, le nombre de sélections (1 à 7), le niveau de cotes et vos marchés puis cliquez sur le bouton de génération.
          </p>
        </div>
      )}
    </div>
  );
}
