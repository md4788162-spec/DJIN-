export interface MatchStatItem {
  ID: number;
  S1: string;
  S2: string;
  N: string;
}

export interface PeriodScoreEntry {
  Key: number;
  Value?: {
    S1?: number;
    S2?: number;
    NF?: string;
  };
}

export interface MatchScoreContainer {
  FS?: {
    S1?: number;
    S2?: number;
  };
  PS?: PeriodScoreEntry[];
  CP?: number;
  CPS?: string;
  TS?: number;
  TD?: number;
  SLS?: string;
  ST?: Array<{
    Key: number;
    Value?: MatchStatItem[];
  }>;
}

export interface OddEventRaw {
  T: number;
  P?: number;
  C: number;
  CV?: string;
  G: number;
  B?: boolean;
}

export interface WinProbability {
  P1?: number;
  PX?: number;
  P2?: number;
}

export interface LiveMatchRaw {
  I: number;
  L?: string;
  LE?: string;
  O1?: string;
  O2?: string;
  O1E?: string;
  O2E?: string;
  O1IMG?: string[];
  O2IMG?: string[];
  SN?: string;
  SE?: string;
  S?: number;
  WP?: WinProbability;
  SC?: MatchScoreContainer;
  E?: OddEventRaw[];
  [key: string]: unknown;
}

export interface LiveFeedRawResponse {
  Id?: number;
  Success?: boolean;
  Error?: string;
  ErrorCode?: number;
  Guid?: string;
  Value: LiveMatchRaw[];
}

export interface LiveApiPayload {
  fetchedAt: string;
  params: {
    sports: number;
    count: number;
    lng: string;
    tf?: number;
  };
  data: LiveFeedRawResponse;
}

export interface FinishedChampItem {
  id: number;
  name: string;
  sportId: number;
  gamesCount: number;
}

export interface FinishedSubGame {
  title: string;
  score: string;
}

export interface FinishedGameRaw {
  id: number;
  sportId: number;
  champName: string;
  opp1: string;
  opp2: string;
  opp1Images?: string[];
  opp2Images?: string[];
  scoreBase?: string;
  scoreAdd?: string;
  dopInfo?: string;
  dateStart?: number;
  countSubGame?: number;
  subGame?: FinishedSubGame[];
  matchInfos?: Record<string, string>;
  [key: string]: unknown;
}

export interface FinishedFeedData {
  dateFrom: number;
  dateTo: number;
  totalChamps: number;
  champs: FinishedChampItem[];
  items: FinishedGameRaw[];
}

export interface FinishedApiPayload {
  fetchedAt: string;
  params: {
    sports: number;
    lng: string;
    dayOffset: number;
    champId: number | null;
  };
  data: FinishedFeedData;
}

export interface SportOption {
  id: number;
  label: string;
}

export const SPORT_OPTIONS: SportOption[] = [
  { id: 1, label: 'Football' },
  { id: 85, label: 'FIFA Virtuel' },
  { id: 40, label: 'Jeux Virtuels' },
  { id: 3, label: 'Basketball' },
  { id: 4, label: 'Tennis' },
  { id: 2, label: 'Hockey sur glace' },
  { id: 6, label: 'Volleyball' },
  { id: 8, label: 'Handball' },
  { id: 10, label: 'Tennis de table' },
  { id: 276, label: 'SEGA Football' },
  { id: 91, label: 'Basketball Virtuel' },
  { id: 89, label: 'Hockey Virtuel' },
  { id: 94, label: 'Tennis Virtuel' },
];

export const LANG_OPTIONS = [
  { code: 'fr', label: 'Français (fr)' },
  { code: 'en', label: 'English (en)' },
  { code: 'es', label: 'Español (es)' },
  { code: 'de', label: 'Deutsch (de)' },
  { code: 'pt', label: 'Português (pt)' },
];

export const COUNT_OPTIONS = [15, 30, 50, 100];

export const UPCOMING_HORIZON_OPTIONS = [
  { tf: 720, label: '12 heures' },
  { tf: 1440, label: '24 heures' },
  { tf: 10080, label: '7 jours' },
  { tf: 2200000, label: 'Tout' },
];

export function getMatchScore(match: LiveMatchRaw): { s1: number; s2: number } {
  const s1 = typeof match.SC?.FS?.S1 === 'number' ? match.SC.FS.S1 : 0;
  const s2 = typeof match.SC?.FS?.S2 === 'number' ? match.SC.FS.S2 : 0;
  return { s1, s2 };
}

export function getMatchClock(match: LiveMatchRaw): {
  seconds: number;
  minutes: number;
  minuteText: string;
  periodLabel: string;
} {
  const seconds = typeof match.SC?.TS === 'number' ? match.SC.TS : 0;
  const minutes = Math.floor(seconds / 60);
  const periodLabel = match.SC?.CPS || match.SC?.SLS || '';
  const isPreStart = match.SC?.TD === -1 || /début|start|in \d|antes/i.test(periodLabel);
  const minuteText = isPreStart
    ? 'Bientôt'
    : seconds > 0
      ? `${minutes}'`
      : periodLabel
        ? 'Live'
        : "0'";
  return { seconds, minutes, minuteText, periodLabel };
}

