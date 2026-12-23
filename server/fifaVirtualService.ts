import type {
  FlashscoreH2HMatch,
  FlashscoreMatchData,
  FlashscoreRecentMatch,
  FlashscoreStandingRow,
  FlashscoreStreakItem,
} from './flashscoreService.ts';

export interface FifaTeamStatSnapshot {
  team: string;
  logoUrl?: string;
  rank: number;
  mj: number;
  wins: number;
  draws: number;
  losses: number;
  pts: number;
  goalsFor: number;
  goalsAgainst: number;
  form5: string;
  form10: string;
  form10Pts: number;
  form15Pts: number;
  winRatePct: number;
  avgGoalsFor: number;
  avgGoalsAgainst: number;
}

export interface FifaTournamentCrossTableTeam {
  code: string;
  name: string;
  logoUrl?: string;
  isHomeTeam?: boolean;
  isAwayTeam?: boolean;
}

export interface FifaTournamentCrossTable {
  leagueName: string;
  teams: FifaTournamentCrossTableTeam[];
  /** Matrix keyed by `${rowIndex}:${colIndex}` -> latest score "S1:S2" or null */
  cells: Record<string, string | null>;
}

interface RawResultChamp {
  id: number;
  name: string;
  sportId: number;
  gamesCount: number;
}

interface RawResultGame {
  id: number;
  sportId: number;
  champId?: number;
  champName: string;
  opp1: string;
  opp2: string;
  opp1Images?: string[];
  opp2Images?: string[];
  opp1Ids?: number[];
  opp2Ids?: number[];
  scoreBase?: string;
  scoreAdd?: string;
  dateStart?: number;
}

const FIFA_HOSTS = [
  'https://1xbit.com',
  'https://melbet.org',
  'https://1xbet.ci',
  'https://melbet.com',
] as const;

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';
const CHAMPS_CACHE_TTL_MS = 60 * 1000;
const CHAMP_GAMES_CACHE_TTL_MS = 25 * 1000;
const MATCH_DATA_CACHE_TTL_MS = 25 * 1000;

const champsCache = new Map<string, { expiresAt: number; items: RawResultChamp[] }>();
const champGamesCache = new Map<string, { expiresAt: number; items: RawResultGame[] }>();
const fifaDataCache = new Map<string, { expiresAt: number; data: FlashscoreMatchData }>();

const inFlightChamps = new Map<string, Promise<RawResultChamp[]>>();
const inFlightChampGames = new Map<string, Promise<RawResultGame[]>>();
const inFlightFifaMatch = new Map<string, Promise<FlashscoreMatchData | null>>();

export function isFifaVirtualMatch(
  sportId?: number,
  sportName?: string,
  league?: string
): boolean {
  if (sportId === 85 || sportId === 276) return true;
  const combined = `${sportName || ''} ${league || ''}`.toLowerCase();
  if (/\bfifa\b|\bsega\s*football\b|\bfc\s*2[3456]\b|\bfifa\s*2[3456]\b|\b5x5\s*rush\b|\b4x4\b|\b3x3\b|\be-?football\b/i.test(combined)) {
    return true;
  }
  return false;
}

