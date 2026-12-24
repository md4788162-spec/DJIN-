import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Bot,
  Check,
  Copy,
  Crown,
  KeyRound,
  Mail,
  MessageCircle,
  Send,
  ShieldAlert,
  Smartphone,
  Upload,
} from 'lucide-react';
import type { TranslationBundle } from '../i18n/translations';
import { parseJsonSafe } from '../lib/safeFetchJson';
import { validatePhoneLabel } from '../../shared/phoneValidation';
import type { PaymentRecord } from '../types/radarMatch';

interface PlansViewProps {
  isVip: boolean;
  vipExpiresAtMs: number | null;
  authToken: string | null;
  userEmail: string | null;
  accountPhone?: string | null;
  phoneToken?: string | null;
  clientId: string;
  userPayments: PaymentRecord[];
  onVipActivated: (vipToken: string, expiresAtMs: number) => void;
  onPaymentSubmitted?: () => Promise<void> | void;
  onSubmitFirestorePayment: (payload: {
    provider: 'wave' | 'moov';
    reference: string;
    refKey: string;
    amountFcfa: number;
    aiVerdict: 'verified' | 'pending_review' | 'rejected';
    aiConfidence: number;
    aiSummary: string;
  }) => Promise<void>;
  onOpenSettings?: () => void;
  onOpenAssistant?: () => void;
  t: TranslationBundle;
}

