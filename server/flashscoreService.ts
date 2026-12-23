import {
  fetchFifaVirtualMatchData,
  isFifaVirtualMatch,
  type FifaTeamStatSnapshot,
  type FifaTournamentCrossTable,
} from './fifaVirtualService.ts';

export interface FlashscoreRecentMatch {
  matchId?: string;
  date: string;
  shortDate: string;
  competition: string;
  homeTeam: string;
  awayTeam: string;
  homeGoals: number;
  awayGoals: number;
  score: string;
  outcome: 'V' | 'N' | 'D';
  isHome: boolean;
}

export interface FlashscoreH2HMatch {
  matchId?: string;
  date: string;
  shortDate: string;
  competition: string;
  homeTeam: string;
  awayTeam: string;
  homeGoals: number;
  awayGoals: number;
  score: string;
  winner: 'home' | 'away' | 'draw';
  badgeForHome: 'V' | 'N' | 'D';
  note: string;
}

export interface FlashscoreStreakItem {
  value: number;
  tone: 'home' | 'away' | 'h2h';
  title: string;
  subtitle: string;
}

export interface FlashscoreStandingRow {
  rank: number;
  team: string;
  logoUrl?: string;
  mj: number;
  wins?: number;
  draws?: number;
  losses?: number;
  goalsFor: number;
  goalsAgainst: number;
  pts: number;
  form?: string;
  zoneLabel?: string;
  zoneColor?: string;
  isHomeTeam?: boolean;
  isAwayTeam?: boolean;
}

export interface FlashscoreLineupPlayer {
  number: number;
  name: string;
  shortName: string;
  fullName?: string;
  position: 'GK' | 'DEF' | 'MID' | 'FWD';
  isGoalkeeper?: boolean;
  isCaptain?: boolean;
  countryCode?: string;
  countryName?: string;
  flagUrl?: string;
  photoUrl?: string;
  rating?: number;
  isBestRating?: boolean;
  goals?: number;
  assists?: number;
  yellowCard?: boolean;
  redCard?: boolean;
  subbedIn?: boolean;
  subbedOut?: boolean;
  eventMinute?: string;
}

export interface FlashscoreAbsentPlayer {
  name: string;
  reason: string;
  countryCode?: string;
  countryName?: string;
  flagUrl?: string;
  photoUrl?: string;
}

export interface FlashscoreLineupsData {
  provider: 'Flashscore';
  isProbable: boolean;
  homeAverageRating?: number;
  awayAverageRating?: number;
  homeFormation: string;
  awayFormation: string;
  homeFormationRows?: number[];
  awayFormationRows?: number[];
  homeCoach: {
    name: string;
    countryCode?: string;
    countryName?: string;
    flagUrl?: string;
  };
  awayCoach: {
    name: string;
    countryCode?: string;
    countryName?: string;
    flagUrl?: string;
  };
  homeXI: FlashscoreLineupPlayer[];
  awayXI: FlashscoreLineupPlayer[];
  homeSubs: FlashscoreLineupPlayer[];
  awaySubs: FlashscoreLineupPlayer[];
  homeAbsents: FlashscoreAbsentPlayer[];
  awayAbsents: FlashscoreAbsentPlayer[];
}

export interface FlashscoreMatchData {
  provider: 'Flashscore';
  providerLabel?: string;
  isFifaVirtual?: boolean;
  fsMatchId: string;
  fsSportId: number;
  leagueName: string;
  homeTeam: string;
  awayTeam: string;
  fetchedAtIso: string;
  homeRecentMatches: FlashscoreRecentMatch[];
  awayRecentMatches: FlashscoreRecentMatch[];
  homeForm5: string;
  awayForm5: string;
  homeForm10?: string;
  awayForm10?: string;
  homeForm10Pts: number;
  awayForm10Pts: number;
  homeForm15Pts: number;
  awayForm15Pts: number;
  headToHead: FlashscoreH2HMatch[];
  h2hTotals: {
    total: number;
    homeWins: number;
    draws: number;
    awayWins: number;
    bttsCount: number;
    over25Count: number;
  };
  activeStreaks: FlashscoreStreakItem[];
  cornersCardsAnalysis?: CornersCardsStreaksSummary;
  zonesLegend: Array<{ label: string; color: string }>;
  standings: {
    overall: FlashscoreStandingRow[];
    home: FlashscoreStandingRow[];
    away: FlashscoreStandingRow[];
    form5: FlashscoreStandingRow[];
    form10: FlashscoreStandingRow[];
    form15: FlashscoreStandingRow[];
  };
  homeSnapshot?: FlashscoreStandingRow;
  awaySnapshot?: FlashscoreStandingRow;
  lineups?: FlashscoreLineupsData;
  fifaTeamStats?: {
    home?: FifaTeamStatSnapshot;
    away?: FifaTeamStatSnapshot;
  };
  crossTable?: FifaTournamentCrossTable;
}

interface FlashscoreDayMatchEntry {
  id: string;
  home: string;
  away: string;
  league: string;
  country: string;
  timestamp: number;
}

const FS_HEADERS = {
  'x-fsign': 'SW9D1eZo',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
};

const FS_GRAPHQL_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
  Origin: 'https://www.flashscore.fr',
  Referer: 'https://www.flashscore.fr/',
};

const DAY_CACHE_TTL_MS = 90 * 1000;
const MATCH_CACHE_TTL_MS = 2 * 60 * 1000;
const LIVE_LINEUPS_CACHE_TTL_MS = 25 * 1000;
const dayMatchesCache = new Map<string, { expiresAt: number; items: FlashscoreDayMatchEntry[] }>();
const inFlightDayMatches = new Map<string, Promise<FlashscoreDayMatchEntry[]>>();
const matchDataCache = new Map<string, { expiresAt: number; data: FlashscoreMatchData }>();
const inFlightMatchData = new Map<string, Promise<FlashscoreMatchData | null>>();

export function mapToFlashscoreSportId(sportId?: number, sportName?: string): number {
  if (sportId === 1 || sportId === 85 || sportId === 276) return 1; // Football
  if (sportId === 3 || sportId === 91) return 3; // Basketball
  if (sportId === 4 || sportId === 94) return 2; // Tennis
  if (sportId === 2 || sportId === 89) return 4; // Hockey
  if (sportId === 8) return 7; // Handball
  if (sportId === 6) return 12; // Volleyball
  if (sportId === 10) return 25; // Table Tennis

  const sn = String(sportName || '').toLowerCase();
  if (/basket/.test(sn)) return 3;
  if (/table|ping/.test(sn)) return 25;
  if (/tennis/.test(sn)) return 2;
  if (/hockey/.test(sn)) return 4;
  if (/hand/.test(sn)) return 7;
  if (/volley/.test(sn)) return 12;
  return 1;
}

function normStr(val: string): string {
  return val
    .replace(/İ/g, 'I')
    .replace(/ı/g, 'i')
    .replace(/[øØ]/g, 'o')
    .replace(/[łŁ]/g, 'l')
    .replace(/ß/g, 'ss')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const CLUB_STOP_WORDS = new Set([
  'fc',
  'cf',
  'sc',
  'as',
  'rc',
  'cd',
  'ud',
  'sd',
  'sv',
  'sk',
  'fk',
  'pfk',
  'pfc',
  'bsc',
  'tsc',
  'vfb',
  'vfl',
  'fsv',
  'ssc',
  'srl',
  'nk',
  'hnk',
  'gnk',
  'bk',
  'ik',
  'if',
  'ss',
  'us',
  'ks',
  'kv',
  'sg',
  'ac',
  'ca',
  'afc',
  'cfc',
  'pbc',
  'bc',
  'club',
  'de',
  'la',
  'el',
  'al',
  'st',
  'saint',
  'town',
  'rovers',
  'wanderers',
  'albion',
  'hotspur',
  'calcio',
  '1',
  '04',
  '19',
]);

const TEAM_ALIASES: Array<[RegExp, string]> = [
  [/\b(club\s+)?atletico(\s+de)?\s+madrid\b/g, 'atletico madrid'],
  [/\batl\.?\s*madrid\b/g, 'atletico madrid'],
  [/\bathletic(\s+club)?(\s+bilbao)?\b/g, 'athletic bilbao'],
  [/\butd\b/g, 'united'],
  [/\bvalence\b/g, 'valencia'],
  [/\bhambourg\b/g, 'hamburger'],
  [/\bfribourg\b/g, 'freiburg'],
  [/\bmayence\b/g, 'mainz'],
  [/\bfrancfort\b/g, 'frankfurt'],
  [/\bcologne\b/g, 'koln'],
  [/\bwerder breme\b/g, 'werder bremen'],
  [/\bbayern munich\b/g, 'bayern'],
  [/\bseville\b/g, 'sevilla'],
  [/\bbarcelone\b/g, 'barcelona'],
  [/\bespanyol\s+barcelon[ae]\b/g, 'espanyol'],
  [/\bparis\s+saint[\s-]+germain\b|\bpsg\b/g, 'paris sg'],
  [/\bman(\.|chester)?\s+city\b/g, 'manchester city'],
  [/\bman(\.|chester)?\s+(utd|united)\b/g, 'manchester united'],
  [/\betoile rouge\b/g, 'crvena zvezda'],
  [/\blondres\b/g, 'london'],
  [/\binter\s+milan\b|\binternazionale\b/g, 'inter'],
  [/\bmilan\s+ac\b/g, 'ac milan'],
  [/\bmilano\b/g, 'milan'],
  [/\bnaples\b/g, 'napoli'],
  [/\brome\b/g, 'roma'],
  [/\blisbonne\b/g, 'lisbon'],
  [/\bathenes\b/g, 'athens'],
  [/\bmoscou\b/g, 'moscow'],
  [/\bmunich\b/g, 'munchen'],
];

function applyTeamAliases(normed: string): string {
  let out = normed;
  for (const [rx, rep] of TEAM_ALIASES) {
    out = out.replace(rx, rep);
  }
  return out.replace(/\s+/g, ' ').trim();
}

function hasRivalOrSquadConflict(ca: string, cb: string): boolean {
  const hasWord = (s: string, w: string) => new RegExp(`\\b${w}\\b`).test(s);
  if ((hasWord(ca, 'real') && (hasWord(cb, 'atletico') || hasWord(cb, 'athletic'))) ||
      (hasWord(cb, 'real') && (hasWord(ca, 'atletico') || hasWord(ca, 'athletic')))) {
    return true;
  }
  if ((hasWord(ca, 'city') && (hasWord(cb, 'united') || hasWord(cb, 'utd'))) ||
      (hasWord(cb, 'city') && (hasWord(ca, 'united') || hasWord(ca, 'utd')))) {
    return true;
  }
  if ((hasWord(ca, 'inter') && hasWord(cb, 'milan')) || (hasWord(cb, 'inter') && hasWord(ca, 'milan'))) {
    return true;
  }
  if ((hasWord(ca, 'espanyol') && !hasWord(cb, 'espanyol')) ||
      (hasWord(cb, 'espanyol') && !hasWord(ca, 'espanyol'))) {
    return true;
  }
  if ((hasWord(ca, 'betis') && !hasWord(cb, 'betis')) ||
      (hasWord(cb, 'betis') && !hasWord(ca, 'betis'))) {
    return true;
  }
  // Prevent matching senior first-team clubs with reserve/youth/women teams (e.g. Atl. Madrid vs Atl. Madrid B / W)
  const squadSuffixRe = /\b(b|c|ii|iii|u19|u20|u21|u23|w|fem|feminine|women|youth)\b/;
  if (squadSuffixRe.test(ca) !== squadSuffixRe.test(cb)) {
    return true;
  }
  return false;
}

function canonicalTokens(name: string): string[] {
  const n = applyTeamAliases(normStr(name));
  const tokens = n.split(/\s+/).filter(Boolean);
  const filtered = tokens.filter((t) => t.length >= 2 && !CLUB_STOP_WORDS.has(t));
  return filtered.length > 0 ? filtered : tokens;
}

function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j];
  }
  return prev[n];
}