function norm(val: string): string {
  return val
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const FIFA_TEAM_ALIASES: Array<[RegExp, string]> = [
  [/\b(club\s+)?atletico(\s+de)?\s+madrid\b|\batl\.?\s*madrid\b/g, 'atletico madrid'],
  [/\bparis\s+saint[\s-]+germain\b|\bpsg\b/g, 'paris saint germain'],
  [/\bbarcelone\b|\bfc\s*barcelona\b/g, 'barcelona'],
  [/\bman(\.|chester)?\s+city\b/g, 'manchester city'],
  [/\bman(\.|chester)?\s+(utd|united)\b/g, 'manchester united'],
  [/\bbayern\s+munchen\b|\bbayern\s+munich\b/g, 'bayern munich'],
  [/\blombardia\b|\binternazionale\b|\binter\s+milan\b/g, 'inter'],
  [/\bmilan\s+ac\b|\bac\s+milan\b/g, 'ac milan'],
  [/\bborussia\s+dortmund\b|\bdortmund\b/g, 'borussia dortmund'],
  [/\bnewcastle\s+united\b/g, 'newcastle'],
  [/\bwest\s+ham\s+united\b/g, 'west ham'],
  [/\bwolverhampton(\s+wanderers)?\b/g, 'wolves'],
  [/\btottenham(\s+hotspur)?\b/g, 'tottenham'],
  [/\bbrighton(\s+hove\s+albion)?\b/g, 'brighton'],
  [/\bsheffield\s+united\b/g, 'sheffield united'],
  [/\bnottingham\s+forest\b/g, 'nottingham forest'],
  [/\bsporting(\s+cp|\s+clube\s+de\s+portugal)?\b/g, 'sporting cp'],
  [/\bfeyenoord\b/g, 'feyenoord'],
  [/\bpsv\s+eindhoven\b/g, 'psv'],
];

function canonicalFifaTeam(name: string): string {
  let n = norm(name);
  for (const [rx, rep] of FIFA_TEAM_ALIASES) {
    n = n.replace(rx, rep);
  }
  return n
    .replace(/\b(fc|cf|sc|ac|as|afc|cfc|club|de|la|el)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function fifaTeamsMatch(a: string, b: string): boolean {
  const ca = canonicalFifaTeam(a);
  const cb = canonicalFifaTeam(b);
  if (!ca || !cb) return false;
  if (ca === cb) return true;

  // Reject conflicting rival identities
  const has = (s: string, word: string) => new RegExp(`\\b${word}\\b`).test(s);
  if ((has(ca, 'real') && has(cb, 'atletico')) || (has(cb, 'real') && has(ca, 'atletico'))) return false;
  if ((has(ca, 'city') && has(cb, 'united')) || (has(cb, 'city') && has(ca, 'united'))) return false;
  if ((has(ca, 'inter') && has(cb, 'milan')) || (has(cb, 'inter') && has(ca, 'milan'))) return false;

  if (ca.length >= 5 && cb.length >= 5 && (ca.includes(cb) || cb.includes(ca))) {
    const tokensA = ca.split(' ').filter(Boolean);
    const tokensB = cb.split(' ').filter(Boolean);
    if (tokensA.length === 1 && tokensB.length === 1) return true;
    // Allow substring if every token of shorter appears in longer
    const shorter = tokensA.length <= tokensB.length ? tokensA : tokensB;
    const longer = tokensA.length <= tokensB.length ? tokensB : tokensA;
    if (shorter.every((t) => longer.includes(t))) return true;
  }
  return false;
}

function buildTeamLogoUrl(images?: string[]): string | undefined {
  if (!Array.isArray(images) || images.length === 0) return undefined;
  const raw = String(images[0] || '').trim();
  if (!raw) return undefined;
  if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;
  const fileName = raw.replace(/^.*\//, '');
  if (!fileName) return undefined;
  return `https://v3.traincdn.com/sfiles/logo_teams/${fileName}`;
}

function parseScorePair(rawScore?: string): { home: number; away: number } | null {
  if (!rawScore) return null;
  const clean = rawScore.replace(/\([^)]*\)/g, '').trim();
  const m = clean.match(/(\d+)\s*[:\-–]\s*(\d+)/);
  if (!m) return null;
  const home = Number.parseInt(m[1], 10);
  const away = Number.parseInt(m[2], 10);
  if (!Number.isFinite(home) || !Number.isFinite(away)) return null;
  return { home, away };
}

function formatUnixDateTime(unixSeconds?: number): { full: string; short: string } {
  if (!unixSeconds || !Number.isFinite(unixSeconds)) {
    return { full: '—', short: '—' };
  }
  const d = new Date(unixSeconds * 1000);
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = d.getUTCFullYear();
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  return {
    full: `${dd}-${mm}-${yyyy} ${hh}:${min}`,
    short: `${dd}/${mm} ${hh}:${min}`,
  };
}

async function fetchJsonFromHost<T>(host: string, pathAndQuery: string, timeoutMs = 4000): Promise<T> {
  const res = await fetch(`${host}${pathAndQuery}`, {
    headers: {
      'User-Agent': UA,
      Accept: 'application/json',
      Referer: `${host}/`,
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

async function fetchJsonWithHosts<T>(pathAndQuery: string, timeoutMs = 3800): Promise<T | null> {
  try {
    return await Promise.any(FIFA_HOSTS.slice(0, 2).map((h) => fetchJsonFromHost<T>(h, pathAndQuery, timeoutMs)));
  } catch {
    try {
      return await Promise.any(FIFA_HOSTS.slice(2).map((h) => fetchJsonFromHost<T>(h, pathAndQuery, timeoutMs + 500)));
    } catch {
      return null;
    }
  }
}

/** Fetch live/upcoming FIFA games merged from both 1xBet and MelBet mirrors */
async function fetchChampsForSports(sportIds: number[], dateFrom: number, dateTo: number): Promise<RawResultChamp[]> {
  const key = `${sportIds.join(',')}:${dateFrom}:${dateTo}`;
  const cached = champsCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.items;
  }
  const existing = inFlightChamps.get(key);
  if (existing) return existing;

  const task = (async () => {
    const sportParam = sportIds.join(',');
    const [res1x, resMel] = await Promise.all([
      fetchJsonFromHost<{ items?: RawResultChamp[] }>(
        'https://1xbit.com',
        `/service-api/result/web/api/v2/champs?dateFrom=${dateFrom}&dateTo=${dateTo}&lng=fr&sportIds=${sportParam}`,
        2600
      ).catch(() => null),
      fetchJsonFromHost<{ items?: RawResultChamp[] }>(
        'https://melbet.org',
        `/service-api/result/web/api/v2/champs?dateFrom=${dateFrom}&dateTo=${dateTo}&lng=fr&sportIds=${sportParam}`,
        2600
      ).catch(() => null),
    ]);

    const byId = new Map<number, RawResultChamp>();
    for (const c of [...(res1x?.items || []), ...(resMel?.items || [])]) {
      if (!c || typeof c.id !== 'number') continue;
      const prev = byId.get(c.id);
      if (!prev || (c.gamesCount || 0) > (prev.gamesCount || 0)) {
        byId.set(c.id, c);
      }
    }

    const items = Array.from(byId.values());
    if (items.length > 0) {
      champsCache.set(key, { expiresAt: Date.now() + CHAMPS_CACHE_TTL_MS, items });
    }
    return items;
  })().finally(() => {
    inFlightChamps.delete(key);
  });

  inFlightChamps.set(key, task);
  return task;
}

async function fetchChampGamesWindow(
  champId: number,
  days = 2,
  fresh = false
): Promise<RawResultGame[]> {
  const key = `${champId}:${days}`;
  if (!fresh) {
    const cached = champGamesCache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.items;
    }
  }
  const existing = inFlightChampGames.get(key);
  if (existing) return existing;

  const task = (async () => {
    const nowDate = new Date();
    const todayUtcMidnight = Math.floor(
      Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth(), nowDate.getUTCDate()) / 1000
    );

    const fetchDays = async (dayIndices: number[]) =>
      Promise.all(
        dayIndices.map(async (d) => {
          const df = todayUtcMidnight - d * 86400;
          const dt = df + 86400;
          const path = `/service-api/result/mobile/api/v2/games?dateFrom=${df}&dateTo=${dt}&lng=fr&champIds=${champId}`;
          const json = await fetchJsonWithHosts<{ items?: RawResultGame[] }>(path, 3800);
          return Array.isArray(json?.items) ? json.items : [];
        })
      );

    const primaryIndices = Array.from({ length: Math.min(2, days) }, (_, d) => d);
    const dayResults = await fetchDays(primaryIndices);
    const flatCount = dayResults.reduce((s, list) => s + list.length, 0);
    if (days > 2 && flatCount < 15) {
      const extraIndices = Array.from({ length: days - 2 }, (_, idx) => idx + 2);
      const extraResults = await fetchDays(extraIndices);
      dayResults.push(...extraResults);
    }

    const dedup = new Map<number, RawResultGame>();
    for (const list of dayResults) {
      for (const g of list) {
        if (!g || typeof g.id !== 'number') continue;
        if (!dedup.has(g.id)) {
          dedup.set(g.id, { ...g, champId });
        }
      }
    }

    const items = Array.from(dedup.values()).sort(
      (a, b) => (b.dateStart || 0) - (a.dateStart || 0)
    );
    if (items.length > 0) {
      champGamesCache.set(key, { expiresAt: Date.now() + CHAMP_GAMES_CACHE_TTL_MS, items });
    }
    return items;
  })().finally(() => {
    inFlightChampGames.delete(key);
  });

  inFlightChampGames.set(key, task);
  return task;
}

function leagueMatchScore(a: string, b: string): number {
  const na = norm(a);
  const nb = norm(b);
  if (!na || !nb) return 0;
  if (na === nb) return 100;
  if (na.includes(nb) || nb.includes(na)) return 85;
  const ta = na.split(' ').filter((w) => w.length >= 2);
  const tb = nb.split(' ').filter((w) => w.length >= 2);
  if (ta.length === 0 || tb.length === 0) return 0;
  let hits = 0;
  for (const x of ta) {
    if (tb.includes(x)) hits += 1;
  }
  return Math.round((hits / Math.max(ta.length, tb.length)) * 80);
}

function makeShortCode(teamName: string, used: Set<string>): string {
  const words = norm(teamName)
    .replace(/\b(club|fc|cf|sc|ac|as|de|la|el)\b/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  let base = '';
  if (words.length >= 2 && words[0] === 'manchester') {
    base = words[1].startsWith('city') ? 'MCI' : 'MUN';
  } else if (words.length >= 2 && words[0] === 'atletico') {
    base = 'ATM';
  } else if (words.length >= 2 && words[0] === 'real') {
    base = 'RMA';
  } else if (words.length >= 2 && words[0] === 'paris') {
    base = 'PSG';
  } else if (words.length >= 2 && words[0] === 'borussia') {
    base = 'BVB';
  } else if (words.length >= 1) {
    base = words[0].slice(0, 3).toUpperCase();
  }
  if (!base) base = 'EQP';

  let candidate = base;
  let idx = 2;
  while (used.has(candidate)) {
    candidate = `${base.slice(0, 2)}${idx}`;
    idx += 1;
  }
  used.add(candidate);
  return candidate;
}

function summarizeFifaMatchesToRow(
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
      if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
      return a.team.localeCompare(b.team, 'fr');
    })
    .map((r, i) => ({ ...r, rank: i + 1 }));
}

function computeFifaStreaks(params: {
  homeTeam: string;
  awayTeam: string;
  homeRecent: FlashscoreRecentMatch[];
  awayRecent: FlashscoreRecentMatch[];
  h2h: FlashscoreH2HMatch[];
}): FlashscoreStreakItem[] {
  const streaks: FlashscoreStreakItem[] = [];

  const countLeading = (list: FlashscoreRecentMatch[], pred: (m: FlashscoreRecentMatch) => boolean): number => {
    let c = 0;
    for (const m of list) {
      if (pred(m)) c += 1;
      else break;
    }
    return c;
  };
  const myG = (m: FlashscoreRecentMatch) => (m.isHome ? m.homeGoals : m.awayGoals);

  const hw = countLeading(params.homeRecent, (m) => m.outcome === 'V');
  const hs = countLeading(params.homeRecent, (m) => myG(m) > 0);
  const hu = countLeading(params.homeRecent, (m) => m.outcome !== 'D');
  if (hw >= 3) {
    streaks.push({ value: hw, tone: 'home', title: `${params.homeTeam} reste sur ${hw} victoires FIFA de suite`, subtitle: 'Forme FIFA temps réel' });
  } else if (hs >= 3) {
    streaks.push({ value: hs, tone: 'home', title: `${params.homeTeam} marque depuis ${hs} matchs FIFA`, subtitle: 'Forme FIFA temps réel' });
  } else if (hu >= 3) {
    streaks.push({ value: hu, tone: 'home', title: `${params.homeTeam} invaincu depuis ${hu} matchs FIFA`, subtitle: 'Forme FIFA temps réel' });
  }

  const h2h5 = params.h2h.slice(0, 5);
  if (h2h5.length >= 3) {
    const btts = h2h5.filter((m) => m.homeGoals > 0 && m.awayGoals > 0).length;
    const o25 = h2h5.filter((m) => m.homeGoals + m.awayGoals >= 3).length;
    if (o25 >= Math.ceil(h2h5.length * 0.6)) {
      streaks.push({ value: o25, tone: 'h2h', title: `${o25} des ${h2h5.length} derniers H2H FIFA à +2.5 buts`, subtitle: 'Têtes-à-têtes FIFA' });
    } else if (btts >= Math.ceil(h2h5.length * 0.6)) {
      streaks.push({ value: btts, tone: 'h2h', title: `${btts} des ${h2h5.length} derniers H2H FIFA avec BTTS Oui`, subtitle: 'Têtes-à-têtes FIFA' });
    }
  }

  const aw = countLeading(params.awayRecent, (m) => m.outcome === 'V');
  const as = countLeading(params.awayRecent, (m) => myG(m) > 0);
  const au = countLeading(params.awayRecent, (m) => m.outcome !== 'D');
  if (aw >= 3) {
    streaks.push({ value: aw, tone: 'away', title: `${params.awayTeam} reste sur ${aw} victoires FIFA de suite`, subtitle: 'Forme FIFA temps réel' });
  } else if (as >= 3) {
    streaks.push({ value: as, tone: 'away', title: `${params.awayTeam} marque depuis ${as} matchs FIFA`, subtitle: 'Forme FIFA temps réel' });
  } else if (au >= 3) {
    streaks.push({ value: au, tone: 'away', title: `${params.awayTeam} invaincu depuis ${au} matchs FIFA`, subtitle: 'Forme FIFA temps réel' });
  }

  return streaks.slice(0, 4);
}

export async function fetchFifaVirtualMatchData(params: {
  homeTeam: string;
  awayTeam: string;
  homeTeamEn?: string;
  awayTeamEn?: string;
  league?: string;
  leagueId?: number;
  sportId?: number;
  sportName?: string;
  fresh?: boolean;
}): Promise<FlashscoreMatchData | null> {
  const key = `fifa:${params.sportId ?? 85}:${params.leagueId ?? norm(params.league || '')}:${norm(params.homeTeam)}:${norm(params.awayTeam)}`;
  if (!params.fresh) {
    const cached = fifaDataCache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
  }

  const existing = inFlightFifaMatch.get(key);
  if (existing) return existing;

  const task = computeFifaVirtualMatchData(key, params).finally(() => {
    inFlightFifaMatch.delete(key);
  });
  inFlightFifaMatch.set(key, task);
  return task;
}

async function computeFifaVirtualMatchData(
  key: string,
  params: {
    homeTeam: string;
    awayTeam: string;
    homeTeamEn?: string;
    awayTeamEn?: string;
    league?: string;
    leagueId?: number;
    sportId?: number;
    sportName?: string;
    fresh?: boolean;
  }
): Promise<FlashscoreMatchData | null> {

  const nowDate = new Date();
  const todayUtcMidnight = Math.floor(
    Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth(), nowDate.getUTCDate()) / 1000
  );
  const sportIds = params.sportId === 276 ? [276, 85] : [85, 276];

  let targetChampId = typeof params.leagueId === 'number' && params.leagueId > 0 ? params.leagueId : 0;
  let resolvedLeagueName = (params.league || '').trim() || 'FIFA Virtuel';

  const allChamps = await fetchChampsForSports(
    sportIds,
    todayUtcMidnight - 86400,
    todayUtcMidnight + 86400
  );

  if (!targetChampId && allChamps.length > 0) {
    let bestChamp: RawResultChamp | null = null;
    let bestScore = 0;
    for (const c of allChamps) {
      const s = leagueMatchScore(resolvedLeagueName, c.name);
      if (s > bestScore) {
        bestScore = s;
        bestChamp = c;
      }
    }
    if (bestChamp && bestScore >= 40) {
      targetChampId = bestChamp.id;
      resolvedLeagueName = bestChamp.name || resolvedLeagueName;
    }
  } else if (targetChampId) {
    const found = allChamps.find((c) => c.id === targetChampId);
    if (found?.name) resolvedLeagueName = found.name;
  }

  let primaryGames: RawResultGame[] = targetChampId
    ? await fetchChampGamesWindow(targetChampId, 4, Boolean(params.fresh))
    : [];

  // If still empty or not a league match, gather top non-penalty FIFA champs to resolve teams cleanly
  let supplementalGames: RawResultGame[] = [];
  if (primaryGames.length === 0) {
    const candidateChamps = allChamps
      .filter((c) => !/penalty/i.test(c.name) || /penalty/i.test(resolvedLeagueName))
      .slice(0, 6);
    const lists = await Promise.all(candidateChamps.map((c) => fetchChampGamesWindow(c.id, 2, Boolean(params.fresh))));
    supplementalGames = lists.flat();
    // Pick champ containing both home & away if targetChampId wasn't found
    for (const c of candidateChamps) {
      const cg = supplementalGames.filter((g) => g.champId === c.id);
      const hasH = cg.some((g) => fifaTeamsMatch(g.opp1, params.homeTeam) || fifaTeamsMatch(g.opp2, params.homeTeam));
      const hasA = cg.some((g) => fifaTeamsMatch(g.opp1, params.awayTeam) || fifaTeamsMatch(g.opp2, params.awayTeam));
      if (hasH && hasA) {
        primaryGames = cg;
        targetChampId = c.id;
        resolvedLeagueName = c.name;
        break;
      }
    }
  }

  const poolGames = primaryGames.length > 0 ? primaryGames : supplementalGames;
  if (poolGames.length === 0) {
    return null;
  }

  const homeCandidates = Array.from(new Set([params.homeTeam, params.homeTeamEn].filter((s): s is string => Boolean(s && s.trim()))));
  const awayCandidates = Array.from(new Set([params.awayTeam, params.awayTeamEn].filter((s): s is string => Boolean(s && s.trim()))));

  const isTargetHome = (name: string) => homeCandidates.some((c) => fifaTeamsMatch(name, c));
  const isTargetAway = (name: string) => awayCandidates.some((c) => fifaTeamsMatch(name, c));

  // Build overall, home, away, form5/10/15 tables from primaryGames (tournament table)
  interface TeamAcc {
    name: string;
    logoUrl?: string;
    isHomeTeam: boolean;
    isAwayTeam: boolean;
    allMatches: FlashscoreRecentMatch[];
    homeMatches: FlashscoreRecentMatch[];
    awayMatches: FlashscoreRecentMatch[];
  }

  const teamAccMap = new Map<string, TeamAcc>();
  const ensureTeam = (rawName: string, logo?: string): TeamAcc => {
    const keyName = canonicalFifaTeam(rawName) || norm(rawName);
    let acc = teamAccMap.get(keyName);
    if (!acc) {
      acc = {
        name: rawName.trim(),
        logoUrl: logo,
        isHomeTeam: isTargetHome(rawName),
        isAwayTeam: isTargetAway(rawName),
        allMatches: [],
        homeMatches: [],
        awayMatches: [],
      };
      teamAccMap.set(keyName, acc);
    } else if (!acc.logoUrl && logo) {
      acc.logoUrl = logo;
    }
    return acc;
  };

  // Also track latest H2H cell scores for tournament cross-table
  const pairLatestScore = new Map<string, string>();

  const tableSource = primaryGames.length > 0 ? primaryGames : poolGames;
  for (const g of tableSource) {
    const score = parseScorePair(g.scoreBase || g.scoreAdd);
    if (!score) continue;

    const l1 = buildTeamLogoUrl(g.opp1Images);
    const l2 = buildTeamLogoUrl(g.opp2Images);
    const t1 = ensureTeam(g.opp1, l1);
    const t2 = ensureTeam(g.opp2, l2);
    const dates = formatUnixDateTime(g.dateStart);

    const out1: 'V' | 'N' | 'D' = score.home > score.away ? 'V' : score.home < score.away ? 'D' : 'N';
    const out2: 'V' | 'N' | 'D' = score.away > score.home ? 'V' : score.away < score.home ? 'D' : 'N';

    const rec1: FlashscoreRecentMatch = {
      date: dates.full,
      shortDate: dates.short,
      competition: g.champName || resolvedLeagueName,
      homeTeam: g.opp1,
      awayTeam: g.opp2,
      homeGoals: score.home,
      awayGoals: score.away,
      score: `${score.home} - ${score.away}`,
      outcome: out1,
      isHome: true,
    };
    const rec2: FlashscoreRecentMatch = {
      date: dates.full,
      shortDate: dates.short,
      competition: g.champName || resolvedLeagueName,
      homeTeam: g.opp1,
      awayTeam: g.opp2,
      homeGoals: score.home,
      awayGoals: score.away,
      score: `${score.home} - ${score.away}`,
      outcome: out2,
      isHome: false,
    };

    t1.allMatches.push(rec1);
    t1.homeMatches.push(rec1);
    t2.allMatches.push(rec2);
    t2.awayMatches.push(rec2);

    const k1 = canonicalFifaTeam(g.opp1);
    const k2 = canonicalFifaTeam(g.opp2);
    const pairKey = `${k1}::${k2}`;
    if (!pairLatestScore.has(pairKey)) {
      pairLatestScore.set(pairKey, `${score.home}:${score.away}`);
    }
    const revKey = `${k2}::${k1}`;
    if (!pairLatestScore.has(revKey)) {
      pairLatestScore.set(revKey, `${score.away}:${score.home}`);
    }
  }

  const allAccs = Array.from(teamAccMap.values());
  const overallRows = sortRows(
    allAccs.map((acc) =>
      summarizeFifaMatchesToRow(
        {
          rank: 0,
          team: acc.name,
          logoUrl: acc.logoUrl,
          mj: 0,
          goalsFor: 0,
          goalsAgainst: 0,
          pts: 0,
          isHomeTeam: acc.isHomeTeam || undefined,
          isAwayTeam: acc.isAwayTeam || undefined,
        },
        acc.allMatches
      )
    )
  );

  const homeStandingsRows = sortRows(
    allAccs.map((acc) =>
      summarizeFifaMatchesToRow(
        {
          rank: 0,
          team: acc.name,
          logoUrl: acc.logoUrl,
          mj: 0,
          goalsFor: 0,
          goalsAgainst: 0,
          pts: 0,
          isHomeTeam: acc.isHomeTeam || undefined,
          isAwayTeam: acc.isAwayTeam || undefined,
        },
        acc.homeMatches
      )
    )
  );

  const awayStandingsRows = sortRows(
    allAccs.map((acc) =>
      summarizeFifaMatchesToRow(
        {
          rank: 0,
          team: acc.name,
          logoUrl: acc.logoUrl,
          mj: 0,
          goalsFor: 0,
          goalsAgainst: 0,
          pts: 0,
          isHomeTeam: acc.isHomeTeam || undefined,
          isAwayTeam: acc.isAwayTeam || undefined,
        },
        acc.awayMatches
      )
    )
  );

  const buildWindowRows = (limit: number) =>
    sortRows(
      allAccs.map((acc) =>
        summarizeFifaMatchesToRow(
          {
            rank: 0,
            team: acc.name,
            logoUrl: acc.logoUrl,
            mj: 0,
            goalsFor: 0,
            goalsAgainst: 0,
            pts: 0,
            isHomeTeam: acc.isHomeTeam || undefined,
            isAwayTeam: acc.isAwayTeam || undefined,
          },
          acc.allMatches.slice(0, limit)
        )
      )
    );

  const form5Rows = buildWindowRows(5);
  const form10Rows = buildWindowRows(10);
  const form15Rows = buildWindowRows(15);

  const homeAcc = allAccs.find((a) => a.isHomeTeam);
  const awayAcc = allAccs.find((a) => a.isAwayTeam);

  // Extract 10 recent matches per target team (if < 10 in tournament, fallback across all FIFA champs)
  const extractTeamRecentFromGames = (
    games: RawResultGame[],
    matcher: (name: string) => boolean
  ): FlashscoreRecentMatch[] => {
    const out: FlashscoreRecentMatch[] = [];
    for (const g of games) {
      const m1 = matcher(g.opp1);
      const m2 = matcher(g.opp2);
      if (!m1 && !m2) continue;
      const score = parseScorePair(g.scoreBase || g.scoreAdd);
      if (!score) continue;
      const isHome = m1;
      const myG = isHome ? score.home : score.away;
      const oppG = isHome ? score.away : score.home;
      const outcome: 'V' | 'N' | 'D' = myG > oppG ? 'V' : myG < oppG ? 'D' : 'N';
      const dates = formatUnixDateTime(g.dateStart);
      out.push({
        date: dates.full,
        shortDate: dates.short,
        competition: g.champName || resolvedLeagueName,
        homeTeam: g.opp1,
        awayTeam: g.opp2,
        homeGoals: score.home,
        awayGoals: score.away,
        score: `${score.home} - ${score.away}`,
        outcome,
        isHome,
      });
      if (out.length >= 15) break;
    }
    return out;
  };

  let homeRecent = homeAcc ? homeAcc.allMatches.slice(0, 15) : extractTeamRecentFromGames(poolGames, isTargetHome);
  let awayRecent = awayAcc ? awayAcc.allMatches.slice(0, 15) : extractTeamRecentFromGames(poolGames, isTargetAway);

  // Extract 5+ H2H matches between the two FIFA clubs
  let h2hRaw = tableSource.filter(
    (g) =>
      (isTargetHome(g.opp1) && isTargetAway(g.opp2)) ||
      (isTargetAway(g.opp1) && isTargetHome(g.opp2))
  );

  // If fewer than 5 H2H in this tournament, supplement from other active FIFA leagues (excluding penalty shoots unless current is penalty)
  if (h2hRaw.length < 5 && allChamps.length > 0) {
    const extraChamps = allChamps
      .filter((c) => c.id !== targetChampId && (/penalty/i.test(resolvedLeagueName) ? /penalty/i.test(c.name) : !/penalty/i.test(c.name)))
      .slice(0, 4);
    if (extraChamps.length > 0) {
      const extraLists = await Promise.all(extraChamps.map((c) => fetchChampGamesWindow(c.id, 2, false)));
      const extraGames = extraLists.flat();
      if (homeRecent.length < 10) {
        const moreH = extractTeamRecentFromGames(extraGames, isTargetHome);
        const seen = new Set(homeRecent.map((m) => `${m.date}|${m.homeTeam}|${m.awayTeam}`));
        for (const m of moreH) {
          if (!seen.has(`${m.date}|${m.homeTeam}|${m.awayTeam}`)) {
            homeRecent.push(m);
            if (homeRecent.length >= 15) break;
          }
        }
      }
      if (awayRecent.length < 10) {
        const moreA = extractTeamRecentFromGames(extraGames, isTargetAway);
        const seen = new Set(awayRecent.map((m) => `${m.date}|${m.homeTeam}|${m.awayTeam}`));
        for (const m of moreA) {
          if (!seen.has(`${m.date}|${m.homeTeam}|${m.awayTeam}`)) {
            awayRecent.push(m);
            if (awayRecent.length >= 15) break;
          }
        }
      }
      const extraH2H = extraGames.filter(
        (g) =>
          (isTargetHome(g.opp1) && isTargetAway(g.opp2)) ||
          (isTargetAway(g.opp1) && isTargetHome(g.opp2))
      );
      const seenIds = new Set(h2hRaw.map((g) => g.id));
      for (const g of extraH2H) {
        if (!seenIds.has(g.id)) {
          h2hRaw.push(g);
          seenIds.add(g.id);
        }
      }
      h2hRaw.sort((a, b) => (b.dateStart || 0) - (a.dateStart || 0));
    }
  }

  const headToHead: FlashscoreH2HMatch[] = h2hRaw
    .map((g) => {
      const score = parseScorePair(g.scoreBase || g.scoreAdd);
      if (!score) return null;
      let winner: 'home' | 'away' | 'draw' = 'draw';
      if (score.home !== score.away) {
        const winName = score.home > score.away ? g.opp1 : g.opp2;
        if (isTargetHome(winName)) winner = 'home';
        else if (isTargetAway(winName)) winner = 'away';
        else winner = score.home > score.away ? 'home' : 'away';
      }
      const badgeForHome: 'V' | 'N' | 'D' = winner === 'home' ? 'V' : winner === 'away' ? 'D' : 'N';
      const dates = formatUnixDateTime(g.dateStart);
      return {
        date: dates.full,
        shortDate: dates.short,
        competition: g.champName || resolvedLeagueName,
        homeTeam: g.opp1,
        awayTeam: g.opp2,
        homeGoals: score.home,
        awayGoals: score.away,
        score: `${score.home} - ${score.away}`,
        winner,
        badgeForHome,
        note: g.champName || resolvedLeagueName,
      };
    })
    .filter((x): x is FlashscoreH2HMatch => x !== null)
    .slice(0, 10);

  let homeSnapshot = overallRows.find((r) => r.isHomeTeam);
  let awaySnapshot = overallRows.find((r) => r.isAwayTeam);

  if (!homeSnapshot && homeRecent.length > 0) {
    homeSnapshot = summarizeFifaMatchesToRow(
      {
        rank: 0,
        team: params.homeTeam,
        mj: homeRecent.length,
        goalsFor: 0,
        goalsAgainst: 0,
        pts: 0,
        isHomeTeam: true,
      },
      homeRecent
    );
  }
  if (!awaySnapshot && awayRecent.length > 0) {
    awaySnapshot = summarizeFifaMatchesToRow(
      {
        rank: 0,
        team: params.awayTeam,
        mj: awayRecent.length,
        goalsFor: 0,
        goalsAgainst: 0,
        pts: 0,
        isAwayTeam: true,
      },
      awayRecent
    );
  }

  const calcFormPts = (list: FlashscoreRecentMatch[], n: number) =>
    list.slice(0, n).reduce((s, m) => s + (m.outcome === 'V' ? 3 : m.outcome === 'N' ? 1 : 0), 0);

  const homeForm5 = homeRecent.slice(0, 5).map((m) => m.outcome).join('-');
  const awayForm5 = awayRecent.slice(0, 5).map((m) => m.outcome).join('-');
  const homeForm10 = homeRecent.slice(0, 10).map((m) => m.outcome).join('-');
  const awayForm10 = awayRecent.slice(0, 10).map((m) => m.outcome).join('-');

  const h2h5 = headToHead.slice(0, 5);
  const h2hTotals = {
    total: h2h5.length,
    homeWins: h2h5.filter((m) => m.winner === 'home').length,
    draws: h2h5.filter((m) => m.winner === 'draw').length,
    awayWins: h2h5.filter((m) => m.winner === 'away').length,
    bttsCount: h2h5.filter((m) => m.homeGoals > 0 && m.awayGoals > 0).length,
    over25Count: h2h5.filter((m) => m.homeGoals + m.awayGoals >= 3).length,
  };

  // Build MelBet-style Tournament Cross-Table (top 12 clubs + always home & away)
  const usedCodes = new Set<string>();
  const pickedForCross: FlashscoreStandingRow[] = [];
  for (const r of overallRows) {
    if (r.isHomeTeam || r.isAwayTeam || pickedForCross.length < 10) {
      if (!pickedForCross.some((x) => x.team === r.team)) {
        pickedForCross.push(r);
      }
    }
    if (pickedForCross.length >= 12) break;
  }

  const crossTeams: FifaTournamentCrossTableTeam[] = pickedForCross.map((r) => ({
    code: makeShortCode(r.team, usedCodes),
    name: r.team,
    logoUrl: r.logoUrl,
    isHomeTeam: r.isHomeTeam,
    isAwayTeam: r.isAwayTeam,
  }));

  const crossCells: Record<string, string | null> = {};
  for (let i = 0; i < crossTeams.length; i += 1) {
    for (let j = 0; j < crossTeams.length; j += 1) {
      if (i === j) {
        crossCells[`${i}:${j}`] = null;
        continue;
      }
      const ki = canonicalFifaTeam(crossTeams[i].name);
      const kj = canonicalFifaTeam(crossTeams[j].name);
      crossCells[`${i}:${j}`] = pairLatestScore.get(`${ki}::${kj}`) ?? null;
    }
  }

  const buildTeamStatSnap = (
    snap: FlashscoreStandingRow | undefined,
    recent: FlashscoreRecentMatch[],
    form5Str: string,
    form10Str: string,
    fallbackName: string
  ): FifaTeamStatSnapshot | undefined => {
    const mj = snap?.mj || recent.length;
    if (mj === 0) return undefined;
    const wins = snap?.wins ?? recent.filter((m) => m.outcome === 'V').length;
    const draws = snap?.draws ?? recent.filter((m) => m.outcome === 'N').length;
    const losses = snap?.losses ?? recent.filter((m) => m.outcome === 'D').length;
    const gf = snap?.goalsFor ?? recent.reduce((s, m) => s + (m.isHome ? m.homeGoals : m.awayGoals), 0);
    const ga = snap?.goalsAgainst ?? recent.reduce((s, m) => s + (m.isHome ? m.awayGoals : m.homeGoals), 0);
    const pts = snap?.pts ?? wins * 3 + draws;
    return {
      team: snap?.team || fallbackName,
      logoUrl: snap?.logoUrl,
      rank: snap?.rank || 0,
      mj,
      wins,
      draws,
      losses,
      pts,
      goalsFor: gf,
      goalsAgainst: ga,
      form5: form5Str,
      form10: form10Str,
      form10Pts: calcFormPts(recent, 10),
      form15Pts: calcFormPts(recent, 15),
      winRatePct: Math.round((wins / Math.max(1, mj)) * 100),
      avgGoalsFor: Number((gf / Math.max(1, mj)).toFixed(2)),
      avgGoalsAgainst: Number((ga / Math.max(1, mj)).toFixed(2)),
    };
  };

  const activeStreaks = computeFifaStreaks({
    homeTeam: params.homeTeam,
    awayTeam: params.awayTeam,
    homeRecent,
    awayRecent,
    h2h: headToHead,
  });

  const fifaHomeStats = buildTeamStatSnap(homeSnapshot, homeRecent, homeForm5, homeForm10, params.homeTeam);
  const fifaAwayStats = buildTeamStatSnap(awaySnapshot, awayRecent, awayForm5, awayForm10, params.awayTeam);

  const result: FlashscoreMatchData & {
    providerLabel?: string;
    isFifaVirtual?: boolean;
    homeForm10?: string;
    awayForm10?: string;
    fifaTeamStats?: {
      home?: FifaTeamStatSnapshot;
      away?: FifaTeamStatSnapshot;
    };
    crossTable?: FifaTournamentCrossTable;
  } = {
    provider: 'Flashscore',
    providerLabel: '1xBet · MelBet FIFA Virtuel',
    isFifaVirtual: true,
    fsMatchId: String(targetChampId || 'fifa'),
    fsSportId: params.sportId ?? 85,
    leagueName: resolvedLeagueName,
    homeTeam: homeSnapshot?.team || params.homeTeam,
    awayTeam: awaySnapshot?.team || params.awayTeam,
    fetchedAtIso: new Date().toISOString(),
    homeRecentMatches: homeRecent.slice(0, 10),
    awayRecentMatches: awayRecent.slice(0, 10),
    homeForm5,
    awayForm5,
    homeForm10,
    awayForm10,
    homeForm10Pts: homeRecent.length > 0 ? calcFormPts(homeRecent, 10) : homeSnapshot?.pts ?? 0,
    awayForm10Pts: awayRecent.length > 0 ? calcFormPts(awayRecent, 10) : awaySnapshot?.pts ?? 0,
    homeForm15Pts: homeRecent.length > 0 ? calcFormPts(homeRecent, 15) : homeSnapshot?.pts ?? 0,
    awayForm15Pts: awayRecent.length > 0 ? calcFormPts(awayRecent, 15) : awaySnapshot?.pts ?? 0,
    headToHead: headToHead.slice(0, 5),
    h2hTotals,
    activeStreaks,
    zonesLegend: [
      { label: 'Top 4 · Zone Champions FIFA', color: '#2563EB' },
      { label: 'Milieu de tableau FIFA', color: '#16A34A' },
    ],
    standings: {
      overall: overallRows,
      home: homeStandingsRows,
      away: awayStandingsRows,
      form5: form5Rows,
      form10: form10Rows,
      form15: form15Rows,
    },
    homeSnapshot,
    awaySnapshot,
    fifaTeamStats: {
      home: fifaHomeStats,
      away: fifaAwayStats,
    },
    crossTable: crossTeams.length >= 3 ? {
      leagueName: resolvedLeagueName,
      teams: crossTeams,
      cells: crossCells,
    } : undefined,
  };

  fifaDataCache.set(key, {
    expiresAt: Date.now() + MATCH_DATA_CACHE_TTL_MS,
    data: result,
  });
  return result;
}