function compressScreenshotFile(file: File): Promise<{ dataUrl: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Impossible de lire le fichier image.'));
    reader.onload = () => {
      const rawUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawUrl) {
        reject(new Error('Fichier image vide.'));
        return;
      }
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 1280;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.max(1, Math.round((height * maxDim) / width));
              width = maxDim;
            } else {
              width = Math.max(1, Math.round((width * maxDim) / height));
              height = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve({ dataUrl: rawUrl, mimeType: file.type || 'image/jpeg' });
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL('image/jpeg', 0.78);
          resolve({
            dataUrl: compressed.length > 100 ? compressed : rawUrl,
            mimeType: 'image/jpeg',
          });
        } catch {
          resolve({ dataUrl: rawUrl, mimeType: file.type || 'image/jpeg' });
        }
      };
      img.onerror = () => resolve({ dataUrl: rawUrl, mimeType: file.type || 'image/jpeg' });
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function PlansView({
  isVip,
  vipExpiresAtMs,
  authToken,
  userEmail,
  accountPhone,
  phoneToken,
  clientId,
  userPayments,
  onVipActivated,
  onPaymentSubmitted,
  onSubmitFirestorePayment,
  onOpenSettings,
  onOpenAssistant,
  t,
}: PlansViewProps) {
  const [vipCode, setVipCode] = useState('');
  const [codeLoading, setCodeLoading] = useState(false);
  const [codeMsg, setCodeMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [provider, setProvider] = useState<'wave' | 'moov'>('wave');
  const [reference, setReference] = useState('');
  const [screenshotBase64, setScreenshotBase64] = useState<string>('');
  const [screenshotMime, setScreenshotMime] = useState<string>('image/jpeg');
  const [screenshotName, setScreenshotName] = useState<string>('');
  const [payLoading, setPayLoading] = useState(false);
  const [payResult, setPayResult] = useState<{
    type: 'ok' | 'err';
    text: string;
    aiConfidence?: number;
    status?: string;
    detectedDate?: string | null;
    fakeDateSuspected?: boolean;
  } | null>(null);
  const [copiedPhone, setCopiedPhone] = useState(false);

  const accountPhoneCheck = validatePhoneLabel(accountPhone);
  const hasVerifiedPhoneAccount = Boolean(accountPhone && accountPhoneCheck.ok && phoneToken);
  const resolvedAccountLabel = accountPhoneCheck.ok ? accountPhoneCheck.displayPhone : null;
  const accountBlockReason = !accountPhone
    ? 'Aucun compte WhatsApp valide connecté. Connectez votre vrai numéro dans Paramètres avant de payer.'
    : !accountPhoneCheck.ok
      ? accountPhoneCheck.error
      : !phoneToken
        ? 'Session WhatsApp non vérifiée. Reconnectez votre numéro avec votre code PIN dans Paramètres avant de payer.'
        : null;

  const handleActivateCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!vipCode.trim()) return;
    setCodeLoading(true);
    setCodeMsg(null);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-client-id': clientId,
      };
      if (authToken) headers['x-auth-token'] = authToken;
      if (phoneToken) headers['x-phone-token'] = phoneToken;
      if (accountPhone) headers['x-phone-account'] = accountPhone;

      const res = await fetch('/api/vip/activate', {
        method: 'POST',
        headers,
        body: JSON.stringify({ code: vipCode.trim(), clientId, userEmail, accountPhone }),
      });
      const json = await parseJsonSafe<{
        error?: string;
        vipToken: string;
        expiresAtMs: number;
      }>(res);
      if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
      onVipActivated(json.vipToken, json.expiresAtMs);
      setVipCode('');
      setCodeMsg({
        type: 'ok',
        text: 'VIP Premium activé pour 30 jours avec succès.',
      });
    } catch (err) {
      setCodeMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erreur d’activation du code.',
      });
    } finally {
      setCodeLoading(false);
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      setPayResult({
        type: 'err',
        text: 'Image trop volumineuse (max 12 Mo).',
      });
      return;
    }
    setPayResult(null);
    setScreenshotName(file.name);
    try {
      const { dataUrl, mimeType } = await compressScreenshotFile(file);
      setScreenshotBase64(dataUrl);
      setScreenshotMime(mimeType);
    } catch (err) {
      setPayResult({
        type: 'err',
        text: err instanceof Error ? err.message : 'Impossible de traiter la capture.',
      });
    }
  };

  const handlePaymentSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!hasVerifiedPhoneAccount) {
      setPayResult({
        type: 'err',
        text:
          accountBlockReason ||
          'Un compte WhatsApp valide et vérifié est obligatoire pour effectuer un paiement.',
      });
      return;
    }
    if (!screenshotBase64 || screenshotBase64.length <= 100) {
      setPayResult({
        type: 'err',
        text: 'Veuillez joindre la capture d’écran de votre paiement Wave ou Moov Money avant d’envoyer.',
      });
      return;
    }
    setPayLoading(true);
    setPayResult(null);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-client-id': clientId,
      };
      if (authToken) headers['x-auth-token'] = authToken;
      if (phoneToken) headers['x-phone-token'] = phoneToken;
      if (accountPhone) headers['x-phone-account'] = accountPhone;

      const res = await fetch('/api/payments/verify-screenshot', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          provider,
          reference: reference.trim(),
          amountFcfa: 15000,
          imageBase64: screenshotBase64,
          mimeType: screenshotMime,
          clientId,
          userEmail,
          accountPhone,
        }),
      });
      const json = await parseJsonSafe<{
        error?: string;
        reference: string;
        refKey: string;
        aiVerdict: 'verified' | 'pending_review' | 'rejected';
        aiConfidence: number;
        aiSummary: string;
        detectedDate?: string | null;
        fakeDateSuspected?: boolean;
        status: string;
      }>(res);
      if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);

      if (authToken && !authToken.startsWith('admphone.')) {
        await onSubmitFirestorePayment({
          provider,
          reference: json.reference,
          refKey: json.refKey,
          amountFcfa: 15000,
          aiVerdict: json.aiVerdict,
          aiConfidence: json.aiConfidence,
          aiSummary: json.aiSummary,
        }).catch(() => {});
      }

      await onPaymentSubmitted?.();

      setReference('');
      setScreenshotBase64('');
      setScreenshotName('');
      setPayResult({
        type: 'ok',
        text: json.aiSummary,
        aiConfidence: json.aiConfidence,
        status: json.status,
        detectedDate: json.detectedDate,
        fakeDateSuspected: json.fakeDateSuspected,
      });
    } catch (err) {
      setPayResult({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erreur lors de la soumission du paiement.',
      });
    } finally {
      setPayLoading(false);
    }
  };

  const copyPhone = () => {
    void navigator.clipboard?.writeText('+22396158059');
    setCopiedPhone(true);
    window.setTimeout(() => setCopiedPhone(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
          {t.plansTitle}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          {t.plansSubtitle}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-2xl p-6 flex flex-col justify-between space-y-5 shadow-xs">
          <div className="space-y-3">
            <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
              ACCÈS DÉCOUVERTE
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {t.freePlanTitle}
            </h2>
            <div className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              0 FCFA
            </div>
            <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 pt-2">
              <li>• 3 matchs gratuits par jour (2 matchs Football + 1 match Basket détaillés par numéro de compte)</li>
              <li>• Signaux gratuits : 1 match sélectionné chaque 1 heure</li>
              <li>• Flux 1xBet en direct, à venir, terminés et FIFA Virtuel</li>
              <li>• 30 derniers signaux dans l&apos;historique</li>
            </ul>
          </div>
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Inclus par défaut sans abonnement VIP
          </div>
        </div>

        <div className="bg-gradient-to-br from-[#EFF5FF] via-blue-50 to-white dark:from-[#0F203D] dark:to-[#071124] border border-blue-300 dark:border-blue-500/40 rounded-2xl p-6 flex flex-col justify-between space-y-5 shadow-xs">
          <div className="space-y-3">
            <div className="text-xs font-mono text-blue-700 dark:text-sky-400 flex items-center gap-1.5">
              <Crown className="w-3.5 h-3.5" aria-hidden="true" />
              <span>ACCÈS COMPLET · 30 JOURS</span>
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {t.vipPlanTitle}
            </h2>
            <div className="font-mono text-2xl font-bold text-blue-600 dark:text-sky-400 tabular-nums">
              {t.vipPlanPrice}
            </div>
            <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-200 pt-2">
              <li>• Pack VIP Quotidien dès 10h30 : 3 Scores Exacts (2 scores/match) + 2 Mi-temps 0-0</li>
              <li>• Top 5 Matchs VIP multi-marchés (1X2, Buts, BTTS, Cartons, Corners 4.5/5.5/6.5, Fautes, Handicap)</li>
              <li>• 1 Safe ⭐️ ultra-réfléchi par jour (Cote minimum 1.50 à 2.00+) + alertes écran 10h30</li>
              <li>• Détails complets débloqués en illimité sur tous les matchs &amp; tous sports</li>
              <li>• Analyse IA automatique, Compos, Classements &amp; Score exact final estimé</li>
              <li>• Historique complet illimité et alertes en direct</li>
            </ul>
          </div>
          {isVip && vipExpiresAtMs ? (
            <div className="px-3.5 py-2 rounded-xl bg-blue-600/15 border border-blue-500/35 text-xs font-semibold text-blue-700 dark:text-sky-300">
              Abonnement VIP actif jusqu&apos;au{' '}
              {new Date(vipExpiresAtMs).toLocaleDateString('fr-FR')}
            </div>
          ) : (
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Activation instantanée par code VIP ou paiement Wave / Moov Money
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <form
          onSubmit={handleActivateCode}
          className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-2xl p-6 space-y-4 shadow-xs"
        >
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-blue-600 dark:text-sky-400" aria-hidden="true" />
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              {t.activateCodeTitle}
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Les codes VIP sont validés de manière sécurisée côté serveur.
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={vipCode}
              onChange={(e) => setVipCode(e.target.value)}
              placeholder={t.activateCodePlaceholder}
              className="flex-1 px-3.5 py-2.5 text-sm font-mono uppercase rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-200 dark:border-blue-500/25 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
            />
            <button
              type="submit"
              disabled={codeLoading}
              className="min-h-[42px] px-4 py-2.5 text-xs font-semibold rounded-xl bg-blue-600 dark:bg-blue-500 text-white hover:bg-blue-500 dark:hover:bg-blue-400 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              {codeLoading ? 'Vérification…' : t.activateCodeBtn}
            </button>
          </div>
          {codeMsg && (
            <p
              className={`text-xs font-medium ${
                codeMsg.type === 'ok'
                  ? 'text-blue-600 dark:text-sky-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {codeMsg.text}
            </p>
          )}
        </form>

        <form
          onSubmit={handlePaymentSubmit}
          className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-2xl p-6 space-y-4 shadow-xs"
        >
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              {t.paymentTitle}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {t.paymentSubtitle}
            </p>
          </div>

          <div className="p-3 rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/20 flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Numéro de transfert Wave / Moov Money
              </div>
              <div className="font-mono text-sm font-bold text-slate-900 dark:text-sky-300 tabular-nums">
                +223 96158059 · 15 000 FCFA
              </div>
            </div>
            <button
              type="button"
              onClick={copyPhone}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-200 dark:border-blue-500/25 bg-white dark:bg-[#0F203D] text-slate-700 dark:text-slate-200 hover:border-blue-500/50"
            >
              {copiedPhone ? (
                <>
                  <Check className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" aria-hidden="true" />
                  <span>Copié</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copier</span>
                </>
              )}
            </button>
          </div>

          {hasVerifiedPhoneAccount && resolvedAccountLabel ? (
            <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/30 flex items-center justify-between gap-2 text-xs">
              <span className="text-blue-800 dark:text-sky-200 font-medium">
                Compte WhatsApp vérifié :
              </span>
              <span className="font-mono font-bold text-slate-900 dark:text-sky-400 tabular-nums">
                {resolvedAccountLabel}
              </span>
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/70 space-y-2 text-xs">
              <div className="font-semibold text-red-700 dark:text-red-300">
                Compte WhatsApp réel requis pour payer
              </div>
              <p className="text-red-600 dark:text-red-300/90 leading-relaxed">
                {accountBlockReason}
              </p>
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center px-3 py-1.5 text-xs font-bold rounded-lg bg-red-600 text-white hover:bg-red-500 transition-colors"
                >
                  Connecter / Vérifier mon numéro
                </button>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            {(['wave', 'moov'] as const).map((op) => (
              <button
                key={op}
                type="button"
                onClick={() => setProvider(op)}
                className={`min-h-[42px] py-2 px-3 text-xs font-semibold rounded-xl border transition-colors ${
                  provider === op
                    ? 'bg-blue-600/15 border-blue-600 text-blue-700 dark:text-sky-300'
                    : 'bg-[#F4F8FF] dark:bg-[#071124] border-blue-100 dark:border-blue-500/20 text-slate-600 dark:text-slate-400'
                }`}
              >
                {op === 'wave' ? 'Wave Mali' : 'Moov Money'}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            <input
              type="text"
              required
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="Référence unique de transaction (ex: TXN884129)"
              className="w-full px-3.5 py-2.5 text-xs font-mono rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-200 dark:border-blue-500/25 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
            />

            <label className="flex items-center justify-between gap-3 min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-dashed border-blue-300 dark:border-blue-500/35 cursor-pointer hover:border-blue-500/70">
              <span className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 truncate">
                <Upload className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {screenshotName || 'Joindre la capture d’écran du paiement (obligatoire)'}
                </span>
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>

            {screenshotBase64 && (
              <div className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-500/35">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={screenshotBase64}
                    alt="Aperçu de la capture"
                    className="w-12 h-12 rounded-lg object-cover border border-blue-200 dark:border-blue-500/25 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-blue-700 dark:text-sky-400 truncate">
                      Capture prête pour l’administrateur
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {screenshotName || 'capture.jpg'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setScreenshotBase64('');
                    setScreenshotName('');
                  }}
                  className="text-xs font-semibold text-red-600 dark:text-red-400 hover:underline shrink-0 px-2 py-1"
                >
                  Retirer
                </button>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={payLoading || !hasVerifiedPhoneAccount}
            className="w-full min-h-[44px] py-2.5 px-4 text-xs font-semibold rounded-xl bg-blue-600 dark:bg-blue-500 text-white hover:bg-blue-500 dark:hover:bg-blue-400 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {payLoading ? 'Envoi et analyse de la capture…' : 'Envoyer la capture à l’administrateur'}
          </button>

          {payResult && (
            <div
              className={`p-3 rounded-xl text-xs border space-y-1 ${
                payResult.type === 'ok'
                  ? 'bg-blue-50/70 dark:bg-[#071124] border-blue-500/40 text-slate-700 dark:text-slate-200'
                  : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
              }`}
            >
              {payResult.status && (
                <div
                  className={`font-mono font-semibold ${
                    payResult.type === 'ok'
                      ? 'text-blue-700 dark:text-sky-400'
                      : 'text-red-700 dark:text-red-300'
                  }`}
                >
                  Statut : {payResult.status}
                  {typeof payResult.aiConfidence === 'number'
                    ? ` · Confiance IA ${payResult.aiConfidence}%`
                    : ''}
                  {payResult.detectedDate ? ` · Date reçue : ${payResult.detectedDate}` : ''}
                </div>
              )}
              {payResult.fakeDateSuspected && (
                <div className="font-semibold text-red-600 dark:text-red-400">
                  Alerte date suspecte détectée — vérification manuelle requise par l’administrateur.
                </div>
              )}
              <p>{payResult.text}</p>
            </div>
          )}
        </form>
      </div>

      {userPayments.length > 0 && (
        <div className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-2xl p-5 space-y-3 shadow-xs">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            Vos demandes de paiement soumises
          </h3>
          <div className="divide-y divide-slate-200/80 dark:divide-white/10">
            {userPayments.map((p) => {
              const statusText =
                p.status === 'validé'
                  ? 'Validé · 30 jours'
                  : p.status === 'désactivé'
                    ? 'Compte désactivé · Pas de VIP'
                    : p.status === 'refusé'
                      ? 'Refusé · Faux / Date invalide'
                      : 'En attente';
              return (
                <div key={p.refKey} className="py-2.5 flex items-start justify-between gap-4 text-xs">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 uppercase">
                        {p.provider}
                      </span>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span className="font-mono">{p.reference}</span>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span className="font-mono tabular-nums">{p.amountFcfa} FCFA</span>
                      {p.accountPhone && (
                        <>
                          <span aria-hidden="true" className="text-slate-400">·</span>
                          <span className="font-mono tabular-nums text-slate-700 dark:text-sky-300">
                            {p.accountPhone}
                          </span>
                        </>
                      )}
                    </div>
                    {p.detectedDate && (
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        Date détectée : {p.detectedDate}
                        {p.fakeDateSuspected ? ' · Faux date suspectée' : ''}
                      </div>
                    )}
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {p.reviewNote || p.aiSummary}
                    </p>
                    {p.status === 'validé' && p.vipExpiresAtMs && (
                      <div className="text-[11px] font-semibold text-blue-600 dark:text-sky-400">
                        VIP actif jusqu&apos;au {new Date(p.vipExpiresAtMs).toLocaleDateString('fr-FR')}
                      </div>
                    )}
                  </div>
                  <span
                    className={`font-semibold shrink-0 text-right ${
                      p.status === 'validé'
                        ? 'text-blue-600 dark:text-sky-400'
                        : p.status === 'refusé' || p.status === 'désactivé'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {statusText}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-2xl p-5 space-y-3 shadow-xs">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-blue-600 dark:text-sky-400" aria-hidden="true" />
            <span>Distribution APK &amp; Règles Google Play</span>
          </h3>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Conformément aux politiques Google Play concernant les paiements hors boutique (Wave / Moov Money) et les pronostics sportifs, Radar Match est optimisé pour un accès Web/PWA mobile direct ainsi qu&apos;une distribution Android APK directe.
          </p>
          <div className="flex items-start gap-2 text-xs text-slate-500 dark:text-slate-400">
            <ShieldAlert className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Toute capture d&apos;écran suspecte ou douteuse reste automatiquement au statut « en attente » jusqu&apos;à vérification manuelle par un administrateur sur référence unique.
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-2xl p-5 space-y-3 shadow-xs">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            {t.supportTitle}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <a
              href="https://wa.me/22396158059"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/20 text-xs font-medium text-slate-900 dark:text-slate-100 hover:border-blue-500/50"
            >
              <MessageCircle className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
              <span className="truncate">WhatsApp 96158059</span>
            </a>
            <a
              href="https://t.me/djinvektor"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/20 text-xs font-medium text-slate-900 dark:text-slate-100 hover:border-blue-500/50"
            >
              <Send className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
              <span className="truncate">@djinvektor</span>
            </a>
            <a
              href="mailto:djinphassa7@gmail.com"
              className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/20 text-xs font-medium text-slate-900 dark:text-slate-100 hover:border-blue-500/50"
            >
              <Mail className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
              <span className="truncate">djinphassa7@gmail.com</span>
            </a>
          </div>

          {onOpenAssistant && (
            <button
              type="button"
              onClick={onOpenAssistant}
              className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#FBF4DE] hover:bg-[#F7EAC2] dark:bg-[#112240] dark:hover:bg-[#162C52] border border-amber-300/70 dark:border-amber-400/35 text-left transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shrink-0 shadow-xs">
                  <Bot className="w-4 h-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <span>Assistant Client Chat</span>
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[9px] font-extrabold tracking-wide">
                      BOT
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                    Guider, résoudre vos problèmes VIP, PIN, paiements &amp; infos 24/7
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 text-[11px] font-bold shrink-0">
                Ouvrir
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