function tokenSimilarity(x: string, y: string): number {
  if (x === y) return 1;
  if (x.length >= 4 && y.length >= 4 && (y.startsWith(x) || x.startsWith(y))) return 0.9;
  const maxLen = Math.max(x.length, y.length);
  if (maxLen >= 5) {
    const dist = levenshteinDistance(x, y);
    const sim = 1 - dist / maxLen;
    if (sim >= 0.72) return sim;
  }
  return 0;
}

function matchesAcronym(shortTokens: string[], longTokens: string[]): boolean {
  if (shortTokens.length !== 1 || longTokens.length < 2 || longTokens.length > 5) return false;
  const acr = shortTokens[0];
  if (acr.length < 2 || acr.length > 5) return false;
  const initials = longTokens.map((t) => t[0]).join('');
  return acr === initials;
}

function teamMatchScore(a: string, b: string): number {
  const na = normStr(a);
  const nb = normStr(b);
  if (!na || !nb) return 0;
  if (na === nb) return 100;

  const ca = applyTeamAliases(na);
  const cb = applyTeamAliases(nb);
  if (ca === cb) return 96;
  if (hasRivalOrSquadConflict(ca, cb)) return 0;

  const ta = canonicalTokens(a);
  const tb = canonicalTokens(b);
  if (ta.length === 0 || tb.length === 0) return 0;

  if (ca.length >= 4 && cb.length >= 4 && (ca.includes(cb) || cb.includes(ca))) {
    const shorter = ta.length <= tb.length ? ta : tb;
    const longer = ta.length <= tb.length ? tb : ta;
    if (shorter.every((t) => longer.some((l) => tokenSimilarity(t, l) >= 0.85))) {
      return 88;
    }
  }

  // Acronym match (e.g. "KCB" <-> "Kenya Commercial Bank SC")
  if (matchesAcronym(ta, tb) || matchesAcronym(tb, ta)) {
    return 78;
  }

  // Exact/fuzzy canonical token subset when 1xBet adds a city name (e.g. "Sabah Baku" <-> "Sabah FC")
  const shorterT = ta.length <= tb.length ? ta : tb;
  const longerT = ta.length <= tb.length ? tb : ta;
  if (
    shorterT.length >= 1 &&
    shorterT.every((s) => s.length >= 4 && longerT.some((l) => tokenSimilarity(s, l) >= 0.9))
  ) {
    return shorterT.length === longerT.length ? 88 : 66;
  }

  let simSum = 0;
  const used = new Set<number>();
  for (const x of ta) {
    let bestSim = 0;
    let bestIdx = -1;
    for (let j = 0; j < tb.length; j++) {
      if (used.has(j)) continue;
      const sim = tokenSimilarity(x, tb[j]);
      if (sim > bestSim) {
        bestSim = sim;
        bestIdx = j;
      }
    }
    if (bestIdx >= 0 && bestSim >= 0.72) {
      used.add(bestIdx);
      simSum += bestSim;
    }
  }
  if (simSum === 0) return 0;
  return Math.round((simSum / Math.max(ta.length, tb.length)) * 84);
}

function extractField(block: string, code: string): string | undefined {
  const marker = `${code}÷`;
  const idx = block.indexOf(marker);
  if (idx === -1) return undefined;
  const start = idx + marker.length;
  const end = block.indexOf('¬', start);
  const val = end === -1 ? block.slice(start) : block.slice(start, end);
  return val.trim() || undefined;
}

async function fetchFlashscoreDayMatches(
  fsSportId: number,
  dayOffset: number
): Promise<FlashscoreDayMatchEntry[]> {
  const key = `${fsSportId}:${dayOffset}`;
  const cached = dayMatchesCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.items;
  }

  const inflight = inFlightDayMatches.get(key);
  if (inflight) return inflight;

  const task = (async (): Promise<FlashscoreDayMatchEntry[]> => {
    try {
      let txt = '';
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const res = await fetch(
            `https://local-global.flashscore.ninja/2/x/feed/f_${fsSportId}_${dayOffset}_1_fr_1`,
            { headers: FS_HEADERS, signal: AbortSignal.timeout(6500) }
          );
          if (res.ok) {
            const candidate = await res.text();
            if (candidate && candidate.length >= 20) {
              txt = candidate;
              break;
            }
          }
        } catch {
          // Retry once on transient network hiccup
        }
      }
      if (!txt || txt.length < 20) return [];

      const items: FlashscoreDayMatchEntry[] = [];
      const leagueBlocks = txt.split('~ZA÷');
      for (const lb of leagueBlocks.slice(1)) {
        const leagueHeader = lb.split('~AA÷')[0];
        const leagueRaw = leagueHeader.split('¬')[0] || '';
        const country = extractField(leagueHeader, 'ZY') || '';
        const leagueClean = leagueRaw.includes(':')
          ? leagueRaw.split(':').slice(1).join(':').trim()
          : leagueRaw.trim();

        const matchBlocks = lb.split('~AA÷').slice(1);
        for (const mb of matchBlocks) {
          const id = mb.split('¬')[0]?.trim();
          const home = extractField(mb, 'AE') || extractField(mb, 'FH');
          const away = extractField(mb, 'AF') || extractField(mb, 'FK');
          const tsRaw = Number(extractField(mb, 'AD') || 0);
          if (!id || !home || !away) continue;
          items.push({
            id,
            home,
            away,
            league: leagueClean || leagueRaw,
            country,
            timestamp: Number.isFinite(tsRaw) ? tsRaw : 0,
          });
        }
      }

      if (items.length > 0) {
        dayMatchesCache.set(key, { expiresAt: Date.now() + DAY_CACHE_TTL_MS, items });
      }
      return items;
    } catch {
      return [];
    } finally {
      inFlightDayMatches.delete(key);
    }
  })();

  inFlightDayMatches.set(key, task);
  return task;
}

function getPreferredDayOffsets(kickoffUnix?: number): number[] {
  if (kickoffUnix && Number.isFinite(kickoffUnix) && kickoffUnix > 1_600_000_000) {
    const nowDay = Math.floor(Date.now() / 86400000);
    const matchDay = Math.floor((kickoffUnix * 1000) / 86400000);
    const diff = Math.max(-2, Math.min(4, matchDay - nowDay));
    const ordered = [diff, 0, 1, -1, 2, 3];
    return Array.from(new Set(ordered));
  }
  return [0, 1, -1, 2, 3];
}

async function findFlashscoreMatch(params: {
  fsSportId: number;
  homeTeam: string;
  awayTeam: string;
  homeTeamEn?: string;
  awayTeamEn?: string;
  kickoffUnix?: number;
}): Promise<FlashscoreDayMatchEntry | null> {
  const homeCandidates = Array.from(
    new Set([params.homeTeam, params.homeTeamEn].filter((s): s is string => Boolean(s && s.trim())))
  );
  const awayCandidates = Array.from(
    new Set([params.awayTeam, params.awayTeamEn].filter((s): s is string => Boolean(s && s.trim())))
  );
  if (homeCandidates.length === 0 || awayCandidates.length === 0) return null;

  const offsets = getPreferredDayOffsets(params.kickoffUnix);
  // Check primary 3 day offsets first in parallel, then remaining offsets if not found
  const batches = [offsets.slice(0, 3), offsets.slice(3, 6)];

  for (const batch of batches) {
    if (batch.length === 0) continue;
    const lists = await Promise.all(batch.map((d) => fetchFlashscoreDayMatches(params.fsSportId, d)));
    let best: { entry: FlashscoreDayMatchEntry; score: number } | null = null;
    let bestRelaxed: { entry: FlashscoreDayMatchEntry; score: number } | null = null;
    const uniqueOneSideMatches: FlashscoreDayMatchEntry[] = [];

    for (const entries of lists) {
      for (const item of entries) {
        let bestH = 0;
        let bestA = 0;
        for (const hc of homeCandidates) bestH = Math.max(bestH, teamMatchScore(hc, item.home));
        for (const ac of awayCandidates) bestA = Math.max(bestA, teamMatchScore(ac, item.away));

        const diffSec =
          params.kickoffUnix && item.timestamp > 0
            ? Math.abs(params.kickoffUnix - item.timestamp)
            : Infinity;
        let bonus = 0;
        if (diffSec <= 7200) bonus = 8;
        else if (diffSec <= 86400) bonus = 3;

        // Tier 1: strong match on both sides
        if (bestH >= 62 && bestA >= 62) {
          const total = bestH + bestA + bonus;
          if (!best || total > best.score) {
            best = { entry: item, score: total };
          }
          continue;
        }

        // Swapped order check for neutral-venue cup ties (e.g. Super Cup)
        let swapH = 0;
        let swapA = 0;
        for (const hc of homeCandidates) swapH = Math.max(swapH, teamMatchScore(hc, item.away));
        for (const ac of awayCandidates) swapA = Math.max(swapA, teamMatchScore(ac, item.home));
        if (swapH >= 78 && swapA >= 78 && diffSec <= 86400) {
          const total = swapH + swapA + bonus - 2;
          if (!best || total > best.score) {
            best = { entry: { ...item, home: item.away, away: item.home }, score: total };
          }
          continue;
        }

        // Tier 2: one strong side + one partial side with close kickoff and no rival/squad conflict
        if (
          diffSec <= 7200 &&
          ((bestH >= 75 && bestA >= 35) || (bestA >= 75 && bestH >= 35)) &&
          !hasRivalOrSquadConflict(applyTeamAliases(normStr(homeCandidates[0])), applyTeamAliases(normStr(item.home))) &&
          !hasRivalOrSquadConflict(applyTeamAliases(normStr(awayCandidates[0])), applyTeamAliases(normStr(item.away)))
        ) {
          const total = bestH + bestA + bonus;
          if (!bestRelaxed || total > bestRelaxed.score) {
            bestRelaxed = { entry: item, score: total };
          }
          continue;
        }

        // Tier 3: exact/tight kickoff (<= 30m) + strong unique match on one side (handles translated names like Hanoi Police <-> Cong An Ha Noi)
        if (
          diffSec <= 1800 &&
          ((bestH >= 82 && !hasRivalOrSquadConflict(applyTeamAliases(normStr(awayCandidates[0])), applyTeamAliases(normStr(item.away)))) ||
            (bestA >= 82 && !hasRivalOrSquadConflict(applyTeamAliases(normStr(homeCandidates[0])), applyTeamAliases(normStr(item.home)))))
        ) {
          uniqueOneSideMatches.push(item);
        }
      }
    }

    if (best) return best.entry;
    if (bestRelaxed) return bestRelaxed.entry;
    if (uniqueOneSideMatches.length === 1) return uniqueOneSideMatches[0];
  }
  return null;
}

