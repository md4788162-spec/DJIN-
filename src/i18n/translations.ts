export type AppLanguage = 'fr' | 'en' | 'es' | 'ar';

export interface TranslationBundle {
  appName: string;
  navHome: string;
  navNews: string;
  navCoupons: string;
  generateCouponBtn: string;
  navVipGold: string;
  navPlans: string;
  navSettings: string;
  vipCta: string;
  vipActiveBadge: string;
  heroEyebrow: string;
  heroTitle: string;
  heroCta: string;
  kpiDetected: string;
  kpiNews: string;
  kpiLive: string;
  kpiSuccessRate: string;
  tabLive: string;
  tabToday: string;
  tabTomorrow: string;
  tabCalendar: string;
  tabFinished: string;
  tabNews: string;
  searchPlaceholder: string;
  analyzeAiBtn: string;
  freeQuotaLabel: string;
  signalsTitle: string;
  signalsSubtitleFree: string;
  signalsSubtitleVip: string;
  enableNotifications: string;
  notificationsEnabled: string;
  historyTitle: string;
  historyFinished: string;
  historyWon: string;
  historyLost: string;
  historyRate: string;
  filterAll: string;
  filterFree: string;
  filterVip: string;
  statusAll: string;
  statusWon: string;
  statusLost: string;
  statusCancelled: string;
  plansTitle: string;
  plansSubtitle: string;
  freePlanTitle: string;
  vipPlanTitle: string;
  vipPlanPrice: string;
  activateCodeTitle: string;
  activateCodePlaceholder: string;
  activateCodeBtn: string;
  paymentTitle: string;
  paymentSubtitle: string;
  supportTitle: string;
  settingsTitle: string;
  settingsSubtitle: string;
  phoneAccountLabel: string;
  phonePlaceholder: string;
  pinPlaceholder: string;
  createAccountBtn: string;
  disconnectPhone: string;
  accountPhoneNote: string;
  notificationsTitle: string;
  notifLiveTitle: string;
  notifLiveDesc: string;
  notifAiTitle: string;
  notifAiDesc: string;
  notifNewsTitle: string;
  notifNewsDesc: string;
  notifOffersTitle: string;
  notifOffersDesc: string;
  prefsTitle: string;
  themeLabel: string;
  themeDark: string;
  themeLight: string;
  langLabel: string;
  unitsLabel: string;
  adminTitle: string;
}

