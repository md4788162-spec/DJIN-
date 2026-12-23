import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Images,
  Moon,
  Sun,
} from 'lucide-react';
import type { AppLanguage } from '../i18n/translations';
import {
  COUNTRIES_LIST,
  getCountryPhoneRule,
  validateAndNormalizePhone,
} from '../../shared/phoneValidation';

const VEKTOR_LOGO_PATH = '/assets/aistudio/IMG_20261202_041656_415_02936184.jpg';

export type PhoneAuthMode = 'register' | 'login';

interface PhoneAccountGateProps {
  onPhoneLogin: (
    countryCode: string,
    phone: string,
    pin: string,
    mode?: 'auto' | 'register' | 'login',
    accepted18?: boolean
  ) => Promise<boolean> | boolean;
  onReplayOnboarding?: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  lang: AppLanguage;
  onChangeLang: (lang: AppLanguage) => void;
}

const GATE_COPY: Record<
  AppLanguage,
  {
    bannerTitle: string;
    bannerSubtitle: string;
    titleRegister: string;
    titleLogin: string;
    subtitleRegister: string;
    subtitleLogin: string;
    countryLabel: string;
    phoneLabel: string;
    phonePlaceholder: string;
    pinLabelRegister: string;
    pinLabelLogin: string;
    pinHintRegister: string;
    pinHintLogin: string;
    ageLabel: string;
    submitRegister: string;
    submitLogin: string;
    submitting: string;
    switchToLoginLead: string;
    switchToLoginAction: string;
    switchToRegisterLead: string;
    switchToRegisterAction: string;
    errIncomplete: string;
    replayLabel: string;
  }