function formatDateDdMmYyyy(unixSeconds: number): { full: string; short: string } {
  if (!unixSeconds || !Number.isFinite(unixSeconds)) {
    return { full: '—', short: '—' };
  }
  const d = new Date(unixSeconds * 1000);
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = d.getUTCFullYear();
  const yy = String(yyyy).slice(-2);
  return {
    full: `${dd}-${mm}-${yyyy}`,
    short: `${mm}/${yy}`,
  };
}

function parseScorePair(kl?: string): { home: number; away: number } | null {
  if (!kl) return null;
  const clean = kl.replace(/\([^)]*\)/g, '').trim();
  const m = clean.match(/(\d+)\s*[:\-–]\s*(\d+)/);
  if (!m) return null;
  const h = Number.parseInt(m[1], 10);
  const a = Number.parseInt(m[2], 10);
  if (!Number.isFinite(h) || !Number.isFinite(a)) return null;
  return { home: h, away: a };
}

function mapWisOutcome(wis?: string): 'V' | 'N' | 'D' | null {
  const w = (wis || '').trim().toLowerCase();
  if (w === 'w' || w === 'wo') return 'V';
  if (w === 'd') return 'N';
  if (w === 'l' || w === 'lo') return 'D';
  return null;
}

function parseHhMatchesSection(
  rawSection: string,
  targetTeamCandidates: string[]
): FlashscoreRecentMatch[] {
  const out: FlashscoreRecentMatch[] = [];
  const rows = rawSection.split('~KC÷').slice(1);
  for (const r of rows) {
    const ts = Number(r.split('¬')[0] || 0);
    const comp = extractField(r, 'KF') || '';
    const home = (extractField(r, 'FH') || extractField(r, 'KJ') || '').replace(/^\*/, '').trim();
    const away = (extractField(r, 'FK') || extractField(r, 'KK') || '').replace(/^\*/, '').trim();
    const scorePair = parseScorePair(extractField(r, 'KL'));
    if (!home || !away || !scorePair) continue;

    const ks = extractField(r, 'KS');
    const isHome =
      ks === 'home'
        ? true
        : ks === 'away'
          ? false
          : targetTeamCandidates.some((t) => teamMatchScore(t, home) >= teamMatchScore(t, away));

    let outcome = mapWisOutcome(extractField(r, 'WIS'));
    if (!outcome) {
      const myG = isHome ? scorePair.home : scorePair.away;
      const oppG = isHome ? scorePair.away : scorePair.home;
      outcome = myG > oppG ? 'V' : myG < oppG ? 'D' : 'N';
    }

    const dates = formatDateDdMmYyyy(ts);
    const matchId = extractField(r, 'KP')?.trim() || undefined;
    out.push({
      matchId,
      date: dates.full,
      shortDate: dates.short,
      competition: comp,
      homeTeam: home,
      awayTeam: away,
      homeGoals: scorePair.home,
      awayGoals: scorePair.away,
      score: `${scorePair.home} - ${scorePair.away}`,
      outcome,
      isHome,
    });
  }
  return out;
}

function parseH2HSection(
  rawSection: string,
  currentHomeCandidates: string[],
  currentAwayCandidates: string[]
): FlashscoreH2HMatch[] {
  const out: FlashscoreH2HMatch[] = [];
  const rows = rawSection.split('~KC÷').slice(1);
  for (const r of rows) {
    const ts = Number(r.split('¬')[0] || 0);
    const comp = extractField(r, 'KF') || '';
    const home = (extractField(r, 'FH') || extractField(r, 'KJ') || '').replace(/^\*/, '').trim();
    const away = (extractField(r, 'FK') || extractField(r, 'KK') || '').replace(/^\*/, '').trim();
    const scorePair = parseScorePair(extractField(r, 'KL'));
    if (!home || !away || !scorePair) continue;

    let winner: 'home' | 'away' | 'draw' = 'draw';
    if (scorePair.home !== scorePair.away) {
      const winnerTeamName = scorePair.home > scorePair.away ? home : away;
      const scoreVsCurrentHome = Math.max(
        0,
        ...currentHomeCandidates.map((c) => teamMatchScore(c, winnerTeamName))
      );
      const scoreVsCurrentAway = Math.max(
        0,
        ...currentAwayCandidates.map((c) => teamMatchScore(c, winnerTeamName))
      );
      if (scoreVsCurrentHome >= scoreVsCurrentAway && scoreVsCurrentHome >= 45) {
        winner = 'home';
      } else if (scoreVsCurrentAway > scoreVsCurrentHome && scoreVsCurrentAway >= 45) {
        winner = 'away';
      } else {
        winner = scorePair.home > scorePair.away ? 'home' : 'away';
      }
    }

    const badgeForHome: 'V' | 'N' | 'D' =
      winner === 'home' ? 'V' : winner === 'away' ? 'D' : 'N';
    const dates = formatDateDdMmYyyy(ts);
    const matchId = extractField(r, 'KP')?.trim() || undefined;
    out.push({
      matchId,
      date: dates.full,
      shortDate: dates.short,
      competition: comp,
      homeTeam: home,
      awayTeam: away,
      homeGoals: scorePair.home,
      awayGoals: scorePair.away,
      score: `${scorePair.home} - ${scorePair.away}`,
      winner,
      badgeForHome,
      note: comp,
    });
  }
  return out;
}

export interface CornersCardsStreakLine {
  market: 'corners' | 'yellowCards';
  scope: 'home' | 'away' | 'h2h';
  teamLabel: string;
  label: string;
  hits: number;
  total: number;
  pct: number;
  line: number;
  direction: 'over' | 'under';
}

export interface CornersCardsTeamAverage {
  sampleSize: number;
  avgTotalCorners: number;
  avgTeamCorners: number;
  avgTotalYellowCards: number;
  avgTeamYellowCards: number;
  avgTotalFouls: number;
  avgTeamFouls: number;
}

export interface CornersCardsStreaksSummary {
  source: string;
  homeTeam: string;
  awayTeam: string;
  homeSample: number;
  awaySample: number;
  h2hSample: number;
  homeAvg: CornersCardsTeamAverage;
  awayAvg: CornersCardsTeamAverage;
  h2hAvg: {
    sampleSize: number;
    avgTotalCorners: number;
    avgTotalYellowCards: number;
    avgTotalFouls: number;
  };
  homeStreaks: CornersCardsStreakLine[];
  awayStreaks: CornersCardsStreakLine[];
  h2hStreaks: CornersCardsStreakLine[];
  recommendedCornersLine: string;
  recommendedYellowCardsLine: string;
  recommendedFoulsLine: string;
}

interface MatchBoxDisciplineStats {
  homeCorners: number | null;
  awayCorners: number | null;
  homeYellow: number | null;
  awayYellow: number | null;
  homeFouls: number | null;
  awayFouls: number | null;
}

const boxStatsCache = new Map<string, { expiresAt: number; stats: MatchBoxDisciplineStats | null }>();
const BOX_STATS_TTL_MS = 6 * 60 * 60 * 1000;

function parseMatchBoxDisciplineStats(raw: string): MatchBoxDisciplineStats | null {
  if (!raw || raw.length < 20) return null;
  // Isolate full-match section (before 1st Half / 2nd Half period breakdowns)
  const sections = raw.split('~SE÷');
  const fullMatch =
    sections.find((s) => /^match¬/i.test(s.trim())) ||
    sections.find((s) => s.includes('Corner kicks') || s.includes('Yellow cards')) ||
    raw;
  const rows = fullMatch.split('~SD÷').slice(1);
  let homeCorners: number | null = null;
  let awayCorners: number | null = null;
  let homeYellow: number | null = null;
  let awayYellow: number | null = null;
  let homeFouls: number | null = null;
  let awayFouls: number | null = null;

  const parsePair = (row: string): [number, number] | null => {
    const sh = extractField(row, 'SH');
    const si = extractField(row, 'SI');
    if (sh === undefined || si === undefined) return null;
    const h = Number.parseInt(sh.replace(/[^\d]/g, ''), 10);
    const a = Number.parseInt(si.replace(/[^\d]/g, ''), 10);
    if (!Number.isFinite(h) || !Number.isFinite(a)) return null;
    return [h, a];
  };

  for (const row of rows) {
    const label = (extractField(row, 'SG') || '').toLowerCase();
    if (!label) continue;
    if (homeCorners === null && (label.includes('corner kick') || label === 'corners' || label.includes('corner'))) {
      const p = parsePair(row);
      if (p) {
        homeCorners = p[0];
        awayCorners = p[1];
      }
    } else if (homeYellow === null && (label.includes('yellow card') || label.includes('cartons jaunes'))) {
      const p = parsePair(row);
      if (p) {
        homeYellow = p[0];
        awayYellow = p[1];
      }
    } else if (homeFouls === null && (label === 'fouls' || label.includes('fautes'))) {
      const p = parsePair(row);
      if (p) {
        homeFouls = p[0];
        awayFouls = p[1];
      }
    }
  }

  if (homeCorners === null && homeYellow === null && homeFouls === null) {
    return null;
  }
  return { homeCorners, awayCorners, homeYellow, awayYellow, homeFouls, awayFouls };
}

