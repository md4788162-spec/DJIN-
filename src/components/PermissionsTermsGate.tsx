import { useState } from 'react';
import { Bell, CheckCircle2, FileText, ShieldCheck, AlertCircle } from 'lucide-react';
import { subscribeToWebPush } from '../lib/webPushClient';

interface PermissionsTermsGateProps {
  apiHeaders?: Record<string, string>;
  onAccepted: (prefs: { notificationsEnabled: boolean }) => void;
}

function getCurrentBrowserNotifPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  try {
    return Notification.permission;
  } catch {
    return 'unsupported';
  }
}

export function PermissionsTermsGate({
  apiHeaders = {},
  onAccepted,
}: PermissionsTermsGateProps) {
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [notifAcknowledged, setNotifAcknowledged] = useState(false);
  const [browserPerm, setBrowserPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    getCurrentBrowserNotifPermission()
  );
  const [requestingNotif, setRequestingNotif] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleRequestNotifications = async () => {
    setStatusMessage(null);
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setBrowserPerm('unsupported');
      setNotifAcknowledged(true);
      setStatusMessage(
        'Les notifications système ne sont pas disponibles dans ce navigateur. Vous pouvez continuer après confirmation.'
      );
      return;
    }

    setRequestingNotif(true);
    try {
      const perm = await Notification.requestPermission();
      setBrowserPerm(perm);
      setNotifAcknowledged(true);
      if (perm === 'granted') {
        setStatusMessage('Notifications autorisées avec succès.');
        void subscribeToWebPush({
          headers: apiHeaders,
          notifyDailyPicks: true,
          notifyResults: true,
        }).catch(() => null);
      } else if (perm === 'denied') {
        setStatusMessage(
          'Notifications bloquées par le navigateur. Vous pourrez les réactiver dans les réglages.'
        );
      }
    } catch {
      setBrowserPerm('unsupported');
      setNotifAcknowledged(true);
      setStatusMessage(
        'Autorisation automatique indisponible ici. Cochez la confirmation pour continuer.'
      );
    } finally {
      setRequestingNotif(false);
    }
  };

  const canProceed = termsAccepted && notifAcknowledged;

  const handleContinue = () => {
    if (!canProceed) return;
    onAccepted({ notificationsEnabled: browserPerm === 'granted' });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="permissions-gate-title"
      className="min-h-screen bg-[#F4F8FF] dark:bg-[#060E1E] text-slate-900 dark:text-slate-100 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md bg-white dark:bg-[#0B172E] border border-blue-200 dark:border-blue-500/30 rounded-3xl p-6 space-y-5 shadow-lg shadow-blue-950/10">
        <div className="space-y-2 text-center">
          <div className="w-12 h-12 rounded-2xl bg-blue-600 dark:bg-blue-500 text-white flex items-center justify-center mx-auto">
            <ShieldCheck className="w-6 h-6" aria-hidden="true" />
          </div>
          <h1
            id="permissions-gate-title"
            className="font-display text-xl font-bold text-slate-900 dark:text-white tracking-tight"
          >
            Autorisations, Notifications &amp; Conditions
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Avant d’ouvrir l’interface Radar Match, veuillez valider les autorisations et conditions ci-dessous.
          </p>
        </div>

        <div className="space-y-3">
          {/* Conditions & +18 */}
          <label className="flex items-start gap-3 p-3.5 rounded-2xl border border-blue-100 dark:border-blue-500/20 bg-[#F4F8FF] dark:bg-[#071124] cursor-pointer">
            <input
              type="checkbox"
              checked={termsAccepted}
              onChange={(e) => setTermsAccepted(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-blue-600 shrink-0"
            />
            <div className="space-y-1 text-xs">
              <div className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" aria-hidden="true" />
                <span>Conditions d’utilisation &amp; +18 ans</span>
              </div>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                J’accepte les conditions d’utilisation, la confidentialité des données et je confirme avoir 18 ans ou plus. Les analyses sont fournies à titre informatif.
              </p>
            </div>
          </label>

          {/* Autorisations & Notifications */}
          <div className="p-3.5 rounded-2xl border border-blue-100 dark:border-blue-500/20 bg-[#F4F8FF] dark:bg-[#071124] space-y-3">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={notifAcknowledged}
                onChange={(e) => setNotifAcknowledged(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-blue-600 shrink-0"
              />
              <div className="space-y-1 text-xs">
                <div className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                  <Bell className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" aria-hidden="true" />
                  <span>Autorisations &amp; Notifications</span>
                </div>
                <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                  Je prends connaissance des autorisations de notification pour recevoir les pronostics VIP Élite et les résultats du jour.
                </p>
              </div>
            </label>

            <div className="flex items-center justify-between gap-2 pl-7">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                {browserPerm === 'granted' ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <span className="text-emerald-700 dark:text-emerald-300">Autorisées</span>
                  </>
                ) : browserPerm === 'denied' ? (
                  <>
                    <AlertCircle className="w-3.5 h-3.5 text-rose-500" aria-hidden="true" />
                    <span className="text-rose-600 dark:text-rose-400">Bloquées</span>
                  </>
                ) : browserPerm === 'unsupported' ? (
                  <span>Non disponibles ici</span>
                ) : (
                  <span>En attente d’autorisation</span>
                )}
              </span>

              {browserPerm !== 'granted' && browserPerm !== 'unsupported' && (
                <button
                  type="button"
                  onClick={() => void handleRequestNotifications()}
                  disabled={requestingNotif}
                  className="min-h-[34px] px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  {requestingNotif ? 'Demande…' : 'Autoriser'}
                </button>
              )}
            </div>

            {statusMessage && (
              <p className="pl-7 text-[11px] text-blue-700 dark:text-sky-300">
                {statusMessage}
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={handleContinue}
          disabled={!canProceed}
          className="w-full min-h-[46px] px-4 py-3 rounded-2xl bg-blue-600 dark:bg-blue-500 hover:bg-blue-500 dark:hover:bg-blue-400 text-white text-sm font-bold transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
        >
          Accepter et ouvrir l’application
        </button>
      </div>
    </div>
  );
}