> = {
  fr: {
    bannerTitle: 'Le radar football',
    bannerSubtitle: 'Les pronostics du jour, analysés.',
    titleRegister: 'Créer un compte',
    titleLogin: 'Se connecter',
    subtitleRegister: 'Créez votre compte gratuit en 10 secondes.',
    subtitleLogin: 'Connectez-vous avec votre numéro WhatsApp et votre PIN.',
    countryLabel: 'Votre pays',
    phoneLabel: 'Votre numéro WhatsApp',
    phonePlaceholder: '96 15 80 59',
    pinLabelRegister: 'Créer un mot de passe (6 chiffres)',
    pinLabelLogin: 'Votre code PIN (6 chiffres)',
    pinHintRegister: 'Choisissez 6 chiffres faciles à retenir. Ne les partagez avec personne.',
    pinHintLogin: 'Saisissez le code secret à 6 chiffres lié à votre numéro.',
    ageLabel: 'J’ai 18 ans ou plus',
    submitRegister: 'Créer mon compte',
    submitLogin: 'Se connecter',
    submitting: 'Vérification en cours…',
    switchToLoginLead: 'Déjà un compte ?',
    switchToLoginAction: 'Se connecter',
    switchToRegisterLead: 'Pas encore de compte ?',
    switchToRegisterAction: 'Créer un compte',
    errIncomplete: 'Veuillez renseigner votre numéro WhatsApp, un code PIN à 6 chiffres et confirmer +18 ans.',
    replayLabel: 'Intro',
  },
  en: {
    bannerTitle: 'The football radar',
    bannerSubtitle: "Today's football picks, analysed.",
    titleRegister: 'Sign up',
    titleLogin: 'Log in',
    subtitleRegister: 'Create your free account in 10 seconds.',
    subtitleLogin: 'Sign in with your WhatsApp number and PIN.',
    countryLabel: 'Your country',
    phoneLabel: 'Your WhatsApp number',
    phonePlaceholder: '96 15 80 59',
    pinLabelRegister: 'Create a password (6 digits)',
    pinLabelLogin: 'Your PIN code (6 digits)',
    pinHintRegister: 'Pick 6 digits you can remember. Share them with no one.',
    pinHintLogin: 'Enter the 6-digit PIN linked to your WhatsApp number.',
    ageLabel: 'I am 18 or older',
    submitRegister: 'Create my account',
    submitLogin: 'Log in',
    submitting: 'Verifying…',
    switchToLoginLead: 'Already have an account?',
    switchToLoginAction: 'Log in',
    switchToRegisterLead: 'No account yet?',
    switchToRegisterAction: 'Sign up',
    errIncomplete: 'Please complete your WhatsApp number, 6-digit PIN, and 18+ confirmation.',
    replayLabel: 'Intro',
  },
  es: {
    bannerTitle: 'El radar del fútbol',
    bannerSubtitle: 'Los pronósticos del día, analizados.',
    titleRegister: 'Crear cuenta',
    titleLogin: 'Iniciar sesión',
    subtitleRegister: 'Crea tu cuenta gratis en 10 segundos.',
    subtitleLogin: 'Inicia sesión con tu número WhatsApp y tu PIN.',
    countryLabel: 'Tu país',
    phoneLabel: 'Tu número WhatsApp',
    phonePlaceholder: '96 15 80 59',
    pinLabelRegister: 'Crear contraseña (6 dígitos)',
    pinLabelLogin: 'Tu código PIN (6 dígitos)',
    pinHintRegister: 'Elige 6 dígitos fáciles de recordar. No los compartas con nadie.',
    pinHintLogin: 'Ingresa el PIN de 6 dígitos asociado a tu número.',
    ageLabel: 'Tengo 18 años o más',
    submitRegister: 'Crear mi cuenta',
    submitLogin: 'Iniciar sesión',
    submitting: 'Verificando…',
    switchToLoginLead: '¿Ya tienes una cuenta?',
    switchToLoginAction: 'Iniciar sesión',
    switchToRegisterLead: '¿Aún no tienes cuenta?',
    switchToRegisterAction: 'Crear cuenta',
    errIncomplete: 'Completa tu número WhatsApp, tu PIN de 6 dígitos y confirma +18 años.',
    replayLabel: 'Intro',
  },
  ar: {
    bannerTitle: 'رادار كرة القدم',
    bannerSubtitle: 'توقعات اليوم، محللة بدقة.',
    titleRegister: 'إنشاء حساب',
    titleLogin: 'تسجيل الدخول',
    subtitleRegister: 'أنشئ حسابك المجاني خلال 10 ثوانٍ.',
    subtitleLogin: 'سجل الدخول برقم واتساب ورمز PIN المكون من 6 أرقام.',
    countryLabel: 'بلدك',
    phoneLabel: 'رقم واتساب الخاص بك',
    phonePlaceholder: '96 15 80 59',
    pinLabelRegister: 'إنشاء كلمة مرور (6 أرقام)',
    pinLabelLogin: 'رمز PIN (6 أرقام)',
    pinHintRegister: 'اختر 6 أرقام يسهل تذكرها ولا تشاركها مع أحد.',
    pinHintLogin: 'أدخل رمز PIN المكون من 6 أرقام المرتبط برقمك.',
    ageLabel: 'عمري 18 عاماً أو أكثر',
    submitRegister: 'إنشاء حسابي',
    submitLogin: 'تسجيل الدخول',
    submitting: 'جاري التحقق…',
    switchToLoginLead: 'لديك حساب بالفعل؟',
    switchToLoginAction: 'تسجيل الدخول',
    switchToRegisterLead: 'ليس لديك حساب؟',
    switchToRegisterAction: 'إنشاء حساب',
    errIncomplete: 'يرجى إدخال رقم واتساب ورمز PIN من 6 أرقام وتأكيد +18.',
    replayLabel: 'عرض',
  },
};