async function fetchMatchBoxDisciplineStats(
  fsSportId: number,
  matchId: string
): Promise<MatchBoxDisciplineStats | null> {
  const key = `${fsSportId}:${matchId}`;
  const cached = boxStatsCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.stats;
  }
  try {
    const r = await fetch(`https://local-global.flashscore.ninja/2/x/feed/df_st_${fsSportId}_${matchId}`, {
      headers: FS_HEADERS,
      signal: AbortSignal.timeout(2400),
    });
    if (!r.ok) {
      boxStatsCache.set(key, { expiresAt: Date.now() + 15 * 60 * 1000, stats: null });
      return null;
    }
    const txt = await r.text();
    const parsed = parseMatchBoxDisciplineStats(txt);
    boxStatsCache.set(key, { expiresAt: Date.now() + BOX_STATS_TTL_MS, stats: parsed });
    return parsed;
  } catch {
    return null;
  }
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function pickBestStreakLine(params: {
  values: number[];
  lines: number[];
  market: 'corners' | 'yellowCards';
  scope: 'home' | 'away' | 'h2h';
  teamLabel: string;
}): CornersCardsStreakLine | null {
  if (params.values.length < 3) return null;
  const total = params.values.length;
  const unit = params.market === 'corners' ? 'corners' : 'cartons';
  const candidates: CornersCardsStreakLine[] = [];

  for (const line of params.lines) {
    const underHits = params.values.filter((v) => v < line).length;
    const overHits = params.values.filter((v) => v > line).length;
    if (underHits / total >= 0.6) {
      candidates.push({
        market: params.market,
        scope: params.scope,
        teamLabel: params.teamLabel,
        label: `Moins de ${line} ${unit}`,
        hits: underHits,
        total,
        pct: Math.round((underHits / total) * 100),
        line,
        direction: 'under',
      });
    }
    if (overHits / total >= 0.6) {
      candidates.push({
        market: params.market,
        scope: params.scope,
        teamLabel: params.teamLabel,
        label: `Plus de ${line} ${unit}`,
        hits: overHits,
        total,
        pct: Math.round((overHits / total) * 100),
        line,
        direction: 'over',
      });
    }
  }

  if (candidates.length === 0) return null;
  const preferredLine = params.market === 'corners' ? 10.5 : 4.5;
  candidates.sort((a, b) => {
    const pctDiff = b.pct - a.pct;
    if (Math.abs(pctDiff) >= 10) return pctDiff;
    const aDist = Math.abs(a.line - preferredLine);
    const bDist = Math.abs(b.line - preferredLine);
    if (aDist !== bDist) return aDist - bDist;
    return b.hits - a.hits;
  });
  return candidates[0];
}

async function computeCornersCardsStreaks(params: {
  fsSportId: number;
  homeTeam: string;
  awayTeam: string;
  homeRecent: FlashscoreRecentMatch[];
  awayRecent: FlashscoreRecentMatch[];
  h2h: FlashscoreH2HMatch[];
}): Promise<CornersCardsStreaksSummary | undefined> {
  if (params.fsSportId !== 1) return undefined;

  const homeSlice = params.homeRecent.slice(0, 10).filter((m) => Boolean(m.matchId));
  const awaySlice = params.awayRecent.slice(0, 10).filter((m) => Boolean(m.matchId));
  const h2hSlice = params.h2h.slice(0, 8).filter((m) => Boolean(m.matchId));

  const uniqueIds = Array.from(
    new Set([
      ...homeSlice.map((m) => m.matchId!),
      ...awaySlice.map((m) => m.matchId!),
      ...h2hSlice.map((m) => m.matchId!),
    ])
  );
  if (uniqueIds.length === 0) return undefined;

  const statsMap = new Map<string, MatchBoxDisciplineStats>();
  await Promise.all(
    uniqueIds.map(async (id) => {
      const s = await fetchMatchBoxDisciplineStats(params.fsSportId, id);
      if (s) statsMap.set(id, s);
    })
  );

  const summarizeTeam = (
    matches: FlashscoreRecentMatch[]
  ): {
    avg: CornersCardsTeamAverage;
    cornerTotals: number[];
    yellowTotals: number[];
  } => {
    const cornerTotals: number[] = [];
    const teamCorners: number[] = [];
    const yellowTotals: number[] = [];
    const teamYellows: number[] = [];
    const foulTotals: number[] = [];
    const teamFouls: number[] = [];

    for (const m of matches) {
      if (!m.matchId) continue;
      const st = statsMap.get(m.matchId);
      if (!st) continue;
      if (st.homeCorners !== null && st.awayCorners !== null) {
        cornerTotals.push(st.homeCorners + st.awayCorners);
        teamCorners.push(m.isHome ? st.homeCorners : st.awayCorners);
      }
      if (st.homeYellow !== null && st.awayYellow !== null) {
        yellowTotals.push(st.homeYellow + st.awayYellow);
        teamYellows.push(m.isHome ? st.homeYellow : st.awayYellow);
      }
      if (st.homeFouls !== null && st.awayFouls !== null) {
        foulTotals.push(st.homeFouls + st.awayFouls);
        teamFouls.push(m.isHome ? st.homeFouls : st.awayFouls);
      }
    }

    const avgOf = (arr: number[]) =>
      arr.length > 0 ? round1(arr.reduce((a, b) => a + b, 0) / arr.length) : 0;

    return {
      avg: {
        sampleSize: Math.max(cornerTotals.length, yellowTotals.length, foulTotals.length),
        avgTotalCorners: avgOf(cornerTotals),
        avgTeamCorners: avgOf(teamCorners),
        avgTotalYellowCards: avgOf(yellowTotals),
        avgTeamYellowCards: avgOf(teamYellows),
        avgTotalFouls: avgOf(foulTotals),
        avgTeamFouls: avgOf(teamFouls),
      },
      cornerTotals,
      yellowTotals,
    };
  };

  const homeData = summarizeTeam(homeSlice);
  const awayData = summarizeTeam(awaySlice);

  const h2hCornerTotals: number[] = [];
  const h2hYellowTotals: number[] = [];
  const h2hFoulTotals: number[] = [];
  for (const m of h2hSlice) {
    if (!m.matchId) continue;
    const st = statsMap.get(m.matchId);
    if (!st) continue;
    if (st.homeCorners !== null && st.awayCorners !== null) {
      h2hCornerTotals.push(st.homeCorners + st.awayCorners);
    }
    if (st.homeYellow !== null && st.awayYellow !== null) {
      h2hYellowTotals.push(st.homeYellow + st.awayYellow);
    }
    if (st.homeFouls !== null && st.awayFouls !== null) {
      h2hFoulTotals.push(st.homeFouls + st.awayFouls);
    }
  }

  const totalSamples = homeData.avg.sampleSize + awayData.avg.sampleSize + Math.max(h2hCornerTotals.length, h2hYellowTotals.length);
  if (totalSamples < 3) return undefined;

  const avgOf = (arr: number[]) =>
    arr.length > 0 ? round1(arr.reduce((a, b) => a + b, 0) / arr.length) : 0;

  const cornerLines = [8.5, 9.5, 10.5, 11.5];
  const yellowLines = [3.5, 4.5, 5.5];

  const homeStreaks = [
    pickBestStreakLine({
      values: homeData.cornerTotals,
      lines: cornerLines,
      market: 'corners',
      scope: 'home',
      teamLabel: params.homeTeam,
    }),
    pickBestStreakLine({
      values: homeData.yellowTotals,
      lines: yellowLines,
      market: 'yellowCards',
      scope: 'home',
      teamLabel: params.homeTeam,
    }),
  ].filter((x): x is CornersCardsStreakLine => Boolean(x));

  const awayStreaks = [
    pickBestStreakLine({
      values: awayData.cornerTotals,
      lines: cornerLines,
      market: 'corners',
      scope: 'away',
      teamLabel: params.awayTeam,
    }),
    pickBestStreakLine({
      values: awayData.yellowTotals,
      lines: yellowLines,
      market: 'yellowCards',
      scope: 'away',
      teamLabel: params.awayTeam,
    }),
  ].filter((x): x is CornersCardsStreakLine => Boolean(x));

  const h2hStreaks = [
    pickBestStreakLine({
      values: h2hYellowTotals,
      lines: yellowLines,
      market: 'yellowCards',
      scope: 'h2h',
      teamLabel: 'Face à face',
    }),
    pickBestStreakLine({
      values: h2hCornerTotals,
      lines: cornerLines,
      market: 'corners',
      scope: 'h2h',
      teamLabel: 'Face à face',
    }),
  ].filter((x): x is CornersCardsStreakLine => Boolean(x));

  const blendAvg = (vals: Array<{ v: number; w: number }>): number => {
    const valid = vals.filter((x) => x.v > 0 && x.w > 0);
    if (valid.length === 0) return 0;
    const sumW = valid.reduce((a, b) => a + b.w, 0);
    return round1(valid.reduce((a, b) => a + b.v * b.w, 0) / sumW);
  };

  const projCorners = blendAvg([
    { v: homeData.avg.avgTotalCorners, w: 0.4 },
    { v: awayData.avg.avgTotalCorners, w: 0.4 },
    { v: avgOf(h2hCornerTotals), w: h2hCornerTotals.length >= 3 ? 0.3 : 0 },
  ]);
  const projYellow = blendAvg([
    { v: homeData.avg.avgTotalYellowCards, w: 0.4 },
    { v: awayData.avg.avgTotalYellowCards, w: 0.4 },
    { v: avgOf(h2hYellowTotals), w: h2hYellowTotals.length >= 3 ? 0.35 : 0 },
  ]);
  const projFouls = blendAvg([
    { v: homeData.avg.avgTotalFouls, w: 0.45 },
    { v: awayData.avg.avgTotalFouls, w: 0.45 },
    { v: avgOf(h2hFoulTotals), w: h2hFoulTotals.length >= 3 ? 0.25 : 0 },
  ]);

  const bestCornersStreak =
    h2hStreaks.find((s) => s.market === 'corners') ||
    homeStreaks.find((s) => s.market === 'corners') ||
    awayStreaks.find((s) => s.market === 'corners');
  const bestYellowStreak =
    h2hStreaks.find((s) => s.market === 'yellowCards') ||
    homeStreaks.find((s) => s.market === 'yellowCards') ||
    awayStreaks.find((s) => s.market === 'yellowCards');

  const recommendedCornersLine = bestCornersStreak
    ? bestCornersStreak.label
    : projCorners > 0
      ? projCorners >= 10.2
        ? 'Plus de 9.5 corners'
        : 'Moins de 10.5 corners'
      : 'Moins de 10.5 corners';

  const recommendedYellowCardsLine = bestYellowStreak
    ? `${bestYellowStreak.label} jaunes`
    : projYellow > 0
      ? projYellow >= 4.2
        ? 'Plus de 3.5 cartons jaunes'
        : 'Moins de 4.5 cartons jaunes'
      : 'Moins de 4.5 cartons jaunes';

  const recommendedFoulsLine =
    projFouls > 0
      ? projFouls >= 24.5
        ? 'Plus de 23.5 fautes'
        : projFouls >= 21.5
          ? 'Plus de 20.5 fautes'
          : 'Moins de 23.5 fautes'
      : 'Moins de 24.5 fautes';

  return {
    source: 'Flashscore Temps Réel',
    homeTeam: params.homeTeam,
    awayTeam: params.awayTeam,
    homeSample: homeData.avg.sampleSize,
    awaySample: awayData.avg.sampleSize,
    h2hSample: Math.max(h2hCornerTotals.length, h2hYellowTotals.length, h2hFoulTotals.length),
    homeAvg: homeData.avg,
    awayAvg: awayData.avg,
    h2hAvg: {
      sampleSize: Math.max(h2hCornerTotals.length, h2hYellowTotals.length, h2hFoulTotals.length),
      avgTotalCorners: avgOf(h2hCornerTotals),
      avgTotalYellowCards: avgOf(h2hYellowTotals),
      avgTotalFouls: avgOf(h2hFoulTotals),
    },
    homeStreaks,
    awayStreaks,
    h2hStreaks,
    recommendedCornersLine,
    recommendedYellowCardsLine,
    recommendedFoulsLine,
  };
}

