import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Ban,
  Bell,
  Check,
  Copy,
  Crown,
  Eye,
  Globe,
  Images,
  LogOut,
  Moon,
  Phone,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { AppLanguage, TranslationBundle } from '../i18n/translations';
import { parseJsonSafe } from '../lib/safeFetchJson';
import { SPORT_OPTIONS } from '../types/liveFeed';
import type {
  AdminAccountSummary,
  AdminCodeSummary,
  GlobalSignalHistoryItem,
  PaymentRecord,
  UserPreferences,
} from '../types/radarMatch';

interface SettingsAdminViewProps {
  phoneUser: { countryCode: string; phone: string; isAdmin: boolean } | null;
  emailUser?: {
    email: string;
    firstName: string;
    lastName: string;
    countryCode: string;
    isAdmin: boolean;
  } | null;
  onPhoneLogin: (
    countryCode: string,
    phone: string,
    pin: string,
    mode?: 'auto' | 'register' | 'login',
    accepted18?: boolean
  ) => Promise<boolean> | boolean;
  onPhoneLogout: () => void;
  user: User | null;
  authToken: string | null;
  adminToken?: string | null;
  phoneToken?: string | null;
  isAdmin: boolean;
  isVip: boolean;
  prefs: UserPreferences;
  onUpdatePrefs: (patch: Partial<UserPreferences>) => void;
  notifPermission: NotificationPermission | 'unsupported';
  onRequestNotifPermission: () => void;
  onOpenPlans: () => void;
  adminPayments: PaymentRecord[];
  onReviewPayment: (
    payment: PaymentRecord,
    status: 'validé' | 'refusé' | 'désactivé'
  ) => Promise<void>;
  onCreateSignalHistory: (payload: {
    sportId: number;
    league: string;
    homeTeam: string;
    awayTeam: string;
    marketType: string;
    prediction: string;
    exactScorePrediction: string;
    odds: number;
    confidence: number;
    tier: 'free' | 'vip';
    status: 'active' | 'won' | 'lost' | 'cancelled';
    finalScore: string;
  }) => Promise<void>;
  onUpdateSignalStatus: (
    signalId: string,
    status: 'won' | 'lost' | 'cancelled',
    finalScore: string
  ) => Promise<void>;
  onPurgeSignals: (mode: 'old' | 'all' | 'settled') => Promise<void>;
  onReplayOnboarding?: () => void;
  globalHistory: GlobalSignalHistoryItem[];
  t: TranslationBundle;
}

import {
  COUNTRIES_LIST,
  getCountryPhoneRule,
  validateAndNormalizePhone,
} from '../../shared/phoneValidation';

export { COUNTRIES_LIST };