export const TRANSLATIONS: Record<AppLanguage, TranslationBundle> = {
  fr: {
    appName: 'Radar Match',
    navHome: 'Accueil',
    navNews: 'Actualités',
    navCoupons: 'Coupons',
    generateCouponBtn: 'Génère Coupon VIP ou Gratuit',
    navVipGold: 'VIP Élite',
    navPlans: 'Formules',
    navSettings: 'Paramètres',
    vipCta: 'VIP Premium',
    vipActiveBadge: 'VIP Actif',
    heroEyebrow: 'ANALYSE EN DIRECT · TOUS LES SPORTS',
    heroTitle: 'Des signaux calculés sur le jeu réel, minute par minute.',
    heroCta: 'Actualités Flashscore',
    kpiDetected: 'Matchs détectés',
    kpiNews: 'Actus Flashscore',
    kpiLive: 'Matchs en direct',
    kpiSuccessRate: 'Réussite historique',
    tabLive: 'En direct',
    tabToday: "Aujourd'hui",
    tabTomorrow: 'Demain',
    tabCalendar: 'Calendrier',
    tabFinished: 'Terminés',
    tabNews: 'Actualités Flashscore',
    searchPlaceholder: 'Rechercher une équipe ou une ligue…',
    analyzeAiBtn: 'Analyse IA',
    freeQuotaLabel: 'Gratuit : 2 Foot + 1 Basket (3/jour)',
    signalsTitle: 'Top',
    signalsSubtitleFree: 'Découverte : 1 match chaque 1 h · VIP GOLD : 1 match haute confiance chaque 2 h',
    signalsSubtitleVip: 'VIP GOLD actif : 1 match Découverte (1 h) + 1 match VIP GOLD exclusif (2 h)',
    enableNotifications: 'Activer les alertes écran',
    notificationsEnabled: 'Alertes écran actives',
    historyTitle: 'Historique des signaux',
    historyFinished: 'Terminés',
    historyWon: 'Gagnés',
    historyLost: 'Perdus',
    historyRate: 'Réussite',
    filterAll: 'Tous',
    filterFree: 'Signaux gratuits',
    filterVip: 'VIP Premium',
    statusAll: 'Tous',
    statusWon: 'Gagnés',
    statusLost: 'Perdus',
    statusCancelled: 'Annulés',
    plansTitle: 'Formules',
    plansSubtitle: 'Choisissez la formule adaptée à vos analyses et prédictions.',
    freePlanTitle: 'Gratuit',
    vipPlanTitle: 'VIP Premium · 30 Jours',
    vipPlanPrice: '15 000 FCFA / 30 jours',
    activateCodeTitle: 'Activation par code VIP',
    activateCodePlaceholder: 'Entrez votre code VIP',
    activateCodeBtn: 'Activer le code',
    paymentTitle: 'Paiement Wave / Moov Money (+223 96158059)',
    paymentSubtitle: 'Vérification automatique par IA sur référence unique. Statut « en attente » si doute.',
    supportTitle: 'Support & Contact direct',
    settingsTitle: 'Paramètres',
    settingsSubtitle: 'Personnalisez votre expérience Radar Match',
    phoneAccountLabel: 'Compte & Numéro WhatsApp',
    phonePlaceholder: '96 15 80 59',
    pinPlaceholder: 'Code PIN (6 chiffres)',
    createAccountBtn: 'Créer mon compte / Se connecter',
    disconnectPhone: 'Se déconnecter',
    accountPhoneNote: 'Connectez-vous ou créez votre compte par numéro WhatsApp et code PIN personnel.',
    notificationsTitle: 'Notifications',
    notifLiveTitle: 'Résultats en direct',
    notifLiveDesc: 'Buts, cartons, score final',
    notifAiTitle: 'Analyses IA',
    notifAiDesc: 'Pronostics et opportunités',
    notifNewsTitle: 'Actualités importantes',
    notifNewsDesc: 'Transferts, blessés, annonces officielles',
    notifOffersTitle: 'Offres et nouveautés',
    notifOffersDesc: 'Fonctionnalités et contenus exclusifs',
    prefsTitle: 'Préférences de l’application',
    themeLabel: 'Thème',
    themeDark: 'Sombre (Bleu nuit & Cyan)',
    themeLight: 'Clair',
    langLabel: 'Langue',
    unitsLabel: 'Unités de statistiques',
    adminTitle: 'Administration Radar Match',
  },
  en: {
    appName: 'Radar Match',
    navHome: 'Home',
    navNews: 'News',
    navCoupons: 'Coupons',
    generateCouponBtn: 'Generate VIP or Free Coupon',
    navVipGold: 'VIP Elite',
    navPlans: 'Plans',
    navSettings: 'Settings',
    vipCta: 'VIP Premium',
    vipActiveBadge: 'VIP Active',
    heroEyebrow: 'LIVE ANALYSIS · ALL SPORTS',
    heroTitle: 'Signals calculated from real match play, minute by minute.',
    heroCta: 'Flashscore News',
    kpiDetected: 'Matches detected',
    kpiNews: 'Flashscore News',
    kpiLive: 'Live matches',
    kpiSuccessRate: 'Historical hit rate',
    tabLive: 'Live',
    tabToday: 'Today',
    tabTomorrow: 'Tomorrow',
    tabCalendar: 'Calendar',
    tabFinished: 'Finished',
    tabNews: 'Flashscore News',
    searchPlaceholder: 'Search a team or league…',
    analyzeAiBtn: 'AI Analysis',
    freeQuotaLabel: 'Free: 2 Football + 1 Basket (3/day)',
    signalsTitle: 'Top',
    signalsSubtitleFree: 'Free: 1 match every 1 hour · VIP GOLD: 1 high-confidence match every 2 hours',
    signalsSubtitleVip: 'VIP GOLD active: 1 Free match (1h) + 1 exclusive VIP GOLD match (2h)',
    enableNotifications: 'Enable screen alerts',
    notificationsEnabled: 'Screen alerts active',
    historyTitle: 'Signal History',
    historyFinished: 'Finished',
    historyWon: 'Won',
    historyLost: 'Lost',
    historyRate: 'Win rate',
    filterAll: 'All',
    filterFree: 'Free signals',
    filterVip: 'VIP Premium',
    statusAll: 'All',
    statusWon: 'Won',
    statusLost: 'Lost',
    statusCancelled: 'Cancelled',
    plansTitle: 'Plans',
    plansSubtitle: 'Choose the access plan that fits your analysis needs.',
    freePlanTitle: 'Free',
    vipPlanTitle: 'VIP Premium · 30 Days',
    vipPlanPrice: '15,000 FCFA / 30 days',
    activateCodeTitle: 'Activate with VIP code',
    activateCodePlaceholder: 'Enter your VIP code',
    activateCodeBtn: 'Activate code',
    paymentTitle: 'Wave / Moov Money Payment (+223 96158059)',
    paymentSubtitle: 'AI receipt inspection with unique reference check. Set to pending if uncertain.',
    supportTitle: 'Direct Support & Contact',
    settingsTitle: 'Settings',
    settingsSubtitle: 'Customize your Radar Match experience',
    phoneAccountLabel: 'WhatsApp Phone Account',
    phonePlaceholder: '96 15 80 59',
    pinPlaceholder: 'PIN code (6 digits)',
    createAccountBtn: 'Create account / Sign in',
    disconnectPhone: 'Sign out',
    accountPhoneNote: 'Sign in or create your account with your WhatsApp number and personal PIN.',
    notificationsTitle: 'Notifications',
    notifLiveTitle: 'Live results',
    notifLiveDesc: 'Goals, cards, final score',
    notifAiTitle: 'AI Analysis',
    notifAiDesc: 'Forecasts and opportunities',
    notifNewsTitle: 'Breaking news',
    notifNewsDesc: 'Transfers, injuries, official updates',
    notifOffersTitle: 'Offers & updates',
    notifOffersDesc: 'New features and exclusive content',
    prefsTitle: 'App Preferences',
    themeLabel: 'Theme',
    themeDark: 'Dark (Midnight Navy & Cyan)',
    themeLight: 'Light',
    langLabel: 'Language',
    unitsLabel: 'Stat units',
    adminTitle: 'Radar Match Admin',
  },
  es: {
    appName: 'Radar Match',
    navHome: 'Inicio',
    navNews: 'Noticias',
    navCoupons: 'Cupones',
    generateCouponBtn: 'Generar Cupón VIP o Gratis',
    navVipGold: 'VIP Élite',
    navPlans: 'Planes',
    navSettings: 'Ajustes',
    vipCta: 'VIP Premium',
    vipActiveBadge: 'VIP Activo',
    heroEyebrow: 'ANÁLISIS EN VIVO · TODOS LOS DEPORTES',
    heroTitle: 'Señales calculadas sobre el juego real, minuto a minuto.',
    heroCta: 'Noticias Flashscore',
    kpiDetected: 'Partidos detectados',
    kpiNews: 'Noticias Flashscore',
    kpiLive: 'Partidos en vivo',
    kpiSuccessRate: 'Tasa de acierto',
    tabLive: 'En vivo',
    tabToday: 'Hoy',
    tabTomorrow: 'Mañana',
    tabCalendar: 'Calendario',
    tabFinished: 'Finalizados',
    tabNews: 'Noticias Flashscore',
    searchPlaceholder: 'Buscar equipo o liga…',
    analyzeAiBtn: 'Análisis IA',
    freeQuotaLabel: 'Gratis: 2 Fútbol + 1 Basket (3/día)',
    signalsTitle: 'Top',
    signalsSubtitleFree: 'Gratis: 1 partido cada 1 h · VIP GOLD: 1 partido alta confianza cada 2 h',
    signalsSubtitleVip: 'VIP GOLD activo: 1 partido Gratis (1 h) + 1 partido VIP GOLD exclusivo (2 h)',
    enableNotifications: 'Activar alertas',
    notificationsEnabled: 'Alertas activas',
    historyTitle: 'Historial de señales',
    historyFinished: 'Finalizados',
    historyWon: 'Ganados',
    historyLost: 'Perdidos',
    historyRate: 'Acierto',
    filterAll: 'Todos',
    filterFree: 'Señales gratis',
    filterVip: 'VIP Premium',
    statusAll: 'Todos',
    statusWon: 'Ganados',
    statusLost: 'Perdidos',
    statusCancelled: 'Anulados',
    plansTitle: 'Planes',
    plansSubtitle: 'Elige el plan adaptado a tus análisis y pronósticos.',
    freePlanTitle: 'Gratis',
    vipPlanTitle: 'VIP Premium · 30 Días',
    vipPlanPrice: '15 000 FCFA / 30 días',
    activateCodeTitle: 'Activación por código VIP',
    activateCodePlaceholder: 'Ingresa tu código VIP',
    activateCodeBtn: 'Activar código',
    paymentTitle: 'Pago Wave / Moov Money (+223 96158059)',
    paymentSubtitle: 'Verificación automática por IA sobre referencia única. Pendiente si hay dudas.',
    supportTitle: 'Soporte y Contacto directo',
    settingsTitle: 'Ajustes',
    settingsSubtitle: 'Personaliza tu experiencia Radar Match',
    phoneAccountLabel: 'Cuenta y Número WhatsApp',
    phonePlaceholder: '96 15 80 59',
    pinPlaceholder: 'PIN (6 dígitos)',
    createAccountBtn: 'Crear cuenta / Conectar',
    disconnectPhone: 'Cerrar sesión',
    accountPhoneNote: 'Conéctate o crea tu cuenta con tu número WhatsApp y tu PIN personal.',
    notificationsTitle: 'Notificaciones',
    notifLiveTitle: 'Resultados en vivo',
    notifLiveDesc: 'Goles, tarjetas, marcador final',
    notifAiTitle: 'Análisis IA',
    notifAiDesc: 'Pronósticos y oportunidades',
    notifNewsTitle: 'Noticias importantes',
    notifNewsDesc: 'Fichajes, lesiones, comunicados',
    notifOffersTitle: 'Ofertas y novedades',
    notifOffersDesc: 'Funciones y contenido exclusivo',
    prefsTitle: 'Preferencias de la aplicación',
    themeLabel: 'Tema',
    themeDark: 'Oscuro (Azul noche y Cian)',
    themeLight: 'Claro',
    langLabel: 'Idioma',
    unitsLabel: 'Unidades estadísticas',
    adminTitle: 'Administración Radar Match',
  },
  ar: {
    appName: 'رادار ماتش',
    navHome: 'الرئيسية',
    navNews: 'الأخبار',
    navCoupons: 'الكوبونات',
    generateCouponBtn: 'إنشاء كوبون VIP أو مجاني',
    navVipGold: 'VIP إيليت',
    navPlans: 'الباقات',
    navSettings: 'الإعدادات',
    vipCta: 'VIP بريميوم',
    vipActiveBadge: 'VIP مفعّل',
    heroEyebrow: 'تحليل مباشر · جميع الرياضات',
    heroTitle: 'إشارات محسوبة من اللعب الفعلي دقيقة بدقيقة.',
    heroCta: 'أخبار فلاش سكور',
    kpiDetected: 'مباريات مرصودة',
    kpiNews: 'أخبار فلاش سكور',
    kpiLive: 'مباريات مباشرة',
    kpiSuccessRate: 'نسبة النجاح',
    tabLive: 'مباشر',
    tabToday: 'اليوم',
    tabTomorrow: 'غداً',
    tabCalendar: 'التقويم',
    tabFinished: 'منتهية',
    tabNews: 'أخبار فلاش سكور',
    searchPlaceholder: 'ابحث عن فريق أو دوري…',
    analyzeAiBtn: 'تحليل AI',
    freeQuotaLabel: 'مجاني: 2 كرة قدم + 1 سلة (3/يوم)',
    signalsTitle: 'Top',
    signalsSubtitleFree: 'مجاني: مباراة كل ساعة · VIP GOLD: مباراة عالية الثقة كل ساعتين',
    signalsSubtitleVip: 'VIP GOLD مفعّل: مباراة مجانية (كل ساعة) + مباراة VIP GOLD حصرية (كل ساعتين)',
    enableNotifications: 'تفعيل إشعارات الشاشة',
    notificationsEnabled: 'الإشعارات مفعّلة',
    historyTitle: 'سجل الإشارات',
    historyFinished: 'منتهية',
    historyWon: 'ناجحة',
    historyLost: 'خاسرة',
    historyRate: 'النجاح',
    filterAll: 'الكل',
    filterFree: 'إشارات مجانية',
    filterVip: 'VIP بريميوم',
    statusAll: 'الكل',
    statusWon: 'ناجحة',
    statusLost: 'خاسرة',
    statusCancelled: 'ملغاة',
    plansTitle: 'الباقات',
    plansSubtitle: 'اختر الباقة المناسبة لتحليلاتك وتوقعاتك.',
    freePlanTitle: 'مجاني',
    vipPlanTitle: 'VIP بريميوم · 30 يوم',
    vipPlanPrice: '15,000 FCFA / 30 يوم',
    activateCodeTitle: 'التفعيل عبر كود VIP',
    activateCodePlaceholder: 'أدخل كود VIP',
    activateCodeBtn: 'تفعيل الكود',
    paymentTitle: 'الدفع Wave / Moov Money (+223 96158059)',
    paymentSubtitle: 'فحص تلقائي بالذكاء الاصطناعي لرقم المرجع الفريد. حالة قيد الانتظار عند الشك.',
    supportTitle: 'الدعم والتواصل المباشر',
    settingsTitle: 'الإعدادات',
    settingsSubtitle: 'خصّص تجربتك في رادار ماتش',
    phoneAccountLabel: 'حساب ورقم واتساب',
    phonePlaceholder: '96 15 80 59',
    pinPlaceholder: 'رمز PIN (6 أرقام)',
    createAccountBtn: 'إنشاء حساب / تسجيل الدخول',
    disconnectPhone: 'تسجيل الخروج',
    accountPhoneNote: 'سجّل الدخول أو أنشئ حسابك برقم واتساب ورمز PIN الخاص بك.',
    notificationsTitle: 'الإشعارات',
    notifLiveTitle: 'النتائج المباشرة',
    notifLiveDesc: 'الأهداف، البطاقات، النتيجة النهائية',
    notifAiTitle: 'تحليلات الذكاء الاصطناعي',
    notifAiDesc: 'التوقعات والفرص',
    notifNewsTitle: 'الأخبار المهمة',
    notifNewsDesc: 'الانتقالات، الإصابات، البيانات الرسمية',
    notifOffersTitle: 'العروض والمستجدات',
    notifOffersDesc: 'ميزات ومحتوى حصري',
    prefsTitle: 'تفضيلات التطبيق',
    themeLabel: 'المظهر',
    themeDark: 'داكن (أزرق ليلي وسماوي)',
    themeLight: 'فاتح',
    langLabel: 'اللغة',
    unitsLabel: 'وحدات الإحصاء',
    adminTitle: 'إدارة رادار ماتش',
  },
};