export function getMatchStats(match: LiveMatchRaw): MatchStatItem[] {
  const groups = match.SC?.ST;
  if (!Array.isArray(groups) || groups.length === 0) return [];
  const mainGroup = groups.find((g) => g.Key === 0) ?? groups[0];
  return Array.isArray(mainGroup?.Value) ? mainGroup.Value : [];
}

export function formatKickoffTime(unixSeconds?: number): {
  dateLabel: string;
  timeLabel: string;
  relativeLabel: string;
} {
  if (!unixSeconds || !Number.isFinite(unixSeconds)) {
    return { dateLabel: '—', timeLabel: '—', relativeLabel: '' };
  }
  const date = new Date(unixSeconds * 1000);
  const now = new Date();
  const timeLabel = date.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const dateLabel = date.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
  });

  const diffMin = Math.round((date.getTime() - now.getTime()) / 60000);
  let relativeLabel = dateLabel;
  if (diffMin >= 0 && diffMin < 60) {
    relativeLabel = `Dans ${diffMin} min`;
  } else if (diffMin >= 60 && diffMin < 1440 && date.getDate() === now.getDate()) {
    relativeLabel = "Aujourd'hui";
  } else if (diffMin >= 0 && diffMin < 2880) {
    relativeLabel = 'Demain';
  }

  return { dateLabel, timeLabel, relativeLabel };
}

export function getLocalDateKeyFromDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalDateKey(unixSeconds?: number): string {
  if (!unixSeconds || !Number.isFinite(unixSeconds)) return '';
  return getLocalDateKeyFromDate(new Date(unixSeconds * 1000));
}

export function getOffsetDateKey(dayOffset: number): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + dayOffset);
  return getLocalDateKeyFromDate(d);
}

export function formatCalendarDateLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map((n) => Number.parseInt(n, 10));
  if (!y || !m || !d) return dateKey;
  const date = new Date(y, m - 1, d, 12, 0, 0);
  return date.toLocaleDateString('fr-FR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  });
}

export interface FinishedDayOption {
  offset: number;
  label: string;
  dateKey: string;
}

export const FINISHED_DAY_OPTIONS: FinishedDayOption[] = Array.from(
  { length: 8 },
  (_, offset) => {
    const dateKey = getOffsetDateKey(-offset);
    const label =
      offset === 0
        ? "Aujourd'hui"
        : offset === 1
          ? 'Hier'
          : offset === 2
            ? 'Avant-hier'
            : formatCalendarDateLabel(dateKey);
    return { offset, label, dateKey };
  }
);

export function parseScoreBase(scoreBase?: string): { s1: string; s2: string } {
  if (!scoreBase) return { s1: '—', s2: '—' };
  const parts = scoreBase.split(':');
  if (parts.length >= 2) {
    return { s1: parts[0].trim(), s2: parts[1].trim() };
  }
  return { s1: scoreBase, s2: '' };
}

export function getTeamLogoUrl(images?: string[]): string | null {
  if (!Array.isArray(images) || images.length === 0) return null;
  const first = images[0];
  if (typeof first !== 'string' || !first.trim()) return null;
  const normalized = first.trim().replace(/^playerlogo\//i, '');
  return `https://v3.traincdn.com/sfiles/logo_teams/${encodeURIComponent(normalized)}`;
}

export interface ExtractedMarkets {
  oneXTwo: {
    home?: OddEventRaw;
    draw?: OddEventRaw;
    away?: OddEventRaw;
  };
  doubleChance: {
    homeOrDraw?: OddEventRaw;
    homeOrAway?: OddEventRaw;
    drawOrAway?: OddEventRaw;
  };
  total: {
    line?: number;
    over?: OddEventRaw;
    under?: OddEventRaw;
  };
  btts: {
    yes?: OddEventRaw;
    no?: OddEventRaw;
  };
}

export function extractMarkets(match: LiveMatchRaw): ExtractedMarkets {
  const events = Array.isArray(match.E) ? match.E : [];
  const g1 = events.filter((e) => e.G === 1);
  const g8 = events.filter((e) => e.G === 8);
  const g17 = events.filter((e) => e.G === 17);
  const g19 = events.filter((e) => e.G === 19);

  const over = g17.find((e) => e.T === 9);
  const under = g17.find((e) => e.T === 10 && (over ? e.P === over.P : true));

  return {
    oneXTwo: {
      home: g1.find((e) => e.T === 1),
      draw: g1.find((e) => e.T === 2),
      away: g1.find((e) => e.T === 3),
    },
    doubleChance: {
      homeOrDraw: g8.find((e) => e.T === 4),
      homeOrAway: g8.find((e) => e.T === 5),
      drawOrAway: g8.find((e) => e.T === 6),
    },
    total: {
      line: over?.P ?? under?.P,
      over,
      under,
    },
    btts: {
      yes: g19.find((e) => e.T === 180),
      no: g19.find((e) => e.T === 181),
    },
  };
}

export function formatOdds(odd?: OddEventRaw): string {
  if (!odd || typeof odd.C !== 'number') return '—';
  return odd.CV || odd.C.toFixed(2);
}