export function PhoneAccountGate({
  onPhoneLogin,
  onReplayOnboarding,
  theme,
  onToggleTheme,
  lang,
  onChangeLang,
}: PhoneAccountGateProps) {
  const copy = GATE_COPY[lang] ?? GATE_COPY.fr;
  const [mode, setMode] = useState<PhoneAuthMode>('register');
  const [selCountry, setSelCountry] = useState('+223');
  const [phoneInput, setPhoneInput] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [accepted18, setAccepted18] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const phoneDigits = phoneInput.replace(/\D/g, '');
  const cleanPin = pinInput.replace(/\D/g, '').slice(0, 6);
  const selectedRule = getCountryPhoneRule(selCountry);
  const phoneCheck = validateAndNormalizePhone(selCountry, phoneInput);
  const inlinePhoneWarning =
    phoneDigits.length >= 6 && !phoneCheck.ok ? phoneCheck.error : null;

  const step1Done = phoneCheck.ok;
  const step2Done = /^\d{6}$/.test(cleanPin);
  const step3Done = accepted18;
  const allStepsDone = step1Done && step2Done && step3Done;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!phoneCheck.ok) {
      setError(phoneCheck.error);
      return;
    }
    if (!allStepsDone) {
      setError(copy.errIncomplete);
      return;
    }
    setSubmitting(true);
    try {
      await onPhoneLogin(
        phoneCheck.countryCode,
        phoneCheck.normalizedPhone,
        cleanPin,
        mode,
        accepted18
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Identifiants invalides.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className="min-h-screen flex flex-col bg-[#F4F8FF] dark:bg-[#060E1E] text-slate-900 dark:text-slate-100"
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-30 h-14 bg-white/95 dark:bg-[#060E1E]/95 backdrop-blur-md border-b border-blue-100 dark:border-blue-500/20">
        <div className="max-w-[520px] h-full mx-auto px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={VEKTOR_LOGO_PATH}
              alt="Radar Match Logo"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-full object-cover border border-blue-500/40 shrink-0"
            />
            <span className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white truncate">
              Radar <span className="text-blue-600 dark:text-sky-400">Match</span>
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onReplayOnboarding && (
              <button
                type="button"
                onClick={onReplayOnboarding}
                className="min-h-[34px] px-2.5 py-1 text-xs font-semibold rounded-lg bg-[#EFF5FF] dark:bg-[#0F203D] border border-blue-200 dark:border-blue-500/25 text-blue-700 dark:text-sky-300 hover:border-blue-500/50 inline-flex items-center gap-1.5 transition-colors"
              >
                <Images className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{copy.replayLabel}</span>
              </button>
            )}

            <select
              aria-label="Langue"
              value={lang}
              onChange={(e) => onChangeLang(e.target.value as AppLanguage)}
              className="min-h-[34px] px-2 py-1 text-xs font-semibold rounded-lg bg-[#EFF5FF] dark:bg-[#0F203D] border border-blue-200 dark:border-blue-500/25 text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-600"
            >
              <option value="fr">FR</option>
              <option value="en">EN</option>
              <option value="es">ES</option>
              <option value="ar">AR</option>
            </select>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Passer au thème clair' : 'Passer au thème sombre'}
              className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg bg-[#EFF5FF] dark:bg-[#0F203D] border border-blue-200 dark:border-blue-500/25 text-blue-700 dark:text-sky-300 hover:border-blue-500/50 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-start sm:items-center justify-center px-4 py-5 sm:py-8">
        <div className="w-full max-w-[440px] space-y-5">
          {/* Radar Banner Card matching Blue & White theme */}
          <div className="relative overflow-hidden rounded-2xl border border-blue-200 dark:border-blue-500/30 bg-gradient-to-r from-[#EFF5FF] via-blue-50 to-sky-50 dark:from-[#0B172E] dark:via-[#0F203D] dark:to-[#13264A] px-5 py-4">
            <div className="relative z-10 pr-20 space-y-1">
              <div className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {copy.bannerTitle}
              </div>
              <p className="text-xs text-slate-600 dark:text-blue-200/85">
                {copy.bannerSubtitle}
              </p>
            </div>
            <svg
              aria-hidden="true"
              viewBox="0 0 120 120"
              className="w-28 h-28 absolute -right-4 -top-2 text-blue-500/25 dark:text-sky-400/25 pointer-events-none"
              fill="none"
            >
              <circle cx="60" cy="60" r="52" stroke="currentColor" strokeWidth="1.2" />
              <circle cx="60" cy="60" r="36" stroke="currentColor" strokeWidth="1.2" />
              <circle cx="60" cy="60" r="20" stroke="currentColor" strokeWidth="1.2" />
              <path d="M60 60 L108 32 A55 55 0 0 1 112 60 Z" fill="currentColor" opacity="0.35" />
              <circle cx="82" cy="48" r="3.5" fill="#2563EB" />
            </svg>
          </div>

          {/* Screen Title */}
          <div className="space-y-1 px-0.5">
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              {mode === 'register' ? copy.titleRegister : copy.titleLogin}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              {mode === 'register' ? copy.subtitleRegister : copy.subtitleLogin}
            </p>
          </div>

          {/* Auth Card */}
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 p-5 sm:p-6 space-y-4 shadow-sm"
          >
            {/* Country Select */}
            <div>
              <label
                htmlFor="gate-country"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                {copy.countryLabel}
              </label>
              <select
                id="gate-country"
                value={selCountry}
                onChange={(e) => setSelCountry(e.target.value)}
                className="w-full min-h-[46px] px-3.5 py-2.5 text-sm font-medium rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-200 dark:border-blue-500/25 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
              >
                {COUNTRIES_LIST.map((c) => (
                  <option key={c.code + c.name} value={c.code}>
                    {c.flag} {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </div>

            {/* WhatsApp Number with separate Country Code box */}
            <div>
              <label
                htmlFor="gate-phone"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                {copy.phoneLabel}
              </label>
              <div className="flex items-center gap-2.5">
                <div className="min-w-[74px] min-h-[46px] px-3 rounded-xl bg-[#EFF5FF] dark:bg-[#071124] border border-blue-200 dark:border-blue-500/25 flex items-center justify-center font-mono text-sm font-bold text-blue-700 dark:text-sky-400 shrink-0">
                  {selCountry}
                </div>
                <input
                  id="gate-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel-national"
                  value={phoneInput}
                  onChange={(e) => {
                    setPhoneInput(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder={selectedRule?.example || copy.phonePlaceholder}
                  className="flex-1 min-w-0 min-h-[46px] px-3.5 py-2.5 text-sm font-mono rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-200 dark:border-blue-500/25 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                  required
                />
              </div>
              {inlinePhoneWarning && (
                <p className="mt-1.5 text-[11px] font-medium text-red-600 dark:text-red-400">
                  {inlinePhoneWarning}
                </p>
              )}
            </div>

            {/* 4-Digit PIN */}
            <div>
              <label
                htmlFor="gate-pin"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                {mode === 'register' ? copy.pinLabelRegister : copy.pinLabelLogin}
              </label>
              <div className="relative">
                <input
                  id="gate-pin"
                  type={showPin ? 'text' : 'password'}
                  maxLength={6}
                  inputMode="numeric"
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  value={cleanPin}
                  onChange={(e) => {
                    setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6));
                    if (error) setError(null);
                  }}
                  placeholder="• • • • • •"
                  className="w-full min-h-[48px] pl-10 pr-10 py-2.5 text-center text-base font-mono tracking-[0.35em] rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-200 dark:border-blue-500/25 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  aria-label={showPin ? 'Masquer le code PIN' : 'Afficher le code PIN'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                {mode === 'register' ? copy.pinHintRegister : copy.pinHintLogin}
              </p>
            </div>

            {/* 18+ Checkbox */}
            <label
              htmlFor="gate-age18"
              className="flex items-center gap-3 pt-1 cursor-pointer select-none"
            >
              <input
                id="gate-age18"
                type="checkbox"
                checked={accepted18}
                onChange={(e) => {
                  setAccepted18(e.target.checked);
                  if (error) setError(null);
                }}
                className="rounded border-blue-300 dark:border-blue-500/40 bg-transparent text-blue-600 focus:ring-blue-600 w-5 h-5 shrink-0"
              />
              <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                {copy.ageLabel}
              </span>
            </label>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-xs text-red-700 dark:text-red-300"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={!allStepsDone || submitting}
              className="w-full min-h-[48px] px-5 py-3 text-sm font-bold rounded-xl bg-gradient-to-r from-[#2563EB] to-[#0284C7] text-white hover:brightness-110 transition-all disabled:opacity-45 disabled:cursor-not-allowed shadow-sm"
            >
              {submitting
                ? copy.submitting
                : mode === 'register'
                  ? copy.submitRegister
                  : copy.submitLogin}
            </button>
          </form>

          {/* Bottom Login / Register Toggle */}
          <div className="text-center text-xs text-slate-600 dark:text-slate-400 pt-1">
            <span>
              {mode === 'register' ? copy.switchToLoginLead : copy.switchToRegisterLead}{' '}
            </span>
            <button
              type="button"
              onClick={() => {
                setMode((prev) => (prev === 'register' ? 'login' : 'register'));
                setError(null);
              }}
              className="font-bold text-blue-600 dark:text-sky-400 hover:underline"
            >
              {mode === 'register' ? copy.switchToLoginAction : copy.switchToRegisterAction}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