function computeActiveStreaks(params: {
  homeTeam: string;
  awayTeam: string;
  homeRecent: FlashscoreRecentMatch[];
  awayRecent: FlashscoreRecentMatch[];
  h2h: FlashscoreH2HMatch[];
}): FlashscoreStreakItem[] {
  const streaks: FlashscoreStreakItem[] = [];

  const countLeading = (
    list: FlashscoreRecentMatch[],
    pred: (m: FlashscoreRecentMatch) => boolean
  ): number => {
    let c = 0;
    for (const m of list) {
      if (pred(m)) c += 1;
      else break;
    }
    return c;
  };

  const getMyGoals = (m: FlashscoreRecentMatch) => (m.isHome ? m.homeGoals : m.awayGoals);

  const homeWinStreak = countLeading(params.homeRecent, (m) => m.outcome === 'V');
  const homeUnbeatenStreak = countLeading(params.homeRecent, (m) => m.outcome !== 'D');
  const homeScoringStreak = countLeading(params.homeRecent, (m) => getMyGoals(m) > 0);
  const homeLossStreak = countLeading(params.homeRecent, (m) => m.outcome === 'D');

  if (homeWinStreak >= 3) {
    streaks.push({
      value: homeWinStreak,
      tone: 'home',
      title: `${params.homeTeam} reste sur ${homeWinStreak} victoires consécutives`,
      subtitle: 'Série en cours',
    });
  } else if (homeScoringStreak >= 3) {
    streaks.push({
      value: homeScoringStreak,
      tone: 'home',
      title: `${params.homeTeam} marque depuis ${homeScoringStreak} matchs`,
      subtitle: 'Série en cours',
    });
  } else if (homeUnbeatenStreak >= 3) {
    streaks.push({
      value: homeUnbeatenStreak,
      tone: 'home',
      title: `${params.homeTeam} invaincu depuis ${homeUnbeatenStreak} matchs`,
      subtitle: 'Série en cours',
    });
  } else if (homeLossStreak >= 3) {
    streaks.push({
      value: homeLossStreak,
      tone: 'home',
      title: `${params.homeTeam} reste sur ${homeLossStreak} défaites de suite`,
      subtitle: 'Série en cours',
    });
  }

  const h2h10 = params.h2h.slice(0, 10);
  if (h2h10.length >= 3) {
    const bttsCount = h2h10.filter((m) => m.homeGoals > 0 && m.awayGoals > 0).length;
    const over25Count = h2h10.filter((m) => m.homeGoals + m.awayGoals >= 3).length;
    const homeUnbeatenH2H = (() => {
      let c = 0;
      for (const m of h2h10) {
        if (m.winner !== 'away') c += 1;
        else break;
      }
      return c;
    })();
    if (homeUnbeatenH2H >= 4) {
      streaks.push({
        value: homeUnbeatenH2H,
        tone: 'h2h',
        title: `${params.homeTeam} invaincu sur les ${homeUnbeatenH2H} derniers H2H`,
        subtitle: 'Historique direct',
      });
    } else if (bttsCount >= Math.ceil(h2h10.length * 0.5)) {
      streaks.push({
        value: bttsCount,
        tone: 'h2h',
        title: `${bttsCount} des ${h2h10.length} derniers H2H avec les deux qui marquent`,
        subtitle: 'Historique direct',
      });
    } else if (over25Count >= Math.ceil(h2h10.length * 0.5)) {
      streaks.push({
        value: over25Count,
        tone: 'h2h',
        title: `${over25Count} des ${h2h10.length} derniers H2H à +2.5 buts`,
        subtitle: 'Historique direct',
      });
    }
  }

  const awayWinStreak = countLeading(params.awayRecent, (m) => m.outcome === 'V');
  const awayUnbeatenStreak = countLeading(params.awayRecent, (m) => m.outcome !== 'D');
  const awayScoringStreak = countLeading(params.awayRecent, (m) => getMyGoals(m) > 0);
  const awayLossStreak = countLeading(params.awayRecent, (m) => m.outcome === 'D');

  if (awayWinStreak >= 3) {
    streaks.push({
      value: awayWinStreak,
      tone: 'away',
      title: `${params.awayTeam} reste sur ${awayWinStreak} victoires consécutives`,
      subtitle: 'Série en cours',
    });
  } else if (awayScoringStreak >= 3) {
    streaks.push({
      value: awayScoringStreak,
      tone: 'away',
      title: `${params.awayTeam} marque depuis ${awayScoringStreak} matchs`,
      subtitle: 'Série en cours',
    });
  } else if (awayUnbeatenStreak >= 3) {
    streaks.push({
      value: awayUnbeatenStreak,
      tone: 'away',
      title: `${params.awayTeam} invaincu depuis ${awayUnbeatenStreak} matchs`,
      subtitle: 'Série en cours',
    });
  } else if (awayLossStreak >= 3) {
    streaks.push({
      value: awayLossStreak,
      tone: 'away',
      title: `${params.awayTeam} reste sur ${awayLossStreak} défaites de suite`,
      subtitle: 'Série en cours',
    });
  }

  return streaks.slice(0, 4);
}

function parseFlashscoreStandingsTable(
  raw: string,
  homeCandidates: string[],
  awayCandidates: string[]
): {
  rows: FlashscoreStandingRow[];
  zonesLegend: Array<{ label: string; color: string }>;
} {
  if (!raw || raw.length < 30) return { rows: [], zonesLegend: [] };

  const logoMap = new Map<string, string>();
  const logoMatches = raw.matchAll(/IPI÷([^¬]+)¬IPU÷([^¬]+)/g);
  for (const m of logoMatches) {
    const tid = m[1]?.trim();
    const img = m[2]?.trim();
    if (tid && img) {
      logoMap.set(tid, `https://static.flashscore.com/res/image/data/${img}`);
    }
  }

  const zoneTextMap = new Map<string, { label: string; color: string }>();
  const tvMatches = raw.matchAll(/~TV÷([^|]+)\|([^|]+)\|([^¬]+)/g);
  for (const m of tvMatches) {
    const code = m[1]?.trim();
    const label = m[2]?.trim();
    const hex = m[3]?.trim();
    if (code && label) {
      zoneTextMap.set(code, {
        label,
        color: hex ? (hex.startsWith('#') ? hex : `#${hex}`) : '#004682',
      });
    }
  }

  const rows: FlashscoreStandingRow[] = [];
  const zonesLegendMap = new Map<string, string>();

  for (const rBlock of raw.split('~TR÷').slice(1)) {
    const rank = Number.parseInt(rBlock.split('¬')[0] || '0', 10);
    const team = extractField(rBlock, 'TN');
    if (!team || !Number.isFinite(rank) || rank <= 0) continue;

    const teamId = extractField(rBlock, 'TI');
    const mp = Number.parseInt(extractField(rBlock, 'TM') || '0', 10) || 0;
    const wins = Number.parseInt(extractField(rBlock, 'TW') || '0', 10) || 0;
    const draws = Number.parseInt(extractField(rBlock, 'TDR') || '0', 10) || 0;
    const losses = Number.parseInt(extractField(rBlock, 'TL') || '0', 10) || 0;
    const pts = Number.parseInt(extractField(rBlock, 'TP') || '0', 10) || 0;
    const goalsPair = parseScorePair(extractField(rBlock, 'TG'));
    const goalsFor = goalsPair?.home ?? 0;
    const goalsAgainst = goalsPair?.away ?? 0;

    const tu = extractField(rBlock, 'TU');
    const tuc = extractField(rBlock, 'TUC');
    const zInfo = tu ? zoneTextMap.get(tu) : undefined;
    const zoneLabel = zInfo?.label;
    const zoneColor = zInfo?.color || (tuc ? (tuc.startsWith('#') ? tuc : `#${tuc}`) : undefined);
    if (zoneLabel && zoneColor && !zonesLegendMap.has(zoneLabel)) {
      zonesLegendMap.set(zoneLabel, zoneColor);
    }

    const formTokens: string[] = [];
    for (const lms of rBlock.split('~LMS÷').slice(1)) {
      const lmu = extractField(lms, 'LMU');
      if (!lmu || lmu === 'upcoming') continue;
      const mapped = mapWisOutcome(lmu);
      if (mapped) formTokens.push(mapped);
      if (formTokens.length >= 5) break;
    }

    const isHomeTeam = homeCandidates.some((hc) => teamMatchScore(hc, team) >= 70);
    const isAwayTeam = awayCandidates.some((ac) => teamMatchScore(ac, team) >= 70);

    rows.push({
      rank,
      team,
      logoUrl: teamId ? logoMap.get(teamId) : undefined,
      mj: mp,
      wins,
      draws,
      losses,
      goalsFor,
      goalsAgainst,
      pts,
      form: formTokens.length > 0 ? formTokens.join('') : undefined,
      zoneLabel,
      zoneColor,
      isHomeTeam: isHomeTeam || undefined,
      isAwayTeam: isAwayTeam || undefined,
    });
  }

  return {
    rows: rows.sort((a, b) => a.rank - b.rank),
    zonesLegend: Array.from(zonesLegendMap.entries()).map(([label, color]) => ({ label, color })),
  };
}

function summarizeRecentToRow(
  base: FlashscoreStandingRow,
  matches: FlashscoreRecentMatch[]
): FlashscoreStandingRow {
  if (matches.length === 0) return { ...base };
  const mj = matches.length;
  const wins = matches.filter((m) => m.outcome === 'V').length;
  const draws = matches.filter((m) => m.outcome === 'N').length;
  const losses = matches.filter((m) => m.outcome === 'D').length;
  const goalsFor = matches.reduce((s, m) => s + (m.isHome ? m.homeGoals : m.awayGoals), 0);
  const goalsAgainst = matches.reduce((s, m) => s + (m.isHome ? m.awayGoals : m.homeGoals), 0);
  const pts = wins * 3 + draws;
  const form = matches
    .slice(0, 5)
    .map((m) => m.outcome)
    .join('');
  return {
    ...base,
    mj,
    wins,
    draws,
    losses,
    goalsFor,
    goalsAgainst,
    pts,
    form: form || base.form,
  };
}

