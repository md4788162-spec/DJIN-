import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, onIdTokenChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Activity,
  Bell,
  Bot,
  Calendar,
  LayoutGrid,
  List,
  Newspaper,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Trophy,
  X,
} from 'lucide-react';
import {
  auth,
  db,
  handleFirestoreError,
  isAdminEmail,
  isTransientFirestoreOfflineError,
  OperationType,
  signInWithGoogle,
  signOutGoogle,
  testConnection,
} from './firebase';
import { TRANSLATIONS, type AppLanguage } from './i18n/translations';
import { buildVipExportFilename, downloadJsonFile } from './lib/exportVipJson';
import { parseJsonSafe } from './lib/safeFetchJson';
import {
  loadFirestorePublicSignals,
  loadFirestoreVipHistory,
  mergeVipHistoryResponses,
  syncFinishedVipHistoryToFirestore,
} from './lib/vipHistoryFirestore';
import {
  getCachedVerifiedFinishedGames,
  getSavedAnalysisPriorityLeagues,
  getSnapshotsForVerification,
  saveVerifiedFinishedGames,
} from './lib/analysisVerification';
import { validateAndNormalizePhone } from '../shared/phoneValidation';
import { ClientAssistantModal } from './components/ClientAssistantModal';
import { CouponGeneratorView } from './components/CouponGeneratorView';
import { FavoritesSummaryPanel } from './components/FavoritesSummaryPanel';
import { FinishedDetailPanel } from './components/FinishedDetailPanel';
import { FinishedFeedTable } from './components/FinishedFeedTable';
import { LeaguesView } from './components/LeaguesView';
import {
  LeagueStandingsModal,
  type LeagueStandingsTarget,
} from './components/LeagueStandingsModal';
import { MatchDetailPanel } from './components/MatchDetailPanel';
import { MatchFeedTable } from './components/MatchFeedTable';
import { NavigationBar } from './components/NavigationBar';
import { NewsFeedView } from './components/NewsFeedView';
import { OnboardingCarousel } from './components/OnboardingCarousel';
import { PermissionsTermsGate } from './components/PermissionsTermsGate';
import { PhoneAccountGate, type EmailAuthSubmitPayload } from './components/PhoneAccountGate';
import { PlansView } from './components/PlansView';
import { SettingsAdminView } from './components/SettingsAdminView';
import { TechShowcaseSection } from './components/TechShowcaseSection';
import { UpcomingFeedTable } from './components/UpcomingFeedTable';
import { VipDailyPackSection } from './components/VipDailyPackSection';
import { formatFriendlyError, OFFLINE_ERROR_MESSAGE } from './lib/networkError';
import {
  extractMarkets,
  FINISHED_DAY_OPTIONS,
  formatCalendarDateLabel,
  formatKickoffTime,
  getLocalDateKey,
  getMatchClock,
  getMatchScore,
  getMatchStats,
  getOffsetDateKey,
  getTeamLogoUrl,
  parseScoreBase,
  SPORT_OPTIONS,
  type FinishedApiPayload,
  type FinishedGameRaw,
  type LiveApiPayload,
  type LiveMatchRaw,
} from './types/liveFeed';
import type {
  FavoritesConsolidatedSummary,
  FavoritesSummaryApiResponse,
  FavoriteSummaryMatchInput,
  FreeDailyPickItem,
  FreeDailyPicksApiResponse,
  GlobalSignalHistoryItem,
  HomeSubTab,
  MatchAiAnalysis,
  NewsArticle,
  PaymentRecord,
  PrimaryTab,
  UserPreferences,
  VipDailyPackApiResponse,
  VipEliteDailyApiResponse,
  VipHistoryApiResponse,
  VipStatusInfo,
} from './types/radarMatch';

const CLIENT_ID_STORAGE_KEY = 'radar_match_client_id';
const VIP_TOKEN_STORAGE_KEY = 'radar_match_vip_token';
const PHONE_ADMIN_TOKEN_STORAGE_KEY = 'radar_phone_admin_token';
const PHONE_TOKEN_STORAGE_KEY = 'radar_phone_token';
const PREFS_STORAGE_KEY = 'radar_match_prefs';
const ONBOARDING_SEEN_STORAGE_KEY = 'radar_match_onboarding_v1';
const PERMISSIONS_TERMS_STORAGE_KEY = 'radar_match_permissions_terms_v1';
const BLUE_WHITE_THEME_MIGRATION_KEY = 'radar_match_blue_white_v1';
const FAVORITES_STORAGE_KEY = 'radar_match_favorites_v1';
const FAVORITE_LEAGUES_STORAGE_KEY = 'radar_match_favorite_leagues_v1';
const FAVORITE_SNAPSHOTS_STORAGE_KEY = 'radar_match_favorite_snapshots_v1';

function normalizeLeagueKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function loadInitialFavoriteLeagues(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITE_LEAGUES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of parsed) {
      if (typeof item !== 'string') continue;
      const trimmed = item.trim();
      const key = normalizeLeagueKey(trimmed);
      if (!trimmed || !key || seen.has(key)) continue;
      seen.add(key);
      out.push(trimmed.slice(0, 120));
    }
    return out.slice(0, 30);
  } catch {
    return [];
  }
}

function loadInitialFavoriteIds(): number[] {
  try {
    const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(
        parsed
          .map((n) => Number(n))
          .filter((n) => Number.isInteger(n) && n > 0)
      )
    );
  } catch {
    return [];
  }
}

