import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Images,
  Lock,
  Mail,
  Moon,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import type { AppLanguage } from '../i18n/translations';
import { COUNTRIES_LIST } from '../../shared/phoneValidation';

const VEKTOR_LOGO_PATH = '/assets/aistudio/IMG_20261202_041656_415_02936184.jpg';

export type AccountAuthMode = 'register' | 'login';

export interface EmailAuthSubmitPayload {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  countryCode: string;
  mode: AccountAuthMode;
  accepted18: boolean;
}

interface PhoneAccountGateProps {
  onEmailAuth?: (payload: EmailAuthSubmitPayload) => Promise<boolean> | boolean;
  onGoogleLogin?: () => Promise<boolean> | boolean;
  onPhoneLogin?: (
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
    titleRegister: string;
    titleLogin: string;
    subtitleRegister: string;
    subtitleLogin: string;
    firstNamePlaceholder: string;
    lastNamePlaceholder: string;
    emailPlaceholder: string;
    passwordPlaceholder: string;
    confirmPasswordPlaceholder: string;
    googleBtn: string;
    orDivider: string;
    legalNotice: string;
    ageLabel: string;
    submitRegister: string;
    submitLogin: string;
    submitting: string;
    switchToLoginLead: string;
    switchToLoginAction: string;
    switchToRegisterLead: string;
    switchToRegisterAction: string;
    errEmail: string;
    errPasswordLen: string;
    errPasswordMatch: string;
    errAge: string;
    errNames: string;
    replayLabel: string;
    adminSetupHint: string;
  }
> = {
  fr: {
    titleRegister: 'Créer un compte',
    titleLogin: 'Se connecter',
    subtitleRegister: 'Rejoignez Radar Match et accédez aux analyses IA.',
    subtitleLogin: 'Connectez-vous avec votre compte Google ou votre e-mail.',
    firstNamePlaceholder: 'Prénom',
    lastNamePlaceholder: 'Nom',
    emailPlaceholder: 'Email *',
    passwordPlaceholder: 'Mot de passe *',
    confirmPasswordPlaceholder: 'Confirmer mot de passe *',
    googleBtn: 'Continuer avec Google',
    orDivider: 'ou par e-mail',
    legalNotice:
      'En vous inscrivant, vous acceptez les conditions d’utilisation et vous vous engagez à utiliser ce service de manière responsable.',
    ageLabel: 'J’ai 18 ans ou plus',
    submitRegister: "S'INSCRIRE",
    submitLogin: 'SE CONNECTER',
    submitting: 'Vérification…',
    switchToLoginLead: 'Déjà un compte ?',
    switchToLoginAction: 'Se connecter',
    switchToRegisterLead: 'Pas encore de compte ?',
    switchToRegisterAction: 'Créer un compte',
    errEmail: 'Veuillez saisir une adresse e-mail valide.',
    errPasswordLen: 'Le mot de passe doit contenir au moins 6 caractères.',
    errPasswordMatch: 'Les mots de passe ne correspondent pas.',
    errAge: 'Veuillez confirmer avoir 18 ans ou plus.',
    errNames: 'Veuillez renseigner votre prénom et votre nom.',
    replayLabel: 'Intro',
    adminSetupHint: 'Première configuration administrateur : créez le mot de passe pour',
  },
  en: {
    titleRegister: 'Create account',
    titleLogin: 'Sign in',
    subtitleRegister: 'Join Radar Match for AI match analysis.',
    subtitleLogin: 'Sign in with your Google account or email.',
    firstNamePlaceholder: 'First name',
    lastNamePlaceholder: 'Last name',
    emailPlaceholder: 'Email *',
    passwordPlaceholder: 'Password *',
    confirmPasswordPlaceholder: 'Confirm password *',
    googleBtn: 'Continue with Google',
    orDivider: 'or with email',
    legalNotice:
      'By signing up, you agree to the terms of use and commit to using this service responsibly.',
    ageLabel: 'I am 18 or older',
    submitRegister: 'SIGN UP',
    submitLogin: 'SIGN IN',
    submitting: 'Verifying…',
    switchToLoginLead: 'Already have an account?',
    switchToLoginAction: 'Sign in',
    switchToRegisterLead: 'No account yet?',
    switchToRegisterAction: 'Create account',
    errEmail: 'Please enter a valid email address.',
    errPasswordLen: 'Password must be at least 6 characters.',
    errPasswordMatch: 'Passwords do not match.',
    errAge: 'Please confirm you are 18 or older.',
    errNames: 'Please enter your first and last name.',
    replayLabel: 'Intro',
    adminSetupHint: 'First-time admin setup: create the password for',
  },
  es: {
    titleRegister: 'Crear cuenta',
    titleLogin: 'Iniciar sesión',
    subtitleRegister: 'Únete a Radar Match para análisis con IA.',
    subtitleLogin: 'Inicia sesión con tu cuenta Google o correo.',
    firstNamePlaceholder: 'Nombre',
    lastNamePlaceholder: 'Apellido',
    emailPlaceholder: 'Email *',
    passwordPlaceholder: 'Contraseña *',
    confirmPasswordPlaceholder: 'Confirmar contraseña *',
    googleBtn: 'Continuar con Google',
    orDivider: 'o con correo',
    legalNotice:
      'Al registrarte, aceptas los términos de uso y te comprometes a usar este servicio de manera responsable.',
    ageLabel: 'Tengo 18 años o más',
    submitRegister: 'REGISTRARSE',
    submitLogin: 'INICIAR SESIÓN',
    submitting: 'Verificando…',
    switchToLoginLead: '¿Ya tienes una cuenta?',
    switchToLoginAction: 'Iniciar sesión',
    switchToRegisterLead: '¿Aún no tienes cuenta?',
    switchToRegisterAction: 'Crear cuenta',
    errEmail: 'Ingresa un correo electrónico válido.',
    errPasswordLen: 'La contraseña debe tener al menos 6 caracteres.',
    errPasswordMatch: 'Las contraseñas no coinciden.',
    errAge: 'Confirma que tienes 18 años o más.',
    errNames: 'Ingresa tu nombre y apellido.',
    replayLabel: 'Intro',
    adminSetupHint: 'Configuración inicial del administrador:',
  },
  ar: {
    titleRegister: 'إنشاء حساب',
    titleLogin: 'تسجيل الدخول',
    subtitleRegister: 'انضم إلى رادار ماتش لتحليلات الذكاء الاصطناعي.',
    subtitleLogin: 'سجّل الدخول عبر Google أو البريد الإلكتروني.',
    firstNamePlaceholder: 'الاسم الأول',
    lastNamePlaceholder: 'اسم العائلة',
    emailPlaceholder: 'البريد الإلكتروني *',
    passwordPlaceholder: 'كلمة المرور *',
    confirmPasswordPlaceholder: 'تأكيد كلمة المرور *',
    googleBtn: 'المتابعة باستخدام Google',
    orDivider: 'أو بالبريد الإلكتروني',
    legalNotice:
      'بالتسجيل فإنك توافق على شروط الاستخدام وتتعهد باستخدام الخدمة بمسؤولية.',
    ageLabel: 'عمري 18 عاماً أو أكثر',
    submitRegister: 'إنشاء حساب',
    submitLogin: 'تسجيل الدخول',
    submitting: 'جاري التحقق…',
    switchToLoginLead: 'لديك حساب بالفعل؟',
    switchToLoginAction: 'تسجيل الدخول',
    switchToRegisterLead: 'ليس لديك حساب؟',
    switchToRegisterAction: 'إنشاء حساب',
    errEmail: 'يرجى إدخال بريد إلكتروني صحيح.',
    errPasswordLen: 'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.',
    errPasswordMatch: 'كلمتا المرور غير متطابقتين.',
    errAge: 'يرجى تأكيد أن عمرك 18 عاماً أو أكثر.',
    errNames: 'يرجى إدخال الاسم الأول واسم العائلة.',
    replayLabel: 'عرض',
    adminSetupHint: 'الإعداد الأول لحساب المدير:',
  },
};

function GoogleLogoIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.83z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.13 0-5.78-2.11-6.73-4.96H1.26v3.11A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.57.37-2.29V6.6H1.26A12 12 0 0 0 0 12c0 1.94.46 3.77 1.26 5.4l4.01-3.11z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.26 6.6l4.01 3.11c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

export function PhoneAccountGate({
  onEmailAuth,
  onGoogleLogin,
  onReplayOnboarding,
  theme,
  onToggleTheme,
  lang,
  onChangeLang,
}: PhoneAccountGateProps) {
  const copy = GATE_COPY[lang] ?? GATE_COPY.fr;
  const [mode, setMode] = useState<AccountAuthMode>('login');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [selCountry, setSelCountry] = useState('+223');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [accepted18, setAccepted18] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [adminStatus, setAdminStatus] = useState<{
    adminEmail: string;
    hasPasswordConfigured: boolean;
  } | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/admin-email-status')
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { adminEmail?: string; hasPasswordConfigured?: boolean } | null) => {
        if (!active || !json?.adminEmail) return;
        setAdminStatus({
          adminEmail: json.adminEmail,
          hasPasswordConfigured: Boolean(json.hasPasswordConfigured),
        });
        if (!json.hasPasswordConfigured) {
          setMode('register');
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleGoogleClick = async () => {
    if (!onGoogleLogin) return;
    setError(null);
    setGoogleBusy(true);
    try {
      await onGoogleLogin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connexion Google impossible.');
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError(copy.errEmail);
      return;
    }
    if (mode === 'register' && (!firstName.trim() || !lastName.trim())) {
      setError(copy.errNames);
      return;
    }
    if (password.length < 6) {
      setError(copy.errPasswordLen);
      return;
    }
    if (mode === 'register' && password !== confirmPassword) {
      setError(copy.errPasswordMatch);
      return;
    }
    if (!accepted18) {
      setError(copy.errAge);
      return;
    }
    if (!onEmailAuth) return;

    setSubmitting(true);
    try {
      await onEmailAuth({
        email: cleanEmail,
        password,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        countryCode: selCountry,
        mode,
        accepted18,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Identifiants invalides.');
    } finally {
      setSubmitting(false);
    }
  };

  const showAdminFirstRunHint =
    mode === 'register' && adminStatus && !adminStatus.hasPasswordConfigured;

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

      <main className="flex-1 flex items-start sm:items-center justify-center px-4 py-6 sm:py-10">
        <div className="w-full max-w-[430px] space-y-5">
          {/* Centered Brand + Title */}
          <div className="text-center space-y-2.5">
            <img
              src={VEKTOR_LOGO_PATH}
              alt="Radar Match"
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-2xl object-cover border border-blue-500/35 mx-auto shadow-sm"
            />
            <div className="space-y-1">
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                {mode === 'register' ? copy.titleRegister : copy.titleLogin}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                {mode === 'register' ? copy.subtitleRegister : copy.subtitleLogin}
              </p>
            </div>
          </div>

          {showAdminFirstRunHint && (
            <div className="rounded-xl bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 px-3.5 py-2.5 text-[11px] text-blue-800 dark:text-sky-200 text-center">
              {copy.adminSetupHint}{' '}
              <strong className="font-mono">{adminStatus.adminEmail}</strong>.
            </div>
          )}

          {/* Auth Card */}
          <div className="rounded-2xl bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 p-5 sm:p-6 space-y-4 shadow-sm">
            {/* Real Google Sign-In Button */}
            {onGoogleLogin && (
              <>
                <button
                  type="button"
                  onClick={handleGoogleClick}
                  disabled={googleBusy || submitting}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-white dark:bg-[#071124] border border-slate-200 dark:border-blue-500/30 hover:bg-slate-50 dark:hover:bg-[#0F203D] text-slate-800 dark:text-slate-100 text-sm font-semibold inline-flex items-center justify-center gap-2.5 transition-colors disabled:opacity-55"
                >
                  <GoogleLogoIcon />
                  <span>{googleBusy ? copy.submitting : copy.googleBtn}</span>
                </button>

                <div className="flex items-center gap-3 text-[11px] text-slate-400 dark:text-slate-500">
                  <div className="h-px flex-1 bg-slate-200 dark:bg-blue-500/20" />
                  <span>{copy.orDivider}</span>
                  <div className="h-px flex-1 bg-slate-200 dark:bg-blue-500/20" />
                </div>
              </>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {/* First Name / Last Name on Register */}
              {mode === 'register' && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="relative">
                    <UserIcon
                      className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      autoComplete="given-name"
                      value={firstName}
                      onChange={(e) => {
                        setFirstName(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder={copy.firstNamePlaceholder}
                      className="w-full min-h-[46px] pl-9 pr-3 py-2.5 text-sm rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/25 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
                      required
                    />
                  </div>
                  <input
                    type="text"
                    autoComplete="family-name"
                    value={lastName}
                    onChange={(e) => {
                      setLastName(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder={copy.lastNamePlaceholder}
                    className="w-full min-h-[46px] px-3.5 py-2.5 text-sm rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/25 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
                    required
                  />
                </div>
              )}

              {/* Email Input */}
              <div className="relative">
                <Mail
                  className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="gate-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder={copy.emailPlaceholder}
                  className="w-full min-h-[46px] pl-10 pr-3.5 py-2.5 text-sm rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/25 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
                  required
                />
              </div>

              {/* Country Select on Register */}
              {mode === 'register' && (
                <select
                  aria-label="Pays"
                  value={selCountry}
                  onChange={(e) => setSelCountry(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 py-2.5 text-sm font-medium rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/25 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                >
                  {COUNTRIES_LIST.map((c) => (
                    <option key={c.code + c.name} value={c.code}>
                      {c.flag} {c.name}
                    </option>
                  ))}
                </select>
              )}

              {/* Password Input */}
              <div className="relative">
                <Lock
                  className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="gate-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder={copy.passwordPlaceholder}
                  className="w-full min-h-[46px] pl-10 pr-10 py-2.5 text-sm rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/25 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {/* Confirm Password on Register */}
              {mode === 'register' && (
                <div className="relative">
                  <Lock
                    className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="gate-confirm-password"
                    type={showConfirm ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder={copy.confirmPasswordPlaceholder}
                    className="w-full min-h-[46px] pl-10 pr-10 py-2.5 text-sm rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/25 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((v) => !v)}
                    aria-label={showConfirm ? 'Masquer la confirmation' : 'Afficher la confirmation'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                  >
                    {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              )}

              {/* Legal Notice & 18+ */}
              <div className="space-y-2.5 pt-1">
                {mode === 'register' && (
                  <label
                    htmlFor="gate-age18"
                    className="flex items-center gap-2.5 cursor-pointer select-none"
                  >
                    <input
                      id="gate-age18"
                      type="checkbox"
                      checked={accepted18}
                      onChange={(e) => {
                        setAccepted18(e.target.checked);
                        if (error) setError(null);
                      }}
                      className="rounded border-blue-300 dark:border-blue-500/40 bg-transparent text-blue-600 focus:ring-blue-600 w-4 h-4 shrink-0"
                    />
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                      {copy.ageLabel}
                    </span>
                  </label>
                )}
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 text-center">
                  {copy.legalNotice}
                </p>
              </div>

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
                disabled={submitting || googleBusy}
                className="w-full min-h-[48px] px-5 py-3 text-sm font-bold tracking-wide rounded-xl bg-slate-950 dark:bg-blue-600 text-white hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
              >
                {submitting
                  ? copy.submitting
                  : mode === 'register'
                    ? copy.submitRegister
                    : copy.submitLogin}
              </button>
            </form>
          </div>

          {/* Bottom Login / Register Toggle */}
          <div className="text-center text-xs text-slate-600 dark:text-slate-400">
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