function sortRows(rows: FlashscoreStandingRow[]): FlashscoreStandingRow[] {
  return [...rows]
    .sort((a, b) => {
      if (b.pts !== a.pts) return b.pts - a.pts;
      const gdA = a.goalsFor - a.goalsAgainst;
      const gdB = b.goalsFor - b.goalsAgainst;
      if (gdB !== gdA) return gdB - gdA;
      return b.goalsFor - a.goalsFor;
    })
    .map((r, i) => ({ ...r, rank: i + 1 }));
}

const FS_COUNTRY_NAME_MAP: Record<string, string> = {
  allemagne: 'DE',
  germany: 'DE',
  france: 'FR',
  angleterre: 'GB',
  england: 'GB',
  ecosse: 'GB',
  scotland: 'GB',
  'pays de galles': 'GB',
  wales: 'GB',
  'irlande du nord': 'GB',
  irlande: 'IE',
  ireland: 'IE',
  espagne: 'ES',
  spain: 'ES',
  italie: 'IT',
  italy: 'IT',
  portugal: 'PT',
  bresil: 'BR',
  brazil: 'BR',
  argentine: 'AR',
  argentina: 'AR',
  'pays bas': 'NL',
  netherlands: 'NL',
  belgique: 'BE',
  belgium: 'BE',
  suisse: 'CH',
  switzerland: 'CH',
  autriche: 'AT',
  austria: 'AT',
  pologne: 'PL',
  poland: 'PL',
  danemark: 'DK',
  denmark: 'DK',
  norvege: 'NO',
  norway: 'NO',
  suede: 'SE',
  sweden: 'SE',
  finlande: 'FI',
  finland: 'FI',
  islande: 'IS',
  croatie: 'HR',
  croatia: 'HR',
  serbie: 'RS',
  serbia: 'RS',
  albanie: 'AL',
  albania: 'AL',
  kosovo: 'XK',
  bosnie: 'BA',
  slovenie: 'SI',
  slovaquie: 'SK',
  tchequie: 'CZ',
  'republique tcheque': 'CZ',
  hongrie: 'HU',
  roumanie: 'RO',
  bulgarie: 'BG',
  grece: 'GR',
  turquie: 'TR',
  turkey: 'TR',
  ukraine: 'UA',
  russie: 'RU',
  maroc: 'MA',
  morocco: 'MA',
  senegal: 'SN',
  'cote d ivoire': 'CI',
  cameroun: 'CM',
  algerie: 'DZ',
  tunisie: 'TN',
  tunisia: 'TN',
  egypte: 'EG',
  nigeria: 'NG',
  ghana: 'GH',
  mali: 'ML',
  guinee: 'GN',
  madagascar: 'MG',
  congo: 'CG',
  rdc: 'CD',
  'afrique du sud': 'ZA',
  'etats unis': 'US',
  usa: 'US',
  mexique: 'MX',
  canada: 'CA',
  japon: 'JP',
  japan: 'JP',
  'coree du sud': 'KR',
  'south korea': 'KR',
  australie: 'AU',
  australia: 'AU',
  uruguay: 'UY',
  colombie: 'CO',
  chili: 'CL',
  perou: 'PE',
  equateur: 'EC',
  paraguay: 'PY',
  venezuela: 'VE',
};

function mapFlashscoreCountryToIso2(countryName?: string): string | undefined {
  if (!countryName) return undefined;
  const n = normStr(countryName);
  return FS_COUNTRY_NAME_MAP[n];
}

interface FsGraphqlImage {
  path?: string;
  variantType?: number;
}

interface FsGraphqlIncident {
  __typename?: string;
  incident?: {
    minute?: string;
    reasons?: string[];
    isHidden?: boolean;
  };
}

interface FsGraphqlPlayer {
  id?: string;
  participantId?: string;
  fieldName?: string;
  listName?: string;
  name?: string;
  number?: string | number;
  images?: FsGraphqlImage[];
  teamLogo?: FsGraphqlImage[];
  teamName?: string;
  incidents?: FsGraphqlIncident[];
  rating?: { value?: string | number; isBest?: boolean } | null;
  participant?: { url?: string };
  playerRoles?: Array<{ suffix?: string; title?: string }>;
}

interface FsGraphqlLineupParticipant {
  id?: string;
  name?: string;
  averageRating?: string | number | null;
  type?: { side?: 'HOME' | 'AWAY' };
  lineup?: {
    players?: FsGraphqlPlayer[];
    formation?: {
      name?: string;
      lines?: Array<{
        rows?: Array<{ sortKey?: number; playerIds?: string[] }>;
      }>;
    };
    groups?: Array<{
      groupType?: string;
      playerIds?: string[];
    }>;
    coaches?: {
      players?: FsGraphqlPlayer[];
    };
    usedSubstitutions?: Array<{
      playerId?: string;
      playerOutId?: string;
      minute?: string;
    }>;
    missingPlayers?: Array<{
      reason?: string;
      player?: FsGraphqlPlayer;
    }>;
  };
}

interface FsGraphqlResponse {
  data?: {
    findEventById?: {
      eventParticipants?: FsGraphqlLineupParticipant[];
    };
  };
}

function pickFlashscoreImageUrl(images?: FsGraphqlImage[]): string | undefined {
  if (!Array.isArray(images) || images.length === 0) return undefined;
  const preferredOrder = [82, 83, 81, 15, 85, 84, 86];
  for (const vt of preferredOrder) {
    const hit = images.find((img) => img.variantType === vt && img.path);
    if (hit?.path) {
      return `https://static.flashscore.com/res/image/data/${hit.path}`;
    }
  }
  const first = images.find((img) => Boolean(img.path));
  return first?.path ? `https://static.flashscore.com/res/image/data/${first.path}` : undefined;
}

function pickFlashscoreFlagUrl(logos?: FsGraphqlImage[]): string | undefined {
  if (!Array.isArray(logos) || logos.length === 0) return undefined;
  const hit =
    logos.find((img) => img.variantType === 88 && img.path) ||
    logos.find((img) => img.variantType === 87 && img.path) ||
    logos.find((img) => Boolean(img.path));
  return hit?.path ? `https://static.flashscore.com/res/image/data/${hit.path}` : undefined;
}