function loadInitialFavoriteSnapshots(): Record<number, FavoriteSummaryMatchInput> {
  try {
    const raw = localStorage.getItem(FAVORITE_SNAPSHOTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, FavoriteSummaryMatchInput>;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<number, FavoriteSummaryMatchInput> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const id = Number(k);
      if (Number.isInteger(id) && id > 0 && v && typeof v === 'object') {
        out[id] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function buildFavoriteInputFromLiveOrUpcoming(
  match: LiveMatchRaw,
  status: 'live' | 'upcoming'
): FavoriteSummaryMatchInput {
  const markets = extractMarkets(match);
  const { s1, s2 } = getMatchScore(match);
  const clock = getMatchClock(match);
  const kickoff = formatKickoffTime(match.S);
  const wp = match.WP;
  const stats = getMatchStats(match)
    .slice(0, 5)
    .map((st) => ({ label: st.N, home: st.S1, away: st.S2 }));

  return {
    matchId: match.I,
    status,
    sport: match.SN?.trim() || 'Football',
    league: match.L?.trim() || 'Compétition',
    homeTeam: match.O1?.trim() || 'Équipe 1',
    awayTeam: match.O2?.trim() || 'Équipe 2',
    scoreText: status === 'live' ? `${s1} - ${s2}` : '0 - 0',
    clockOrTime:
      status === 'live'
        ? `${clock.minuteText}${clock.periodLabel ? ` (${clock.periodLabel})` : ''}`
        : `${kickoff.dateLabel} ${kickoff.timeLabel}`,
    odds: {
      o1: markets.oneXTwo.home?.C ?? null,
      ox: markets.oneXTwo.draw?.C ?? null,
      o2: markets.oneXTwo.away?.C ?? null,
      o1x: markets.doubleChance.homeOrDraw?.C ?? null,
      ox2: markets.doubleChance.drawOrAway?.C ?? null,
      o12: markets.doubleChance.homeOrAway?.C ?? null,
      overLine: markets.total.line ?? null,
      overOdd: markets.total.over?.C ?? null,
      underOdd: markets.total.under?.C ?? null,
      bttsYes: markets.btts.yes?.C ?? null,
      bttsNo: markets.btts.no?.C ?? null,
    },
    winProb:
      wp && (wp.P1 !== undefined || wp.P2 !== undefined)
        ? {
            p1: Math.round(wp.P1 ?? 0),
            px: Math.round(wp.PX ?? 0),
            p2: Math.round(wp.P2 ?? 0),
          }
        : null,
    statsPreview: stats.length > 0 ? stats : undefined,
  };
}

function buildFavoriteInputFromFinished(game: FinishedGameRaw): FavoriteSummaryMatchInput {
  const { s1, s2 } = parseScoreBase(game.scoreBase);
  const kickoff = formatKickoffTime(game.dateStart);
  return {
    matchId: game.id,
    status: 'finished',
    sport: SPORT_OPTIONS.find((s) => s.id === game.sportId)?.label || 'Football',
    league: game.champName || 'Compétition',
    homeTeam: game.opp1 || 'Équipe 1',
    awayTeam: game.opp2 || 'Équipe 2',
    scoreText: s2 ? `${s1} - ${s2}` : s1,
    clockOrTime: `Terminé (${kickoff.dateLabel} ${kickoff.timeLabel})`,
  };
}

function getOrCreateClientId(): string {
  try {
    const existing = localStorage.getItem(CLIENT_ID_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) return existing;
    const created = `rm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(CLIENT_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return `rm_session_${Date.now().toString(36)}`;
  }
}

const DEFAULT_PREFS: UserPreferences = {
  language: 'fr',
  theme: 'light',
  statUnits: 'european',
  notifLive: true,
  notifAi: true,
  notifNews: true,
  notifOffers: false,
};

function loadInitialPrefs(): UserPreferences {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    const migrated = localStorage.getItem(BLUE_WHITE_THEME_MIGRATION_KEY) === 'done';
    if (!migrated) {
      localStorage.setItem(BLUE_WHITE_THEME_MIGRATION_KEY, 'done');
    }
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      language:
        parsed.language === 'en' ||
        parsed.language === 'es' ||
        parsed.language === 'ar'
          ? parsed.language
          : 'fr',
      theme: !migrated ? 'light' : parsed.theme === 'dark' ? 'dark' : 'light',
      statUnits: parsed.statUnits === 'decimal' ? 'decimal' : 'european',
      notifLive: parsed.notifLive ?? true,
      notifAi: parsed.notifAi ?? true,
      notifNews: parsed.notifNews ?? true,
      notifOffers: parsed.notifOffers ?? false,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export default function App() {
  const [clientId] = useState<string>(() => getOrCreateClientId());
  const [vipToken, setVipToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem(VIP_TOKEN_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [prefs, setPrefs] = useState<UserPreferences>(() => loadInitialPrefs());
  const [showOnboarding, setShowOnboarding] = useState<boolean>(() => {
    try {
      return localStorage.getItem(ONBOARDING_SEEN_STORAGE_KEY) !== 'done';
    } catch {
      return true;
    }
  });
  const handleDismissOnboarding = useCallback(() => {
    try {
      localStorage.setItem(ONBOARDING_SEEN_STORAGE_KEY, 'done');
    } catch {
      // ignore storage errors
    }
    setShowOnboarding(false);
  }, []);

  const [permissionsAccepted, setPermissionsAccepted] = useState<boolean>(() => {
    try {
      return localStorage.getItem(PERMISSIONS_TERMS_STORAGE_KEY) === 'accepted';
    } catch {
      return false;
    }
  });

  const handleAcceptPermissionsTerms = useCallback(
    ({ notificationsEnabled }: { notificationsEnabled: boolean }) => {
      try {
        localStorage.setItem(PERMISSIONS_TERMS_STORAGE_KEY, 'accepted');
      } catch {
        // ignore storage errors
      }
      if (notificationsEnabled) {
        setNotifPermission('granted');
      } else if (typeof window !== 'undefined' && 'Notification' in window) {
        try {
          setNotifPermission(Notification.permission);
        } catch {
          // ignore
        }
      }
      setPermissionsAccepted(true);
    },
    []
  );

  const [activeTab, setActiveTab] = useState<PrimaryTab>(() => {
    if (typeof window !== 'undefined') {
      const tab = new URLSearchParams(window.location.search).get('tab');
      if (tab === 'vip' || tab === 'news' || tab === 'coupons' || tab === 'plans' || tab === 'settings') {
        return tab;
      }
    }
    return 'home';
  });
  const [vipInitialViewMode, setVipInitialViewMode] = useState<'daily' | 'history'>(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('view') === 'history' ? 'history' : 'daily';
    }
    return 'daily';
  });
  const [homeSubTab, setHomeSubTab] = useState<HomeSubTab>('live');
  const [viewLayout, setViewLayout] = useState<'table' | 'leagues'>('table');

  const [sports, setSports] = useState<number>(1);
  const [count, setCount] = useState<number>(40);
  const [calendarDateKey, setCalendarDateKey] = useState<string>(() => getOffsetDateKey(0));
  const [calendarOpen, setCalendarOpen] = useState<boolean>(false);
  const [finishedDayOffset, setFinishedDayOffset] = useState<number>(0);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [quickFilter, setQuickFilter] = useState<'all' | 'goals' | 'goalless' | 'withStats'>('all');
  const [favoriteIds, setFavoriteIds] = useState<number[]>(() => loadInitialFavoriteIds());
  const [favoriteLeagues, setFavoriteLeagues] = useState<string[]>(() =>
    loadInitialFavoriteLeagues()
  );
  const [favoriteLeaguesOnly, setFavoriteLeaguesOnly] = useState<boolean>(false);
  const [favoriteSnapshots, setFavoriteSnapshots] = useState<
    Record<number, FavoriteSummaryMatchInput>
  >(() => loadInitialFavoriteSnapshots());
  const [favoritesOnly, setFavoritesOnly] = useState<boolean>(false);
  const [favSummaryOpen, setFavSummaryOpen] = useState<boolean>(false);
  const [favSummaryLoading, setFavSummaryLoading] = useState<boolean>(false);
  const [favSummaryError, setFavSummaryError] = useState<string | null>(null);
  const [favSummaryData, setFavSummaryData] = useState<FavoritesConsolidatedSummary | null>(null);
  const [favSummaryGeneratedAt, setFavSummaryGeneratedAt] = useState<string | null>(null);
  const [selectedLeague, setSelectedLeague] = useState<string | null>(null);
  const [selectedFinishedChampId, setSelectedFinishedChampId] = useState<number | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favoriteIds));
    } catch {
      // ignore storage quota errors
    }
  }, [favoriteIds]);

  useEffect(() => {
    try {
      localStorage.setItem(FAVORITE_LEAGUES_STORAGE_KEY, JSON.stringify(favoriteLeagues));
    } catch {
      // ignore storage quota errors
    }
  }, [favoriteLeagues]);

  const favoriteIdSet = useMemo(() => new Set<number>(favoriteIds), [favoriteIds]);
  const favoriteLeagueKeySet = useMemo(
    () => new Set<string>(favoriteLeagues.map(normalizeLeagueKey)),
    [favoriteLeagues]
  );

  const toggleFavoriteLeague = useCallback((leagueName: string) => {
    const trimmed = leagueName.trim();
    const key = normalizeLeagueKey(trimmed);
    if (!trimmed || !key) return;
    setFavoriteLeagues((prev) => {
      const exists = prev.some((l) => normalizeLeagueKey(l) === key);
      if (exists) {
        const next = prev.filter((l) => normalizeLeagueKey(l) !== key);
        if (next.length === 0) setFavoriteLeaguesOnly(false);
        return next;
      }
      return [trimmed.slice(0, 120), ...prev].slice(0, 30);
    });
  }, []);

  useEffect(() => {
    try {
      const pruned: Record<number, FavoriteSummaryMatchInput> = {};
      for (const id of favoriteIds) {
        if (favoriteSnapshots[id]) {
          pruned[id] = favoriteSnapshots[id];
        }
      }
      localStorage.setItem(FAVORITE_SNAPSHOTS_STORAGE_KEY, JSON.stringify(pruned));
    } catch {
      // ignore storage quota errors
    }
  }, [favoriteIds, favoriteSnapshots]);

  const toggleFavoriteMatch = useCallback((matchId: number) => {
    if (!Number.isInteger(matchId) || matchId <= 0) return;
    setFavoriteIds((prev) =>
      prev.includes(matchId) ? prev.filter((id) => id !== matchId) : [...prev, matchId]
    );
  }, []);

  const [livePayload, setLivePayload] = useState<LiveApiPayload | null>(null);
  const [upcomingPayload, setUpcomingPayload] = useState<LiveApiPayload | null>(null);
  const [finishedPayload, setFinishedPayload] = useState<FinishedApiPayload | null>(null);
  const [newsArticles, setNewsArticles] = useState<NewsArticle[]>([]);
  const [newsFetchedAt, setNewsFetchedAt] = useState<string | null>(null);

  const [feedLoading, setFeedLoading] = useState<boolean>(true);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [newsLoading, setNewsLoading] = useState<boolean>(false);
  const [newsError, setNewsError] = useState<string | null>(null);

  const [selectedMatch, setSelectedMatch] = useState<LiveMatchRaw | null>(null);
  const [selectedMatchMode, setSelectedMatchMode] = useState<'live' | 'upcoming'>('live');
  const [autoAnalyzeSelected, setAutoAnalyzeSelected] = useState<boolean>(false);
  const [selectedFinishedGame, setSelectedFinishedGame] = useState<FinishedGameRaw | null>(null);
  const [finishedRefreshTick, setFinishedRefreshTick] = useState(0);
  const [standingsTarget, setStandingsTarget] = useState<LeagueStandingsTarget | null>(null);
  const [assistantOpen, setAssistantOpen] = useState(false);

  // Firebase Auth & Firestore state
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [firestoreConnected, setFirestoreConnected] = useState<boolean>(false);
  const [user, setUser] = useState<User | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [vipStatus, setVipStatus] = useState<VipStatusInfo>({
    isVip: false,
    plan: null,
    expiresAtMs: null,
    source: null,
    isAdmin: false,
    email: null,
    freeQuotaRemaining: 3,
    freeFootballRemaining: 2,
    freeFootballLimit: 2,
    freeBasketballRemaining: 1,
    freeBasketballLimit: 1,
    freeWindowResetAtMs: Date.now() + 24 * 60 * 60 * 1000,
  });
  const [firestoreVipActive, setFirestoreVipActive] = useState<boolean>(false);
  const [firestoreVipExpiresAtMs, setFirestoreVipExpiresAtMs] = useState<number | null>(null);

  const [autoSignalHistory, setAutoSignalHistory] = useState<GlobalSignalHistoryItem[]>([]);
  const [globalHistory, setGlobalHistory] = useState<GlobalSignalHistoryItem[]>([]);
  const [userHistory, setUserHistory] = useState<GlobalSignalHistoryItem[]>([]);
  const [userPayments, setUserPayments] = useState<PaymentRecord[]>([]);
  const [serverUserPayments, setServerUserPayments] = useState<PaymentRecord[]>([]);
  const [adminPayments, setAdminPayments] = useState<PaymentRecord[]>([]);

  // Screen notification state
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const [bannerAlert, setBannerAlert] = useState<{
    title: string;
    body: string;
    timeLabel?: string;
    headline?: string;
    isVipPackAlert?: boolean;
  } | null>(null);

  const [dailyPackData, setDailyPackData] = useState<VipDailyPackApiResponse | null>(null);
  const [dailyPackLoading, setDailyPackLoading] = useState(false);
  const [dailyPackRefreshing, setDailyPackRefreshing] = useState(false);
  const [dailyPackClearing, setDailyPackClearing] = useState(false);
  const [dailyPackError, setDailyPackError] = useState<string | null>(null);
  const [vipEliteData, setVipEliteData] = useState<VipEliteDailyApiResponse | null>(null);
  const [vipEliteLoading, setVipEliteLoading] = useState(false);
  const [vipEliteRefreshing, setVipEliteRefreshing] = useState(false);
  const [vipEliteError, setVipEliteError] = useState<string | null>(null);
  const [vipHistoryData, setVipHistoryData] = useState<VipHistoryApiResponse | null>(null);
  const [vipHistoryLoading, setVipHistoryLoading] = useState(false);
  const [freeDailyData, setFreeDailyData] = useState<FreeDailyPicksApiResponse | null>(null);
  const [freeDailyLoading, setFreeDailyLoading] = useState(false);

  const t = TRANSLATIONS[prefs.language];
  const lang = prefs.language;

  const [phoneAdminToken, setPhoneAdminToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem(PHONE_ADMIN_TOKEN_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [phoneToken, setPhoneToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem(PHONE_TOKEN_STORAGE_KEY);
    } catch {
      return null;
    }
  });

  const [phoneUser, setPhoneUser] = useState<{
    countryCode: string;
    phone: string;
    isAdmin: boolean;
    createdAt: number;
  } | null>(() => {
    try {
      const raw = localStorage.getItem('radar_phone_user');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as {
        countryCode?: unknown;
        phone?: unknown;
        isAdmin?: unknown;
        createdAt?: unknown;
      };
      if (
        typeof parsed?.countryCode === 'string' &&
        typeof parsed?.phone === 'string'
      ) {
        const check = validateAndNormalizePhone(parsed.countryCode, parsed.phone);
        if (check.ok) {
          return {
            countryCode: check.countryCode,
            phone: check.normalizedPhone,
            isAdmin: Boolean(parsed.isAdmin),
            createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
          };
        }
      }
      // Clear legacy invalid/mismatched cached phone sessions (e.g. wrong country length)
      try {
        localStorage.removeItem('radar_phone_user');
        localStorage.removeItem(PHONE_TOKEN_STORAGE_KEY);
        localStorage.removeItem(PHONE_ADMIN_TOKEN_STORAGE_KEY);
        localStorage.removeItem(VIP_TOKEN_STORAGE_KEY);
      } catch {}
      return null;
    } catch {
      return null;
    }
  });

  const [emailToken, setEmailToken] = useState<string | null>(null);
  const [emailUser, setEmailUser] = useState<{
    email: string;
    firstName: string;
    lastName: string;
    countryCode: string;
    isAdmin: boolean;
    createdAt: number;
  } | null>(() => {
    try {
      const raw = localStorage.getItem('radar_email_user');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as {
        email?: unknown;
        firstName?: unknown;
        lastName?: unknown;
        countryCode?: unknown;
        isAdmin?: unknown;
        createdAt?: unknown;
      };
      if (typeof parsed?.email === 'string' && parsed.email.includes('@')) {
        return {
          email: parsed.email.trim().toLowerCase(),
          firstName: typeof parsed.firstName === 'string' ? parsed.firstName : '',
          lastName: typeof parsed.lastName === 'string' ? parsed.lastName : '',
          countryCode: typeof parsed.countryCode === 'string' ? parsed.countryCode : '+223',
          isAdmin: Boolean(parsed.isAdmin),
          createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
        };
      }
      return null;
    } catch {
      return null;
    }
  });

  const handleEmailAuth = async (payload: EmailAuthSubmitPayload) => {
    const res = await fetch('/api/auth/email-session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await parseJsonSafe<{
      ok?: boolean;
      isAdmin?: boolean;
      isVip?: boolean;
      email?: string;
      firstName?: string;
      lastName?: string;
      countryCode?: string;
      adminToken?: string;
      emailToken?: string;
      vipToken?: string;
      expiresAtMs?: number;
      error?: string;
    }>(res);

    if (!res.ok) {
      throw new Error(json?.error || 'Identifiants invalides.');
    }

    const isAdminAcc = Boolean(json?.isAdmin);
    const account = {
      email: String(json?.email || payload.email).trim().toLowerCase(),
      firstName: String(json?.firstName || payload.firstName || ''),
      lastName: String(json?.lastName || payload.lastName || ''),
      countryCode: String(json?.countryCode || payload.countryCode || '+223'),
      isAdmin: isAdminAcc,
      createdAt: Date.now(),
    };
    setEmailUser(account);
    try {
      localStorage.setItem('radar_email_user', JSON.stringify(account));
    } catch {}

    setEmailToken(json?.emailToken ?? null);

    if (json?.adminToken) {
      setPhoneAdminToken(json.adminToken);
      try {
        localStorage.setItem(PHONE_ADMIN_TOKEN_STORAGE_KEY, json.adminToken);
      } catch {}
    } else {
      setPhoneAdminToken(null);
      try {
        localStorage.removeItem(PHONE_ADMIN_TOKEN_STORAGE_KEY);
      } catch {}
    }

    if (json?.vipToken) {
      setVipToken(json.vipToken);
      try {
        localStorage.setItem(VIP_TOKEN_STORAGE_KEY, json.vipToken);
      } catch {}
    }

    if (isAdminAcc || json?.isVip) {
      setVipStatus((prev) => ({
        ...prev,
        isVip: true,
        isAdmin: isAdminAcc,
        email: account.email,
        plan: 'vip_premium_30d',
        expiresAtMs: json?.expiresAtMs ?? prev.expiresAtMs,
        source: isAdminAcc ? 'admin' : prev.source,
      }));
    } else {
      setVipStatus((prev) => ({
        ...prev,
        isVip: false,
        isAdmin: false,
        email: account.email,
        plan: null,
        expiresAtMs: null,
        source: null,
      }));
    }

    return true;
  };

  const handleGoogleLogin = async () => {
    const signedUser = await signInWithGoogle();
    if (!signedUser) {
      throw new Error('Connexion Google annulée.');
    }
    const lowerEmail = (signedUser.email || '').trim().toLowerCase();
    const isAdminAcc = Boolean(signedUser.emailVerified && isAdminEmail(lowerEmail));
    const displayParts = (signedUser.displayName || '').trim().split(/\s+/);
    const account = {
      email: lowerEmail,
      firstName: displayParts[0] || '',
      lastName: displayParts.slice(1).join(' ') || '',
      countryCode: '+223',
      isAdmin: isAdminAcc,
      createdAt: Date.now(),
    };
    setEmailUser(account);
    try {
      localStorage.setItem('radar_email_user', JSON.stringify(account));
    } catch {}
    try {
      const idToken = await signedUser.getIdToken(true);
      setAuthToken(idToken);
    } catch {}
    if (isAdminAcc) {
      setVipStatus((prev) => ({
        ...prev,
        isVip: true,
        isAdmin: true,
        email: lowerEmail,
        plan: 'vip_premium_30d',
        source: 'admin',
      }));
    }
    return true;
  };

  const handlePhoneLogin = async (
    countryCode: string,
    phone: string,
    pin: string,
    mode: 'auto' | 'register' | 'login' = 'auto',
    accepted18 = true
  ) => {
    const cleanPin = pin.trim();
    const phoneCheck = validateAndNormalizePhone(countryCode, phone);
    if (!phoneCheck.ok) {
      throw new Error(phoneCheck.error);
    }
    if (!/^\d{6}$/.test(cleanPin)) {
      throw new Error('Le code PIN doit comporter exactement 6 chiffres.');
    }
    if (!accepted18) {
      throw new Error('Vous devez confirmer avoir 18 ans ou plus.');
    }

    const res = await fetch('/api/auth/phone-session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        countryCode: phoneCheck.countryCode,
        phone: phoneCheck.normalizedPhone,
        pin: cleanPin,
        mode,
        accepted18,
      }),
    });
    const json = await parseJsonSafe<{
      ok?: boolean;
      isAdmin?: boolean;
      isVip?: boolean;
      adminToken?: string;
      phoneToken?: string;
      vipToken?: string;
      expiresAtMs?: number;
      error?: string;
    }>(res);

    if (!res.ok) {
      throw new Error(json?.error || 'Identifiants invalides.');
    }

    const isAdminAcc = Boolean(json.isAdmin);
    const account = {
      countryCode: phoneCheck.countryCode,
      phone: phoneCheck.normalizedPhone,
      isAdmin: isAdminAcc,
      createdAt: Date.now(),
    };
    setPhoneUser(account);
    try {
      localStorage.setItem('radar_phone_user', JSON.stringify(account));
    } catch {}

    if (json.phoneToken) {
      setPhoneToken(json.phoneToken);
      try {
        localStorage.setItem(PHONE_TOKEN_STORAGE_KEY, json.phoneToken);
      } catch {}
    } else {
      setPhoneToken(null);
      try {
        localStorage.removeItem(PHONE_TOKEN_STORAGE_KEY);
      } catch {}
    }

    if (json.adminToken) {
      setPhoneAdminToken(json.adminToken);
      try {
        localStorage.setItem(PHONE_ADMIN_TOKEN_STORAGE_KEY, json.adminToken);
      } catch {}
    } else {
      setPhoneAdminToken(null);
      try {
        localStorage.removeItem(PHONE_ADMIN_TOKEN_STORAGE_KEY);
      } catch {}
    }

    if (json.vipToken) {
      setVipToken(json.vipToken);
      try {
        localStorage.setItem(VIP_TOKEN_STORAGE_KEY, json.vipToken);
      } catch {}
    } else {
      setVipToken(null);
      try {
        localStorage.removeItem(VIP_TOKEN_STORAGE_KEY);
      } catch {}
    }

    if (isAdminAcc || json.isVip) {
      setVipStatus((prev) => ({
        ...prev,
        isVip: true,
        isAdmin: isAdminAcc,
        plan: 'vip_premium_30d',
        expiresAtMs: json.expiresAtMs ?? prev.expiresAtMs,
        source: isAdminAcc ? 'admin' : prev.source,
      }));
    } else {
      setVipStatus((prev) => ({
        ...prev,
        isVip: false,
        isAdmin: false,
        plan: null,
        expiresAtMs: null,
        source: null,
      }));
    }

    return true;
  };

  const handlePhoneLogout = () => {
    setPhoneUser(null);
    setEmailUser(null);
    setEmailToken(null);
    setPhoneAdminToken(null);
    setPhoneToken(null);
    setVipToken(null);
    setServerUserPayments([]);
    setSelectedMatch(null);
    setSelectedFinishedGame(null);
    setBannerAlert(null);
    setActiveTab('home');
    try {
      localStorage.removeItem('radar_phone_user');
      localStorage.removeItem('radar_email_user');
      localStorage.removeItem(PHONE_ADMIN_TOKEN_STORAGE_KEY);
      localStorage.removeItem(PHONE_TOKEN_STORAGE_KEY);
      localStorage.removeItem(VIP_TOKEN_STORAGE_KEY);
    } catch {}
    if (user) {
      void signOutGoogle().catch(() => {});
    }
    setVipStatus((prev) => ({
      ...prev,
      isVip: false,
      isAdmin: false,
      plan: null,
      expiresAtMs: null,
      source: null,
    }));
  };

  const accountPhone = useMemo(
    () => (phoneUser ? `${phoneUser.countryCode} ${phoneUser.phone}` : null),
    [phoneUser]
  );
  const effectiveAuthToken = authToken || phoneAdminToken;
  const isAdmin = Boolean(
    (phoneUser?.isAdmin && (phoneAdminToken || phoneToken)) ||
      (emailUser?.isAdmin && (phoneAdminToken || emailToken)) ||
      (user && user.emailVerified && isAdminEmail(user.email)) ||
      vipStatus.isAdmin
  );
  const isVip = vipStatus.isVip || firestoreVipActive || isAdmin;
  const effectiveVipExpiresAtMs = vipStatus.expiresAtMs || firestoreVipExpiresAtMs;

  const getFreshAuthToken = useCallback(async (forceRefresh = false): Promise<string | null> => {
    if (user) {
      try {
        const fresh = await user.getIdToken(forceRefresh);
        setAuthToken(fresh);
        return fresh;
      } catch {
        // Fallback to cached effective token
      }
    }
    return effectiveAuthToken;
  }, [user, effectiveAuthToken]);

  // Apply dark/light class and RTL dir to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (prefs.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.lang = prefs.language;
    root.dir = prefs.language === 'ar' ? 'rtl' : 'ltr';
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage error
    }
  }, [prefs]);

  // Startup Firestore connection check once auth state settles (+ auto-reconnect when online)
  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;
    let isConnected = false;
    let retryTimer: number | null = null;
    let retryAttempt = 0;

    const check = async () => {
      const connected = await testConnection();
      if (cancelled) return;
      isConnected = connected;
      setFirestoreConnected(connected);
      if (!connected && retryAttempt < 2) {
        const delayMs = retryAttempt === 0 ? 12000 : 35000;
        retryAttempt += 1;
        if (retryTimer !== null) window.clearTimeout(retryTimer);
        retryTimer = window.setTimeout(() => {
          void check();
        }, delayMs);
      }
    };

    const timer = window.setTimeout(() => {
      void check();
    }, 100);
    const handleOnline = () => {
      if (!isConnected) {
        retryAttempt = 0;
        void check();
      }
    };
    const handleVisibility = () => {
      if (!isConnected && document.visibilityState === 'visible') {
        void check();
      }
    };
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [authReady]);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        try {
          const token = await currentUser.getIdToken();
          setAuthToken(token);
        } catch {
          // Ignore transient token fetch failure
        }
        setAuthReady(true);
      } else {
        setAuthToken(null);
        setFirestoreVipActive(false);
        setFirestoreVipExpiresAtMs(null);
        setAuthReady(true);
      }
    });
    const unsubToken = onIdTokenChanged(auth, async (currentUser) => {
      if (currentUser) {
        try {
          const fresh = await currentUser.getIdToken();
          setAuthToken(fresh);
        } catch {
          // Ignore transient token refresh failure
        }
      } else {
        setAuthToken(null);
      }
    });
    return () => {
      unsub();
      unsubToken();
    };
  }, []);

  // User profile & VIP entitlement sync once Firestore connection is confirmed
  useEffect(() => {
    if (!authReady || !firestoreConnected || !user) return;
    let cancelled = false;

    void (async () => {
      try {
        const userRef = doc(db, 'users', user.uid);
        const snap = await getDoc(userRef);
        if (cancelled) return;
        if (!snap.exists()) {
          if (user.emailVerified) {
            await setDoc(userRef, {
              uid: user.uid,
              email: (user.email || '').slice(0, 160),
              displayName: (user.displayName || '').slice(0, 100),
              photoUrl: (user.photoURL || '').slice(0, 500),
              role: 'user',
              language: prefs.language,
              theme: prefs.theme,
              statUnits: prefs.statUnits,
              notifLive: prefs.notifLive,
              notifAi: prefs.notifAi,
              notifNews: prefs.notifNews,
              notifOffers: prefs.notifOffers,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } else {
          const data = snap.data();
          setPrefs((prev) => ({
            language: (data.language as AppLanguage) || prev.language,
            theme: data.theme === 'light' ? 'light' : 'dark',
            statUnits: data.statUnits === 'decimal' ? 'decimal' : 'european',
            notifLive: typeof data.notifLive === 'boolean' ? data.notifLive : prev.notifLive,
            notifAi: typeof data.notifAi === 'boolean' ? data.notifAi : prev.notifAi,
            notifNews: typeof data.notifNews === 'boolean' ? data.notifNews : prev.notifNews,
            notifOffers: typeof data.notifOffers === 'boolean' ? data.notifOffers : prev.notifOffers,
          }));
        }

        const entSnap = await getDoc(doc(db, 'vipEntitlements', user.uid));
        if (cancelled) return;
        if (entSnap.exists()) {
          const ent = entSnap.data();
          if (ent.active && typeof ent.expiresAtMs === 'number' && ent.expiresAtMs > Date.now()) {
            setFirestoreVipActive(true);
            setFirestoreVipExpiresAtMs(ent.expiresAtMs);
          } else {
            setFirestoreVipActive(false);
          }
        } else {
          setFirestoreVipActive(false);
        }
      } catch (err) {
        if (!isTransientFirestoreOfflineError(err)) {
          console.warn('Profile sync warning:', err);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, firestoreConnected, user]);

  // Load server VIP status & user's submitted payments
  const refreshVipStatus = useCallback(async () => {
    try {
      const headers: Record<string, string> = { 'x-client-id': clientId };
      if (effectiveAuthToken) headers['x-auth-token'] = effectiveAuthToken;
      if (phoneAdminToken) headers['x-admin-token'] = phoneAdminToken;
      if (vipToken) headers['x-vip-token'] = vipToken;
      if (phoneToken) headers['x-phone-token'] = phoneToken;
      if (accountPhone) headers['x-phone-account'] = accountPhone;
      const res = await fetch('/api/vip/status', { headers });
      if (res.ok) {
        const json = await parseJsonSafe<VipStatusInfo>(res);
        setVipStatus(json);
        if (!json.isVip && vipToken && !json.isAdmin) {
          setVipToken(null);
          try {
            localStorage.removeItem(VIP_TOKEN_STORAGE_KEY);
          } catch {}
        }
      }
    } catch {
      // Silent retry later
    }
  }, [effectiveAuthToken, phoneAdminToken, vipToken, phoneToken, accountPhone, clientId]);

  const fetchMyServerPayments = useCallback(async () => {
    try {
      const headers: Record<string, string> = { 'x-client-id': clientId };
      if (effectiveAuthToken) headers['x-auth-token'] = effectiveAuthToken;
      if (phoneAdminToken) headers['x-admin-token'] = phoneAdminToken;
      if (vipToken) headers['x-vip-token'] = vipToken;
      if (phoneToken) headers['x-phone-token'] = phoneToken;
      if (accountPhone) headers['x-phone-account'] = accountPhone;
      const res = await fetch('/api/payments/mine', { headers });
      if (res.ok) {
        const json = await parseJsonSafe<{ payments?: PaymentRecord[] }>(res);
        if (Array.isArray(json.payments)) {
          setServerUserPayments(json.payments);
        }
      }
    } catch {
      // Silent retry later
    }
  }, [effectiveAuthToken, phoneAdminToken, vipToken, phoneToken, accountPhone, clientId]);

  const fetchVipDailyPack = useCallback(
    async (silent = false) => {
      if (!silent) {
        setDailyPackLoading(true);
        setDailyPackError(null);
      }
      try {
        const headers: Record<string, string> = { 'x-client-id': clientId };
        if (effectiveAuthToken) headers['x-auth-token'] = effectiveAuthToken;
        if (phoneAdminToken) headers['x-admin-token'] = phoneAdminToken;
        if (vipToken) headers['x-vip-token'] = vipToken;
        if (phoneToken) headers['x-phone-token'] = phoneToken;
        if (accountPhone) headers['x-phone-account'] = accountPhone;

        const res = await fetch('/api/vip/daily-pack', { headers });
        const json = await parseJsonSafe<VipDailyPackApiResponse & { error?: string }>(res);
        if (!res.ok) {
          if (!silent && json?.error) setDailyPackError(json.error);
          return;
        }
        setDailyPackData(json);
      } catch (err) {
        if (!silent) {
          setDailyPackError(formatFriendlyError(err, 'Erreur chargement VIP Élite'));
        }
      } finally {
        if (!silent) setDailyPackLoading(false);
      }
    },
    [clientId, effectiveAuthToken, phoneAdminToken, vipToken, phoneToken, accountPhone]
  );

  const handleAdminRefreshVipPack = useCallback(async () => {
    setDailyPackRefreshing(true);
    setDailyPackError(null);
    try {
      const freshToken = await getFreshAuthToken().catch(() => effectiveAuthToken);
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-client-id': clientId,
      };
      if (freshToken) headers['x-auth-token'] = freshToken;
      if (phoneAdminToken) headers['x-admin-token'] = phoneAdminToken;
      if (phoneToken) headers['x-phone-token'] = phoneToken;

      const res = await fetch('/api/admin/vip-pack/refresh', {
        method: 'POST',
        headers,
      });
      const json = await parseJsonSafe<VipDailyPackApiResponse & { error?: string }>(res);
      if (!res.ok) {
        setDailyPackError(json?.error || `HTTP ${res.status}`);
        return;
      }
      setDailyPackData(json);
    } catch (err) {
      setDailyPackError(formatFriendlyError(err, 'Erreur actualisation VIP Élite'));
    } finally {
      setDailyPackRefreshing(false);
    }
  }, [clientId, getFreshAuthToken, effectiveAuthToken, phoneAdminToken, phoneToken]);

  const handleAdminClearVipElite = useCallback(
    async (scope: 'all' | 'pack' | 'history') => {
      setDailyPackClearing(true);
      setDailyPackError(null);
      try {
        const freshToken = await getFreshAuthToken().catch(() => effectiveAuthToken);
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'x-client-id': clientId,
        };
        if (freshToken) headers['x-auth-token'] = freshToken;
        if (phoneAdminToken) headers['x-admin-token'] = phoneAdminToken;
        if (phoneToken) headers['x-phone-token'] = phoneToken;

        const res = await fetch('/api/admin/vip-pack/clear', {
          method: 'POST',
          headers,
          body: JSON.stringify({ scope }),
        });
        const json = await parseJsonSafe<{
          ok?: boolean;
          error?: string;
          packPayload?: VipDailyPackApiResponse;
          historyPayload?: VipHistoryApiResponse;
        }>(res);
        if (!res.ok) {
          setDailyPackError(json?.error || `HTTP ${res.status}`);
          return;
        }
        if (scope === 'all' || scope === 'pack') {
          if (json?.packPayload) {
            setDailyPackData(json.packPayload);
          } else {
            setDailyPackData((prev) => (prev ? { ...prev, pack: null } : prev));
          }
        }
        if (scope === 'all' || scope === 'history') {
          if (json?.historyPayload) {
            setVipHistoryData(json.historyPayload);
          } else {
            setVipHistoryData({
              fetchedAt: new Date().toISOString(),
              isVip: true,
              stats: { total: 0, settled: 0, won: 0, lost: 0, cancelled: 0, pending: 0, winRate: 0 },
              dates: [],
              items: [],
            });
          }
        }
      } catch (err) {
        setDailyPackError(formatFriendlyError(err, 'Erreur suppression VIP Élite'));
      } finally {
        setDailyPackClearing(false);
      }
    },
    [clientId, getFreshAuthToken, effectiveAuthToken, phoneAdminToken, phoneToken]
  );

  const fetchVipEliteDaily = useCallback(
    async (silent = false) => {
      if (!silent) setVipEliteLoading(true);
      if (!silent) setVipEliteError(null);
      try {
        const freshToken = await getFreshAuthToken().catch(() => effectiveAuthToken);
        const headers: Record<string, string> = { 'x-client-id': clientId };
        if (freshToken) headers['x-auth-token'] = freshToken;
        if (phoneAdminToken) headers['x-admin-token'] = phoneAdminToken;
        if (vipToken) headers['x-vip-token'] = vipToken;
        if (phoneToken) headers['x-phone-token'] = phoneToken;
        if (accountPhone) headers['x-phone-account'] = accountPhone;

        const res = await fetch('/api/vip-elite/daily', { headers });
        const json = await parseJsonSafe<VipEliteDailyApiResponse & { error?: string }>(res);
        if (!res.ok) {
          if (!silent) setVipEliteError(json?.error || `HTTP ${res.status}`);
          return;
        }
        if (json) {
          setVipEliteData(json);
          setVipEliteError(json.error || null);
        }
      } catch (err) {
        if (!silent) {
          setVipEliteError(formatFriendlyError(err, 'Erreur chargement VIP Élite'));
        }
      } finally {
        if (!silent) setVipEliteLoading(false);
      }
    },
    [clientId, getFreshAuthToken, effectiveAuthToken, phoneAdminToken, vipToken, phoneToken, accountPhone]
  );

  const fetchFreeDailyPicks = useCallback(async (forceFresh = false) => {
    setFreeDailyLoading(true);
    try {
      const qs = forceFresh ? '?fresh=1' : '';
      const res = await fetch(`/api/free/daily-picks${qs}`);
      const json = await parseJsonSafe<FreeDailyPicksApiResponse>(res);
      if (res.ok && json) {
        setFreeDailyData(json);
      }
    } catch {
      // Keep previous free picks if available
    } finally {
      setFreeDailyLoading(false);
    }
  }, []);

  const handleOpenFreePick = useCallback((pick: FreeDailyPickItem) => {
    const raw = (pick.rawMatch && typeof pick.rawMatch === 'object'
      ? { ...pick.rawMatch }
      : {
          I: pick.matchId,
          SI: pick.sportId,
          SN: pick.sportLabel,
          L: pick.league,
          O1: pick.homeTeam,
          O2: pick.awayTeam,
          O1IMG: pick.homeImages,
          O2IMG: pick.awayImages,
          S: pick.kickoffUnix ?? undefined,
        }) as LiveMatchRaw;
    if (typeof raw.I !== 'number') raw.I = pick.matchId;
    if (typeof raw.SI !== 'number') raw.SI = pick.sportId;
    if (!raw.SN) raw.SN = pick.sportLabel;
    if (!raw.L) raw.L = pick.league;
    if (!raw.O1) raw.O1 = pick.homeTeam;
    if (!raw.O2) raw.O2 = pick.awayTeam;
    setSelectedMatchMode(pick.isLive ? 'live' : 'upcoming');
    setSelectedMatch(raw);
  }, []);

  const handleAdminRefreshVipElite = useCallback(async () => {
    setVipEliteRefreshing(true);
    setVipEliteError(null);
    try {
      const freshToken = await getFreshAuthToken().catch(() => effectiveAuthToken);
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-client-id': clientId,
      };
      if (freshToken) headers['x-auth-token'] = freshToken;
      if (phoneAdminToken) headers['x-admin-token'] = phoneAdminToken;
      if (phoneToken) headers['x-phone-token'] = phoneToken;

      const res = await fetch('/api/admin/vip-elite/refresh', {
        method: 'POST',
        headers,
      });
      const json = await parseJsonSafe<VipEliteDailyApiResponse & { error?: string }>(res);
      if (!res.ok) {
        setVipEliteError(json?.error || `HTTP ${res.status}`);
        return;
      }
      if (json) {
        setVipEliteData(json);
        setVipEliteError(null);
      }
    } catch (err) {
      setVipEliteError(formatFriendlyError(err, 'Erreur actualisation VIP Élite'));
    } finally {
      setVipEliteRefreshing(false);
    }
  }, [clientId, getFreshAuthToken, effectiveAuthToken, phoneAdminToken, phoneToken]);

  const firestoreVipHistoryDocIdsRef = useRef<Set<string>>(new Set());

  const fetchVipHistory = useCallback(
    async (forceFresh = false, silent = false) => {
      if (!silent) setVipHistoryLoading(true);
      try {
        const headers: Record<string, string> = { 'x-client-id': clientId };
        if (effectiveAuthToken) headers['x-auth-token'] = effectiveAuthToken;
        if (phoneAdminToken) headers['x-admin-token'] = phoneAdminToken;
        if (vipToken) headers['x-vip-token'] = vipToken;
        if (phoneToken) headers['x-phone-token'] = phoneToken;
        if (accountPhone) headers['x-phone-account'] = accountPhone;

        const [apiRes, firestoreRes] = await Promise.all([
          fetch(`/api/vip/history${forceFresh ? '?fresh=1' : ''}`, { headers }).catch(() => null),
          loadFirestoreVipHistory().catch(() => null),
        ]);

        let serverItems: VipHistoryApiResponse['items'] = [];
        let isVipFlag = isVip;
        if (apiRes && apiRes.ok) {
          const json = await parseJsonSafe<VipHistoryApiResponse>(apiRes);
          if (json && Array.isArray(json.items)) {
            serverItems = json.items;
            isVipFlag = Boolean(json.isVip);
          }
        }

        const fsItems = firestoreRes?.entries ?? [];
        if (firestoreRes) {
          for (const id of firestoreRes.docIds) {
            firestoreVipHistoryDocIdsRef.current.add(id);
          }
        }

        if (serverItems.length > 0 || fsItems.length > 0 || (apiRes && apiRes.ok)) {
          setVipHistoryData(mergeVipHistoryResponses(serverItems, fsItems, isVipFlag));
        }

        if (
          firestoreRes &&
          serverItems.length > 0 &&
          user?.uid &&
          user.emailVerified &&
          isAdminEmail(user.email)
        ) {
          void user
            .getIdToken()
            .then((idToken) =>
              syncFinishedVipHistoryToFirestore({
                entries: serverItems,
                existingDocIds: firestoreVipHistoryDocIdsRef.current,
                adminUid: user.uid,
                idToken,
              })
            )
            .catch(() => 0);
        }
      } catch {
        // Silent retry on next refresh
      } finally {
        if (!silent) setVipHistoryLoading(false);
      }
    },
    [clientId, effectiveAuthToken, phoneAdminToken, vipToken, phoneToken, accountPhone, isVip, user]
  );

  const buildVipExportPayload = useCallback(async (): Promise<Record<string, unknown>> => {
    const headers: Record<string, string> = { 'x-client-id': clientId };
    const freshToken = await getFreshAuthToken().catch(() => effectiveAuthToken);
    if (freshToken) headers['x-auth-token'] = freshToken;
    if (phoneAdminToken) headers['x-admin-token'] = phoneAdminToken;
    if (vipToken) headers['x-vip-token'] = vipToken;
    if (phoneToken) headers['x-phone-token'] = phoneToken;
    if (accountPhone) headers['x-phone-account'] = accountPhone;

    try {
      const res = await fetch('/api/vip/export-json', { headers });
      const json = await parseJsonSafe<Record<string, unknown>>(res);
      if (res.ok && json) {
        return json;
      }
    } catch {
      // Fallback below
    }

    const couponsRes = await fetch('/api/coupons', { headers }).catch(() => null);
    const couponsJson = couponsRes
      ? await parseJsonSafe<{ coupons?: unknown[] }>(couponsRes)
      : null;
    const allCoupons = Array.isArray(couponsJson?.coupons) ? couponsJson.coupons : [];
    const vipCoupons = allCoupons.filter(
      (c) => Boolean(c && typeof c === 'object' && (c as { tier?: string }).tier === 'vip')
    );

    return {
      exportedAt: new Date().toISOString(),
      app: 'Radar Match',
      isVip,
      vipPredictionsHistory: vipHistoryData
        ? {
            stats: vipHistoryData.stats,
            dates: vipHistoryData.dates,
            items: vipHistoryData.items,
          }
        : { stats: null, dates: [], items: [] },
      vipCoupons: {
        total: vipCoupons.length,
        items: vipCoupons,
      },
      allCoupons: {
        total: allCoupons.length,
        items: allCoupons,
      },
    };
  }, [
    clientId,
    getFreshAuthToken,
    effectiveAuthToken,
    phoneAdminToken,
    vipToken,
    phoneToken,
    accountPhone,
    isVip,
    vipHistoryData,
  ]);

  const handleExportVipJson = useCallback(async () => {
    const payload = await buildVipExportPayload();
    downloadJsonFile(buildVipExportFilename('radar-match-vip'), payload);
  }, [buildVipExportPayload]);

  useEffect(() => {
    if (authReady) {
      void refreshVipStatus();
      void fetchMyServerPayments();
      void fetchVipDailyPack(false);
      void fetchVipHistory(false, true);
    }
  }, [
    authReady,
    refreshVipStatus,
    fetchMyServerPayments,
    fetchVipDailyPack,
    fetchVipHistory,
  ]);

  useEffect(() => {
    const hasAccount = Boolean(phoneUser || emailUser || user);
    if ((activeTab === 'plans' || activeTab === 'vip') && hasAccount) {
      void refreshVipStatus();
      void fetchMyServerPayments();
    }
    if (activeTab === 'plans' && hasAccount) {
      void fetchVipDailyPack(false);
    } else if (activeTab === 'vip') {
      void fetchVipEliteDaily(Boolean(vipEliteData));
      void fetchFreeDailyPicks(false);
      void fetchVipHistory(false, true);
      const timer = window.setInterval(() => {
        void fetchVipHistory(false, true);
      }, 60 * 1000);
      return () => window.clearInterval(timer);
    }
    return undefined;
  }, [activeTab, phoneUser, emailUser, user, refreshVipStatus, fetchMyServerPayments, fetchVipDailyPack, fetchVipHistory, fetchVipEliteDaily, fetchFreeDailyPicks]);

  useEffect(() => {
    if (user?.uid && user.emailVerified && isAdminEmail(user.email)) {
      void fetchVipHistory(false, true);
    }
  }, [user, fetchVipHistory]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string } | undefined;
      if (data?.type !== 'PUSH_NAVIGATE' || typeof data.url !== 'string') return;
      try {
        const parsed = new URL(data.url, window.location.origin);
        const tab = parsed.searchParams.get('tab');
        const view = parsed.searchParams.get('view');
        if (tab === 'vip') {
          setActiveTab('vip');
          if (view === 'history') {
            setVipInitialViewMode('history');
            void fetchVipHistory(true, false);
          } else {
            setVipInitialViewMode('daily');
          }
        }
      } catch {
        // ignore malformed URL
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', handleSwMessage);
  }, [fetchVipHistory]);

  useEffect(() => {
    if (!phoneUser) return;
    const id = window.setInterval(() => {
      void fetchVipDailyPack(true);
    }, 3 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [phoneUser, fetchVipDailyPack]);

  // Load public signal history & user-specific Firestore collections
  const loadFirestoreCollections = useCallback(async () => {
    try {
      const publicDocs = await loadFirestorePublicSignals();
      const mappedGlobal: GlobalSignalHistoryItem[] = publicDocs
        .map(({ id, data: x }) => {
          const rawCreated = typeof x.createdAt === 'string' ? Date.parse(x.createdAt) : 0;
          return {
            sortMs: Number.isFinite(rawCreated) ? rawCreated : 0,
            item: {
              id,
              matchId: Number(x.matchId || 0),
              sportId: Number(x.sportId || 1),
              league: String(x.league || ''),
              homeTeam: String(x.homeTeam || ''),
              awayTeam: String(x.awayTeam || ''),
              homeLogo: x.homeLogo ? String(x.homeLogo) : undefined,
              awayLogo: x.awayLogo ? String(x.awayLogo) : undefined,
              marketType: String(x.marketType || '1X2'),
              prediction: String(x.prediction || ''),
              exactScorePrediction: x.exactScorePrediction
                ? String(x.exactScorePrediction)
                : undefined,
              halfTimePrediction: x.halfTimePrediction ? String(x.halfTimePrediction) : undefined,
              odds: Number(x.odds || 1),
              confidence: Number(x.confidence || 0),
              tier: (x.tier === 'free' ? 'free' : 'vip') as 'free' | 'vip',
              status: (
                x.status === 'won' || x.status === 'lost' || x.status === 'cancelled'
                  ? x.status
                  : 'active'
              ) as GlobalSignalHistoryItem['status'],
              finalScore: x.finalScore ? String(x.finalScore) : undefined,
              createdAtText:
                Number.isFinite(rawCreated) && rawCreated > 0
                  ? new Date(rawCreated).toLocaleDateString('fr-FR')
                  : 'Récent',
            },
          };
        })
        .sort((a, b) => b.sortMs - a.sortMs)
        .map((entry) => entry.item);
      setGlobalHistory(mappedGlobal);
    } catch {
      // Public history empty or index pending
    }

    if (!authReady || !user) {
      setUserHistory([]);
      setUserPayments([]);
      setAdminPayments([]);
      return;
    }

    try {
      const histQuery = query(
        collection(db, 'users', user.uid, 'history'),
        where('uid', '==', user.uid),
        limit(50)
      );
      const histSnap = await getDocs(histQuery);
      setUserHistory(
        histSnap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            matchId: Number(x.matchId || 0),
            sportId: Number(x.sportId || 1),
            league: String(x.league || ''),
            homeTeam: String(x.homeTeam || ''),
            awayTeam: String(x.awayTeam || ''),
            marketType: String(x.marketLabel || 'Analyse IA'),
            prediction: String(x.prediction || ''),
            odds: Number(x.odds || 1),
            confidence: Number(x.confidence || 0),
            tier: x.tier === 'free' ? 'free' : 'vip',
            status:
              x.status === 'won' || x.status === 'lost' || x.status === 'cancelled'
                ? x.status
                : 'active',
            createdAtText: x.createdAt?.toDate ? x.createdAt.toDate().toLocaleDateString('fr-FR') : 'Récent',
          };
        })
      );
    } catch (err) {
      if (!isTransientFirestoreOfflineError(err)) {
        handleFirestoreError(err, OperationType.LIST, `users/${user.uid}/history`);
      }
    }

    const isFirebaseAdmin = Boolean(user && user.emailVerified && isAdminEmail(user.email));
    try {
      const payQuery = isFirebaseAdmin
        ? query(collection(db, 'payments'), limit(50))
        : query(collection(db, 'payments'), where('uid', '==', user.uid), limit(50));
      const paySnap = await getDocs(payQuery);
      const list: PaymentRecord[] = paySnap.docs.map((d) => {
        const x = d.data();
        return {
          id: d.id,
          refKey: String(x.refKey || ''),
          uid: String(x.uid || ''),
          email: x.email ? String(x.email) : undefined,
          provider: x.provider === 'moov' ? 'moov' : 'wave',
          recipientPhone: String(x.recipientPhone || '+223 96158059'),
          amountFcfa: Number(x.amountFcfa || 15000),
          reference: String(x.reference || ''),
          aiVerdict:
            x.aiVerdict === 'verified' || x.aiVerdict === 'rejected'
              ? x.aiVerdict
              : 'pending_review',
          aiConfidence: Number(x.aiConfidence || 50),
          aiSummary: String(x.aiSummary || ''),
          status:
            x.status === 'validé' || x.status === 'refusé' ? x.status : 'en attente',
          reviewedBy: x.reviewedBy ? String(x.reviewedBy) : undefined,
          createdAt: x.createdAt?.toDate ? x.createdAt.toDate().toISOString() : '',
        };
      });
      if (isFirebaseAdmin) {
        setAdminPayments(list);
        setUserPayments(list.filter((p) => p.uid === user.uid));
      } else {
        setUserPayments(list);
      }
    } catch (err) {
      if (!isTransientFirestoreOfflineError(err)) {
        handleFirestoreError(err, OperationType.LIST, 'payments');
      }
    }
  }, [authReady, user]);

  useEffect(() => {
    if (!authReady || !firestoreConnected) return;
    void loadFirestoreCollections();
  }, [authReady, firestoreConnected, loadFirestoreCollections]);

  const feedCacheRef = useRef<Map<string, LiveApiPayload | FinishedApiPayload>>(new Map());
  const feedAbortRef = useRef<AbortController | null>(null);
  const feedReqSeqRef = useRef(0);

  const todayKey = getOffsetDateKey(0);
  const tomorrowKey = getOffsetDateKey(1);

  const calendarDayDiff = useMemo(() => {
    const [cy, cm, cd] = calendarDateKey.split('-').map((n) => Number.parseInt(n, 10));
    const [ty, tm, td] = todayKey.split('-').map((n) => Number.parseInt(n, 10));
    if (!cy || !cm || !cd || !ty || !tm || !td) return 0;
    const cMs = Date.UTC(cy, cm - 1, cd);
    const tMs = Date.UTC(ty, tm - 1, td);
    return Math.round((cMs - tMs) / 86400000);
  }, [calendarDateKey, todayKey]);

  const fetchNewsFeed = useCallback(
    async (forceFresh = false) => {
      setNewsLoading(true);
      setNewsError(null);
      try {
        const res = await fetch(`/api/news?lng=${lang}${forceFresh ? '&fresh=1' : ''}`, {
          signal: AbortSignal.timeout(12000),
        });
        const json = await parseJsonSafe<{
          error?: string;
          fetchedAt?: string;
          articles?: NewsArticle[];
        }>(res);
        if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
        setNewsArticles(Array.isArray(json.articles) ? json.articles : []);
        if (json.fetchedAt) setNewsFetchedAt(json.fetchedAt);
      } catch (err) {
        setNewsError(formatFriendlyError(err, 'Erreur actualités'));
      } finally {
        setNewsLoading(false);
      }
    },
    [lang]
  );

  // Fetch real-time Live / Aujourd'hui / Demain / Calendrier / Terminés feeds
  const fetchHomeFeed = useCallback(
    async (target: HomeSubTab, forceFresh = false) => {
      const effectiveTf =
        target === 'calendar' && calendarDayDiff > 1 ? 2200000 : 2880;
      const effectiveFinishedOffset =
        target === 'calendar' && calendarDayDiff < 0
          ? Math.min(7, Math.abs(calendarDayDiff))
          : finishedDayOffset;
      const isFinishedQuery =
        target === 'finished' || (target === 'calendar' && calendarDayDiff < 0);

      const cacheKey = isFinishedQuery
        ? `finished:${sports}:${lang}:${effectiveFinishedOffset}:${selectedFinishedChampId ?? ''}`
        : `${target}:${sports}:${count}:${lang}:${effectiveTf}:${target === 'calendar' ? calendarDateKey : ''}`;

      const cached = feedCacheRef.current.get(cacheKey);
      if (cached) {
        if (isFinishedQuery) setFinishedPayload(cached as FinishedApiPayload);
        else if (target === 'live') setLivePayload(cached as LiveApiPayload);
        else setUpcomingPayload(cached as LiveApiPayload);
      }

      feedAbortRef.current?.abort();
      const controller = new AbortController();
      feedAbortRef.current = controller;
      const reqSeq = ++feedReqSeqRef.current;

      if (!cached) {
        setFeedLoading(true);
      }
      setFeedError(null);

      const buildSignal = () => {
        const timeoutSignal = AbortSignal.timeout(16000);
        return typeof AbortSignal.any === 'function'
          ? AbortSignal.any([controller.signal, timeoutSignal])
          : controller.signal;
      };

      const fetchLivePart = async () => {
        const qs = new URLSearchParams({
          sports: String(sports),
          count: String(Math.max(40, count)),
          lng: lang,
        });
        if (forceFresh) qs.set('fresh', '1');
        const res = await fetch(`/api/live?${qs.toString()}`, { signal: buildSignal() });
        const json = await parseJsonSafe<LiveApiPayload & { error?: string }>(res);
        if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
        return json;
      };

      const fetchUpcomingPart = async (tfVal: number, reqCount: number) => {
        const qs = new URLSearchParams({
          sports: String(sports),
          count: String(reqCount),
          lng: lang,
          tf: String(tfVal),
        });
        if (forceFresh) qs.set('fresh', '1');
        const res = await fetch(`/api/upcoming?${qs.toString()}`, { signal: buildSignal() });
        const json = await parseJsonSafe<LiveApiPayload & { error?: string }>(res);
        if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
        return json;
      };

      const fetchFinishedPart = async () => {
        const qs = new URLSearchParams({
          sports: String(sports),
          lng: lang,
          dayOffset: String(effectiveFinishedOffset),
        });
        if (selectedFinishedChampId) {
          qs.set('champId', String(selectedFinishedChampId));
        } else {
          const priority = getSavedAnalysisPriorityLeagues(12);
          if (priority.length > 0) {
            qs.set('priorityLeagues', priority.join('||'));
          }
        }
        if (forceFresh) qs.set('fresh', '1');
        const res = await fetch(`/api/finished?${qs.toString()}`, { signal: buildSignal() });
        const json = await parseJsonSafe<FinishedApiPayload & { error?: string }>(res);
        if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
        return json;
      };

      const runFetch = async () => {
        if (isFinishedQuery) {
          const fin = await fetchFinishedPart();
          return { kind: 'finished' as const, fin };
        }
        if (target === 'live') {
          const live = await fetchLivePart();
          return { kind: 'live' as const, live };
        }
        if (target === 'today' || (target === 'calendar' && calendarDayDiff === 0)) {
          const [live, upcoming] = await Promise.all([
            fetchLivePart().catch(() => null),
            fetchUpcomingPart(2880, 1200),
          ]);
          return { kind: 'today' as const, live, upcoming };
        }
        const upcoming = await fetchUpcomingPart(
          effectiveTf,
          target === 'calendar' ? 1200 : 1200
        );
        return { kind: 'upcoming' as const, upcoming };
      };

      try {
        let outcome;
        try {
          outcome = await runFetch();
        } catch {
          if (controller.signal.aborted) return;
          await new Promise((r) => setTimeout(r, 200));
          if (controller.signal.aborted) return;
          outcome = await runFetch();
        }
        if (controller.signal.aborted || reqSeq !== feedReqSeqRef.current) return;

        if (outcome.kind === 'finished') {
          feedCacheRef.current.set(cacheKey, outcome.fin);
          setFinishedPayload(outcome.fin);
          setFinishedRefreshTick((t) => t + 1);
          const refreshedGames = Array.isArray(outcome.fin.data?.items) ? outcome.fin.data.items : [];
          if (refreshedGames.length > 0) {
            setSelectedFinishedGame((prev) => {
              if (!prev) return null;
              return refreshedGames.find((g) => g.id === prev.id) ?? prev;
            });
          }
        } else if (outcome.kind === 'live') {
          feedCacheRef.current.set(cacheKey, outcome.live);
          setLivePayload(outcome.live);
        } else if (outcome.kind === 'today') {
          if (outcome.live) setLivePayload(outcome.live);
          feedCacheRef.current.set(cacheKey, outcome.upcoming);
          setUpcomingPayload(outcome.upcoming);
        } else {
          feedCacheRef.current.set(cacheKey, outcome.upcoming);
          setUpcomingPayload(outcome.upcoming);
        }
      } catch (err) {
        if (controller.signal.aborted || reqSeq !== feedReqSeqRef.current) return;
        if (!cached) {
          setFeedError(formatFriendlyError(err, OFFLINE_ERROR_MESSAGE));
        }
      } finally {
        if (reqSeq === feedReqSeqRef.current) {
          setFeedLoading(false);
        }
      }
    },
    [sports, count, lang, calendarDayDiff, calendarDateKey, finishedDayOffset, selectedFinishedChampId]
  );

  const [crossSportVerifiedGames, setCrossSportVerifiedGames] = useState<FinishedGameRaw[]>(() =>
    getCachedVerifiedFinishedGames()
  );
  const [isVerifyingAllSports, setIsVerifyingAllSports] = useState(false);

  const verifyAllSportsSnapshots = useCallback(
    async (forceFresh = false, dayOffsetOverride?: number) => {
      const snapshots = getSnapshotsForVerification(150);
      if (snapshots.length === 0) {
        return;
      }
      const effectiveOffset =
        typeof dayOffsetOverride === 'number'
          ? Math.min(7, Math.max(0, dayOffsetOverride))
          : homeSubTab === 'calendar' && calendarDayDiff < 0
            ? Math.min(7, Math.abs(calendarDayDiff))
            : finishedDayOffset;
      setIsVerifyingAllSports(true);
      try {
        const res = await fetch('/api/finished/verify-snapshots', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            snapshots,
            lng: lang,
            fresh: forceFresh,
            dayOffset: effectiveOffset,
            allDays: effectiveOffset === 0,
          }),
        });
        if (!res.ok) return;
        const json = await parseJsonSafe<{ items?: FinishedGameRaw[] }>(res);
        const items = Array.isArray(json.items) ? json.items : [];
        const merged = saveVerifiedFinishedGames(items);
        setCrossSportVerifiedGames(merged);
        setFinishedRefreshTick((t) => t + 1);
        if (merged.length > 0) {
          setSelectedFinishedGame((prev) => {
            if (!prev) return null;
            return merged.find((g) => g.id === prev.id) ?? prev;
          });
        }
      } catch {
        // Non-blocking multi-sport verification fallback
      } finally {
        setIsVerifyingAllSports(false);
      }
    },
    [lang, homeSubTab, calendarDayDiff, finishedDayOffset]
  );

  const fetchSignalHistory = useCallback(
    async (forceFresh = false) => {
      try {
        const headers: Record<string, string> = { 'x-client-id': clientId };
        if (effectiveAuthToken) headers['x-auth-token'] = effectiveAuthToken;
        if (phoneAdminToken) headers['x-admin-token'] = phoneAdminToken;
        if (vipToken) headers['x-vip-token'] = vipToken;
        if (phoneToken) headers['x-phone-token'] = phoneToken;
        if (accountPhone) headers['x-phone-account'] = accountPhone;
        const res = await fetch(`/api/signals/history${forceFresh ? '?fresh=1' : ''}`, {
          headers,
        });
        if (!res.ok) return;
        const json = await parseJsonSafe<{ items?: GlobalSignalHistoryItem[] }>(res);
        if (Array.isArray(json.items)) {
          setAutoSignalHistory(json.items);
        }
      } catch {
        // Silent retry on next refresh
      }
    },
    [clientId, effectiveAuthToken, phoneAdminToken, vipToken, phoneToken, accountPhone]
  );

  useEffect(() => {
    setSelectedLeague(null);
    setSelectedFinishedChampId(null);
  }, [sports]);

  useEffect(() => {
    if (!phoneUser) return;
    void fetchHomeFeed(homeSubTab, false);
    if (homeSubTab === 'finished' || (homeSubTab === 'calendar' && calendarDayDiff < 0)) {
      void verifyAllSportsSnapshots(false);
    }
  }, [phoneUser, fetchHomeFeed, homeSubTab, calendarDayDiff, verifyAllSportsSnapshots]);

  useEffect(() => {
    if (!phoneUser || homeSubTab !== 'finished') return;
    const id = window.setInterval(() => {
      void verifyAllSportsSnapshots(true);
    }, 90_000);
    return () => window.clearInterval(id);
  }, [phoneUser, homeSubTab, verifyAllSportsSnapshots]);

  useEffect(() => {
    if (!phoneUser) return;
    void fetchNewsFeed(false);
  }, [phoneUser, fetchNewsFeed]);

  useEffect(() => {
    if (!phoneUser || !authReady) return;
    void fetchSignalHistory(false);
  }, [phoneUser, authReady, fetchSignalHistory]);

  useEffect(() => {
    if (!phoneUser || activeTab !== 'settings') return;
    void fetchSignalHistory(true);
  }, [phoneUser, activeTab, fetchSignalHistory]);

  // Auto-refresh Flashscore news every 60s when on Actualités tab
  useEffect(() => {
    if (!phoneUser || activeTab !== 'news') return;
    const id = window.setInterval(() => {
      void fetchNewsFeed(true);
    }, 60000);
    return () => window.clearInterval(id);
  }, [phoneUser, activeTab, fetchNewsFeed]);

  // Auto-refresh live & today feeds every 30s in real time
  useEffect(() => {
    if (!phoneUser || activeTab !== 'home') return;
    if (homeSubTab !== 'live' && homeSubTab !== 'today') return;
    const id = window.setInterval(() => {
      void fetchHomeFeed(homeSubTab, true);
    }, 30000);
    return () => window.clearInterval(id);
  }, [phoneUser, activeTab, homeSubTab, fetchHomeFeed]);

  // Keep preview session cookie fresh when returning to the tab
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void fetch('/api/health', { cache: 'no-store', credentials: 'same-origin' }).catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  const rawLiveMatches = useMemo(
    () => (Array.isArray(livePayload?.data?.Value) ? livePayload.data.Value : []),
    [livePayload]
  );
  const rawUpcomingMatches = useMemo(
    () => (Array.isArray(upcomingPayload?.data?.Value) ? upcomingPayload.data.Value : []),
    [upcomingPayload]
  );
  const rawFinishedGames = useMemo(() => {
    const raw = Array.isArray(finishedPayload?.data?.items) ? finishedPayload.data.items : [];
    const normStr = (s?: string) =>
      String(s || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    const normTeam = (s?: string) =>
      normStr(s)
        .replace(/\b(femmes?|fem|women|wom|ladies|feminina|femenino|frauen|damen|w)\b/g, ' women ')
        .replace(/\b(fc|sc|cf|afc|fk|sk|as|ac|rc|ud|cd|sd)\b/g, ' ')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
    const synthLeagueRe =
      /statistiques?|paris\s*sp[ée]ciaux|specials?\b|special\s*(?:bets?|matches?)|cartons|corners|tirs|fautes|hors-jeu|[ée]quipes?\s*vs|teams?\s*vs|vs\s*joueur|joueur\s*vs|alternatifs?|alternative\s*matches?|duels?\s*(?:de\s*joueurs|du\s*jour)|total\s*(?:goals?|corners?|cards?)/i;
    const synthTeamPlaceholderRe =
      /^(?:a\s*domicile|a\s*l['’]?exterieur|domicile|exterieur|home|away|local|visita(?:nte)?|equipe\s*(?:1|2|a\s*domicile|a\s*l['’]?exterieur)|teams?\s*(?:1|2|home|away)|specials?)$/i;
    const synthTeamContentRe =
      /paris\s*sp[ée]ciaux|special\s*bets?|\(paris\s*sp[ée]ciaux\)|\(specials?\)|alternatifs?/i;
    const footballLeakRe =
      /esports?\s*battle|esoccer|virtual\s*ecomp|\bfifa\s*\d+|\bfc\s*2[4-9]\b|volta\s*daily|amateur\s*daily|cyber/i;
    const virtualSportsSet = new Set([85, 40, 276, 91, 89, 94]);

    const byId = new Map<number, (typeof raw)[number]>();
    for (const g of raw) {
      const league = String(g?.champName || '');
      const o1 = String(g?.opp1 || '');
      const o2 = String(g?.opp2 || '');
      const sid = typeof g?.sportId === 'number' ? g.sportId : sports;
      if (synthLeagueRe.test(league)) continue;
      if (sid === 1 && footballLeakRe.test(league)) continue;
      const hNorm = normStr(o1);
      const aNorm = normStr(o2);
      if (!hNorm || !aNorm) continue;
      if (synthTeamPlaceholderRe.test(hNorm) || synthTeamPlaceholderRe.test(aNorm)) continue;
      if (synthTeamContentRe.test(o1) || synthTeamContentRe.test(o2)) continue;
      if (!byId.has(g.id)) byId.set(g.id, g);
    }

    if (virtualSportsSet.has(sports)) {
      return Array.from(byId.values());
    }

    const byFixture = new Map<string, Array<(typeof raw)[number]>>();
    for (const g of byId.values()) {
      const sid = typeof g.sportId === 'number' ? g.sportId : sports;
      if (virtualSportsSet.has(sid)) {
        byFixture.set(`virt:${g.id}`, [g]);
        continue;
      }
      const h = normTeam(g.opp1);
      const a = normTeam(g.opp2);
      const key = h && a ? `${sid}::${h}::${a}` : `id:${g.id}`;
      const group = byFixture.get(key) ?? [];
      const startSec = typeof g.dateStart === 'number' ? g.dateStart : 0;
      const matchIdx = group.findIndex((prev) => {
        const prevStart = typeof prev.dateStart === 'number' ? prev.dateStart : 0;
        if (startSec === 0 || prevStart === 0) return true;
        return Math.abs(startSec - prevStart) <= 6 * 3600;
      });
      if (matchIdx === -1) {
        group.push(g);
        byFixture.set(key, group);
      } else if (!group[matchIdx].scoreBase && g.scoreBase) {
        group[matchIdx] = g;
      }
    }
    return Array.from(byFixture.values()).flat();
  }, [finishedPayload, sports]);

  const liveMatchIds = useMemo(
    () => new Set(rawLiveMatches.map((m) => m.I)),
    [rawLiveMatches]
  );

  const isCalendarFinished = homeSubTab === 'calendar' && calendarDayDiff < 0;
  const showingFinishedFeed = homeSubTab === 'finished' || isCalendarFinished;

  const topBarPastDayOffset = useMemo<number | null>(() => {
    if (activeTab !== 'home') return null;
    if (homeSubTab === 'finished') return finishedDayOffset;
    if (isCalendarFinished) return Math.min(7, Math.abs(calendarDayDiff));
    return null;
  }, [activeTab, homeSubTab, finishedDayOffset, isCalendarFinished, calendarDayDiff]);

  const handleQuickSelectPastDay = useCallback((dayOffset: number) => {
    const clamped = Math.min(7, Math.max(0, dayOffset));
    setActiveTab('home');
    setHomeSubTab('finished');
    setFinishedDayOffset(clamped);
    setCalendarDateKey(getOffsetDateKey(-clamped));
    setCalendarOpen(false);
    setSelectedLeague(null);
    setSelectedFinishedChampId(null);
  }, []);

  const activeFeedMatches = useMemo(() => {
    const isVirtualSport =
      sports === 85 || sports === 40 || sports === 276 || sports === 91 || sports === 89 || sports === 94;

    const normTeam = (name?: string) =>
      String(name || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\b(femmes?|fem|women|wom|ladies|feminina|femenino|frauen|damen|w)\b/g, ' women ')
        .replace(/\b(fc|sc|cf|afc|fk|sk|as|ac|rc|ud|cd|sd)\b/g, ' ')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();

    const nonGamerParenRe =
      /^(femmes?|women|jeunesse|youth|amateur|reserves?|u\d+|19|20|21|23|b|ii|iii|esp|eng|bra|arg|ita|ger|fra|por|ned|bel|mex|usa|ksa|uae|qat|egy|mar|tun|alg|rsa|col|chi|uru|per|par|ecu|bol|ven|rj|sp|mg|rs|pr|ba|pe|ce|go|sc|df)$/i;

    const hasGamerTag = (teamName?: string): boolean => {
      const raw = String(teamName || '');
      const matches = raw.match(/\(([^)]+)\)/g);
      if (!matches) return false;
      return matches.some((token) => {
        const inner = token.slice(1, -1).trim();
        if (!inner || nonGamerParenRe.test(inner)) return false;
        if (/virtual|esport|cyber/i.test(inner)) return true;
        return /^[a-z][a-z0-9_.-]{1,}$/.test(inner) || /\d{2,}$/.test(inner);
      });
    };

    const isExcludedClientMatch = (m: LiveMatchRaw): boolean => {
      const league = m.L || '';
      const o1 = m.O1 || '';
      const o2 = m.O2 || '';
      const normPlaceholder = (s: string) =>
        s
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/\s+/g, ' ')
          .trim();

      if (
        /statistiques?|paris\s*sp[ée]ciaux|specials?\b|special\s*(?:bets?|matches?)|cartons|corners|tirs|fautes|hors-jeu|[ée]quipes?\s*vs|teams?\s*vs|vs\s*joueur|joueur\s*vs|alternatifs?|alternative\s*matches?|duels?\s*(?:de\s*joueurs|du\s*jour)|total\s*(?:goals?|corners?|cards?)/i.test(
          league
        )
      ) {
        return true;
      }

      const hNorm = normPlaceholder(o1);
      const aNorm = normPlaceholder(o2);
      if (!hNorm || !aNorm) return true;
      if (
        /^(?:a\s*domicile|a\s*l['’]?exterieur|domicile|exterieur|home|away|local|visita(?:nte)?|equipe\s*(?:1|2|a\s*domicile|a\s*l['’]?exterieur)|teams?\s*(?:1|2|home|away)|specials?)$/i.test(
          hNorm
        ) ||
        /^(?:a\s*domicile|a\s*l['’]?exterieur|domicile|exterieur|home|away|local|visita(?:nte)?|equipe\s*(?:1|2|a\s*domicile|a\s*l['’]?exterieur)|teams?\s*(?:1|2|home|away)|specials?)$/i.test(
          aNorm
        )
      ) {
        return true;
      }
      if (/paris\s*sp[ée]ciaux|special\s*bets?|\(paris\s*sp[ée]ciaux\)|\(specials?\)|alternatifs?/i.test(`${o1} ${o2}`)) {
        return true;
      }

      if (isVirtualSport) return false;
      const teams = `${o1} ${o2}`;
      if (sports === 1) {
        if (/esports?\s*battle|esoccer|virtual\s*ecomp|\bfifa\s*\d+|\bfc\s*2[4-9]\b|volta\s*daily|amateur\s*daily|cyber/i.test(league)) {
          return true;
        }
        if (/\(\s*virtual[^)]*\)/i.test(teams)) {
          return true;
        }
        if (hasGamerTag(m.O1) && hasGamerTag(m.O2)) {
          return true;
        }
      }
      return false;
    };

    const dedupeList = (items: LiveMatchRaw[]): LiveMatchRaw[] => {
      const byId = new Map<number, LiveMatchRaw>();
      for (const m of items) {
        if (isExcludedClientMatch(m)) continue;
        if (!byId.has(m.I)) {
          byId.set(m.I, m);
        }
      }
      if (isVirtualSport) {
        return Array.from(byId.values());
      }
      const byFixture = new Map<string, LiveMatchRaw[]>();
      for (const m of byId.values()) {
        const h = normTeam(m.O1);
        const a = normTeam(m.O2);
        const key = h && a ? `${h}::${a}` : `id:${m.I}`;
        const group = byFixture.get(key) ?? [];
        const startSec = m.S ?? 0;
        const matchIdx = group.findIndex((prev) => {
          const prevStart = prev.S ?? 0;
          if (startSec === 0 || prevStart === 0) return true;
          return Math.abs(startSec - prevStart) <= 6 * 3600;
        });
        if (matchIdx === -1) {
          group.push(m);
          byFixture.set(key, group);
          continue;
        }
        const prev = group[matchIdx];
        const prevLive = liveMatchIds.has(prev.I) ? 1 : 0;
        const currLive = liveMatchIds.has(m.I) ? 1 : 0;
        const prevTs = prev.SC?.TS ?? 0;
        const currTs = m.SC?.TS ?? 0;
        if (currLive > prevLive || (currLive === prevLive && currTs > prevTs)) {
          group[matchIdx] = m;
        }
      }
      return Array.from(byFixture.values()).flat();
    };

    if (homeSubTab === 'live') {
      return dedupeList(rawLiveMatches);
    }

    if (homeSubTab === 'today' || (homeSubTab === 'calendar' && calendarDateKey === todayKey)) {
      const liveFixtureMap = new Map<string, number[]>();
      if (!isVirtualSport) {
        for (const lm of rawLiveMatches) {
          const lh = normTeam(lm.O1);
          const la = normTeam(lm.O2);
          if (lh && la) {
            const key = `${lh}::${la}`;
            const arr = liveFixtureMap.get(key) ?? [];
            arr.push(lm.S ?? 0);
            liveFixtureMap.set(key, arr);
          }
        }
      }

      const nowSecClient = Math.floor(Date.now() / 1000);
      const todayUpcoming = rawUpcomingMatches.filter((m) => {
        if (!isVirtualSport && getLocalDateKey(m.S) !== todayKey) return false;
        const startSec = typeof m.S === 'number' && Number.isFinite(m.S) ? m.S : 0;
        const label = `${m.SC?.SLS ?? ''} ${m.SC?.CPS ?? ''}`;
        const isFuturePreStart =
          startSec > nowSecClient + 15 &&
          !/mi-temps|half|termine|fin|en cours/i.test(label);
        if (liveMatchIds.has(m.I) && !isFuturePreStart) return false;
        if (typeof m.SC?.TS === 'number' && m.SC.TS > 0 && !isFuturePreStart) return false;
        if (!isVirtualSport) {
          const mh = normTeam(m.O1);
          const ma = normTeam(m.O2);
          if (mh && ma) {
            const liveStarts = liveFixtureMap.get(`${mh}::${ma}`);
            if (liveStarts && liveStarts.length > 0) {
              const mStart = m.S ?? 0;
              if (
                liveStarts.some((ls) => ls === 0 || mStart === 0 || Math.abs(mStart - ls) <= 6 * 3600)
              ) {
                return false;
              }
            }
          }
        }
        return true;
      });

      return dedupeList(todayUpcoming).sort(
        (a, b) => (a.S ?? Number.MAX_SAFE_INTEGER) - (b.S ?? Number.MAX_SAFE_INTEGER)
      );
    }

    if (homeSubTab === 'tomorrow') {
      return dedupeList(rawUpcomingMatches.filter((m) => getLocalDateKey(m.S) === tomorrowKey)).sort(
        (a, b) => (a.S ?? Number.MAX_SAFE_INTEGER) - (b.S ?? Number.MAX_SAFE_INTEGER)
      );
    }

    if (homeSubTab === 'calendar' && calendarDayDiff > 0) {
      return dedupeList(rawUpcomingMatches.filter((m) => getLocalDateKey(m.S) === calendarDateKey)).sort(
        (a, b) => (a.S ?? Number.MAX_SAFE_INTEGER) - (b.S ?? Number.MAX_SAFE_INTEGER)
      );
    }

    return [];
  }, [
    sports,
    homeSubTab,
    rawLiveMatches,
    rawUpcomingMatches,
    todayKey,
    tomorrowKey,
    calendarDateKey,
    calendarDayDiff,
    liveMatchIds,
  ]);

  const filteredLiveOrUpcoming = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeFeedMatches.filter((m) => {
      const leagueName = m.L || 'Autres compétitions';
      if (favoritesOnly && !favoriteIdSet.has(m.I)) return false;
      if (favoriteLeaguesOnly && !favoriteLeagueKeySet.has(normalizeLeagueKey(leagueName))) {
        return false;
      }
      if (selectedLeague && leagueName !== selectedLeague) return false;
      if (q) {
        const hay = `${m.L ?? ''} ${m.O1 ?? ''} ${m.O2 ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (homeSubTab === 'live') {
        const { s1, s2 } = getMatchScore(m);
        if (quickFilter === 'goals' && s1 + s2 === 0) return false;
        if (quickFilter === 'goalless' && s1 + s2 > 0) return false;
        if (quickFilter === 'withStats' && getMatchStats(m).length === 0) return false;
      }
      return true;
    });
  }, [
    activeFeedMatches,
    selectedLeague,
    searchQuery,
    quickFilter,
    homeSubTab,
    favoritesOnly,
    favoriteIdSet,
    favoriteLeaguesOnly,
    favoriteLeagueKeySet,
  ]);

  const matchesFinishedUiFilter = useCallback(
    (g: FinishedGameRaw) => {
      const q = searchQuery.trim().toLowerCase();
      if (favoritesOnly && !favoriteIdSet.has(g.id)) return false;
      if (
        favoriteLeaguesOnly &&
        !favoriteLeagueKeySet.has(normalizeLeagueKey(g.champName || ''))
      ) {
        return false;
      }
      if (q) {
        const hay = `${g.champName} ${g.opp1} ${g.opp2}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (quickFilter === 'goals' || quickFilter === 'goalless') {
        const { s1, s2 } = parseScoreBase(g.scoreBase);
        const total = (Number.parseInt(s1, 10) || 0) + (Number.parseInt(s2, 10) || 0);
        if (quickFilter === 'goals' && total === 0) return false;
        if (quickFilter === 'goalless' && total > 0) return false;
      }
      return true;
    },
    [searchQuery, quickFilter, favoritesOnly, favoriteIdSet, favoriteLeaguesOnly, favoriteLeagueKeySet]
  );

  const filteredFinishedGames = useMemo(
    () => rawFinishedGames.filter(matchesFinishedUiFilter),
    [rawFinishedGames, matchesFinishedUiFilter]
  );

  const filteredCrossSportGames = useMemo(
    () => crossSportVerifiedGames.filter(matchesFinishedUiFilter),
    [crossSportVerifiedGames, matchesFinishedUiFilter]
  );

  const activeFavoritesCount = useMemo(() => {
    if (showingFinishedFeed) {
      const merged = new Map<number, FinishedGameRaw>();
      for (const g of rawFinishedGames) merged.set(g.id, g);
      for (const g of crossSportVerifiedGames) {
        if (!merged.has(g.id)) merged.set(g.id, g);
      }
      return Array.from(merged.values()).filter((g) => favoriteIdSet.has(g.id)).length;
    }
    return activeFeedMatches.filter((m) => favoriteIdSet.has(m.I)).length;
  }, [showingFinishedFeed, rawFinishedGames, crossSportVerifiedGames, activeFeedMatches, favoriteIdSet]);

  useEffect(() => {
    if (favoriteIds.length === 0) return;
    const liveMap = new Map(rawLiveMatches.map((m) => [m.I, m]));
    const upcomingMap = new Map(rawUpcomingMatches.map((m) => [m.I, m]));
    const finishedMap = new Map(rawFinishedGames.map((g) => [g.id, g]));

    setFavoriteSnapshots((prev) => {
      let changed = false;
      const next: Record<number, FavoriteSummaryMatchInput> = { ...prev };
      for (const id of favoriteIds) {
        const liveM = liveMap.get(id);
        const upM = upcomingMap.get(id);
        const finG = finishedMap.get(id);
        const freshSnap = liveM
          ? buildFavoriteInputFromLiveOrUpcoming(liveM, 'live')
          : upM
            ? buildFavoriteInputFromLiveOrUpcoming(upM, 'upcoming')
            : finG
              ? buildFavoriteInputFromFinished(finG)
              : null;
        if (freshSnap) {
          const old = prev[id];
          if (
            !old ||
            old.status !== freshSnap.status ||
            old.scoreText !== freshSnap.scoreText ||
            old.clockOrTime !== freshSnap.clockOrTime
          ) {
            next[id] = freshSnap;
            changed = true;
          }
        }
      }
      return changed ? next : prev;
    });
  }, [favoriteIds, rawLiveMatches, rawUpcomingMatches, rawFinishedGames]);

  const resolvedFavoriteSummaryInputs = useMemo<FavoriteSummaryMatchInput[]>(() => {
    if (favoriteIds.length === 0) return [];
    const liveMap = new Map(rawLiveMatches.map((m) => [m.I, m]));
    const upcomingMap = new Map(rawUpcomingMatches.map((m) => [m.I, m]));
    const finishedMap = new Map(rawFinishedGames.map((g) => [g.id, g]));

    const result: FavoriteSummaryMatchInput[] = [];
    for (const id of favoriteIds) {
      const liveM = liveMap.get(id);
      if (liveM) {
        result.push(buildFavoriteInputFromLiveOrUpcoming(liveM, 'live'));
        continue;
      }
      const upM = upcomingMap.get(id);
      if (upM) {
        result.push(buildFavoriteInputFromLiveOrUpcoming(upM, 'upcoming'));
        continue;
      }
      const finG = finishedMap.get(id);
      if (finG) {
        result.push(buildFavoriteInputFromFinished(finG));
        continue;
      }
      const snap = favoriteSnapshots[id];
      if (snap) {
        result.push(snap);
      }
      if (result.length >= 12) break;
    }
    return result.slice(0, 12);
  }, [favoriteIds, rawLiveMatches, rawUpcomingMatches, rawFinishedGames, favoriteSnapshots]);

  const handleRunFavoritesSummary = useCallback(
    async (fresh = false) => {
      if (resolvedFavoriteSummaryInputs.length === 0) {
        setFavSummaryOpen(true);
        setFavSummaryError('Ajoutez au moins un match en favori (étoile) pour lancer le résumé IA.');
        return;
      }
      setFavSummaryOpen(true);
      setFavSummaryLoading(true);
      setFavSummaryError(null);
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'x-client-id': clientId,
        };
        if (effectiveAuthToken) headers['x-auth-token'] = effectiveAuthToken;
        if (phoneAdminToken) headers['x-admin-token'] = phoneAdminToken;
        if (vipToken) headers['x-vip-token'] = vipToken;
        if (phoneToken) headers['x-phone-token'] = phoneToken;
        if (accountPhone) headers['x-phone-account'] = accountPhone;

        const res = await fetch('/api/ai/favorites-summary', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            matches: resolvedFavoriteSummaryInputs,
            lang,
            fresh,
          }),
        });
        const json = await parseJsonSafe<FavoritesSummaryApiResponse & { error?: string }>(res);
        if (!res.ok || !json.summary) {
          throw new Error(json.error || `Erreur HTTP ${res.status}`);
        }
        setFavSummaryData(json.summary);
        setFavSummaryGeneratedAt(json.generatedAt || new Date().toISOString());
      } catch (err) {
        setFavSummaryError(formatFriendlyError(err, 'Erreur lors du résumé IA consolidé.'));
      } finally {
        setFavSummaryLoading(false);
      }
    },
    [
      resolvedFavoriteSummaryInputs,
      clientId,
      effectiveAuthToken,
      phoneAdminToken,
      vipToken,
      phoneToken,
      accountPhone,
      lang,
    ]
  );

  const handleInspectFavoriteMatch = useCallback(
    (matchId: number) => {
      const liveM = rawLiveMatches.find((m) => m.I === matchId);
      if (liveM) {
        setSelectedMatchMode('live');
        setAutoAnalyzeSelected(false);
        setSelectedMatch(liveM);
        return;
      }
      const upM = rawUpcomingMatches.find((m) => m.I === matchId);
      if (upM) {
        setSelectedMatchMode('upcoming');
        setAutoAnalyzeSelected(false);
        setSelectedMatch(upM);
        return;
      }
      const finG = rawFinishedGames.find((g) => g.id === matchId);
      if (finG) {
        setSelectedFinishedGame(finG);
      }
    },
    [rawLiveMatches, rawUpcomingMatches, rawFinishedGames]
  );

  const leagues = useMemo(() => {
    const rawList = showingFinishedFeed
      ? (finishedPayload?.data?.champs ?? []).map((c) => ({
          id: c.id as number | undefined,
          name: c.name,
          count: c.gamesCount,
        }))
      : (() => {
          const map = new Map<string, number>();
          for (const m of activeFeedMatches) {
            const name = m.L || 'Autres compétitions';
            map.set(name, (map.get(name) ?? 0) + 1);
          }
          return Array.from(map.entries()).map(([name, cnt]) => ({
            name,
            count: cnt,
            id: undefined as number | undefined,
          }));
        })();
    return rawList.sort((a, b) => {
      const aFav = favoriteLeagueKeySet.has(normalizeLeagueKey(a.name)) ? 1 : 0;
      const bFav = favoriteLeagueKeySet.has(normalizeLeagueKey(b.name)) ? 1 : 0;
      if (aFav !== bFav) return bFav - aFav;
      return b.count - a.count;
    });
  }, [showingFinishedFeed, finishedPayload, activeFeedMatches, favoriteLeagueKeySet]);

  const activeSelectedLeagueName = useMemo(() => {
    if (showingFinishedFeed) {
      if (selectedFinishedChampId === null) return null;
      return leagues.find((l) => l.id === selectedFinishedChampId)?.name ?? null;
    }
    return selectedLeague;
  }, [showingFinishedFeed, selectedFinishedChampId, leagues, selectedLeague]);

  const quickLeagueChips = useMemo(() => {
    const byKey = new Map<
      string,
      { name: string; count: number; id: number | undefined; isFav: boolean }
    >();
    for (const l of leagues) {
      const key = normalizeLeagueKey(l.name);
      if (!byKey.has(key)) {
        byKey.set(key, {
          name: l.name,
          count: l.count,
          id: l.id,
          isFav: favoriteLeagueKeySet.has(key),
        });
      }
    }
    const pinnedChips = favoriteLeagues.map((favName) => {
      const key = normalizeLeagueKey(favName);
      const liveInfo = byKey.get(key);
      return (
        liveInfo ?? {
          name: favName,
          count: 0,
          id: undefined,
          isFav: true,
        }
      );
    });
    const pinnedKeys = new Set(pinnedChips.map((c) => normalizeLeagueKey(c.name)));
    const topOthers = leagues
      .filter((l) => !pinnedKeys.has(normalizeLeagueKey(l.name)))
      .slice(0, Math.max(0, 6 - pinnedChips.length))
      .map((l) => ({ name: l.name, count: l.count, id: l.id, isFav: false }));
    return [...pinnedChips, ...topOthers];
  }, [leagues, favoriteLeagues, favoriteLeagueKeySet]);

  const combinedHistory = useMemo(() => {
    const map = new Map<string, GlobalSignalHistoryItem>();
    for (const item of autoSignalHistory) map.set(item.id, item);
    for (const item of globalHistory) map.set(item.id, item);
    for (const item of userHistory) map.set(`u_${item.id}`, item);
    return Array.from(map.values());
  }, [autoSignalHistory, globalHistory, userHistory]);

  const historySuccessRate = useMemo(() => {
    const settled = combinedHistory.filter((i) => i.status === 'won' || i.status === 'lost');
    if (settled.length === 0) return '—';
    const won = settled.filter((i) => i.status === 'won').length;
    return `${Math.round((won / settled.length) * 100)}%`;
  }, [combinedHistory]);

  // Preference updates synced to Firestore when signed in
  const handleUpdatePrefs = useCallback(
    (patch: Partial<UserPreferences>) => {
      setPrefs((prev) => {
        const next = { ...prev, ...patch };
        if (user) {
          void updateDoc(doc(db, 'users', user.uid), {
            ...patch,
            updatedAt: serverTimestamp(),
          }).catch((err) => {
            if (!isTransientFirestoreOfflineError(err)) {
              handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
            }
          });
        }
        return next;
      });
    },
    [user]
  );

  const handleRequestNotifPermission = useCallback(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    void Notification.requestPermission().then((perm) => {
      setNotifPermission(perm);
      if (perm === 'granted') {
        setBannerAlert({
          title: 'Radar Match · Alertes activées',
          body: 'Vous recevrez les signaux détectés directement sur votre écran.',
        });
      }
    });
  }, []);

  const handleVipActivated = useCallback(
    (newToken: string, expiresAtMs: number) => {
      setVipToken(newToken);
      try {
        localStorage.setItem(VIP_TOKEN_STORAGE_KEY, newToken);
      } catch {
        // Ignore storage error
      }
      setVipStatus((prev) => ({
        ...prev,
        isVip: true,
        plan: 'vip_premium_30d',
        expiresAtMs,
        source: 'code',
      }));
    },
    []
  );

  const handleSaveToHistory = useCallback(
    async (match: LiveMatchRaw, analysis: MatchAiAnalysis) => {
      const homeLogo = getTeamLogoUrl(match.O1IMG) || undefined;
      const awayLogo = getTeamLogoUrl(match.O2IMG) || undefined;
      if (user) {
        const histId = `h_${match.I}_${Date.now()}`;
        const ref = doc(db, 'users', user.uid, 'history', histId);
        try {
          await setDoc(ref, {
            uid: user.uid,
            matchId: match.I,
            sportId: sports,
            league: (match.L || 'Compétition').slice(0, 140),
            homeTeam: (match.O1 || 'Équipe 1').slice(0, 100),
            awayTeam: (match.O2 || 'Équipe 2').slice(0, 100),
            marketLabel: 'Analyse IA & Score Exact',
            prediction: `${analysis.oneXTwoPick} · Score ${analysis.finalExactScore}`.slice(0, 100),
            odds: 1.85,
            confidence: Math.min(100, Math.max(0, Math.round(analysis.confidence || 75))),
            tier: isVip ? 'vip' : 'free',
            status: 'active',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await loadFirestoreCollections();
        } catch (err) {
          if (!isTransientFirestoreOfflineError(err)) {
            handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/history/${histId}`);
          }
        }
      } else {
        setUserHistory((prev) => [
          {
            id: `local_${match.I}_${Date.now()}`,
            matchId: match.I,
            sportId: sports,
            league: match.L || 'Compétition',
            homeTeam: match.O1 || 'Équipe 1',
            awayTeam: match.O2 || 'Équipe 2',
            homeLogo,
            awayLogo,
            marketType: 'Analyse IA & Score Exact',
            prediction: `${analysis.oneXTwoPick} · Score ${analysis.finalExactScore}`,
            exactScorePrediction: analysis.finalExactScore,
            odds: 1.85,
            confidence: analysis.confidence,
            tier: isVip ? 'vip' : 'free',
            status: 'active',
            createdAtText: 'Aujourd’hui',
          },
          ...prev,
        ]);
      }
    },
    [user, sports, isVip, loadFirestoreCollections]
  );

  const handleSubmitFirestorePayment = useCallback(
    async (payload: {
      provider: 'wave' | 'moov';
      reference: string;
      refKey: string;
      amountFcfa: number;
      aiVerdict: 'verified' | 'pending_review' | 'rejected';
      aiConfidence: number;
      aiSummary: string;
    }) => {
      if (!user) return;
      const paymentId = `pay_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const batch = writeBatch(db);
      const payRef = doc(db, 'payments', paymentId);
      const lockRef = doc(db, 'paymentRefs', payload.refKey);

      batch.set(lockRef, {
        paymentId,
        uid: user.uid,
        provider: payload.provider,
        createdAt: serverTimestamp(),
      });

      batch.set(payRef, {
        uid: user.uid,
        email: (user.email || '').slice(0, 160),
        provider: payload.provider,
        recipientPhone: '+223 96158059',
        amountFcfa: 15000,
        reference: payload.reference.slice(0, 64),
        refKey: payload.refKey.slice(0, 80),
        aiVerdict: payload.aiVerdict,
        aiConfidence: Math.min(100, Math.max(0, Math.round(payload.aiConfidence))),
        aiSummary: payload.aiSummary.slice(0, 500),
        status: 'en attente',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      try {
        await batch.commit();
        await loadFirestoreCollections();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `payments/${paymentId}`);
      }
    },
    [user, loadFirestoreCollections]
  );

  const mergedUserPayments = useMemo(() => {
    const map = new Map<string, PaymentRecord>();
    for (const p of userPayments) {
      map.set(p.refKey, p);
    }
    for (const p of serverUserPayments) {
      const existing = map.get(p.refKey);
      map.set(p.refKey, existing ? { ...existing, ...p } : p);
    }
    return Array.from(map.values()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [userPayments, serverUserPayments]);

  const handleReviewPayment = useCallback(
    async (payment: PaymentRecord, status: 'validé' | 'refusé' | 'désactivé') => {
      if (!user || !isAdmin) return;
      if (payment.id) {
        try {
          await updateDoc(doc(db, 'payments', payment.id), {
            status,
            reviewedBy: (user.email || user.uid).slice(0, 160),
            reviewNote:
              status === 'validé'
                ? 'Validé 30 jours par administrateur'
                : status === 'refusé'
                  ? 'Refusé : Faux / Date invalide'
                  : 'Compte désactivé — Pas de VIP',
            updatedAt: serverTimestamp(),
          });
          if (payment.uid) {
            if (status === 'validé') {
              const expiresAtMs = Date.now() + 30 * 24 * 60 * 60 * 1000;
              await setDoc(doc(db, 'vipEntitlements', payment.uid), {
                uid: payment.uid,
                plan: 'vip_premium_30d',
                active: true,
                source: payment.provider,
                expiresAtMs,
                grantedBy: (user.email || user.uid).slice(0, 160),
                updatedAt: serverTimestamp(),
              });
            } else {
              await setDoc(doc(db, 'vipEntitlements', payment.uid), {
                uid: payment.uid,
                plan: 'vip_premium_30d',
                active: false,
                source: payment.provider,
                expiresAtMs: 0,
                grantedBy: (user.email || user.uid).slice(0, 160),
                updatedAt: serverTimestamp(),
              });
            }
          }
          await loadFirestoreCollections();
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `payments/${payment.id}`);
        }
      }
    },
    [user, isAdmin, loadFirestoreCollections]
  );

  const handleCreateSignalHistory = useCallback(
    async (payload: {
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
    }) => {
      if (!user || !isAdmin) return;
      const sigId = `sig_${Date.now()}`;
      try {
        await setDoc(doc(db, 'signals', sigId), {
          matchId: Date.now(),
          sportId: payload.sportId,
          league: payload.league.slice(0, 140),
          homeTeam: payload.homeTeam.slice(0, 100),
          awayTeam: payload.awayTeam.slice(0, 100),
          marketType: payload.marketType.slice(0, 60),
          prediction: payload.prediction.slice(0, 120),
          exactScorePrediction: payload.exactScorePrediction.slice(0, 40),
          odds: payload.odds,
          confidence: payload.confidence,
          tier: payload.tier,
          status: payload.status,
          finalScore: payload.finalScore.slice(0, 40),
          isPublic: true,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await loadFirestoreCollections();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `signals/${sigId}`);
      }
    },
    [user, isAdmin, loadFirestoreCollections]
  );

  const handleUpdateSignalStatus = useCallback(
    async (signalId: string, status: 'won' | 'lost' | 'cancelled', finalScore: string) => {
      if (!user || !isAdmin) return;
      try {
        await updateDoc(doc(db, 'signals', signalId), {
          status,
          finalScore: finalScore.slice(0, 40),
          updatedAt: serverTimestamp(),
        });
        await loadFirestoreCollections();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `signals/${signalId}`);
      }
    },
    [user, isAdmin, loadFirestoreCollections]
  );

  const handlePurgeSignals = useCallback(
    async (mode: 'old' | 'all' | 'settled') => {
      const hasAdminCred = Boolean(effectiveAuthToken || phoneAdminToken || phoneToken);
      if (!isAdmin || !hasAdminCred) return;
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (effectiveAuthToken) headers['x-auth-token'] = effectiveAuthToken;
        if (phoneAdminToken) headers['x-admin-token'] = phoneAdminToken;
        if (phoneToken) headers['x-phone-token'] = phoneToken;
        await fetch('/api/admin/signals/purge', {
          method: 'POST',
          headers,
          body: JSON.stringify({ mode }),
        });

        if (user) {
          const sigSnap = await getDocs(query(collection(db, 'signals'), limit(200)));
          if (!sigSnap.empty) {
            const batch = writeBatch(db);
            let hasDeletes = false;
            const cutoffMs = Date.now() - 6 * 60 * 60 * 1000;
            for (const d of sigSnap.docs) {
              const x = d.data();
              const createdMs = x.createdAt?.toMillis ? x.createdAt.toMillis() : 0;
              const shouldDelete =
                mode === 'all' ||
                (mode === 'settled' && x.status !== 'active') ||
                (mode === 'old' && (createdMs === 0 || createdMs < cutoffMs));
              if (shouldDelete) {
                batch.delete(d.ref);
                hasDeletes = true;
              }
            }
            if (hasDeletes) {
              await batch.commit();
            }
          }

          const histSnap = await getDocs(
            query(
              collection(db, 'users', user.uid, 'history'),
              where('uid', '==', user.uid),
              limit(200)
            )
          );
          if (!histSnap.empty) {
            const batch = writeBatch(db);
            let hasDeletes = false;
            const cutoffMs = Date.now() - 6 * 60 * 60 * 1000;
            for (const d of histSnap.docs) {
              const x = d.data();
              const createdMs = x.createdAt?.toMillis ? x.createdAt.toMillis() : 0;
              const shouldDelete =
                mode === 'all' ||
                (mode === 'settled' && x.status !== 'active') ||
                (mode === 'old' && (createdMs === 0 || createdMs < cutoffMs));
              if (shouldDelete) {
                batch.delete(d.ref);
                hasDeletes = true;
              }
            }
            if (hasDeletes) {
              await batch.commit();
            }
          }
        }

        await Promise.all([loadFirestoreCollections(), fetchSignalHistory(false)]);
      } catch (err) {
        console.error('Purge error:', err);
      }
    },
    [user, isAdmin, effectiveAuthToken, phoneAdminToken, phoneToken, loadFirestoreCollections, fetchSignalHistory]
  );



  if (showOnboarding) {
    return <OnboardingCarousel onFinish={handleDismissOnboarding} />;
  }

  if (!permissionsAccepted) {
    const pushHeaders: Record<string, string> = { 'x-client-id': clientId };
    if (effectiveAuthToken) pushHeaders['x-auth-token'] = effectiveAuthToken;
    if (phoneAdminToken) pushHeaders['x-admin-token'] = phoneAdminToken;
    if (vipToken) pushHeaders['x-vip-token'] = vipToken;
    if (phoneToken) pushHeaders['x-phone-token'] = phoneToken;
    if (accountPhone) pushHeaders['x-phone-account'] = accountPhone;
    return (
      <PermissionsTermsGate
        apiHeaders={pushHeaders}
        onAccepted={handleAcceptPermissionsTerms}
      />
    );
  }

  if (!phoneUser && !emailUser && !user) {
    return (
      <PhoneAccountGate
        onEmailAuth={handleEmailAuth}
        onGoogleLogin={handleGoogleLogin}
        onPhoneLogin={handlePhoneLogin}
        onReplayOnboarding={() => setShowOnboarding(true)}
        theme={prefs.theme}
        onToggleTheme={() =>
          handleUpdatePrefs({ theme: prefs.theme === 'dark' ? 'light' : 'dark' })
        }
        lang={prefs.language}
        onChangeLang={(language) => handleUpdatePrefs({ language })}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F8FF] dark:bg-[#060E1E] text-slate-900 dark:text-slate-100 pb-20 md:pb-10">
      <NavigationBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        selectedPastDayOffset={topBarPastDayOffset}
        onSelectPastDay={handleQuickSelectPastDay}
        t={t}
      />

      {bannerAlert && (
        <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 pt-3">
          <div className="rounded-2xl border border-blue-200 dark:border-blue-500/30 bg-white dark:bg-[#0B172E] shadow-sm px-3.5 py-3 flex items-start gap-3">
            <img
              src="/assets/aistudio/IMG_20261202_041656_415_02936184.jpg"
              alt="Radar Match"
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-full object-cover border border-blue-500/35 shrink-0 mt-0.5"
            />
            <div className="flex-1 min-w-0 space-y-0.5">
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="font-medium">
                  {bannerAlert.title} · {bannerAlert.timeLabel || '10:30'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (bannerAlert.isVipPackAlert && dailyPackData?.dateKey) {
                      try {
                        localStorage.setItem(
                          'radar_vip_pack_banner_dismissed_date',
                          dailyPackData.dateKey
                        );
                      } catch {}
                    }
                    setBannerAlert(null);
                  }}
                  aria-label="Fermer l’alerte"
                  className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-md"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {bannerAlert.headline && (
                <div className="font-display text-xs sm:text-sm font-bold text-slate-900 dark:text-white tracking-tight">
                  {bannerAlert.headline}
                </div>
              )}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <p className="text-xs text-slate-700 dark:text-slate-200 truncate">
                  {bannerAlert.body}
                </p>
                {bannerAlert.isVipPackAlert && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('plans');
                      setBannerAlert(null);
                    }}
                    className="px-3 py-1.5 text-[11px] font-bold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
                  >
                    Ouvrir VIP Premium
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {activeTab === 'home' && (
          <>
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-2xl p-4 space-y-1.5 shadow-xs">
                <Radio className="w-4 h-4 text-blue-600 dark:text-sky-400" aria-hidden="true" />
                <div className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {rawLiveMatches.length + rawUpcomingMatches.length}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{t.kpiDetected}</div>
              </div>

              <button
                type="button"
                onClick={() => setActiveTab('news')}
                className="text-left bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 hover:border-blue-500/50 rounded-2xl p-4 space-y-1.5 transition-colors shadow-xs"
              >
                <Newspaper className="w-4 h-4 text-blue-600 dark:text-sky-400" aria-hidden="true" />
                <div className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {newsArticles.length}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{t.kpiNews}</div>
              </button>

              <div className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-2xl p-4 space-y-1.5 shadow-xs">
                <Activity className="w-4 h-4 text-blue-600 dark:text-sky-400" aria-hidden="true" />
                <div className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {rawLiveMatches.length}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{t.kpiLive}</div>
              </div>

              <div className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-2xl p-4 space-y-1.5 shadow-xs">
                <Trophy className="w-4 h-4 text-blue-600 dark:text-sky-400" aria-hidden="true" />
                <div className="font-mono text-2xl font-bold tabular-nums text-blue-600 dark:text-sky-400">
                  {historySuccessRate}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{t.kpiSuccessRate}</div>
              </div>
            </section>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {SPORT_OPTIONS.map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() => {
                    setSports(sp.id);
                    if (sp.id === 85) {
                      if (count < 100) setCount(100);
                      if (homeSubTab === 'tomorrow' || homeSubTab === 'finished' || homeSubTab === 'calendar') {
                        setHomeSubTab('today');
                        setCalendarOpen(false);
                      }
                    }
                  }}
                  className={`px-3.5 py-2 text-xs font-medium rounded-xl whitespace-nowrap shrink-0 transition-colors ${
                    sports === sp.id
                      ? 'bg-blue-600 dark:bg-blue-500 text-white font-semibold shadow-xs'
                      : 'bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 text-slate-700 dark:text-slate-300 hover:border-blue-500/50'
                  }`}
                >
                  {sp.label}
                </button>
              ))}
            </div>

            <div className="space-y-3">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                {/* Schedule switcher */}
                <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                  <div className="inline-flex items-center p-1 bg-blue-100/75 dark:bg-[#0B172E] border border-blue-200/80 dark:border-blue-500/20 rounded-full shrink-0">
                    {(
                      [
                        { id: 'live', label: t.tabLive, hasLiveDot: true },
                        {
                          id: 'today',
                          label: sports === 85 ? 'FIFA à venir' : t.tabToday,
                          hasLiveDot: false,
                        },
                        { id: 'tomorrow', label: t.tabTomorrow, hasLiveDot: false },
                      ] as const
                    ).map((sub) => {
                      const active = homeSubTab === sub.id;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => {
                            setHomeSubTab(sub.id);
                            setCalendarOpen(false);
                            setSelectedLeague(null);
                          }}
                          className={`px-4 py-1.5 text-xs sm:text-[13px] font-semibold rounded-full whitespace-nowrap shrink-0 transition-all inline-flex items-center gap-1.5 ${
                            active
                              ? 'bg-blue-600 text-white dark:bg-blue-500 dark:text-white shadow-sm'
                              : 'text-slate-700 dark:text-slate-300 hover:text-blue-700 dark:hover:text-white'
                          }`}
                        >
                          {sub.hasLiveDot && (
                            <span
                              className="w-2 h-2 rounded-full bg-red-500 shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          <span>{sub.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Standalone Calendar button */}
                  <button
                    type="button"
                    aria-label={t.tabCalendar}
                    title={t.tabCalendar}
                    onClick={() => {
                      if (homeSubTab !== 'calendar') {
                        setHomeSubTab('calendar');
                        setCalendarOpen(true);
                        setSelectedLeague(null);
                      } else {
                        setCalendarOpen((prev) => !prev);
                      }
                    }}
                    className={`w-10 h-10 rounded-full flex items-center justify-center border transition-colors shrink-0 ${
                      homeSubTab === 'calendar'
                        ? 'bg-blue-600 text-white border-blue-600 dark:bg-blue-500 dark:text-white dark:border-blue-500 shadow-sm'
                        : 'bg-white dark:bg-[#0B172E] border-blue-200 dark:border-blue-500/20 text-blue-700 dark:text-sky-300 hover:border-blue-500/50'
                    }`}
                  >
                    <Calendar className="w-4 h-4" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setHomeSubTab('finished');
                      setCalendarOpen(false);
                      setSelectedLeague(null);
                    }}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-full border whitespace-nowrap shrink-0 transition-colors ${
                      homeSubTab === 'finished'
                        ? 'bg-blue-600 text-white border-blue-600 dark:bg-blue-500 dark:text-white dark:border-blue-500'
                        : 'bg-white dark:bg-[#0B172E] border-blue-200 dark:border-blue-500/20 text-slate-700 dark:text-slate-300 hover:border-blue-500/50'
                    }`}
                  >
                    {t.tabFinished}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search
                      className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t.searchPlaceholder}
                      className="w-full pl-8 pr-3 py-2 text-xs rounded-xl bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                    />
                  </div>

                  {homeSubTab === 'finished' && (
                    <select
                      aria-label="Jour des résultats"
                      value={finishedDayOffset}
                      onChange={(e) => {
                        setSelectedFinishedChampId(null);
                        setFinishedDayOffset(Number(e.target.value));
                      }}
                      className="px-3 py-2 text-xs font-medium rounded-xl bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 text-slate-700 dark:text-slate-200"
                    >
                      {FINISHED_DAY_OPTIONS.map((d) => (
                        <option key={d.offset} value={d.offset}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  )}

                  <div className="inline-flex items-center gap-1.5">
                    <select
                      aria-label="Filtrer par ligue"
                      value={
                        showingFinishedFeed
                          ? String(selectedFinishedChampId ?? '')
                          : selectedLeague ?? ''
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        setFavoriteLeaguesOnly(false);
                        if (showingFinishedFeed) {
                          setSelectedFinishedChampId(val ? Number(val) : null);
                        } else {
                          setSelectedLeague(val || null);
                        }
                      }}
                      className="max-w-[200px] px-3 py-2 text-xs font-medium rounded-xl bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 text-slate-700 dark:text-slate-200"
                    >
                      <option value="">Toutes les ligues ({leagues.length})</option>
                      {leagues.map((l, lIdx) => (
                        <option
                          key={`${l.id ?? l.name}-${lIdx}`}
                          value={showingFinishedFeed ? String(l.id ?? '') : l.name}
                        >
                          {favoriteLeagueKeySet.has(normalizeLeagueKey(l.name)) ? '★ ' : ''}
                          {l.name} ({l.count})
                        </option>
                      ))}
                    </select>

                    {activeSelectedLeagueName && (
                      <button
                        type="button"
                        onClick={() => toggleFavoriteLeague(activeSelectedLeagueName)}
                        aria-label={
                          favoriteLeagueKeySet.has(normalizeLeagueKey(activeSelectedLeagueName))
                            ? `Retirer ${activeSelectedLeagueName} des championnats favoris`
                            : `Ajouter ${activeSelectedLeagueName} aux championnats favoris`
                        }
                        title={
                          favoriteLeagueKeySet.has(normalizeLeagueKey(activeSelectedLeagueName))
                            ? 'Retirer des championnats favoris'
                            : 'Épingler ce championnat en favori'
                        }
                        className={`p-2 rounded-xl border transition-colors shrink-0 ${
                          favoriteLeagueKeySet.has(normalizeLeagueKey(activeSelectedLeagueName))
                            ? 'bg-amber-500 text-white border-amber-500'
                            : 'bg-white dark:bg-[#0B172E] border-blue-100 dark:border-blue-500/20 text-amber-500 hover:border-amber-400'
                        }`}
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${
                            favoriteLeagueKeySet.has(normalizeLeagueKey(activeSelectedLeagueName))
                              ? 'fill-white text-white'
                              : ''
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                    )}
                  </div>

                  {!showingFinishedFeed && (
                    <div className="inline-flex items-center p-0.5 bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-xl">
                      <button
                        type="button"
                        aria-label="Vue tableau"
                        onClick={() => setViewLayout('table')}
                        className={`p-1.5 rounded-lg ${
                          viewLayout === 'table'
                            ? 'bg-blue-600 dark:bg-blue-500 text-white'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        <List className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Vue par ligues"
                        onClick={() => setViewLayout('leagues')}
                        className={`p-1.5 rounded-lg ${
                          viewLayout === 'leagues'
                            ? 'bg-blue-600 dark:bg-blue-500 text-white'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        <LayoutGrid className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setFavoritesOnly((prev) => !prev)}
                    aria-pressed={favoritesOnly}
                    title={
                      favoritesOnly
                        ? 'Afficher tous les matchs'
                        : 'Filtrer uniquement les matchs favoris'
                    }
                    className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl border transition-colors whitespace-nowrap shrink-0 ${
                      favoritesOnly
                        ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                        : 'bg-white dark:bg-[#0B172E] border-blue-100 dark:border-blue-500/25 text-slate-700 dark:text-slate-200 hover:border-amber-400 dark:hover:border-amber-400/50'
                    }`}
                  >
                    <Star
                      className={`w-3.5 h-3.5 ${
                        favoritesOnly
                          ? 'fill-white text-white'
                          : activeFavoritesCount > 0
                            ? 'fill-amber-400 text-amber-500'
                            : 'text-amber-500'
                      }`}
                      aria-hidden="true"
                    />
                    <span>Favoris</span>
                    {(activeFavoritesCount > 0 || favoritesOnly) && (
                      <span
                        className={`font-mono text-[11px] tabular-nums px-1.5 rounded-md ${
                          favoritesOnly
                            ? 'bg-white/20 text-white'
                            : 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {activeFavoritesCount}
                      </span>
                    )}
                  </button>

                  {resolvedFavoriteSummaryInputs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (favSummaryOpen && favSummaryData && !favSummaryLoading) {
                          setFavSummaryOpen(false);
                        } else {
                          void handleRunFavoritesSummary(false);
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl border transition-colors whitespace-nowrap shrink-0 ${
                        favSummaryOpen
                          ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
                          : 'bg-blue-600 text-white border-blue-600 hover:bg-blue-500 shadow-xs'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Résumé IA favoris ({resolvedFavoriteSummaryInputs.length})</span>
                    </button>
                  )}

                  {!showingFinishedFeed && leagues.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const chosenName = selectedLeague || leagues[0]?.name || '';
                        const matching = activeFeedMatches.filter(
                          (m) => (m.L || 'Autres compétitions') === chosenName
                        );
                        const first = matching[0] ?? activeFeedMatches[0];
                        setStandingsTarget({
                          leagueName: chosenName || 'Championnat',
                          country: typeof first?.CN === 'string' ? first.CN : '',
                          sport: first?.SN?.trim() || 'Football',
                          teams: Array.from(
                            new Set(
                              matching.flatMap((m) =>
                                [m.O1, m.O2].filter((n): n is string => Boolean(n && n.trim()))
                              )
                            )
                          ),
                        });
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/25 text-blue-700 dark:text-sky-300 hover:border-blue-500/50 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Trophy className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" aria-hidden="true" />
                      <span>Classement</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void fetchHomeFeed(homeSubTab, true)}
                    disabled={feedLoading}
                    aria-label="Actualiser le flux"
                    className="p-2 rounded-xl bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 text-blue-700 dark:text-sky-300 hover:border-blue-500/50"
                  >
                    <RefreshCw
                      className={`w-4 h-4 ${feedLoading ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>

              {/* Real-time Interactive Calendar Bar when Calendar mode is open */}
              {(homeSubTab === 'calendar' || calendarOpen) && (
                <div className="bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/25 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    {[-1, 0, 1, 2, 3, 4, 5, 6].map((offset) => {
                      const dKey = getOffsetDateKey(offset);
                      const isSelected = calendarDateKey === dKey;
                      const label =
                        offset === -1
                          ? 'Hier'
                          : offset === 0
                            ? "Aujourd'hui"
                            : offset === 1
                              ? 'Demain'
                              : formatCalendarDateLabel(dKey);
                      return (
                        <button
                          key={dKey}
                          type="button"
                          onClick={() => {
                            setHomeSubTab('calendar');
                            setCalendarDateKey(dKey);
                            setSelectedLeague(null);
                            setSelectedFinishedChampId(null);
                          }}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 transition-colors ${
                            isSelected
                              ? 'bg-blue-600 text-white dark:bg-blue-500 dark:text-white'
                              : 'bg-[#EFF5FF] dark:bg-[#0F203D] text-slate-700 dark:text-slate-300 hover:border-blue-500/45'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <label
                      htmlFor="radar-calendar-date-input"
                      className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap"
                    >
                      Date exacte :
                    </label>
                    <input
                      id="radar-calendar-date-input"
                      type="date"
                      value={calendarDateKey}
                      min={getOffsetDateKey(-7)}
                      max={getOffsetDateKey(30)}
                      onChange={(e) => {
                        if (!e.target.value) return;
                        setHomeSubTab('calendar');
                        setCalendarDateKey(e.target.value);
                        setSelectedLeague(null);
                        setSelectedFinishedChampId(null);
                      }}
                      className="px-2.5 py-1.5 text-xs font-mono rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-200 dark:border-blue-500/25 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>
              )}

              {/* Quick Filter Strip: Championnats favoris */}
              {quickLeagueChips.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setFavoriteLeaguesOnly(false);
                      setSelectedLeague(null);
                      setSelectedFinishedChampId(null);
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-xl border whitespace-nowrap shrink-0 transition-colors ${
                      !favoriteLeaguesOnly && !activeSelectedLeagueName
                        ? 'bg-blue-600 dark:bg-blue-500 text-white border-blue-600 dark:border-blue-500'
                        : 'bg-white dark:bg-[#0B172E] border-blue-100 dark:border-blue-500/20 text-slate-700 dark:text-slate-300 hover:border-blue-500/45'
                    }`}
                  >
                    Tous
                  </button>

                  {favoriteLeagues.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedLeague(null);
                        setSelectedFinishedChampId(null);
                        setFavoriteLeaguesOnly((prev) => !prev);
                      }}
                      aria-pressed={favoriteLeaguesOnly}
                      className={`px-3 py-1.5 text-xs font-bold rounded-xl border whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors ${
                        favoriteLeaguesOnly
                          ? 'bg-amber-500 text-white border-amber-500'
                          : 'bg-amber-50 dark:bg-amber-500/10 border-amber-300/70 dark:border-amber-500/30 text-amber-700 dark:text-amber-300 hover:border-amber-400'
                      }`}
                    >
                      <Star
                        className={`w-3 h-3 shrink-0 ${
                          favoriteLeaguesOnly ? 'fill-white text-white' : 'fill-amber-400 text-amber-500'
                        }`}
                        aria-hidden="true"
                      />
                      <span>Championnats favoris ({favoriteLeagues.length})</span>
                    </button>
                  )}

                  {quickLeagueChips.map((chip) => {
                    const chipKey = normalizeLeagueKey(chip.name);
                    const isActive =
                      !favoriteLeaguesOnly &&
                      activeSelectedLeagueName !== null &&
                      normalizeLeagueKey(activeSelectedLeagueName) === chipKey;
                    return (
                      <div
                        key={chipKey}
                        className={`inline-flex items-center rounded-xl border shrink-0 overflow-hidden transition-colors ${
                          isActive
                            ? 'bg-blue-600 dark:bg-blue-500 text-white border-blue-600 dark:border-blue-500'
                            : chip.isFav
                              ? 'bg-amber-50/70 dark:bg-[#0F1B33] border-amber-300/70 dark:border-amber-500/30 text-slate-800 dark:text-slate-100'
                              : 'bg-white dark:bg-[#0B172E] border-blue-100 dark:border-blue-500/20 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setFavoriteLeaguesOnly(false);
                            if (isActive) {
                              setSelectedLeague(null);
                              setSelectedFinishedChampId(null);
                            } else if (showingFinishedFeed) {
                              setSelectedFinishedChampId(chip.id ?? null);
                            } else {
                              setSelectedLeague(chip.name);
                            }
                          }}
                          className="pl-2.5 pr-1.5 py-1.5 text-xs font-medium whitespace-nowrap inline-flex items-center gap-1.5"
                        >
                          <span className="max-w-[160px] truncate">{chip.name}</span>
                          {chip.count > 0 && (
                            <span
                              className={`font-mono text-[10px] tabular-nums ${
                                isActive ? 'text-white/85' : 'text-slate-400 dark:text-slate-400'
                              }`}
                            >
                              {chip.count}
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleFavoriteLeague(chip.name)}
                          aria-label={
                            chip.isFav
                              ? `Retirer ${chip.name} des favoris`
                              : `Ajouter ${chip.name} aux favoris`
                          }
                          title={chip.isFav ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                          className={`pr-2 pl-1 py-1.5 transition-colors ${
                            isActive
                              ? 'text-white/90 hover:text-white'
                              : chip.isFav
                                ? 'text-amber-500 hover:text-amber-600'
                                : 'text-slate-400 hover:text-amber-500'
                          }`}
                        >
                          <Star
                            className={`w-3 h-3 ${chip.isFav ? 'fill-current' : ''}`}
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {homeSubTab === 'live' && (
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'Tous' },
                    { id: 'goals', label: 'Avec buts' },
                    { id: 'goalless', label: '0 - 0' },
                    { id: 'withStats', label: 'Avec stats ST' },
                  ] as const
                ).map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setQuickFilter(q.id)}
                    className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors ${
                      quickFilter === q.id
                        ? 'bg-blue-600 dark:bg-blue-500 text-white border border-blue-600 dark:border-blue-500'
                        : 'text-slate-600 dark:text-slate-400 hover:text-blue-700 dark:hover:text-sky-300'
                    }`}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            )}

            <FavoritesSummaryPanel
              open={favSummaryOpen}
              matchCount={resolvedFavoriteSummaryInputs.length}
              loading={favSummaryLoading}
              error={favSummaryError}
              summary={favSummaryData}
              generatedAt={favSummaryGeneratedAt}
              onRefresh={() => void handleRunFavoritesSummary(true)}
              onClose={() => setFavSummaryOpen(false)}
              onInspectMatch={handleInspectFavoriteMatch}
            />

            {homeSubTab === 'live' &&
              (viewLayout === 'leagues' ? (
                <LeaguesView
                  matches={filteredLiveOrUpcoming}
                  mode="live"
                  liveMatchIds={liveMatchIds}
                  selectedMatchId={selectedMatch?.I ?? null}
                  favoriteMatchIds={favoriteIdSet}
                  onToggleFavorite={toggleFavoriteMatch}
                  onSelectMatch={(m) => {
                    setSelectedMatchMode('live');
                    setAutoAnalyzeSelected(false);
                    setSelectedMatch(m);
                  }}
                  onOpenLeagueStandings={setStandingsTarget}
                  analyzeLabel={t.analyzeAiBtn}
                />
              ) : (
                <MatchFeedTable
                  matches={filteredLiveOrUpcoming}
                  selectedMatchId={selectedMatch?.I ?? null}
                  favoriteMatchIds={favoriteIdSet}
                  onToggleFavorite={toggleFavoriteMatch}
                  onSelectMatch={(m) => {
                    setSelectedMatchMode('live');
                    setAutoAnalyzeSelected(false);
                    setSelectedMatch(m);
                  }}
                  onOpenLeagueStandings={setStandingsTarget}
                  isLoading={feedLoading}
                  error={feedError}
                  onRetry={() => void fetchHomeFeed('live', true)}
                  onResetFilters={() => {
                    setSearchQuery('');
                    setQuickFilter('all');
                    setSelectedLeague(null);
                    setFavoritesOnly(false);
                  }}
                  hasAnyRawMatches={rawLiveMatches.length > 0}
                  analyzeLabel={t.analyzeAiBtn}
                />
              ))}

            {(homeSubTab === 'today' ||
              homeSubTab === 'tomorrow' ||
              (homeSubTab === 'calendar' && calendarDayDiff >= 0)) &&
              (viewLayout === 'leagues' ? (
                <LeaguesView
                  matches={filteredLiveOrUpcoming}
                  mode="upcoming"
                  selectedMatchId={selectedMatch?.I ?? null}
                  favoriteMatchIds={favoriteIdSet}
                  onToggleFavorite={toggleFavoriteMatch}
                  onSelectMatch={(m) => {
                    setSelectedMatchMode('upcoming');
                    setAutoAnalyzeSelected(false);
                    setSelectedMatch(m);
                  }}
                  onOpenLeagueStandings={setStandingsTarget}
                  analyzeLabel={t.analyzeAiBtn}
                />
              ) : (
                <UpcomingFeedTable
                  matches={filteredLiveOrUpcoming}
                  selectedMatchId={selectedMatch?.I ?? null}
                  favoriteMatchIds={favoriteIdSet}
                  onToggleFavorite={toggleFavoriteMatch}
                  onSelectMatch={(m) => {
                    setSelectedMatchMode('upcoming');
                    setAutoAnalyzeSelected(false);
                    setSelectedMatch(m);
                  }}
                  onOpenLeagueStandings={setStandingsTarget}
                  isLoading={feedLoading}
                  error={feedError}
                  onRetry={() => void fetchHomeFeed(homeSubTab, true)}
                  onResetFilters={() => {
                    setSearchQuery('');
                    setSelectedLeague(null);
                    setFavoritesOnly(false);
                  }}
                  hasAnyRawMatches={activeFeedMatches.length > 0}
                  analyzeLabel={t.analyzeAiBtn}
                  emptyTitle={
                    favoritesOnly
                      ? 'Aucun match favori dans cette journée'
                      : homeSubTab === 'tomorrow'
                        ? 'Aucun match trouvé pour demain dans cette discipline'
                        : homeSubTab === 'calendar'
                          ? `Aucun match trouvé pour le ${formatCalendarDateLabel(calendarDateKey)}`
                          : sports === 85
                            ? 'Aucun match FIFA à venir trouvé pour le moment'
                            : "Aucun match trouvé pour aujourd'hui"
                  }
                />
              ))}

            {showingFinishedFeed && (
              <FinishedFeedTable
                games={filteredFinishedGames}
                crossSportGames={filteredCrossSportGames}
                selectedGameId={selectedFinishedGame?.id ?? null}
                favoriteMatchIds={favoriteIdSet}
                onToggleFavorite={toggleFavoriteMatch}
                onSelectGame={setSelectedFinishedGame}
                isLoading={feedLoading}
                isRefreshing={feedLoading}
                isVerifyingAll={isVerifyingAllSports}
                lastUpdatedIso={finishedPayload?.fetchedAt ?? null}
                refreshTick={finishedRefreshTick}
                error={feedError}
                onRetry={() => {
                  void fetchHomeFeed(homeSubTab, true);
                  void verifyAllSportsSnapshots(true);
                }}
                onRefresh={() => {
                  void fetchHomeFeed(homeSubTab, true);
                  void verifyAllSportsSnapshots(true);
                }}
                onResetFilters={() => {
                  setSearchQuery('');
                  setQuickFilter('all');
                  setSelectedFinishedChampId(null);
                  setFavoritesOnly(false);
                }}
                hasAnyRawGames={rawFinishedGames.length > 0}
              />
            )}

            <TechShowcaseSection
              onOpenNews={() => setActiveTab('news')}
              onOpenPlans={() => setActiveTab('plans')}
              onLaunchTopPrediction={() => {
                const topMatch = rawLiveMatches[0] ?? rawUpcomingMatches[0];
                if (topMatch) {
                  setSelectedMatchMode(rawLiveMatches[0] ? 'live' : 'upcoming');
                  setAutoAnalyzeSelected(false);
                  setSelectedMatch(topMatch);
                } else {
                  setActiveTab('news');
                }
              }}
            />
          </>
        )}

        {activeTab === 'news' && (
          <NewsFeedView
            articles={newsArticles}
            isLoading={newsLoading}
            error={newsError}
            fetchedAt={newsFetchedAt}
            onRefresh={() => void fetchNewsFeed(true)}
          />
        )}

        {activeTab === 'vip' && (
          <VipDailyPackSection
            eliteData={vipEliteData}
            eliteLoading={vipEliteLoading}
            eliteRefreshing={vipEliteRefreshing}
            eliteError={vipEliteError}
            historyData={vipHistoryData}
            historyLoading={vipHistoryLoading}
            initialViewMode={vipInitialViewMode}
            apiHeaders={{
              'x-client-id': clientId,
              ...(effectiveAuthToken ? { 'x-auth-token': effectiveAuthToken } : {}),
              ...(phoneAdminToken ? { 'x-admin-token': phoneAdminToken } : {}),
              ...(vipToken ? { 'x-vip-token': vipToken } : {}),
              ...(phoneToken ? { 'x-phone-token': phoneToken } : {}),
              ...(accountPhone ? { 'x-phone-account': accountPhone } : {}),
            }}
            isVip={isVip}
            isAdmin={isAdmin}
            onAdminRefreshElite={() => void handleAdminRefreshVipElite()}
            onReloadElite={() => void fetchVipEliteDaily(false)}
            onReloadHistory={(forceFresh) => void fetchVipHistory(Boolean(forceFresh))}
            onUnlockVipScroll={() => setActiveTab('plans')}
            freeData={freeDailyData}
            freeLoading={freeDailyLoading}
            onReloadFree={(forceFresh) => void fetchFreeDailyPicks(Boolean(forceFresh))}
            onOpenFreePick={(pick) => handleOpenFreePick(pick)}
          />
        )}

        {activeTab === 'coupons' && (
          <CouponGeneratorView
            sports={sports}
            onSportsChange={(id) => setSports(id)}
            lang={lang}
            isVip={isVip}
            authToken={effectiveAuthToken}
            adminToken={phoneAdminToken}
            vipToken={vipToken}
            phoneToken={phoneToken}
            accountPhone={accountPhone}
            clientId={clientId}
            onRefreshAuthToken={getFreshAuthToken}
            onOpenPlans={() => setActiveTab('plans')}
            onExportVipJson={handleExportVipJson}
            t={t}
          />
        )}

        {activeTab === 'plans' && (
          <PlansView
            isVip={isVip}
            vipExpiresAtMs={effectiveVipExpiresAtMs}
            authToken={effectiveAuthToken}
            userEmail={user?.email ?? accountPhone}
            accountPhone={accountPhone}
            phoneToken={phoneToken}
            clientId={clientId}
            userPayments={mergedUserPayments}
            onVipActivated={handleVipActivated}
            onPaymentSubmitted={async () => {
              await Promise.all([fetchMyServerPayments(), refreshVipStatus(), fetchVipDailyPack(true)]);
            }}
            onSubmitFirestorePayment={handleSubmitFirestorePayment}
            onOpenSettings={() => setActiveTab('settings')}
            onOpenAssistant={() => setAssistantOpen(true)}
            t={t}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsAdminView
            phoneUser={phoneUser}
            emailUser={emailUser}
            onPhoneLogin={handlePhoneLogin}
            onPhoneLogout={handlePhoneLogout}
            user={user}
            authToken={effectiveAuthToken}
            adminToken={phoneAdminToken}
            phoneToken={phoneToken}
            isAdmin={isAdmin}
            isVip={isVip}
            prefs={prefs}
            onUpdatePrefs={handleUpdatePrefs}
            notifPermission={notifPermission}
            onRequestNotifPermission={handleRequestNotifPermission}
            onOpenPlans={() => setActiveTab('plans')}
            adminPayments={adminPayments}
            onReviewPayment={handleReviewPayment}
            onCreateSignalHistory={handleCreateSignalHistory}
            onUpdateSignalStatus={handleUpdateSignalStatus}
            onPurgeSignals={handlePurgeSignals}
            onReplayOnboarding={() => setShowOnboarding(true)}
            globalHistory={globalHistory}
            t={t}
          />
        )}
      </main>

      <MatchDetailPanel
        match={selectedMatch}
        mode={selectedMatchMode}
        autoAnalyze={autoAnalyzeSelected}
        isVip={isVip}
        isAdmin={isAdmin}
        lang={lang}
        authToken={effectiveAuthToken}
        adminToken={phoneAdminToken}
        vipToken={vipToken}
        phoneToken={phoneToken}
        accountPhone={accountPhone}
        clientId={clientId}
        onRefreshAuthToken={getFreshAuthToken}
        isFavorite={selectedMatch ? favoriteIdSet.has(selectedMatch.I) : false}
        onToggleFavorite={toggleFavoriteMatch}
        onSaveToHistory={handleSaveToHistory}
        onQuotaUpdated={refreshVipStatus}
        onRequireVip={() => {
          setSelectedMatch(null);
          setActiveTab('plans');
        }}
        onClose={() => {
          setSelectedMatch(null);
          setAutoAnalyzeSelected(false);
        }}
      />

      <FinishedDetailPanel
        game={selectedFinishedGame}
        isFavorite={selectedFinishedGame ? favoriteIdSet.has(selectedFinishedGame.id) : false}
        isRefreshing={feedLoading || isVerifyingAllSports}
        refreshTick={finishedRefreshTick}
        onRefresh={() => {
          void fetchHomeFeed(homeSubTab, true);
          void verifyAllSportsSnapshots(true);
        }}
        onToggleFavorite={toggleFavoriteMatch}
        onClose={() => setSelectedFinishedGame(null)}
      />

      <LeagueStandingsModal
        target={standingsTarget}
        lang={lang}
        onClose={() => setStandingsTarget(null)}
        onSelectTeam={(teamName) => setSearchQuery(teamName)}
      />

      {!selectedMatch && !selectedFinishedGame && !assistantOpen && !standingsTarget && (
        <button
          type="button"
          onClick={() => setAssistantOpen(true)}
          aria-label="Ouvrir l'assistant client"
          className="fixed bottom-20 md:bottom-5 right-4 z-30 inline-flex items-center gap-2 px-3.5 py-2.5 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs shadow-lg border border-amber-500/60 transition-transform active:scale-95"
        >
          <Bot className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Assistant</span>
        </button>
      )}

      <ClientAssistantModal
        open={assistantOpen}
        onClose={() => setAssistantOpen(false)}
        onNavigateTab={(tab) => setActiveTab(tab)}
        activeTab={activeTab}
        lang={lang}
        authToken={effectiveAuthToken}
        adminToken={phoneAdminToken}
        vipToken={vipToken}
        phoneToken={phoneToken}
        accountPhone={accountPhone}
        clientId={clientId}
      />
    </div>
  );
}