export function SettingsAdminView({
  phoneUser,
  emailUser = null,
  onPhoneLogin,
  onPhoneLogout,
  user,
  authToken,
  adminToken,
  phoneToken,
  isAdmin,
  isVip,
  prefs,
  onUpdatePrefs,
  notifPermission,
  onRequestNotifPermission,
  onOpenPlans,
  adminPayments,
  onReviewPayment,
  onCreateSignalHistory,
  onUpdateSignalStatus,
  onPurgeSignals,
  onReplayOnboarding,
  globalHistory,
  t,
}: SettingsAdminViewProps) {
  const [selCountry, setSelCountry] = useState('+223');
  const [phoneInput, setPhoneInput] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [syncPin, setSyncPin] = useState('');
  const [accepted18, setAccepted18] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [phoneSubmitting, setPhoneSubmitting] = useState(false);

  const selectedPhoneRule = getCountryPhoneRule(selCountry);
  const selectedPhoneCountry = COUNTRIES_LIST.find((c) => c.code === selCountry);
  const phoneDigitsCount = phoneInput.replace(/\D/g, '').length;
  const livePhoneCheck = validateAndNormalizePhone(selCountry, phoneInput);
  const inlinePhoneHintError =
    phoneDigitsCount >= 6 && !livePhoneCheck.ok ? livePhoneCheck.error : null;

  const handlePhoneSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setPhoneError(null);
    if (!livePhoneCheck.ok) {
      setPhoneError(livePhoneCheck.error);
      return;
    }
    setPhoneSubmitting(true);
    try {
      await onPhoneLogin(
        livePhoneCheck.countryCode,
        livePhoneCheck.normalizedPhone,
        pinInput,
        'auto',
        accepted18
      );
      setPinInput('');
    } catch (err) {
      setPhoneError(err instanceof Error ? err.message : 'Erreur de connexion');
    } finally {
      setPhoneSubmitting(false);
    }
  };

  const handleSyncAdminSession = async (e: FormEvent) => {
    e.preventDefault();
    if (!phoneUser) return;
    setPhoneError(null);
    setPhoneSubmitting(true);
    try {
      await onPhoneLogin(phoneUser.countryCode, phoneUser.phone, syncPin, 'login', true);
      setSyncPin('');
    } catch (err) {
      setPhoneError(err instanceof Error ? err.message : 'Code PIN invalide');
    } finally {
      setPhoneSubmitting(false);
    }
  };

  const [adminTab, setAdminTab] = useState<'payments' | 'accounts' | 'codes' | 'matches' | 'signals'>('payments');
  const [serverPayments, setServerPayments] = useState<PaymentRecord[]>([]);
  const [adminAccounts, setAdminAccounts] = useState<AdminAccountSummary[]>([]);
  const [adminCodes, setAdminCodes] = useState<AdminCodeSummary[]>([]);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [accountActionKey, setAccountActionKey] = useState<string | null>(null);
  const [codePlan, setCodePlan] = useState<'premium' | 'vip_gold' | 'vip_7d'>('premium');
  const [codeDurationDays, setCodeDurationDays] = useState<number>(30);
  const [newCode, setNewCode] = useState('');
  const [codeNote, setCodeNote] = useState('');
  const [newCodeMaxUses, setNewCodeMaxUses] = useState(1);
  const [codeCreating, setCodeCreating] = useState(false);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);
  const [previewPayment, setPreviewPayment] = useState<PaymentRecord | null>(null);
  const [adminMsg, setAdminMsg] = useState<string | null>(null);

  // Admin publish signal form
  const [sigHome, setSigHome] = useState('');
  const [sigAway, setSigAway] = useState('');
  const [sigLeague, setSigLeague] = useState('');
  const [sigSportId, setSigSportId] = useState(1);
  const [sigMarket, setSigMarket] = useState('1X2');
  const [sigPrediction, setSigPrediction] = useState('');
  const [sigExact, setSigExact] = useState('2 - 1');
  const [sigOdds, setSigOdds] = useState('1.85');
  const [sigConfidence, setSigConfidence] = useState('82');
  const [sigTier, setSigTier] = useState<'free' | 'vip'>('vip');

  const effectiveAuthToken = authToken || adminToken || null;
  const hasAnyAdminCred = Boolean(effectiveAuthToken || adminToken || phoneToken);

  const buildAdminHeaders = useCallback(
    (withJson = false): Record<string, string> => {
      const headers: Record<string, string> = {};
      if (withJson) headers['Content-Type'] = 'application/json';
      if (effectiveAuthToken) headers['x-auth-token'] = effectiveAuthToken;
      if (adminToken) headers['x-admin-token'] = adminToken;
      if (phoneToken) headers['x-phone-token'] = phoneToken;
      return headers;
    },
    [effectiveAuthToken, adminToken, phoneToken]
  );

  const fetchAdminOverview = useCallback(
    async (silent = false) => {
      if (!isAdmin || !hasAnyAdminCred) return;
      if (!silent) setOverviewLoading(true);
      try {
        const res = await fetch('/api/admin/overview', {
          headers: buildAdminHeaders(false),
        });
        if (!res.ok) return;
        const json = await parseJsonSafe<{
          payments?: PaymentRecord[];
          accounts?: AdminAccountSummary[];
          codes?: AdminCodeSummary[];
        }>(res);
        if (json) {
          if (Array.isArray(json.payments)) setServerPayments(json.payments);
          if (Array.isArray(json.accounts)) setAdminAccounts(json.accounts);
          if (Array.isArray(json.codes)) setAdminCodes(json.codes);
        }
      } catch {
        // Silent retry on next refresh
      } finally {
        if (!silent) setOverviewLoading(false);
      }
    },
    [isAdmin, hasAnyAdminCred, buildAdminHeaders]
  );

  useEffect(() => {
    void fetchAdminOverview(false);
  }, [fetchAdminOverview]);

  useEffect(() => {
    if (!isAdmin || !hasAnyAdminCred) return;
    if (adminTab !== 'payments' && adminTab !== 'accounts') return;
    const id = window.setInterval(() => {
      void fetchAdminOverview(true);
    }, 15000);
    return () => window.clearInterval(id);
  }, [isAdmin, hasAnyAdminCred, adminTab, fetchAdminOverview]);

  const handleCreateAdminCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!hasAnyAdminCred) {
      setAdminMsg('Synchronisez votre code PIN administrateur ci-dessus pour créer un code.');
      return;
    }
    setAdminMsg(null);
    setCodeCreating(true);
    try {
      const res = await fetch('/api/admin/codes', {
        method: 'POST',
        headers: buildAdminHeaders(true),
        body: JSON.stringify({
          code: newCode.trim(),
          plan: codePlan,
          note: codeNote.trim(),
          durationDays: codeDurationDays,
          maxUses: newCodeMaxUses,
        }),
      });
      const json = await parseJsonSafe<{ error?: string; code: AdminCodeSummary }>(res);
      if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
      setAdminCodes((prev) => [json.code, ...prev]);
      setNewCode('');
      setCodeNote('');
      setAdminMsg(
        json.code.displayCode
          ? `Code VIP créé : ${json.code.displayCode} (${json.code.durationDays} j)`
          : 'Code VIP créé avec succès.'
      );
    } catch (err) {
      setAdminMsg(err instanceof Error ? err.message : 'Erreur création code.');
    } finally {
      setCodeCreating(false);
    }
  };

  const handleToggleCode = async (id: string, active: boolean) => {
    if (!hasAnyAdminCred) return;
    const res = await fetch('/api/admin/codes/toggle', {
      method: 'POST',
      headers: buildAdminHeaders(true),
      body: JSON.stringify({ id, active }),
    });
    if (res.ok) {
      setAdminCodes((prev) => prev.map((c) => (c.id === id ? { ...c, active } : c)));
    }
  };

  const handleCopyCode = (id: string, codeText?: string) => {
    if (!codeText) return;
    void navigator.clipboard?.writeText(codeText);
    setCopiedCodeId(id);
    window.setTimeout(() => {
      setCopiedCodeId((prev) => (prev === id ? null : prev));
    }, 1800);
  };

  const handleServerReview = async (
    payment: PaymentRecord,
    status: 'validé' | 'refusé' | 'désactivé'
  ) => {
    await onReviewPayment(payment, status);
    if (hasAnyAdminCred) {
      try {
        const res = await fetch('/api/admin/payments/review', {
          method: 'POST',
          headers: buildAdminHeaders(true),
          body: JSON.stringify({ refKey: payment.refKey, status }),
        });
        const json = await parseJsonSafe<{
          ok?: boolean;
          payment?: PaymentRecord;
          accounts?: AdminAccountSummary[];
          error?: string;
        }>(res);
        if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
        if (json?.payment) {
          setServerPayments((prev) =>
            prev.map((p) => (p.refKey === payment.refKey ? { ...p, ...json.payment } : p))
          );
          setPreviewPayment((prev) =>
            prev && prev.refKey === payment.refKey ? { ...prev, ...json.payment } : prev
          );
        } else {
          setServerPayments((prev) =>
            prev.map((p) => (p.refKey === payment.refKey ? { ...p, status } : p))
          );
          setPreviewPayment((prev) =>
            prev && prev.refKey === payment.refKey ? { ...prev, status } : prev
          );
        }
        if (Array.isArray(json?.accounts)) {
          setAdminAccounts(json.accounts);
        }
        const targetLabel = payment.accountPhone || payment.email || payment.reference;
        setAdminMsg(
          status === 'validé'
            ? `Paiement ${payment.reference} validé (30 jours) — VIP activé pour ${targetLabel}.`
            : status === 'refusé'
              ? `Paiement ${payment.reference} refusé (Faux / Date invalide) — Pas de VIP.`
              : `Compte ${targetLabel} désactivé — Pas de VIP.`
        );
      } catch (err) {
        setAdminMsg(err instanceof Error ? err.message : 'Erreur lors de la mise à jour du paiement.');
      }
    }
  };

  const handleAccountVipAction = async (
    account: AdminAccountSummary,
    action: 'grant_30d' | 'disable'
  ) => {
    if (!hasAnyAdminCred) return;
    setAccountActionKey(account.phoneKey);
    try {
      const res = await fetch('/api/admin/accounts/vip', {
        method: 'POST',
        headers: buildAdminHeaders(true),
        body: JSON.stringify({ phoneKey: account.phoneKey, action }),
      });
      const json = await parseJsonSafe<{
        ok?: boolean;
        accounts?: AdminAccountSummary[];
        error?: string;
      }>(res);
      if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
      if (Array.isArray(json?.accounts)) {
        setAdminAccounts(json.accounts);
      }
      await fetchAdminOverview(true);
      setAdminMsg(
        action === 'grant_30d'
          ? `Numéro ${account.accountPhone} validé VIP pour 30 jours.`
          : `Numéro ${account.accountPhone} désactivé — Pas de VIP.`
      );
    } catch (err) {
      setAdminMsg(err instanceof Error ? err.message : 'Erreur gestion compte.');
    } finally {
      setAccountActionKey(null);
    }
  };

  const mergedPayments = (() => {
    const map = new Map<string, PaymentRecord>();
    for (const p of serverPayments) {
      map.set(p.refKey, p);
    }
    for (const p of adminPayments) {
      const existing = map.get(p.refKey);
      map.set(
        p.refKey,
        existing
          ? { ...existing, ...p, screenshotDataUrl: p.screenshotDataUrl || existing.screenshotDataUrl }
          : p
      );
    }
    return Array.from(map.values()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  })();

  const handlePublishSignal = async (e: FormEvent) => {
    e.preventDefault();
    if (!sigHome.trim() || !sigAway.trim() || !sigPrediction.trim()) return;
    await onCreateSignalHistory({
      sportId: sigSportId,
      league: sigLeague.trim() || 'Compétition',
      homeTeam: sigHome.trim(),
      awayTeam: sigAway.trim(),
      marketType: sigMarket,
      prediction: sigPrediction.trim(),
      exactScorePrediction: sigExact.trim(),
      odds: Number.parseFloat(sigOdds) || 1.85,
      confidence: Number.parseInt(sigConfidence, 10) || 80,
      tier: sigTier,
      status: 'active',
      finalScore: '',
    });
    setSigHome('');
    setSigAway('');
    setSigPrediction('');
    setAdminMsg('Signal publié dans l’historique.');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
          {t.settingsTitle}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          {t.settingsSubtitle}
        </p>
      </div>

      <div className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-2xl p-6 space-y-4 shadow-xs">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-[11px] font-mono tracking-wider text-blue-600 dark:text-sky-400 uppercase">
              {emailUser || user ? 'Compte connecté' : t.phoneAccountLabel}
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
              {emailUser || user
                ? 'Compte Google / E-mail'
                : phoneUser
                  ? 'Compte WhatsApp Connecté'
                  : 'Créer un compte ou se connecter'}
            </h2>
          </div>
        </div>

        {emailUser || user ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-blue-500/15 border border-blue-500/35 flex items-center justify-center font-mono font-bold text-blue-700 dark:text-sky-400 text-sm shrink-0">
                {(emailUser?.firstName || user?.displayName || emailUser?.email || user?.email || 'U')
                  .slice(0, 1)
                  .toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                  {emailUser?.firstName || emailUser?.lastName
                    ? `${emailUser.firstName} ${emailUser.lastName}`.trim()
                    : user?.displayName || emailUser?.email || user?.email}
                </div>
                <div className="font-mono text-xs text-slate-600 dark:text-slate-300 truncate">
                  {emailUser?.email || user?.email}
                </div>
                <div className="text-xs text-blue-600 dark:text-sky-400 font-medium">
                  Connecté{isAdmin ? ' · Administrateur' : ''}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onPhoneLogout}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl border border-blue-200 dark:border-blue-500/25 text-slate-700 dark:text-slate-200 hover:border-red-400 hover:text-red-500 transition-colors shrink-0"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>{t.disconnectPhone}</span>
            </button>
          </div>
        ) : phoneUser ? (
          <div className="space-y-3 pt-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-blue-500/15 border border-blue-500/35 flex items-center justify-center font-mono font-bold text-blue-700 dark:text-sky-400 text-sm">
                  📱
                </div>
                <div>
                  <div className="font-mono text-base font-bold text-slate-900 dark:text-slate-100">
                    {phoneUser.countryCode} {phoneUser.phone}
                  </div>
                  <div className="text-xs text-blue-600 dark:text-sky-400 font-medium">
                    Connecté{phoneUser.isAdmin ? ' · Administrateur' : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onPhoneLogout}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl border border-blue-200 dark:border-blue-500/25 text-slate-700 dark:text-slate-200 hover:border-red-400 hover:text-red-500 transition-colors"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                <span>{t.disconnectPhone}</span>
              </button>
            </div>

            {phoneUser.isAdmin && !hasAnyAdminCred && (
              <form
                onSubmit={handleSyncAdminSession}
                className="p-3.5 rounded-xl bg-amber-50/75 dark:bg-amber-500/10 border border-amber-400/50 dark:border-amber-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="text-xs text-amber-800 dark:text-amber-200">
                  Confirmez votre code PIN à 6 chiffres pour déverrouiller les signaux VIP GOLD et l&apos;administration serveur.
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <input
                    type="password"
                    maxLength={6}
                    inputMode="numeric"
                    value={syncPin}
                    onChange={(e) => setSyncPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="PIN"
                    className="w-28 px-3 py-1.5 text-xs font-mono tracking-widest rounded-lg bg-white dark:bg-[#0B172E] border border-amber-400/50 text-slate-900 dark:text-slate-100"
                    required
                  />
                  <button
                    type="submit"
                    disabled={phoneSubmitting || syncPin.trim().length !== 6}
                    className="px-3.5 py-1.5 text-xs font-bold rounded-lg bg-amber-400 text-[#120E04] hover:bg-amber-300 disabled:opacity-50"
                  >
                    Synchroniser VIP GOLD
                  </button>
                </div>
              </form>
            )}

            {phoneError && (
              <p className="text-xs text-red-600 dark:text-red-400 font-medium">{phoneError}</p>
            )}
          </div>
        ) : (
          <form onSubmit={handlePhoneSubmit} className="space-y-4 pt-2">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {t.accountPhoneNote}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Pays
                </label>
                <select
                  value={selCountry}
                  onChange={(e) => setSelCountry(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium rounded-xl bg-[#F4F8FF] dark:bg-[#0F203D] border border-blue-200 dark:border-blue-500/25 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                >
                  {COUNTRIES_LIST.map((c) => (
                    <option key={c.code + c.name} value={c.code}>
                      {c.flag} {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Numéro WhatsApp
                </label>
                <input
                  type="tel"
                  value={phoneInput}
                  onChange={(e) => {
                    setPhoneInput(e.target.value);
                    if (phoneError) setPhoneError(null);
                  }}
                  placeholder={selectedPhoneRule?.example || t.phonePlaceholder}
                  className="w-full px-3 py-2 text-xs font-mono rounded-xl bg-[#F4F8FF] dark:bg-[#0F203D] border border-blue-200 dark:border-blue-500/25 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                  required
                />
                {selectedPhoneRule && (
                  <p
                    className={`mt-1 text-[11px] leading-snug ${
                      inlinePhoneHintError
                        ? 'text-red-600 dark:text-red-400 font-medium'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {inlinePhoneHintError
                      ? inlinePhoneHintError
                      : `Format ${selectedPhoneCountry?.name ?? selCountry} (${selCountry}) : ${selectedPhoneRule.lengthLabel} · ex: ${selectedPhoneRule.example}`}
                  </p>
                )}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Code PIN (6 chiffres)
              </label>
              <input
                type="password"
                maxLength={6}
                inputMode="numeric"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••••"
                className="w-full px-3 py-2 text-xs font-mono tracking-widest rounded-xl bg-[#F4F8FF] dark:bg-[#0F203D] border border-blue-200 dark:border-blue-500/25 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                required
              />
            </div>

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="age18"
                checked={accepted18}
                onChange={(e) => setAccepted18(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-4 h-4"
              />
              <label htmlFor="age18" className="text-xs text-slate-600 dark:text-slate-300">
                J&apos;ai 18 ans ou plus
              </label>
            </div>

            {phoneError && (
              <p className="text-xs text-red-600 dark:text-red-400 font-medium">{phoneError}</p>
            )}

            <button
              type="submit"
              disabled={!accepted18 || phoneSubmitting}
              className="w-full py-2.5 px-4 text-xs font-bold rounded-xl bg-blue-600 dark:bg-blue-500 text-white hover:bg-blue-500 dark:hover:bg-blue-400 transition-colors disabled:opacity-50"
            >
              {phoneSubmitting ? 'Connexion...' : t.createAccountBtn}
            </button>
          </form>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-2xl p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-blue-600 dark:text-sky-400" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                {t.notificationsTitle}
              </h2>
            </div>
            {notifPermission !== 'unsupported' && (
              <button
                type="button"
                onClick={onRequestNotifPermission}
                className="text-xs font-semibold text-blue-600 dark:text-sky-400 hover:underline"
              >
                {notifPermission === 'granted' ? t.notificationsEnabled : t.enableNotifications}
              </button>
            )}
          </div>

          <div className="divide-y divide-blue-100 dark:divide-white/10">
            {(
              [
                { key: 'notifLive', title: t.notifLiveTitle, desc: t.notifLiveDesc },
                { key: 'notifAi', title: t.notifAiTitle, desc: t.notifAiDesc },
                { key: 'notifNews', title: t.notifNewsTitle, desc: t.notifNewsDesc },
                { key: 'notifOffers', title: t.notifOffersTitle, desc: t.notifOffersDesc },
              ] as const
            ).map((item) => {
              const checked = prefs[item.key];
              return (
                <div key={item.key} className="py-3 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {item.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {item.desc}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    aria-label={item.title}
                    onClick={() => onUpdatePrefs({ [item.key]: !checked })}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                      checked ? 'bg-blue-600 dark:bg-blue-500' : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                        checked ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        <section className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-2xl p-5 space-y-4 shadow-xs">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-blue-600 dark:text-sky-400" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              {t.prefsTitle}
            </h2>
          </div>

          <div className="divide-y divide-blue-100 dark:divide-white/10">
            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {t.themeLabel}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {prefs.theme === 'dark' ? t.themeDark : t.themeLight}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdatePrefs({ theme: prefs.theme === 'dark' ? 'light' : 'dark' })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-blue-200 dark:border-blue-500/25 bg-[#F4F8FF] dark:bg-[#071124] text-slate-900 dark:text-slate-100"
              >
                {prefs.theme === 'dark' ? (
                  <>
                    <Sun className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                    <span>Passer en clair</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                    <span>Mode sombre</span>
                  </>
                )}
              </button>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-blue-600 dark:text-sky-400" aria-hidden="true" />
                <div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {t.langLabel}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Français · English · Español · العربية
                  </div>
                </div>
              </div>
              <select
                aria-label={t.langLabel}
                value={prefs.language}
                onChange={(e) => onUpdatePrefs({ language: e.target.value as AppLanguage })}
                className="px-3 py-1.5 text-xs font-semibold rounded-xl border border-blue-200 dark:border-blue-500/25 bg-[#F4F8FF] dark:bg-[#071124] text-slate-900 dark:text-slate-100"
              >
                <option value="fr">Français</option>
                <option value="en">English</option>
                <option value="es">Español</option>
                <option value="ar">العربية</option>
              </select>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {t.unitsLabel}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Européennes (buts, passes, cotes décimales)
                </div>
              </div>
              <select
                aria-label={t.unitsLabel}
                value={prefs.statUnits}
                onChange={(e) =>
                  onUpdatePrefs({
                    statUnits: e.target.value === 'decimal' ? 'decimal' : 'european',
                  })
                }
                className="px-3 py-1.5 text-xs font-semibold rounded-xl border border-blue-200 dark:border-blue-500/25 bg-[#F4F8FF] dark:bg-[#071124] text-slate-900 dark:text-slate-100"
              >
                <option value="european">Européennes</option>
                <option value="decimal">Décimales</option>
              </select>
            </div>

            {onReplayOnboarding && (
              <div className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Présentation Match Radar
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Revoir les écrans d’introduction
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onReplayOnboarding}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-blue-200 dark:border-blue-500/25 bg-[#F4F8FF] dark:bg-[#071124] text-slate-900 dark:text-slate-100 hover:border-blue-500/45 transition-colors"
                >
                  <Images className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" aria-hidden="true" />
                  <span>Revoir</span>
                </button>
              </div>
            )}
          </div>

          <div className="pt-2">
            <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-gradient-to-br dark:from-[#211A0A] dark:to-[#110E07] border border-amber-400/50 dark:border-amber-500/35 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Crown className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {isVip ? 'Formule VIP Premium active' : 'Formule VIP Premium · 15 000 FCFA'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    1 match VIP chaque 2 h · Score exact IA automatique
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenPlans}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-400 text-[#120E04] hover:bg-amber-300 shrink-0 transition-colors"
              >
                Découvrir
              </button>
            </div>
          </div>
        </section>
      </div>

      {isAdmin && (
        <section className="bg-white dark:bg-[#0B172E] border border-blue-300 dark:border-blue-500/35 rounded-2xl p-5 sm:p-6 space-y-5 shadow-xs">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-5 h-5 text-blue-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                {t.adminTitle}
              </h2>
            </div>
            <span className="text-xs font-mono tabular-nums text-blue-600 dark:text-sky-400">
              {emailUser?.email || user?.email || (phoneUser ? `${phoneUser.countryCode} ${phoneUser.phone}` : 'Administrateur')}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {(
                [
                  { id: 'payments', label: `Paiements${mergedPayments.length ? ` (${mergedPayments.length})` : ''}` },
                  { id: 'accounts', label: `Comptes${adminAccounts.length ? ` (${adminAccounts.length})` : ''}` },
                  { id: 'codes', label: `Codes VIP${adminCodes.length ? ` (${adminCodes.length})` : ''}` },
                  { id: 'matches', label: 'Matchs' },
                  { id: 'signals', label: 'Signaux' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAdminTab(tab.id)}
                  className={`px-4 py-2 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap shrink-0 ${
                    adminTab === tab.id
                      ? 'bg-blue-600 dark:bg-blue-500 text-white border-blue-600 dark:border-blue-500'
                      : 'bg-[#F4F8FF] dark:bg-[#071124] text-slate-600 dark:text-slate-300 border-blue-100 dark:border-blue-500/20 hover:border-blue-500/45'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void fetchAdminOverview(false)}
              disabled={overviewLoading}
              aria-label="Actualiser les paiements et comptes"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/20 text-slate-700 dark:text-slate-200 hover:border-blue-500/45 shrink-0 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${overviewLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span className="hidden sm:inline">Actualiser</span>
            </button>
          </div>

          {adminMsg && (
            <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/30 text-xs text-blue-800 dark:text-sky-200">
              {adminMsg}
            </div>
          )}

          {adminTab === 'payments' && (
            <div className="space-y-3">
              {mergedPayments.length === 0 ? (
                <div className="p-6 rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/15 text-center text-xs text-slate-500 dark:text-slate-400">
                  Aucun paiement en attente ou enregistré pour le moment.
                </div>
              ) : (
                <div className="space-y-3">
                  {mergedPayments.map((pay) => {
                    const formattedDate = pay.createdAt ? pay.createdAt.slice(0, 10) : 'Récent';
                    const providerLabel = pay.provider === 'wave' ? 'Wave' : 'Moov Money';
                    const accountLabel = pay.accountPhone || pay.email || 'Numéro non renseigné';
                    const statusLabel =
                      pay.status === 'validé'
                        ? 'Validé · 30 jours'
                        : pay.status === 'désactivé'
                          ? 'Désactivé · Pas de VIP'
                          : pay.status === 'refusé'
                            ? 'Refusé · Faux / Date'
                            : 'En attente';
                    return (
                      <div
                        key={pay.refKey}
                        className="p-4 rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/15 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`font-semibold ${
                                pay.status === 'validé'
                                  ? 'text-blue-600 dark:text-sky-400'
                                  : pay.status === 'refusé' || pay.status === 'désactivé'
                                    ? 'text-red-600 dark:text-red-400'
                                    : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {statusLabel}
                            </span>
                            <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
                            <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {providerLabel} · {pay.amountFcfa.toLocaleString('fr-FR')} FCFA
                            </span>
                          </div>
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {formattedDate}
                          </span>
                        </div>

                        <div className="flex flex-col sm:flex-row gap-3 items-start">
                          {pay.screenshotDataUrl ? (
                            <button
                              type="button"
                              onClick={() => setPreviewPayment(pay)}
                              className="shrink-0 rounded-xl overflow-hidden border border-blue-200 dark:border-blue-500/25 bg-slate-950 hover:border-blue-500/60 transition-colors"
                              title="Agrandir la capture de paiement"
                            >
                              <img
                                src={pay.screenshotDataUrl}
                                alt={`Capture paiement ${pay.reference}`}
                                referrerPolicy="no-referrer"
                                className="w-24 h-24 object-cover"
                              />
                            </button>
                          ) : (
                            <div className="w-24 h-24 shrink-0 rounded-xl border border-dashed border-blue-200 dark:border-blue-500/20 flex items-center justify-center text-[11px] text-center p-2 text-slate-400">
                              Sans image
                            </div>
                          )}

                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 text-sm font-mono font-bold text-slate-900 dark:text-sky-200 tabular-nums">
                              <Phone className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
                              <span className="truncate">{accountLabel}</span>
                            </div>
                            <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                              réf. {pay.reference}
                              {pay.vipExpiresAtMs && pay.status === 'validé'
                                ? ` · VIP jusqu’au ${new Date(pay.vipExpiresAtMs).toLocaleDateString('fr-FR')}`
                                : ''}
                            </div>
                            <div className="text-xs font-mono text-slate-600 dark:text-slate-300">
                              Date sur reçu : {pay.detectedDate || 'Non détectée'}
                            </div>
                            {pay.fakeDateSuspected && (
                              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 dark:text-red-400">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>Faux Date / Reçu suspect détecté — Pas de VIP</span>
                              </div>
                            )}
                            <div className="text-xs text-slate-500 dark:text-slate-400 pt-0.5">
                              IA : {pay.aiVerdict} ({pay.aiConfidence}%) — {pay.reviewNote || pay.aiSummary}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setPreviewPayment(pay)}
                            className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-white dark:bg-[#0F203D] border border-blue-200 dark:border-blue-500/25 text-slate-700 dark:text-slate-200 hover:border-blue-500/50 transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Voir capture</span>
                          </button>

                          {pay.status !== 'validé' && (
                            <button
                              type="button"
                              onClick={() => void handleServerReview(pay, 'validé')}
                              className="inline-flex items-center gap-1 min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 dark:bg-blue-500 text-white hover:bg-blue-500 dark:hover:bg-blue-400 transition-colors"
                            >
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Valider 30 jours</span>
                            </button>
                          )}

                          {pay.status !== 'refusé' && (
                            <button
                              type="button"
                              onClick={() => void handleServerReview(pay, 'refusé')}
                              className="inline-flex items-center gap-1 min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-red-600/15 text-red-700 dark:text-red-400 border border-red-500/30 hover:bg-red-600 hover:text-white transition-colors"
                            >
                              <X className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Faux Date / Refuser</span>
                            </button>
                          )}

                          {pay.status !== 'désactivé' && (
                            <button
                              type="button"
                              onClick={() => void handleServerReview(pay, 'désactivé')}
                              className="inline-flex items-center gap-1 min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-slate-700/15 dark:bg-white/5 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-white/15 hover:bg-red-700 hover:text-white transition-colors"
                            >
                              <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Désactiver (Pas de VIP)</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {adminTab === 'accounts' && (
            <div className="space-y-3">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Liste complète des numéros de compte enregistrés et payants. Validez 30 jours ou désactivez immédiatement l&apos;accès VIP d&apos;un numéro.
              </div>
              {adminAccounts.length === 0 ? (
                <div className="p-6 rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/15 text-center text-xs text-slate-500 dark:text-slate-400">
                  Aucun numéro de compte enregistré pour le moment.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {adminAccounts.map((acc) => {
                    const busy = accountActionKey === acc.phoneKey;
                    const statusText = acc.isAdmin
                      ? 'Administrateur · VIP illimité'
                      : acc.vipDisabled
                        ? 'Désactivé · Pas de VIP'
                        : acc.isVip && acc.vipExpiresAtMs
                          ? `VIP Validé · jusqu’au ${new Date(acc.vipExpiresAtMs).toLocaleDateString('fr-FR')}`
                          : 'Pas de VIP';
                    return (
                      <div
                        key={acc.phoneKey}
                        className="p-4 rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                              {acc.accountPhone}
                            </span>
                            <span aria-hidden="true" className="text-slate-400">·</span>
                            <span
                              className={`text-xs font-semibold ${
                                acc.vipDisabled
                                  ? 'text-red-600 dark:text-red-400'
                                  : acc.isVip || acc.isAdmin
                                    ? 'text-blue-600 dark:text-sky-400'
                                    : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {statusText}
                            </span>
                          </div>
                          <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                            {acc.paymentsCount > 0
                              ? `${acc.paymentsCount} paiement(s) · dernier : ${acc.lastPaymentRef ?? '—'} (${acc.lastPaymentStatus ?? '—'}${acc.lastPaymentDate ? ` · ${acc.lastPaymentDate}` : ''})`
                              : 'Aucun paiement soumis'}
                          </div>
                        </div>

                        {!acc.isAdmin && (
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleAccountVipAction(acc, 'grant_30d')}
                              className="inline-flex items-center gap-1 min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 dark:bg-blue-500 text-white hover:bg-blue-500 dark:hover:bg-blue-400 transition-colors disabled:opacity-50"
                            >
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Valider 30 jours</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy || acc.vipDisabled}
                              onClick={() => void handleAccountVipAction(acc, 'disable')}
                              className="inline-flex items-center gap-1 min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-red-600/15 text-red-700 dark:text-red-400 border border-red-500/30 hover:bg-red-600 hover:text-white transition-colors disabled:opacity-45"
                            >
                              <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Désactiver (Pas de VIP)</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {adminTab === 'codes' && (
            <div className="space-y-4">
              <form
                onSubmit={handleCreateAdminCode}
                className="p-4 sm:p-5 rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/20 space-y-3"
              >
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                  Créer un code VIP
                </h3>

                <div className="grid grid-cols-2 gap-2.5">
                  <select
                    aria-label="Formule VIP"
                    value={codePlan}
                    onChange={(e) => {
                      const nextPlan =
                        e.target.value === 'vip_gold'
                          ? 'vip_gold'
                          : e.target.value === 'vip_7d'
                            ? 'vip_7d'
                            : 'premium';
                      setCodePlan(nextPlan);
                      setCodeDurationDays(nextPlan === 'vip_7d' ? 7 : 30);
                    }}
                    className="w-full px-3 py-2.5 text-xs font-semibold rounded-xl bg-white dark:bg-[#0B172E] border border-blue-200 dark:border-blue-500/25 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                  >
                    <option value="premium">Premium</option>
                    <option value="vip_gold">VIP GOLD</option>
                    <option value="vip_7d">VIP 7 jours</option>
                  </select>

                  <input
                    type="number"
                    aria-label="Durée en jours"
                    min={1}
                    max={365}
                    value={codeDurationDays}
                    onChange={(e) => setCodeDurationDays(Math.max(1, Number(e.target.value) || 30))}
                    placeholder="30"
                    className="w-full px-3 py-2.5 text-xs font-mono tabular-nums rounded-xl bg-white dark:bg-[#0B172E] border border-blue-200 dark:border-blue-500/25 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                  />
                </div>

                <input
                  type="text"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                  placeholder="CODE (VIDE = GÉNÉRÉ)"
                  className="w-full px-3 py-2.5 text-xs font-mono uppercase rounded-xl bg-white dark:bg-[#0B172E] border border-blue-200 dark:border-blue-500/25 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                />

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    value={codeNote}
                    onChange={(e) => setCodeNote(e.target.value)}
                    placeholder="Note interne"
                    className="sm:col-span-2 w-full px-3 py-2.5 text-xs rounded-xl bg-white dark:bg-[#0B172E] border border-blue-200 dark:border-blue-500/25 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                  />
                  <input
                    type="number"
                    aria-label="Utilisations max"
                    title="Utilisations max"
                    min={1}
                    max={10000}
                    value={newCodeMaxUses}
                    onChange={(e) => setNewCodeMaxUses(Math.max(1, Number(e.target.value) || 1))}
                    placeholder="Max (1)"
                    className="w-full px-3 py-2.5 text-xs font-mono tabular-nums rounded-xl bg-white dark:bg-[#0B172E] border border-blue-200 dark:border-blue-500/25 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                  />
                </div>

                <button
                  type="submit"
                  disabled={codeCreating}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-bold rounded-xl bg-blue-600 dark:bg-blue-500 text-white hover:bg-blue-500 dark:hover:bg-blue-400 transition-colors disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{codeCreating ? 'Création...' : 'Créer le code'}</span>
                </button>
              </form>

              {adminCodes.length === 0 ? (
                <div className="p-5 rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/15 text-center text-xs text-slate-500 dark:text-slate-400">
                  Aucun code VIP créé sur cette session. Créez un code ou laissez le champ vide pour en générer un automatiquement.
                </div>
              ) : (
                <div className="space-y-2">
                  {adminCodes.map((c) => {
                    const isAvailable = c.active && c.usedCount < c.maxUses;
                    const planName =
                      c.plan === 'vip_gold' ? 'vip gold' : c.plan === 'vip_7d' ? 'vip 7j' : 'premium';
                    return (
                      <div
                        key={c.id}
                        className="px-3.5 py-3 rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/15 flex flex-wrap items-center justify-between gap-2.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="font-mono font-bold text-sm text-slate-900 dark:text-slate-100 tracking-wide">
                            {c.displayCode || c.label}
                          </span>
                          {c.displayCode && (
                            <button
                              type="button"
                              onClick={() => handleCopyCode(c.id, c.displayCode)}
                              title="Copier le code"
                              aria-label={`Copier ${c.displayCode}`}
                              className="p-1 rounded-md text-slate-500 hover:text-blue-600 dark:hover:text-sky-400 transition-colors"
                            >
                              {copiedCodeId === c.id ? (
                                <Check className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {planName} · {c.durationDays} j
                          </span>
                          {c.note && (
                            <span className="text-slate-500 dark:text-slate-400 truncate max-w-[160px]">
                              · {c.note}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          {c.redeemedBy ? (
                            <span className="font-mono text-xs text-slate-600 dark:text-slate-300">
                              {c.redeemedBy}
                              {c.maxUses > 1 ? ` (${c.usedCount}/${c.maxUses})` : ''}
                            </span>
                          ) : isAvailable ? (
                            <span className="font-semibold text-blue-600 dark:text-sky-400">
                              Disponible{c.maxUses > 1 ? ` (${c.usedCount}/${c.maxUses})` : ''}
                            </span>
                          ) : (
                            <span className="font-semibold text-slate-500 dark:text-slate-400">
                              {c.active ? `Utilisé (${c.usedCount}/${c.maxUses})` : 'Désactivé'}
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => void handleToggleCode(c.id, !c.active)}
                            className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 underline"
                          >
                            {c.active ? 'Désactiver' : 'Activer'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {adminTab === 'matches' && (
            <form onSubmit={handlePublishSignal} className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Publier un signal dans l&apos;historique officiel
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={sigHome}
                  onChange={(e) => setSigHome(e.target.value)}
                  placeholder="Équipe domicile"
                  className="px-3 py-2 text-xs rounded-lg bg-[#F4F8FF] dark:bg-[#071124] border border-blue-200 dark:border-blue-500/25"
                />
                <input
                  type="text"
                  required
                  value={sigAway}
                  onChange={(e) => setSigAway(e.target.value)}
                  placeholder="Équipe extérieur"
                  className="px-3 py-2 text-xs rounded-lg bg-[#F4F8FF] dark:bg-[#071124] border border-blue-200 dark:border-blue-500/25"
                />
                <input
                  type="text"
                  value={sigLeague}
                  onChange={(e) => setSigLeague(e.target.value)}
                  placeholder="Ligue"
                  className="px-3 py-2 text-xs rounded-lg bg-[#F4F8FF] dark:bg-[#071124] border border-blue-200 dark:border-blue-500/25"
                />
                <select
                  value={sigSportId}
                  onChange={(e) => setSigSportId(Number(e.target.value))}
                  className="px-3 py-2 text-xs rounded-lg bg-[#F4F8FF] dark:bg-[#071124] border border-blue-200 dark:border-blue-500/25"
                >
                  {SPORT_OPTIONS.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={sigMarket}
                  onChange={(e) => setSigMarket(e.target.value)}
                  placeholder="Marché (ex: 1X2, Corners)"
                  className="px-3 py-2 text-xs rounded-lg bg-[#F4F8FF] dark:bg-[#071124] border border-blue-200 dark:border-blue-500/25"
                />
                <input
                  type="text"
                  required
                  value={sigPrediction}
                  onChange={(e) => setSigPrediction(e.target.value)}
                  placeholder="Pronostic"
                  className="px-3 py-2 text-xs rounded-lg bg-[#F4F8FF] dark:bg-[#071124] border border-blue-200 dark:border-blue-500/25"
                />
                <input
                  type="text"
                  value={sigExact}
                  onChange={(e) => setSigExact(e.target.value)}
                  placeholder="Score exact estimé"
                  className="px-3 py-2 text-xs font-mono rounded-lg bg-[#F4F8FF] dark:bg-[#071124] border border-blue-200 dark:border-blue-500/25"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={sigOdds}
                    onChange={(e) => setSigOdds(e.target.value)}
                    placeholder="Cote"
                    className="w-1/2 px-3 py-2 text-xs font-mono rounded-lg bg-[#F4F8FF] dark:bg-[#071124] border border-blue-200 dark:border-blue-500/25"
                  />
                  <input
                    type="text"
                    value={sigConfidence}
                    onChange={(e) => setSigConfidence(e.target.value)}
                    placeholder="Conf %"
                    className="w-1/2 px-3 py-2 text-xs font-mono rounded-lg bg-[#F4F8FF] dark:bg-[#071124] border border-blue-200 dark:border-blue-500/25"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <select
                  value={sigTier}
                  onChange={(e) => setSigTier(e.target.value === 'free' ? 'free' : 'vip')}
                  className="px-3 py-2 text-xs rounded-lg bg-[#F4F8FF] dark:bg-[#071124] border border-blue-200 dark:border-blue-500/25"
                >
                  <option value="vip">VIP Premium</option>
                  <option value="free">Gratuit</option>
                </select>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 dark:bg-blue-500 text-white hover:bg-blue-500 dark:hover:bg-blue-400"
                >
                  Publier le signal
                </button>
              </div>
            </form>
          )}

          {adminTab === 'signals' && (
            <div className="space-y-5">
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Nettoyage global des signaux (tous les utilisateurs)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Supprime les anciens signaux sur le serveur et dans l&apos;historique officiel pour tous les utilisateurs.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await onPurgeSignals('old');
                      setAdminMsg('Anciens signaux supprimés pour tous les utilisateurs.');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-amber-600 text-white hover:bg-amber-500 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Supprimer les anciens (&gt;6h)</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await onPurgeSignals('settled');
                      setAdminMsg('Signaux terminés supprimés pour tous les utilisateurs.');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-700 dark:bg-[#0F203D] text-white hover:bg-red-600 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Supprimer terminés</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await onPurgeSignals('all');
                      setAdminMsg('Tous les signaux de l’historique ont été supprimés pour tous.');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-500 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Tout supprimer (pour tous)</span>
                  </button>
                </div>
              </div>

              {globalHistory.filter((g) => g.status === 'active').length > 0 && (
                <div className="space-y-2 pt-3 border-t border-blue-100 dark:border-blue-500/15">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Clôturer un signal actif
                  </h3>
                  <div className="space-y-2">
                    {globalHistory
                      .filter((g) => g.status === 'active')
                      .slice(0, 6)
                      .map((g) => (
                        <div
                          key={g.id}
                          className="p-3 rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/15 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <span>
                            {g.homeTeam} vs {g.awayTeam} — {g.prediction}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void onUpdateSignalStatus(g.id, 'won', g.exactScorePrediction || '')}
                              className="px-2.5 py-1 rounded-md bg-blue-600 text-white font-semibold"
                            >
                              Validé
                            </button>
                            <button
                              type="button"
                              onClick={() => void onUpdateSignalStatus(g.id, 'lost', '')}
                              className="px-2.5 py-1 rounded-md bg-red-600 text-white font-semibold"
                            >
                              Perdu
                            </button>
                            <button
                              type="button"
                              onClick={() => void onUpdateSignalStatus(g.id, 'cancelled', '')}
                              className="px-2.5 py-1 rounded-md bg-slate-600 text-white font-semibold hover:bg-slate-500"
                            >
                              Annulé
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {previewPayment && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setPreviewPayment(null)}
        >
          <div
            className="bg-white dark:bg-[#0B172E] border border-blue-200 dark:border-blue-500/25 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  Capture de paiement · {previewPayment.provider === 'wave' ? 'Wave' : 'Moov Money'}
                </h3>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  réf. {previewPayment.reference} · {previewPayment.amountFcfa.toLocaleString('fr-FR')} FCFA
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewPayment(null)}
                aria-label="Fermer"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {previewPayment.screenshotDataUrl ? (
              <div className="rounded-xl overflow-hidden border border-blue-200 dark:border-blue-500/20 bg-slate-950 flex items-center justify-center max-h-[60vh]">
                <img
                  src={previewPayment.screenshotDataUrl}
                  alt={`Capture paiement ${previewPayment.reference}`}
                  referrerPolicy="no-referrer"
                  className="max-h-[60vh] w-auto object-contain"
                />
              </div>
            ) : (
              <div className="p-6 rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/15 text-center space-y-1.5">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Aucune image jointe à cette soumission.
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {previewPayment.aiSummary}
                </p>
              </div>
            )}

            <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
              <div>
                Numéro de compte :{' '}
                <span className="font-mono font-bold text-slate-900 dark:text-sky-200">
                  {previewPayment.accountPhone || previewPayment.email || 'Client Radar Match'}
                </span>
              </div>
              <div>
                Date sur reçu :{' '}
                <span className="font-mono">
                  {previewPayment.detectedDate || 'Non détectée'}
                </span>
                {previewPayment.fakeDateSuspected ? (
                  <span className="ml-2 font-semibold text-red-600 dark:text-red-400">
                    · Faux date suspectée
                  </span>
                ) : null}
              </div>
              <div>
                Analyse IA : {previewPayment.aiVerdict} ({previewPayment.aiConfidence}%) — {previewPayment.reviewNote || previewPayment.aiSummary}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-blue-100 dark:border-blue-500/15">
              {previewPayment.status !== 'validé' && (
                <button
                  type="button"
                  onClick={() => void handleServerReview(previewPayment, 'validé')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg bg-blue-600 dark:bg-blue-500 text-white hover:bg-blue-500 dark:hover:bg-blue-400"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Valider 30 jours</span>
                </button>
              )}
              {previewPayment.status !== 'refusé' && (
                <button
                  type="button"
                  onClick={() => void handleServerReview(previewPayment, 'refusé')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg bg-red-600 text-white hover:bg-red-500"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Faux Date / Refuser</span>
                </button>
              )}
              {previewPayment.status !== 'désactivé' && (
                <button
                  type="button"
                  onClick={() => void handleServerReview(previewPayment, 'désactivé')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg bg-slate-700 text-white hover:bg-red-700"
                >
                  <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Désactiver (Pas de VIP)</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setPreviewPayment(null)}
                className="px-4 py-2 text-xs font-semibold rounded-lg border border-blue-200 dark:border-blue-500/25 text-slate-700 dark:text-slate-200"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