function formatParticipantSlugName(slug?: string): string | undefined {
  if (!slug || typeof slug !== 'string') return undefined;
  const parts = slug.split('-').filter(Boolean);
  if (parts.length === 0) return undefined;
  return parts.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

function inferPositionFromRow(
  rowIdx: number,
  totalRows: number,
  isGkRole: boolean
): 'GK' | 'DEF' | 'MID' | 'FWD' {
  if (isGkRole || rowIdx === 0) return 'GK';
  if (rowIdx === 1) return 'DEF';
  if (rowIdx >= totalRows - 1) return 'FWD';
  return 'MID';
}

function mapFlashscorePlayer(
  raw: FsGraphqlPlayer,
  pos: 'GK' | 'DEF' | 'MID' | 'FWD',
  fallbackNumber: number,
  usedSubs?: Array<{ playerId?: string; playerOutId?: string; minute?: string }>
): FlashscoreLineupPlayer {
  const pid = raw.id || raw.participantId || '';
  const listName = (raw.listName || raw.name || raw.fieldName || '').trim();
  const fieldName = (raw.fieldName || listName.split(/\s+/)[0] || listName).trim();
  const numParsed = Number.parseInt(String(raw.number ?? ''), 10);
  const roles = Array.isArray(raw.playerRoles) ? raw.playerRoles : [];
  const isGoalkeeper = pos === 'GK' || roles.some((r) => r.suffix === '(G)');
  const isCaptain = roles.some((r) => r.suffix === '(C)');

  const incidents = Array.isArray(raw.incidents) ? raw.incidents : [];
  let goals = 0;
  let assists = 0;
  let yellowCard = false;
  let redCard = false;
  let subbedIn = false;
  let subbedOut = false;
  let eventMinute: string | undefined;

  for (const inc of incidents) {
    const t = inc.__typename || '';
    if (t === 'EventIncidentGoal' || t === 'EventIncidentPenaltyGoal') {
      goals += 1;
      eventMinute = eventMinute || inc.incident?.minute;
    } else if (t === 'EventIncidentAssistance') {
      assists += 1;
    } else if (t === 'EventIncidentYellowCard') {
      yellowCard = true;
      eventMinute = eventMinute || inc.incident?.minute;
    } else if (t === 'EventIncidentRedCard' || t === 'EventIncidentYellowRedCard') {
      if (t === 'EventIncidentYellowRedCard') yellowCard = true;
      redCard = true;
      eventMinute = eventMinute || inc.incident?.minute;
    } else if (t === 'EventIncidentSubstitutionIn') {
      subbedIn = true;
      eventMinute = eventMinute || inc.incident?.minute;
    } else if (t === 'EventIncidentSubstitutionOut') {
      subbedOut = true;
      eventMinute = eventMinute || inc.incident?.minute;
    }
  }

  if (Array.isArray(usedSubs) && pid) {
    const subInHit = usedSubs.find((u) => u.playerId === pid);
    if (subInHit) {
      subbedIn = true;
      eventMinute = eventMinute || subInHit.minute;
    }
    const subOutHit = usedSubs.find((u) => u.playerOutId === pid);
    if (subOutHit) {
      subbedOut = true;
      eventMinute = eventMinute || subOutHit.minute;
    }
  }

  const ratingRaw = raw.rating?.value;
  const ratingNum =
    ratingRaw !== undefined && ratingRaw !== null && ratingRaw !== ''
      ? Number.parseFloat(String(ratingRaw))
      : Number.NaN;

  return {
    number: Number.isFinite(numParsed) && numParsed > 0 ? numParsed : fallbackNumber,
    name: listName || fieldName,
    shortName: fieldName || listName,
    fullName: formatParticipantSlugName(raw.participant?.url) || listName,
    position: isGoalkeeper ? 'GK' : pos,
    isGoalkeeper: isGoalkeeper || undefined,
    isCaptain: isCaptain || undefined,
    countryCode: mapFlashscoreCountryToIso2(raw.teamName),
    countryName: raw.teamName,
    flagUrl: pickFlashscoreFlagUrl(raw.teamLogo),
    photoUrl: pickFlashscoreImageUrl(raw.images),
    rating: Number.isFinite(ratingNum) ? ratingNum : undefined,
    isBestRating: raw.rating?.isBest || undefined,
    goals: goals > 0 ? goals : undefined,
    assists: assists > 0 ? assists : undefined,
    yellowCard: yellowCard || undefined,
    redCard: redCard || undefined,
    subbedIn: subbedIn || undefined,
    subbedOut: subbedOut || undefined,
    eventMinute,
  };
}

async function fetchFlashscoreGraphql(
  hash: 'dlie2' | 'dplie' | 'dmpe2',
  eventId: string
): Promise<FsGraphqlResponse | null> {
  try {
    const url = `https://16.ds.lsapp.eu/pq_graphql?_hash=${hash}&eventId=${encodeURIComponent(eventId)}&projectId=16`;
    const res = await fetch(url, {
      headers: FS_GRAPHQL_HEADERS,
      signal: AbortSignal.timeout(5500),
    });
    if (!res.ok) return null;
    return (await res.json()) as FsGraphqlResponse;
  } catch {
    return null;
  }
}

async function fetchFlashscoreLineups(
  eventId: string,
  homeTeamFallback: string,
  awayTeamFallback: string
): Promise<FlashscoreLineupsData | undefined> {
  const [dlieRes, dmpeRes] = await Promise.all([
    fetchFlashscoreGraphql('dlie2', eventId),
    fetchFlashscoreGraphql('dmpe2', eventId),
  ]);

  let lineupParts = dlieRes?.data?.findEventById?.eventParticipants || [];
  let isProbable = false;

  const hasOfficialStarters = lineupParts.some((p) => (p.lineup?.players?.length || 0) >= 11);
  if (!hasOfficialStarters) {
    const dplieRes = await fetchFlashscoreGraphql('dplie', eventId);
    const predParts = dplieRes?.data?.findEventById?.eventParticipants || [];
    if (predParts.some((p) => (p.lineup?.players?.length || 0) >= 11)) {
      lineupParts = predParts;
      isProbable = true;
    }
  }

  const missingParts = dmpeRes?.data?.findEventById?.eventParticipants || [];

  const getSideParticipant = (
    parts: FsGraphqlLineupParticipant[],
    side: 'HOME' | 'AWAY',
    fallbackIdx: number
  ): FsGraphqlLineupParticipant | undefined =>
    parts.find((p) => p.type?.side === side) || parts[fallbackIdx];

  const homePart = getSideParticipant(lineupParts, 'HOME', 0);
  const awayPart = getSideParticipant(lineupParts, 'AWAY', 1);
  const homeMissingPart = getSideParticipant(missingParts, 'HOME', 0);
  const awayMissingPart = getSideParticipant(missingParts, 'AWAY', 1);

  const extractTeamLineup = (part: FsGraphqlLineupParticipant | undefined) => {
    const lu = part?.lineup;
    const allPlayers = Array.isArray(lu?.players) ? lu.players : [];
    const byId = new Map<string, FsGraphqlPlayer>();
    for (const p of allPlayers) {
      const pid = p.id || p.participantId;
      if (pid) byId.set(pid, p);
    }

    const usedSubs = Array.isArray(lu?.usedSubstitutions) ? lu.usedSubstitutions : [];
    const rows = lu?.formation?.lines?.[0]?.rows
      ? [...lu.formation.lines[0].rows].sort((a, b) => (a.sortKey ?? 0) - (b.sortKey ?? 0))
      : [];

    const starters: FlashscoreLineupPlayer[] = [];
    const formationRows: number[] = [];
    const starterIds = new Set<string>();

    if (rows.length >= 2) {
      rows.forEach((row, rowIdx) => {
        const ids = Array.isArray(row.playerIds) ? row.playerIds : [];
        if (ids.length > 0) formationRows.push(ids.length);
        ids.forEach((pid) => {
          const raw = byId.get(pid);
          if (!raw) return;
          starterIds.add(pid);
          const isGk = (raw.playerRoles || []).some((r) => r.suffix === '(G)');
          const pos = inferPositionFromRow(rowIdx, rows.length, isGk);
          starters.push(mapFlashscorePlayer(raw, pos, starters.length + 1, usedSubs));
        });
      });
    }

    if (starters.length === 0) {
      const startersGroup = lu?.groups?.find((g) => g.groupType === 'STARTERS');
      const ids = Array.isArray(startersGroup?.playerIds) ? startersGroup.playerIds : [];
      ids.forEach((pid, idx) => {
        const raw = byId.get(pid);
        if (!raw) return;
        starterIds.add(pid);
        const isGk = (raw.playerRoles || []).some((r) => r.suffix === '(G)') || idx === 0;
        const pos = isGk ? 'GK' : idx <= 4 ? 'DEF' : idx <= 8 ? 'MID' : 'FWD';
        starters.push(mapFlashscorePlayer(raw, pos, idx + 1, usedSubs));
      });
    }

    const subsGroup = lu?.groups?.find((g) => g.groupType === 'SUBSTITUTES');
    const subIds = Array.isArray(subsGroup?.playerIds)
      ? subsGroup.playerIds
      : allPlayers
          .map((p) => p.id || p.participantId || '')
          .filter((pid) => pid && !starterIds.has(pid));

    const subs: FlashscoreLineupPlayer[] = [];
    subIds.forEach((pid, idx) => {
      const raw = byId.get(pid);
      if (!raw) return;
      const isGk = (raw.playerRoles || []).some((r) => r.suffix === '(G)');
      subs.push(mapFlashscorePlayer(raw, isGk ? 'GK' : 'MID', 12 + idx, usedSubs));
    });

    const coachRaw = lu?.coaches?.players?.[0];
    const coach = coachRaw
      ? {
          name: (coachRaw.listName || coachRaw.name || '').trim(),
          countryCode: mapFlashscoreCountryToIso2(coachRaw.teamName),
          countryName: coachRaw.teamName,
          flagUrl: pickFlashscoreFlagUrl(coachRaw.teamLogo),
        }
      : undefined;

    const avgRatingRaw = part?.averageRating;
    const avgRatingNum =
      avgRatingRaw !== undefined && avgRatingRaw !== null && avgRatingRaw !== ''
        ? Number.parseFloat(String(avgRatingRaw))
        : Number.NaN;

    return {
      formation: lu?.formation?.name?.trim() || '4-2-3-1',
      formationRows: formationRows.length >= 2 ? formationRows : undefined,
      averageRating: Number.isFinite(avgRatingNum) ? avgRatingNum : undefined,
      coach,
      starters,
      subs,
    };
  };

  const extractAbsents = (part: FsGraphqlLineupParticipant | undefined): FlashscoreAbsentPlayer[] => {
    const rawMissing = part?.lineup?.missingPlayers;
    if (!Array.isArray(rawMissing)) return [];
    return rawMissing
      .filter((m) => m?.player && (m.player.listName || m.player.name))
      .map((m) => {
        const p = m.player!;
        return {
          name: (p.listName || p.name || '').trim(),
          reason: (m.reason || 'Absent').trim(),
          countryCode: mapFlashscoreCountryToIso2(p.teamName),
          countryName: p.teamName,
          flagUrl: pickFlashscoreFlagUrl(p.teamLogo),
          photoUrl: pickFlashscoreImageUrl(p.images),
        };
      });
  };

  const homeExtracted = extractTeamLineup(homePart);
  const awayExtracted = extractTeamLineup(awayPart);
  const homeAbsents = extractAbsents(homeMissingPart);
  const awayAbsents = extractAbsents(awayMissingPart);

  const hasAny =
    homeExtracted.starters.length > 0 ||
    awayExtracted.starters.length > 0 ||
    homeAbsents.length > 0 ||
    awayAbsents.length > 0;

  if (!hasAny) return undefined;

  return {
    provider: 'Flashscore',
    isProbable,
    homeAverageRating: homeExtracted.averageRating,
    awayAverageRating: awayExtracted.averageRating,
    homeFormation: homeExtracted.formation,
    awayFormation: awayExtracted.formation,
    homeFormationRows: homeExtracted.formationRows,
    awayFormationRows: awayExtracted.formationRows,
    homeCoach: homeExtracted.coach || { name: `Entraîneur ${homeTeamFallback}` },
    awayCoach: awayExtracted.coach || { name: `Entraîneur ${awayTeamFallback}` },
    homeXI: homeExtracted.starters,
    awayXI: awayExtracted.starters,
    homeSubs: homeExtracted.subs,
    awaySubs: awayExtracted.subs,
    homeAbsents,
    awayAbsents,
  };
}

export async function fetchFlashscoreMatchData(params: {
  homeTeam: string;
  awayTeam: string;
  homeTeamEn?: string;
  awayTeamEn?: string;
  league?: string;
  leagueId?: number;
  sportId?: number;
  sportName?: string;
  kickoffUnix?: number;
  standingsOnly?: boolean;
  fresh?: boolean;
}): Promise<FlashscoreMatchData | null> {
  if (isFifaVirtualMatch(params.sportId, params.sportName, params.league)) {
    return fetchFifaVirtualMatchData({
      homeTeam: params.homeTeam,
      awayTeam: params.awayTeam,
      homeTeamEn: params.homeTeamEn,
      awayTeamEn: params.awayTeamEn,
      league: params.league,
      leagueId: params.leagueId,
      sportId: params.sportId,
      sportName: params.sportName,
      fresh: params.fresh,
    });
  }
  const fsSportId = mapToFlashscoreSportId(params.sportId, params.sportName);
  const key = `${fsSportId}:${normStr(params.homeTeam)}:${normStr(params.awayTeam)}:${normStr(params.homeTeamEn || '')}:${params.standingsOnly ? 'st' : 'full'}`;
  if (!params.fresh) {
    const cached = matchDataCache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
    // If full cache exists when requesting standingsOnly, reuse it immediately
    if (params.standingsOnly) {
      const fullKey = `${fsSportId}:${normStr(params.homeTeam)}:${normStr(params.awayTeam)}:${normStr(params.homeTeamEn || '')}:full`;
      const fullCached = matchDataCache.get(fullKey);
      if (fullCached && fullCached.expiresAt > Date.now()) {
        return fullCached.data;
      }
    }
  }

  const existingInflight = !params.fresh ? inFlightMatchData.get(key) : undefined;
  if (existingInflight) {
    return existingInflight;
  }

  const runTask = (async (): Promise<FlashscoreMatchData | null> => {
    const found = await findFlashscoreMatch({
      fsSportId,
      homeTeam: params.homeTeam,
      awayTeam: params.awayTeam,
      homeTeamEn: params.homeTeamEn,
      awayTeamEn: params.awayTeamEn,
      kickoffUnix: params.kickoffUnix,
    });
    if (!found) return null;

    const homeCandidates = Array.from(
      new Set([found.home, params.homeTeam, params.homeTeamEn].filter((s): s is string => Boolean(s)))
    );
    const awayCandidates = Array.from(
      new Set([found.away, params.awayTeam, params.awayTeamEn].filter((s): s is string => Boolean(s)))
    );

    const fetchFeed = async (suffix: string): Promise<string> => {
      try {
        const r = await fetch(`https://local-global.flashscore.ninja/2/x/feed/${suffix}`, {
          headers: FS_HEADERS,
          signal: AbortSignal.timeout(4000),
        });
        return r.ok ? await r.text() : '';
      } catch {
        return '';
      }
    };

    const wantsLineups = !params.standingsOnly && (fsSportId === 1 || fsSportId === 3 || fsSportId === 4);

    // Always fetch df_hh (fast ~150ms) so 10-match form, streaks, and 5 H2H work even in standingsOnly / AI mode
    const [hhTxt, toOverallTxt, toHomeTxt, toAwayTxt, lineupsData] = await Promise.all([
      fetchFeed(`df_hh_${fsSportId}_${found.id}`),
      fetchFeed(`df_to_${fsSportId}_${found.id}_1`),
      fetchFeed(`df_to_${fsSportId}_${found.id}_2`),
      fetchFeed(`df_to_${fsSportId}_${found.id}_3`),
      wantsLineups ? fetchFlashscoreLineups(found.id, found.home, found.away) : Promise.resolve(undefined),
    ]);

  let homeRecentMatches: FlashscoreRecentMatch[] = [];
  let awayRecentMatches: FlashscoreRecentMatch[] = [];
  let headToHead: FlashscoreH2HMatch[] = [];

  if (hhTxt) {
    const overallSec = hhTxt.split('~KA÷')[1] || hhTxt;
    const groups = overallSec.split('~KB÷').slice(1);
    for (const g of groups) {
      const gTitle = g.split('¬')[0] || '';
      const lowTitle = normStr(gTitle);
      if (lowTitle.includes('head to head') || lowTitle.includes('confrontations')) {
        headToHead = parseH2HSection(g, homeCandidates, awayCandidates);
      } else if (homeRecentMatches.length === 0 && homeCandidates.some((c) => teamMatchScore(c, gTitle) >= 55)) {
        homeRecentMatches = parseHhMatchesSection(g, homeCandidates);
      } else if (awayRecentMatches.length === 0 && awayCandidates.some((c) => teamMatchScore(c, gTitle) >= 55)) {
        awayRecentMatches = parseHhMatchesSection(g, awayCandidates);
      }
    }
    // Positional fallback inside Overall tab if title matching didn't disambiguate
    if (homeRecentMatches.length === 0 && groups[0] && !normStr(groups[0].split('¬')[0]).includes('head')) {
      homeRecentMatches = parseHhMatchesSection(groups[0], homeCandidates);
    }
    if (awayRecentMatches.length === 0 && groups[1] && !normStr(groups[1].split('¬')[0]).includes('head')) {
      awayRecentMatches = parseHhMatchesSection(groups[1], awayCandidates);
    }
    if (headToHead.length === 0 && groups[2]) {
      headToHead = parseH2HSection(groups[2], homeCandidates, awayCandidates);
    }
  }

  const parsedOverall = parseFlashscoreStandingsTable(toOverallTxt, homeCandidates, awayCandidates);
  const parsedHome = parseFlashscoreStandingsTable(toHomeTxt, homeCandidates, awayCandidates);
  const parsedAway = parseFlashscoreStandingsTable(toAwayTxt, homeCandidates, awayCandidates);

  const overallRows = parsedOverall.rows;
  let homeSnapshot = overallRows.find((r) => r.isHomeTeam);
  let awaySnapshot = overallRows.find((r) => r.isAwayTeam);

  const calcFormPts = (list: FlashscoreRecentMatch[], count: number) =>
    list.slice(0, count).reduce((s, m) => s + (m.outcome === 'V' ? 3 : m.outcome === 'N' ? 1 : 0), 0);

  const homeForm5 =
    homeRecentMatches.length > 0
      ? homeRecentMatches
          .slice(0, 5)
          .map((m) => m.outcome)
          .join('-')
      : homeSnapshot?.form
        ? homeSnapshot.form.split('').join('-')
        : '';
  const awayForm5 =
    awayRecentMatches.length > 0
      ? awayRecentMatches
          .slice(0, 5)
          .map((m) => m.outcome)
          .join('-')
      : awaySnapshot?.form
        ? awaySnapshot.form.split('').join('-')
        : '';

  // Ensure snapshots exist even for cup / friendly / tennis / multi-competition matches without a league table
  if (!homeSnapshot && homeRecentMatches.length > 0) {
    homeSnapshot = summarizeRecentToRow(
      {
        rank: 0,
        team: found.home,
        mj: homeRecentMatches.length,
        goalsFor: 0,
        goalsAgainst: 0,
        pts: 0,
        isHomeTeam: true,
      },
      homeRecentMatches.slice(0, 15)
    );
  }
  if (!awaySnapshot && awayRecentMatches.length > 0) {
    awaySnapshot = summarizeRecentToRow(
      {
        rank: 0,
        team: found.away,
        mj: awayRecentMatches.length,
        goalsFor: 0,
        goalsAgainst: 0,
        pts: 0,
        isAwayTeam: true,
      },
      awayRecentMatches.slice(0, 15)
    );
  }

  const form5Rows = sortRows(
    overallRows.map((r) => {
      if (r.isHomeTeam && homeRecentMatches.length > 0) {
        return summarizeRecentToRow(r, homeRecentMatches.slice(0, 5));
      }
      if (r.isAwayTeam && awayRecentMatches.length > 0) {
        return summarizeRecentToRow(r, awayRecentMatches.slice(0, 5));
      }
      const fTokens = (r.form || '').split('');
      const fWins = fTokens.filter((c) => c === 'V').length;
      const fDraws = fTokens.filter((c) => c === 'N').length;
      return {
        ...r,
        mj: fTokens.length || Math.min(5, r.mj),
        wins: fTokens.length ? fWins : r.wins,
        draws: fTokens.length ? fDraws : r.draws,
        losses: fTokens.length ? fTokens.length - fWins - fDraws : r.losses,
        pts: fTokens.length ? fWins * 3 + fDraws : r.pts,
      };
    })
  );

  const form10Rows = sortRows(
    overallRows.map((r) => {
      if (r.isHomeTeam && homeRecentMatches.length > 0) {
        return summarizeRecentToRow(r, homeRecentMatches.slice(0, 10));
      }
      if (r.isAwayTeam && awayRecentMatches.length > 0) {
        return summarizeRecentToRow(r, awayRecentMatches.slice(0, 10));
      }
      return { ...r };
    })
  );

  const form15Rows = sortRows(
    overallRows.map((r) => {
      if (r.isHomeTeam && homeRecentMatches.length > 0) {
        return summarizeRecentToRow(r, homeRecentMatches.slice(0, 15));
      }
      if (r.isAwayTeam && awayRecentMatches.length > 0) {
        return summarizeRecentToRow(r, awayRecentMatches.slice(0, 15));
      }
      return { ...r };
    })
  );

  const h2h10 = headToHead.slice(0, 10);
  const h2hTotals = {
    total: h2h10.length,
    homeWins: h2h10.filter((m) => m.winner === 'home').length,
    draws: h2h10.filter((m) => m.winner === 'draw').length,
    awayWins: h2h10.filter((m) => m.winner === 'away').length,
    bttsCount: h2h10.filter((m) => m.homeGoals > 0 && m.awayGoals > 0).length,
    over25Count: h2h10.filter((m) => m.homeGoals + m.awayGoals >= 3).length,
  };

  const activeStreaks = computeActiveStreaks({
    homeTeam: found.home,
    awayTeam: found.away,
    homeRecent: homeRecentMatches,
    awayRecent: awayRecentMatches,
    h2h: headToHead,
  });

  const cornersCardsAnalysis = await computeCornersCardsStreaks({
    fsSportId,
    homeTeam: found.home,
    awayTeam: found.away,
    homeRecent: homeRecentMatches,
    awayRecent: awayRecentMatches,
    h2h: headToHead,
  }).catch(() => undefined);

  const homeForm10 =
    homeRecentMatches.length > 0
      ? homeRecentMatches
          .slice(0, 10)
          .map((m) => m.outcome)
          .join('-')
      : homeForm5;
  const awayForm10 =
    awayRecentMatches.length > 0
      ? awayRecentMatches
          .slice(0, 10)
          .map((m) => m.outcome)
          .join('-')
      : awayForm5;

  const result: FlashscoreMatchData = {
    provider: 'Flashscore',
    providerLabel: 'Flashscore',
    isFifaVirtual: false,
    fsMatchId: found.id,
    fsSportId,
    leagueName: found.league || '',
    homeTeam: found.home,
    awayTeam: found.away,
    fetchedAtIso: new Date().toISOString(),
    homeRecentMatches: homeRecentMatches.slice(0, 10),
    awayRecentMatches: awayRecentMatches.slice(0, 10),
    homeForm5,
    awayForm5,
    homeForm10,
    awayForm10,
    homeForm10Pts:
      homeRecentMatches.length > 0 ? calcFormPts(homeRecentMatches, 10) : homeSnapshot?.pts ?? 0,
    awayForm10Pts:
      awayRecentMatches.length > 0 ? calcFormPts(awayRecentMatches, 10) : awaySnapshot?.pts ?? 0,
    homeForm15Pts:
      homeRecentMatches.length > 0 ? calcFormPts(homeRecentMatches, 15) : homeSnapshot?.pts ?? 0,
    awayForm15Pts:
      awayRecentMatches.length > 0 ? calcFormPts(awayRecentMatches, 15) : awaySnapshot?.pts ?? 0,
    headToHead: headToHead.slice(0, 10),
    h2hTotals,
    activeStreaks,
    cornersCardsAnalysis,
    zonesLegend: parsedOverall.zonesLegend,
    standings: {
      overall: overallRows,
      home: parsedHome.rows.length > 0 ? parsedHome.rows : overallRows,
      away: parsedAway.rows.length > 0 ? parsedAway.rows : overallRows,
      form5: form5Rows,
      form10: form10Rows,
      form15: form15Rows,
    },
    homeSnapshot,
    awaySnapshot,
    lineups: lineupsData,
  };

    const ttl = lineupsData && !lineupsData.isProbable ? LIVE_LINEUPS_CACHE_TTL_MS : MATCH_CACHE_TTL_MS;
    matchDataCache.set(key, {
      expiresAt: Date.now() + ttl,
      data: result,
    });

    return result;
  })();

  inFlightMatchData.set(key, runTask);
  try {
    return await runTask;
  } finally {
    if (inFlightMatchData.get(key) === runTask) {
      inFlightMatchData.delete(key);
    }
  }
}
