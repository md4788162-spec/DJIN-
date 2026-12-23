import {
  fetchFlashscoreMatchData,
  type FlashscoreMatchData,
} from './flashscoreService.ts';
import {
  fetchFifaVirtualMatchData,
  isFifaVirtualMatch,
} from './fifaVirtualService.ts';

export interface LiveStandingRow {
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

export interface LiveRosterPlayer {
  number: number;
  name: string;
  shortName: string;
  fullName?: string;
  position: 'GK' | 'DEF' | 'MID' | 'FWD';
  isGoalkeeper: boolean;
  isCaptain?: boolean;
  countryCode?: string;
  photoUrl?: string;
  goals?: number;
  yellowCard?: boolean;
  redCard?: boolean;
  subbedIn?: boolean;
  subbedOut?: boolean;
  eventMinute?: string;
  injuryNote?: string;
}

export interface LiveTeamRosterContext {
  teamName: string;
  coachName?: string;
  coachCountryCode?: string;
  isOfficialLineup?: boolean;
  officialXI?: LiveRosterPlayer[];
  officialSubs?: LiveRosterPlayer[];
  officialFormation?: string;
  squad: LiveRosterPlayer[];
  injuries: Array<{ name: string; reason: string; countryCode?: string; photoUrl?: string }>;
}

export interface LiveStandingsBundle {
  leagueName: string;
  espnSlug: string;
  espnSport: 'soccer' | 'basketball' | 'hockey';
  fetchedAtIso: string;
  zonesLegend: Array<{ label: string; color: string }>;
  standings: {
    overall: LiveStandingRow[];
    home: LiveStandingRow[];
    away: LiveStandingRow[];
    form5: LiveStandingRow[];
    form10: LiveStandingRow[];
    form15: LiveStandingRow[];
  };
  homeTeamContext?: LiveTeamRosterContext;
  awayTeamContext?: LiveTeamRosterContext;
  homeSnapshot?: LiveStandingRow;
  awaySnapshot?: LiveStandingRow;
  flashscore?: FlashscoreMatchData;
}

interface EspnStandingStat {
  name?: string;
  value?: number;
  displayValue?: string;
}

interface EspnStandingEntry {
  team?: {
    id?: string;
    displayName?: string;
    shortDisplayName?: string;
    name?: string;
    logos?: Array<{ href?: string }>;
  };
  note?: {
    color?: string;
    description?: string;
    rank?: number;
  };
  stats?: EspnStandingStat[];
}

interface EspnScheduleEvent {
  id?: string;
  date?: string;
  competitions?: Array<{
    status?: { type?: { completed?: boolean; state?: string } };
    competitors?: Array<{
      id?: string;
      homeAway?: 'home' | 'away';
      score?: { value?: number; displayValue?: string } | string | number;
      team?: { id?: string; displayName?: string };
    }>;
  }>;
}

interface EspnRosterResponse {
  coach?: Array<{ firstName?: string; lastName?: string }>;
  athletes?: Array<{
    id?: string;
    displayName?: string;
    fullName?: string;
    shortName?: string;
    lastName?: string;
    jersey?: string;
    position?: { abbreviation?: string; name?: string };
    flag?: { href?: string; alt?: string };
    citizenship?: string;
    injuries?: Array<{ status?: string; type?: { description?: string }; details?: { type?: string } }>;
    status?: { type?: string; name?: string };
  }>;
}

interface EspnSummaryRosterPlayer {
  active?: boolean;
  starter?: boolean;
  jersey?: string;
  formationPlace?: string;
  subbedIn?: boolean;
  subbedOut?: boolean;
  position?: { abbreviation?: string; name?: string; displayName?: string };
  athlete?: {
    id?: string;
    lastName?: string;
    fullName?: string;
    displayName?: string;
    shortName?: string;
    citizenship?: string;
    flag?: { href?: string };
  };
  plays?: Array<{
    clock?: { displayValue?: string };
    scoringPlay?: boolean;
    didScore?: boolean;
    ownGoal?: boolean;
    yellowCard?: boolean;
    redCard?: boolean;
    substitution?: boolean;
  }>;
}

interface EspnSummaryResponse {
  rosters?: Array<{
    homeAway?: 'home' | 'away';
    formation?: string;
    team?: { id?: string; displayName?: string };
    roster?: EspnSummaryRosterPlayer[];
  }>;
}

interface TransfermarktPlayerEntry {
  id?: string;
  name?: string;
  imageUrl?: string;
  shirtNumber?: number | string;
  isCaptain?: boolean;
  nationality?: string[];
  position?: string;
}

const LIVE_CACHE_TTL_MS = 2 * 60 * 1000;
const PHOTO_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const liveBundleCache = new Map<string, { expiresAt: number; data: LiveStandingsBundle }>();
const inFlightLiveBundle = new Map<string, Promise<LiveStandingsBundle | null>>();
const tmSquadCache = new Map<string, { expiresAt: number; players: TransfermarktPlayerEntry[] }>();
const wikiPhotoCache = new Map<string, { expiresAt: number; url: string | null }>();

let tmQueueChain: Promise<void> = Promise.resolve();
let lastTmRequestAt = 0;

function enqueueTransfermarktTask<T>(task: () => Promise<T>): Promise<T> {
  const run = tmQueueChain.then(async () => {
    const elapsed = Date.now() - lastTmRequestAt;
    if (elapsed < 900) {
      await new Promise((r) => setTimeout(r, 900 - elapsed));
    }
    try {
      return await task();
    } finally {
      lastTmRequestAt = Date.now();
    }
  });
  tmQueueChain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

export async function fetchWikipediaPhotosBatch(names: string[]): Promise<Map<string, string>> {
  const normKey = (val: string) =>
    val
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

  const out = new Map<string, string>();
  const uncached: string[] = [];
  for (const rawName of names) {
    const clean = rawName.trim();
    if (!clean) continue;
    const key = normKey(clean);
    if (!key) continue;
    const hit = wikiPhotoCache.get(key);
    if (hit && hit.expiresAt > Date.now()) {
      if (hit.url) out.set(key, hit.url);
    } else if (!uncached.some((u) => normKey(u) === key)) {
      uncached.push(clean);
    }
  }

  const chunks: string[][] = [];
  for (let i = 0; i < uncached.length; i += 40) {
    chunks.push(uncached.slice(i, i + 40));
  }

  await Promise.all(
    chunks.slice(0, 3).map(async (chunk) => {
      try {
        const url = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(chunk.join('|'))}&prop=pageimages&pithumbsize=180&redirects=1&format=json`;
        const r = await fetch(url, {
          headers: { 'User-Agent': 'RadarMatch/1.0 (https://radarmatch.app)' },
          signal: AbortSignal.timeout(4500),
        });
        if (!r.ok) return;
        const data = (await r.json()) as {
          query?: {
            normalized?: Array<{ from: string; to: string }>;
            redirects?: Array<{ from: string; to: string }>;
            pages?: Record<string, { title?: string; thumbnail?: { source?: string } }>;
          };
        };
        const normMap = new Map<string, string>();
        for (const n of data.query?.normalized || []) normMap.set(n.to, n.from);
        const redirMap = new Map<string, string>();
        for (const rd of data.query?.redirects || []) redirMap.set(rd.to, rd.from);

        const pages = Object.values(data.query?.pages || {});
        for (const page of pages) {
          const thumb = page.thumbnail?.source;
          if (!thumb || !page.title) continue;
          const origFromRedir = redirMap.get(page.title) || page.title;
          const orig = normMap.get(origFromRedir) || origFromRedir;
          for (const alias of [page.title, origFromRedir, orig]) {
            const k = normKey(alias);
            wikiPhotoCache.set(k, { expiresAt: Date.now() + PHOTO_CACHE_TTL_MS, url: thumb });
            out.set(k, thumb);
          }
        }
      } catch {
        // ignore Wikipedia timeout
      }
    })
  );

  return out;
}

let cachedEspnSoccerSlugs: { expiresAt: number; slugs: string[] } | null = null;

function normStr(val: string): string {
  return val
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function normalizeClubNameForMatch(name: string): string {
  return normStr(name)
    .replace(/\b(fc|sc|sv|cf|afc|fk|sk|bk|as|us|rc|cd|ud|sd|rb|vfb|vfl|tsg|bsc|fsv|spvgg|club|1)\b/g, ' ')
    .replace(/\b(atletico(\s+de)?\s+madrid|atl\.?\s*madrid)\b/g, 'atletico madrid')
    .replace(/\bathletic(\s+club)?(\s+bilbao)?\b/g, 'athletic bilbao')
    .replace(/\bvalence\b/g, 'valencia')
    .replace(/\bhambourg\b/g, 'hamburg')
    .replace(/\bmunich\b/g, 'munich')
    .replace(/\bbayern munchen\b/g, 'bayern munich')
    .replace(/\bfribourg\b/g, 'freiburg')
    .replace(/\bmayence\b/g, 'mainz')
    .replace(/\bcologne\b/g, 'cologne')
    .replace(/\bkoln\b/g, 'cologne')
    .replace(/\bfrancfort\b/g, 'frankfurt')
    .replace(/\bbreme\b/g, 'bremen')
    .replace(/\bmonchengladbach\b/g, 'monchengladbach')
    .replace(/\bespanyol\s+barcelon[ae]\b/g, 'espanyol')
    .replace(/\bbarcelone\b/g, 'barcelona')
    .replace(/\bparis saint germain\b|\bpsg\b/g, 'paris saint germain')
    .replace(/\bolympique marseille\b|\bom\b/g, 'marseille')
    .replace(/\bolympique lyonnais\b|\bol\b/g, 'lyon')
    .replace(/\binter\s+milan\b|\binternazionale\b/g, 'inter')
    .replace(/\bmilan ac\b/g, 'ac milan')
    .replace(/\bman(\.|chester)?\s+city\b/g, 'manchester city')
    .replace(/\bman(\.|chester)?\s+(utd|united)\b/g, 'manchester united')
    .replace(/\s+/g, ' ')
    .trim();
}

const AMBIGUOUS_CITY_TOKENS = new Set([
  'madrid',
  'milan',
  'manchester',
  'london',
  'barcelona',
  'seville',
  'sevilla',
  'munich',
  'rome',
  'roma',
  'paris',
  'liverpool',
  'bristol',
  'sheffield',
  'athletic',
  'atletico',
  'real',
  'united',
  'city',
  'olympique',
  'sporting',
  'racing',
]);

export function clubsMatch(candidate: string, target: string): boolean {
  if (!candidate || !target) return false;
  const a = normalizeClubNameForMatch(candidate);
  const b = normalizeClubNameForMatch(target);
  if (!a || !b) return false;
  if (a === b) return true;

  const hasWord = (s: string, w: string) => new RegExp(`\\b${w}\\b`).test(s);
  if ((hasWord(a, 'real') && (hasWord(b, 'atletico') || hasWord(b, 'athletic'))) ||
      (hasWord(b, 'real') && (hasWord(a, 'atletico') || hasWord(a, 'athletic')))) {
    return false;
  }
  if ((hasWord(a, 'city') && (hasWord(b, 'united') || hasWord(b, 'utd'))) ||
      (hasWord(b, 'city') && (hasWord(a, 'united') || hasWord(a, 'utd')))) {
    return false;
  }
  if ((hasWord(a, 'inter') && hasWord(b, 'milan')) || (hasWord(b, 'inter') && hasWord(a, 'milan'))) {
    return false;
  }
  if ((hasWord(a, 'espanyol') && !hasWord(b, 'espanyol')) ||
      (hasWord(b, 'espanyol') && !hasWord(a, 'espanyol'))) {
    return false;
  }
  if ((hasWord(a, 'betis') && !hasWord(b, 'betis')) ||
      (hasWord(b, 'betis') && !hasWord(a, 'betis'))) {
    return false;
  }
  const squadSuffixRe = /\b(b|c|ii|iii|u19|u20|u21|u23|w|fem|feminine|women|youth)\b/;
  if (squadSuffixRe.test(a) !== squadSuffixRe.test(b)) {
    return false;
  }

  const tokensA = a.split(' ').filter((t) => t.length >= 2 && t !== 'de' && t !== 'la' && t !== 'el');
  const tokensB = b.split(' ').filter((t) => t.length >= 2 && t !== 'de' && t !== 'la' && t !== 'el');
  if (tokensA.length === 0 || tokensB.length === 0) return false;

  if (a.includes(b) || b.includes(a)) {
    const shorter = tokensA.length <= tokensB.length ? tokensA : tokensB;
    const longer = tokensA.length <= tokensB.length ? tokensB : tokensA;
    if (shorter.every((t) => longer.some((l) => l === t || l.startsWith(t) || t.startsWith(l)))) {
      if (shorter.length === 1 && AMBIGUOUS_CITY_TOKENS.has(shorter[0]) && longer.length > 1) {
        return false;
      }
      return true;
    }
  }

  // Token overlap fallback for translated club names (e.g., "Hambourg SV" vs "Hamburg SV")
  const sigA = tokensA.filter((t) => t.length >= 4 && !AMBIGUOUS_CITY_TOKENS.has(t));
  const sigB = tokensB.filter((t) => t.length >= 4 && !AMBIGUOUS_CITY_TOKENS.has(t));
  if (sigA.length === 0 || sigB.length === 0) return false;
  return sigA.some((ta) => sigB.some((tb) => ta === tb || (ta.length >= 5 && tb.startsWith(ta.slice(0, 5))) || (tb.length >= 5 && ta.startsWith(tb.slice(0, 5)))));
}

function mapCountryNameToEspnCode(countryOrLeague: string): string[] {
  const n = normStr(countryOrLeague);
  const map: Array<[RegExp, string[]]> = [
    [/\b(allemagne|germany|bundesliga)\b/, ['ger']],
    [/\b(angleterre|england|premier league|championship|efl)\b/, ['eng']],
    [/\b(espagne|spain|la liga|laliga|primera|segunda)\b/, ['esp']],
    [/\b(italie|italy|serie a|serie b)\b/, ['ita']],
    [/\b(france|ligue 1|ligue 2)\b/, ['fra']],
    [/\b(pays bas|netherlands|holland|eredivisie)\b/, ['ned']],
    [/\b(portugal|primeira|liga portugal)\b/, ['por']],
    [/\b(turquie|turkey|super lig)\b/, ['tur']],
    [/\b(belgique|belgium|jupiler|pro league)\b/, ['bel']],
    [/\b(ecosse|scotland|premiership)\b/, ['sco']],
    [/\b(autriche|austria)\b/, ['aut']],
    [/\b(grece|greece|super league)\b/, ['gre']],
    [/\b(suede|sweden|allsvenskan)\b/, ['swe']],
    [/\b(danemark|denmark|superliga)\b/, ['den']],
    [/\b(norvege|norway|eliteserien)\b/, ['nor']],
    [/\b(australie|australia|a league|ligue a)\b/, ['aus']],
    [/\b(arabie saoudite|saudi|roshn)\b/, ['ksa']],
    [/\b(bresil|brazil|brasileirao)\b/, ['bra']],
    [/\b(argentine|argentina|liga profesional)\b/, ['arg']],
    [/\b(mexique|mexico|liga mx)\b/, ['mex']],
    [/\b(etats unis|usa|mls|major league soccer)\b/, ['usa']],
    [/\b(japon|japan|j league|j1)\b/, ['jpn']],
    [/\b(chine|china|super league)\b/, ['chn']],
    [/\b(inde|india|isl)\b/, ['ind']],
    [/\b(afrique du sud|south africa|psl)\b/, ['rsa']],
    [/\b(chili|chile)\b/, ['chi']],
    [/\b(colombie|colombia)\b/, ['col']],
    [/\b(uruguay)\b/, ['uru']],
    [/\b(perou|peru)\b/, ['per']],
    [/\b(paraguay)\b/, ['par']],
    [/\b(equateur|ecuador)\b/, ['ecu']],
  ];
  const codes: string[] = [];
  for (const [re, list] of map) {
    if (re.test(n)) {
      for (const c of list) {
        if (!codes.includes(c)) codes.push(c);
      }
    }
  }
  return codes;
}

function getCandidateSlugsForInput(params: {
  league: string;
  country?: string;
  sport: string;
}): { espnSport: 'soccer' | 'basketball' | 'hockey'; slugs: string[] } {
  const sportN = normStr(params.sport);
  const combined = normStr(`${params.country || ''} ${params.league}`);

  if (/basket/.test(sportN)) {
    if (/wnba/.test(combined)) return { espnSport: 'basketball', slugs: ['wnba'] };
    if (/nba/.test(combined)) return { espnSport: 'basketball', slugs: ['nba'] };
    return { espnSport: 'basketball', slugs: ['nba'] };
  }

  if (/hockey|glace|nhl/.test(sportN)) {
    return { espnSport: 'hockey', slugs: ['nhl'] };
  }

  const slugs: string[] = [];
  const push = (s: string) => {
    if (!slugs.includes(s)) slugs.push(s);
  };

  if (/(ligue des champions|champions league|ucl)/.test(combined) && !/afc|caf|concacaf|fem/.test(combined)) {
    push('uefa.champions');
  }
  if (/(ligue europa|europa league)/.test(combined) && !/conference/.test(combined)) {
    push('uefa.europa');
  }
  if (/conference/.test(combined)) {
    push('uefa.europa.conf');
  }
  if (/afc.*champions|champions.*asie/.test(combined)) push('afc.champions');
  if (/caf.*champions|champions.*afrique/.test(combined)) push('caf.champions');
  if (/libertadores/.test(combined)) push('conmebol.libertadores');
  if (/sudamericana/.test(combined)) push('conmebol.sudamericana');
  if (/coupe du monde|world cup/.test(combined)) push('fifa.world');
  if (/euro/.test(combined) && !/europa/.test(combined)) push('uefa.euro');
  if (/can|africa cup/.test(combined)) push('caf.nations');

  const isWomen = /\b(femme|femmes|women|woman|feminine|femenina|w\.|frauen)\b/.test(combined);
  const isDiv2 = /\b(2|deuxieme|championship|segunda|serie b|ligue 2|2\. bundesliga|eerste|challenge)\b/.test(combined);
  const isDiv3 = /\b(3|league one|3\. liga|national)\b/.test(combined);

  const countryCodes = mapCountryNameToEspnCode(`${params.country || ''} ${params.league}`);
  for (const code of countryCodes) {
    if (isWomen) {
      push(`${code}.w.1`);
    }
    if (isDiv3) {
      push(`${code}.3`);
    }
    if (isDiv2) {
      push(`${code}.2`);
      push(`${code}.1`);
    } else {
      push(`${code}.1`);
      push(`${code}.2`);
    }
  }

  // Specific iconic league names even without country string
  if (/\bbundesliga\b/.test(combined)) {
    if (/autriche|austria/.test(combined)) push('aut.1');
    else if (/2/.test(combined)) { push('ger.2'); push('ger.1'); }
    else { push('ger.1'); push('ger.2'); push('aut.1'); }
  }
  if (/\bpremier league\b/.test(combined)) push('eng.1');
  if (/\bla ?liga\b/.test(combined)) push('esp.1');
  if (/\bserie a\b/.test(combined)) { push('ita.1'); push('bra.1'); }
  if (/\bligue 1\b/.test(combined)) push('fra.1');
  if (/\beredivisie\b/.test(combined)) push('ned.1');
  if (/\bprimeira\b/.test(combined)) push('por.1');
  if (/\bsuper lig\b/.test(combined)) push('tur.1');
  if (/\ba[\s-]?league\b|\bligue a\b/.test(combined)) {
    if (isWomen) push('aus.w.1');
    push('aus.1');
  }
  if (/\bmls\b/.test(combined)) push('usa.1');
  if (/\bliga mx\b/.test(combined)) push('mex.1');

  return { espnSport: 'soccer', slugs };
}

async function getAllEspnSoccerSlugs(): Promise<string[]> {
  if (cachedEspnSoccerSlugs && cachedEspnSoccerSlugs.expiresAt > Date.now()) {
    return cachedEspnSoccerSlugs.slugs;
  }
  try {
    const res = await fetch('https://sports.core.api.espn.com/v2/sports/soccer/leagues?limit=250', {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { items?: Array<{ $ref?: string }> };
    const slugs = (data.items || [])
      .map((i) => i.$ref?.split('/leagues/')[1]?.split('?')[0] || '')
      .filter(Boolean);
    cachedEspnSoccerSlugs = { expiresAt: Date.now() + 12 * 60 * 60 * 1000, slugs };
    return slugs;
  } catch {
    return [];
  }
}

function translateZoneMeta(note?: { color?: string; description?: string }): {
  zoneLabel?: string;
  zoneColor?: string;
} {
  const desc = (note?.description || '').trim();
  if (!desc) return {};
  const low = desc.toLowerCase();

  if (low.includes('champions league')) {
    return { zoneLabel: 'Qualification - Ligue des Champions', zoneColor: '#2563EB' };
  }
  if (low.includes('europa league')) {
    return { zoneLabel: 'Qualification - Ligue Europa', zoneColor: '#9F1239' };
  }
  if (low.includes('conference')) {
    return { zoneLabel: 'Qualification - Ligue Conférence', zoneColor: '#CA8A04' };
  }
  if (low.includes('relegation playoff') || low.includes('playoff')) {
    return { zoneLabel: 'Barrage de relégation', zoneColor: '#EA580C' };
  }
  if (low.includes('relegation')) {
    return { zoneLabel: 'Relégation', zoneColor: '#DC2626' };
  }
  if (low.includes('promotion')) {
    return { zoneLabel: 'Promotion', zoneColor: '#16A34A' };
  }
  return {
    zoneLabel: desc,
    zoneColor: note?.color || '#0EA5E9',
  };
}

function parseStatNumber(stats: EspnStandingStat[] | undefined, name: string): number {
  const item = stats?.find((s) => s.name === name);
  if (!item) return 0;
  if (typeof item.value === 'number' && Number.isFinite(item.value)) return Math.round(item.value);
  const parsed = Number.parseInt(String(item.displayValue ?? '0'), 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function mapCountryNameToIso2(countryName?: string, flagHref?: string): string | undefined {
  if (flagHref) {
    const m = flagHref.match(/\/countries\/500\/([a-z]{2,3})\.png/i);
    if (m?.[1]) {
      const code = m[1].toUpperCase();
      const map3: Record<string, string> = {
        GER: 'DE', FRA: 'FR', ENG: 'GB', ESP: 'ES', ITA: 'IT', POR: 'PT', BRA: 'BR', ARG: 'AR',
        NED: 'NL', BEL: 'BE', SUI: 'CH', AUT: 'AT', POL: 'PL', DEN: 'DK', NOR: 'NO', SWE: 'SE',
        CRO: 'HR', SRB: 'RS', TUR: 'TR', MAR: 'MA', SEN: 'SN', CIV: 'CI', CMR: 'CM', ALG: 'DZ',
        TUN: 'TN', EGY: 'EG', NGA: 'NG', GHA: 'GH', USA: 'US', MEX: 'MX', CAN: 'CA', JPN: 'JP',
        KOR: 'KR', AUS: 'AU', URU: 'UY', COL: 'CO', CHI: 'CL', SCO: 'GB', WAL: 'GB', IRL: 'IE',
      };
      if (code.length === 2) return code;
      if (map3[code]) return map3[code];
    }
  }
  if (!countryName) return undefined;
  const n = normStr(countryName);
  const map: Record<string, string> = {
    germany: 'DE', france: 'FR', england: 'GB', spain: 'ES', italy: 'IT', portugal: 'PT',
    brazil: 'BR', argentina: 'AR', netherlands: 'NL', belgium: 'BE', switzerland: 'CH',
    austria: 'AT', poland: 'PL', denmark: 'DK', norway: 'NO', sweden: 'SE', croatia: 'HR',
    serbia: 'RS', turkey: 'TR', morocco: 'MA', senegal: 'SN', cameroon: 'CM', algeria: 'DZ',
    tunisia: 'TN', egypt: 'EG', nigeria: 'NG', ghana: 'GH', 'united states': 'US', mexico: 'MX',
    japan: 'JP', 'south korea': 'KR', australia: 'AU', uruguay: 'UY', colombia: 'CO',
  };
  return map[n];
}

function mapPositionAbbrev(pos?: string): 'GK' | 'DEF' | 'MID' | 'FWD' {
  const up = (pos || '').toUpperCase().trim();
  if (up === 'G' || up === 'GK') return 'GK';
  if (up === 'D' || up === 'DEF' || up.includes('CB') || up.includes('LB') || up.includes('RB')) return 'DEF';
  if (up === 'F' || up === 'FWD' || up === 'ST' || up === 'CF' || up === 'LW' || up === 'RW') return 'FWD';
  return 'MID';
}

function sortStandingRows(rows: LiveStandingRow[]): LiveStandingRow[] {
  return [...rows]
    .sort((a, b) => {
      if (b.pts !== a.pts) return b.pts - a.pts;
      const gdA = a.goalsFor - a.goalsAgainst;
      const gdB = b.goalsFor - b.goalsAgainst;
      if (gdB !== gdA) return gdB - gdA;
      if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
      return a.team.localeCompare(b.team, 'fr');
    })
    .map((r, idx) => ({ ...r, rank: idx + 1 }));
}

export async function fetchLiveLeagueBundle(params: {
  league: string;
  leagueId?: number;
  country?: string;
  sport: string;
  sportId?: number;
  homeTeam?: string;
  awayTeam?: string;
  homeTeamEn?: string;
  awayTeamEn?: string;
  kickoffUnix?: number;
  teamsInLeague?: string[];
  fresh?: boolean;
  standingsOnly?: boolean;
}): Promise<LiveStandingsBundle | null> {
  const { espnSport, slugs: initialSlugs } = getCandidateSlugsForInput(params);
  let slugs = [...initialSlugs];

  const cacheKey = `${espnSport}:${params.sportId ?? ''}:${params.leagueId ?? ''}:${normStr(params.league)}:${normStr(params.homeTeam || '')}:${normStr(params.awayTeam || '')}:${normStr(params.homeTeamEn || '')}:${params.standingsOnly ? 'st' : 'full'}`;
  if (!params.fresh) {
    const cached = liveBundleCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
    if (params.standingsOnly) {
      const fullKey = `${espnSport}:${params.sportId ?? ''}:${params.leagueId ?? ''}:${normStr(params.league)}:${normStr(params.homeTeam || '')}:${normStr(params.awayTeam || '')}:${normStr(params.homeTeamEn || '')}:full`;
      const fullCached = liveBundleCache.get(fullKey);
      if (fullCached && fullCached.expiresAt > Date.now()) {
        return fullCached.data;
      }
    }
    const inflight = inFlightLiveBundle.get(cacheKey);
    if (inflight) {
      return inflight;
    }
  }

  const executeBundleFetch = async (): Promise<LiveStandingsBundle | null> => {

  const buildFlashscoreOnlyBundle = (fsData: FlashscoreMatchData): LiveStandingsBundle => {
    const bundle: LiveStandingsBundle = {
      leagueName: fsData.leagueName || params.league,
      espnSlug: fsData.isFifaVirtual ? `fifa:${fsData.fsSportId}` : `flashscore:${fsData.fsSportId}`,
      espnSport,
      fetchedAtIso: fsData.fetchedAtIso,
      zonesLegend: fsData.zonesLegend,
      standings: fsData.standings,
      homeSnapshot: fsData.homeSnapshot,
      awaySnapshot: fsData.awaySnapshot,
      flashscore: fsData,
    };
    const ttl = fsData.isFifaVirtual
      ? 25 * 1000
      : fsData.lineups && !fsData.lineups.isProbable
        ? 25 * 1000
        : LIVE_CACHE_TTL_MS;
    liveBundleCache.set(cacheKey, {
      expiresAt: Date.now() + ttl,
      data: bundle,
    });
    return bundle;
  };

  // Dedicated real-time 1xBet + MelBet path for FIFA Virtuals (never send virtuals to ESPN or Flashscore)
  if (isFifaVirtualMatch(params.sportId, params.sport, params.league)) {
    if (params.homeTeam && params.awayTeam) {
      const fifaData = await fetchFifaVirtualMatchData({
        homeTeam: params.homeTeam,
        awayTeam: params.awayTeam,
        homeTeamEn: params.homeTeamEn,
        awayTeamEn: params.awayTeamEn,
        league: params.league,
        leagueId: params.leagueId,
        sportId: params.sportId,
        sportName: params.sport,
        fresh: params.fresh,
      }).catch(() => null);
      if (fifaData) {
        return buildFlashscoreOnlyBundle(fifaData);
      }
    }
    return null;
  }

  const flashscorePromise =
    params.homeTeam && params.awayTeam
      ? fetchFlashscoreMatchData({
          homeTeam: params.homeTeam,
          awayTeam: params.awayTeam,
          homeTeamEn: params.homeTeamEn,
          awayTeamEn: params.awayTeamEn,
          league: params.league,
          leagueId: params.leagueId,
          sportId: params.sportId,
          sportName: params.sport,
          kickoffUnix: params.kickoffUnix,
          standingsOnly: params.standingsOnly,
          fresh: params.fresh,
        }).catch(() => null)
      : Promise.resolve(null);

  if (slugs.length === 0 && espnSport === 'soccer') {
    const all = await getAllEspnSoccerSlugs();
    const countryCodes = mapCountryNameToEspnCode(`${params.country || ''} ${params.league}`);
    for (const c of countryCodes) {
      for (const s of all) {
        if (s.startsWith(`${c}.`) && !slugs.includes(s)) slugs.push(s);
      }
    }
  }

  if (slugs.length === 0) {
    const fsData = await flashscorePromise;
    return fsData ? buildFlashscoreOnlyBundle(fsData) : null;
  }

  const targetHints = [
    params.homeTeam,
    params.awayTeam,
    params.homeTeamEn,
    params.awayTeamEn,
    ...(params.teamsInLeague || []).slice(0, 6),
  ].filter((t): t is string => Boolean(t && t.trim()));

  let chosenSlug = '';
  let chosenGroupEntries: EspnStandingEntry[] = [];
  let chosenLeagueDisplayName = params.league;

  for (const slug of slugs.slice(0, 4)) {
    try {
      const res = await fetch(`https://site.api.espn.com/apis/v2/sports/${espnSport}/${slug}/standings`, {
        signal: AbortSignal.timeout(4200),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        name?: string;
        children?: Array<{
          name?: string;
          standings?: { entries?: EspnStandingEntry[] };
        }>;
        standings?: { entries?: EspnStandingEntry[] };
      };

      const groups = Array.isArray(data.children) && data.children.length > 0
        ? data.children.map((c) => c.standings?.entries || [])
        : data.standings?.entries
          ? [data.standings.entries]
          : [];

      const nonEmptyGroups = groups.filter((g) => g.length > 0);
      if (nonEmptyGroups.length === 0) continue;

      let bestGroup = nonEmptyGroups[0];
      let matchScore = 0;

      if (targetHints.length > 0) {
        for (const group of nonEmptyGroups) {
          let score = 0;
          for (const hint of targetHints) {
            if (group.some((e) => clubsMatch(e.team?.displayName || e.team?.name || '', hint))) {
              score += 1;
            }
          }
          if (score > matchScore) {
            matchScore = score;
            bestGroup = group;
          }
        }
      }

      // If multiple candidate slugs exist (e.g., ger.1 vs ger.2) and hints didn't match this one, keep checking
      chosenSlug = slug;
      chosenGroupEntries = bestGroup;
      chosenLeagueDisplayName = data.name || params.league;
      if (targetHints.length === 0 || matchScore > 0) {
        break;
      }
    } catch {
      // try next candidate slug
    }
  }

  if (!chosenSlug || chosenGroupEntries.length === 0) {
    const fsData = await flashscorePromise;
    return fsData ? buildFlashscoreOnlyBundle(fsData) : null;
  }

  const zonesLegendMap = new Map<string, string>();
  const overallBase: Array<{
    teamId: string;
    row: LiveStandingRow;
  }> = chosenGroupEntries.map((entry, idx) => {
    const teamName = (entry.team?.displayName || entry.team?.name || `Club ${idx + 1}`).trim();
    const teamId = String(entry.team?.id || '');
    const logoUrl = entry.team?.logos?.[0]?.href;
    const rank = parseStatNumber(entry.stats, 'rank') || idx + 1;
    const mj = parseStatNumber(entry.stats, 'gamesPlayed');
    const wins = parseStatNumber(entry.stats, 'wins');
    const draws = parseStatNumber(entry.stats, 'ties');
    const losses = parseStatNumber(entry.stats, 'losses');
    const goalsFor = parseStatNumber(entry.stats, 'pointsFor');
    const goalsAgainst = parseStatNumber(entry.stats, 'pointsAgainst');
    const pts = parseStatNumber(entry.stats, 'points');
    const zone = translateZoneMeta(entry.note);
    if (zone.zoneLabel && zone.zoneColor && !zonesLegendMap.has(zone.zoneLabel)) {
      zonesLegendMap.set(zone.zoneLabel, zone.zoneColor);
    }

    return {
      teamId,
      row: {
        rank,
        team: teamName,
        logoUrl,
        mj,
        wins,
        draws,
        losses,
        goalsFor,
        goalsAgainst,
        pts,
        zoneLabel: zone.zoneLabel,
        zoneColor: zone.zoneColor,
        isHomeTeam: Boolean(
          (params.homeTeam && clubsMatch(teamName, params.homeTeam)) ||
            (params.homeTeamEn && clubsMatch(teamName, params.homeTeamEn))
        ),
        isAwayTeam: Boolean(
          (params.awayTeam && clubsMatch(teamName, params.awayTeam)) ||
            (params.awayTeamEn && clubsMatch(teamName, params.awayTeamEn))
        ),
      },
    };
  });

  // Sort overall by official rank
  overallBase.sort((a, b) => a.row.rank - b.row.rank);

  // Fetch exact per-team schedules in parallel for soccer leagues to compute Home / Away / Form 5 / 10 / 15 & V/N/D badges
  const homeRows: LiveStandingRow[] = [];
  const awayRows: LiveStandingRow[] = [];
  const form5Rows: LiveStandingRow[] = [];
  const form10Rows: LiveStandingRow[] = [];
  const form15Rows: LiveStandingRow[] = [];

  const teamLastFinEventId = new Map<string, string>();
  let currentMatchEventId: string | null = null;

  if (espnSport === 'soccer') {
    const scheduleResults = await Promise.all(
      overallBase.slice(0, 24).map(async ({ teamId, row }) => {
        if (!teamId) return { row, finished: [] as Array<{ homeAway: 'home' | 'away'; gf: number; ga: number; pts: number; res: 'V' | 'N' | 'D' }> };
        try {
          const sr = await fetch(
            `https://site.api.espn.com/apis/site/v2/sports/soccer/${chosenSlug}/teams/${teamId}/schedule`,
            { signal: AbortSignal.timeout(3800) }
          );
          if (!sr.ok) {
            return { row, finished: [] };
          }
          const sd = (await sr.json()) as { events?: EspnScheduleEvent[] };
          const allEvents = [...(sd.events || [])].sort(
            (a, b) => new Date(a.date || 0).getTime() - new Date(b.date || 0).getTime()
          );

          if (!params.standingsOnly && !currentMatchEventId && (row.isHomeTeam || row.isAwayTeam) && params.homeTeam && params.awayTeam) {
            const now = Date.now();
            const matched = allEvents.find((ev) => {
              const comps = ev.competitions?.[0]?.competitors || [];
              const hasHome = comps.some((c) => clubsMatch(c.team?.displayName || '', params.homeTeam!));
              const hasAway = comps.some((c) => clubsMatch(c.team?.displayName || '', params.awayTeam!));
              if (!hasHome || !hasAway) return false;
              const state = ev.competitions?.[0]?.status?.type?.state;
              if (state === 'in') return true;
              const diffMs = Math.abs(new Date(ev.date || 0).getTime() - now);
              return diffMs <= 3 * 24 * 60 * 60 * 1000;
            });
            if (matched?.id) currentMatchEventId = matched.id;
          }

          const completed = allEvents.filter((e) => e?.competitions?.[0]?.status?.type?.completed);
          if (completed.length > 0 && completed[completed.length - 1]?.id) {
            teamLastFinEventId.set(teamId, String(completed[completed.length - 1].id));
          }

          const finished = completed
            .map((ev) => {
              const comps = ev.competitions?.[0]?.competitors || [];
              const me = comps.find((c) => String(c.id || c.team?.id) === teamId);
              const opp = comps.find((c) => String(c.id || c.team?.id) !== teamId);
              if (!me || !opp) return null;
              const rawMyScore =
                typeof me.score === 'object' && me.score !== null ? me.score.value ?? me.score.displayValue : me.score;
              const rawOppScore =
                typeof opp.score === 'object' && opp.score !== null ? opp.score.value ?? opp.score.displayValue : opp.score;
              const gf = Number(rawMyScore);
              const ga = Number(rawOppScore);
              if (!Number.isFinite(gf) || !Number.isFinite(ga)) return null;
              const res: 'V' | 'N' | 'D' = gf > ga ? 'V' : gf < ga ? 'D' : 'N';
              const pts = res === 'V' ? 3 : res === 'N' ? 1 : 0;
              return {
                homeAway: me.homeAway === 'away' ? ('away' as const) : ('home' as const),
                gf: Math.round(gf),
                ga: Math.round(ga),
                pts,
                res,
              };
            })
            .filter((x): x is NonNullable<typeof x> => x !== null);

          return { row, finished };
        } catch {
          return { row, finished: [] };
        }
      })
    );

    const summarizeMatches = (
      base: LiveStandingRow,
      list: Array<{ gf: number; ga: number; pts: number; res: 'V' | 'N' | 'D' }>
    ): LiveStandingRow => {
      const mj = list.length;
      const goalsFor = list.reduce((s, m) => s + m.gf, 0);
      const goalsAgainst = list.reduce((s, m) => s + m.ga, 0);
      const pts = list.reduce((s, m) => s + m.pts, 0);
      const wins = list.filter((m) => m.res === 'V').length;
      const draws = list.filter((m) => m.res === 'N').length;
      const losses = list.filter((m) => m.res === 'D').length;
      // Most recent first (Flashscore convention: leftmost badge = most recent game)
      const form = [...list]
        .slice(-5)
        .reverse()
        .map((m) => m.res)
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
    };

    for (const { row, finished } of scheduleResults) {
      if (finished.length > 0) {
        // Attach exact 5-match form onto overall row too (most recent first)
        row.form = [...finished]
          .slice(-5)
          .reverse()
          .map((m) => m.res)
          .join('');
        homeRows.push(summarizeMatches(row, finished.filter((m) => m.homeAway === 'home')));
        awayRows.push(summarizeMatches(row, finished.filter((m) => m.homeAway === 'away')));
        form5Rows.push(summarizeMatches(row, finished.slice(-5)));
        form10Rows.push(summarizeMatches(row, finished.slice(-10)));
        form15Rows.push(summarizeMatches(row, finished.slice(-15)));
      } else {
        homeRows.push({
          ...row,
          mj: Math.ceil(row.mj / 2),
          goalsFor: Math.round(row.goalsFor * 0.56),
          goalsAgainst: Math.round(row.goalsAgainst * 0.44),
          pts: Math.round(row.pts * 0.56),
        });
        awayRows.push({
          ...row,
          mj: Math.floor(row.mj / 2),
          goalsFor: Math.round(row.goalsFor * 0.44),
          goalsAgainst: Math.round(row.goalsAgainst * 0.56),
          pts: Math.round(row.pts * 0.44),
        });
        form5Rows.push({ ...row });
        form10Rows.push({ ...row });
        form15Rows.push({ ...row });
      }
    }
  } else {
    // Basketball / Hockey fallback splits from overall
    for (const { row } of overallBase) {
      homeRows.push({ ...row });
      awayRows.push({ ...row });
      form5Rows.push({ ...row });
      form10Rows.push({ ...row });
      form15Rows.push({ ...row });
    }
  }

  const overall = overallBase.map((x) => x.row);
  const homeMatchEntry = overallBase.find((x) => x.row.isHomeTeam);
  const awayMatchEntry = overallBase.find((x) => x.row.isAwayTeam);

  const fetchEspnEventSummary = async (eventId: string): Promise<EspnSummaryResponse | null> => {
    try {
      const r = await fetch(
        `https://site.api.espn.com/apis/site/v2/sports/soccer/${chosenSlug}/summary?event=${encodeURIComponent(eventId)}`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (!r.ok) return null;
      return (await r.json()) as EspnSummaryResponse;
    } catch {
      return null;
    }
  };

  const mapSummaryPosition = (
    posAbbr: string | undefined,
    idx: number,
    isStarter: boolean
  ): 'GK' | 'DEF' | 'MID' | 'FWD' => {
    const up = (posAbbr || '').toUpperCase().trim();
    if (up === 'G' || up === 'GK') return 'GK';
    if (up.includes('D') || up === 'CB' || up === 'LB' || up === 'RB' || up === 'WB') return 'DEF';
    if (up.includes('F') || up === 'ST' || up === 'CF' || up === 'LW' || up === 'RW' || up === 'A') {
      return 'FWD';
    }
    if (up.includes('M') || up === 'CM' || up === 'DM' || up === 'AM' || up === 'LM' || up === 'RM') return 'MID';
    if (isStarter) {
      if (idx === 0) return 'GK';
      if (idx <= 4) return 'DEF';
      if (idx <= 8) return 'MID';
      return 'FWD';
    }
    return 'MID';
  };

  const extractTeamLineupFromSummary = (
    sum: EspnSummaryResponse | null,
    teamId: string,
    teamName: string,
    rosterLookup: Map<string, { countryCode?: string; fullName?: string }>,
    includeMatchEvents: boolean
  ): {
    formation?: string;
    starters: LiveRosterPlayer[];
    subs: LiveRosterPlayer[];
  } | null => {
    if (!sum?.rosters?.length) return null;
    const block = sum.rosters.find(
      (r) => String(r.team?.id || '') === teamId || clubsMatch(r.team?.displayName || '', teamName)
    );
    if (!block?.roster?.length) return null;

    const rawStarters = block.roster
      .filter((p) => p.starter)
      .sort((a, b) => Number(a.formationPlace || 99) - Number(b.formationPlace || 99));
    if (rawStarters.length < 7) return null;

    const rawSubs = block.roster.filter((p) => !p.starter);

    const toLineupPlayer = (p: EspnSummaryRosterPlayer, idx: number, isStarter: boolean): LiveRosterPlayer => {
      const full = (p.athlete?.fullName || p.athlete?.displayName || '').trim();
      const shortDisp = (p.athlete?.shortName || full).trim();
      const last = (p.athlete?.lastName || full.split(/\s+/).slice(-1)[0] || shortDisp).trim();
      const jersey = Number.parseInt(String(p.jersey || ''), 10);
      const pos = mapSummaryPosition(p.position?.abbreviation, idx, isStarter);
      const lookup = rosterLookup.get(normStr(full)) || rosterLookup.get(normStr(shortDisp));
      const cc = mapCountryNameToIso2(p.athlete?.citizenship, p.athlete?.flag?.href) || lookup?.countryCode;

      const plays = Array.isArray(p.plays) ? p.plays : [];
      const goals = includeMatchEvents
        ? plays.filter((pl) => (pl.scoringPlay || pl.didScore) && !pl.ownGoal).length
        : 0;
      const yellowCard = includeMatchEvents ? plays.some((pl) => pl.yellowCard) : false;
      const redCard = includeMatchEvents ? plays.some((pl) => pl.redCard) : false;
      const subbedIn = includeMatchEvents ? Boolean(p.subbedIn) : false;
      const subbedOut = includeMatchEvents ? Boolean(p.subbedOut) : false;
      const lastClock = includeMatchEvents
        ? plays.find((pl) => pl.clock?.displayValue)?.clock?.displayValue
        : undefined;

      return {
        number: Number.isFinite(jersey) && jersey > 0 ? jersey : idx + 1,
        name: shortDisp || full,
        shortName: last.slice(0, 18),
        fullName: full || lookup?.fullName || shortDisp,
        position: pos,
        isGoalkeeper: pos === 'GK' || (isStarter && idx === 0),
        countryCode: cc,
        goals: goals > 0 ? goals : undefined,
        yellowCard: yellowCard || undefined,
        redCard: redCard || undefined,
        subbedIn: subbedIn || undefined,
        subbedOut: subbedOut || undefined,
        eventMinute: lastClock,
      };
    };

    const starters = rawStarters.slice(0, 11).map((p, idx) => toLineupPlayer(p, idx, true));
    const subs = rawSubs.slice(0, 12).map((p, idx) => toLineupPlayer(p, idx, false));

    return {
      formation: block.formation?.trim() || undefined,
      starters,
      subs,
    };
  };

  const fetchTransfermarktSquad = async (teamName: string): Promise<TransfermarktPlayerEntry[]> => {
    const cacheKeyTm = normStr(teamName);
    if (!cacheKeyTm) return [];
    const hit = tmSquadCache.get(cacheKeyTm);
    if (hit && hit.expiresAt > Date.now()) return hit.players;

    return enqueueTransfermarktTask(async () => {
      const hitAgain = tmSquadCache.get(cacheKeyTm);
      if (hitAgain && hitAgain.expiresAt > Date.now()) return hitAgain.players;

      try {
        const normalized = normalizeClubNameForMatch(teamName);
        const words = normalized.split(' ').filter((w) => w.length >= 4 && !/^\d+$/.test(w));
        const longestWord = [...words].sort((a, b) => b.length - a.length)[0];
        const queries = Array.from(new Set([longestWord, normalized, teamName.trim()].filter(Boolean)));

        let matchedClubId: string | null = null;
        let sawRateLimit = false;
        for (const q of queries.slice(0, 2)) {
          try {
            const searchRes = await fetch(
              `https://transfermarkt-api.fly.dev/clubs/search/${encodeURIComponent(q)}`,
              { signal: AbortSignal.timeout(4000) }
            );
            if (searchRes.status === 429) {
              sawRateLimit = true;
              break;
            }
            if (!searchRes.ok) continue;
            const sd = (await searchRes.json()) as {
              results?: Array<{ id?: string; name?: string }>;
            };
            const list = sd.results || [];
            const hitClub =
              list.find((c) => clubsMatch(c.name || '', teamName)) ||
              list.find((c) => longestWord && normStr(c.name || '').includes(longestWord));
            if (hitClub?.id) {
              matchedClubId = String(hitClub.id);
              break;
            }
          } catch {
            // continue next query
          }
        }

        if (!matchedClubId || sawRateLimit) {
          return [];
        }

        await new Promise((r) => setTimeout(r, 250));
        const playersRes = await fetch(
          `https://transfermarkt-api.fly.dev/clubs/${encodeURIComponent(matchedClubId)}/players`,
          { signal: AbortSignal.timeout(4500) }
        );
        if (!playersRes.ok) return [];
        const pd = (await playersRes.json()) as { players?: TransfermarktPlayerEntry[] };
        const players = Array.isArray(pd.players) ? pd.players : [];
        if (players.length > 0) {
          tmSquadCache.set(cacheKeyTm, { expiresAt: Date.now() + PHOTO_CACHE_TTL_MS, players });
        }
        return players;
      } catch {
        return [];
      }
    });
  };

  const matchTmEntry = (
    playerName: string,
    fullName: string | undefined,
    shirtNumber: number | undefined,
    tmSquad: TransfermarktPlayerEntry[]
  ): TransfermarktPlayerEntry | undefined => {
    if (tmSquad.length === 0) return undefined;
    const candidates = [fullName, playerName].filter((s): s is string => Boolean(s && s.trim()));
    for (const cand of candidates) {
      const cn = normStr(cand);
      const exact = tmSquad.find((tm) => normStr(tm.name || '') === cn);
      if (exact) return exact;
    }
    const lastTokens = candidates
      .map((c) => normStr(c).split(' ').slice(-1)[0])
      .filter((t) => t && t.length >= 3);

    if (shirtNumber && shirtNumber > 0) {
      const byNumAndLast = tmSquad.find((tm) => {
        const tmNum = Number(tm.shirtNumber);
        if (!Number.isFinite(tmNum) || tmNum !== shirtNumber) return false;
        const tmNorm = normStr(tm.name || '');
        return lastTokens.some((lt) => tmNorm.includes(lt));
      });
      if (byNumAndLast) return byNumAndLast;
    }

    for (const lt of lastTokens) {
      const matches = tmSquad.filter((tm) => {
        const parts = normStr(tm.name || '').split(' ');
        return parts.includes(lt);
      });
      if (matches.length === 1) return matches[0];
    }

    if (shirtNumber && shirtNumber > 0) {
      const sameNum = tmSquad.filter((tm) => Number(tm.shirtNumber) === shirtNumber);
      if (sameNum.length === 1) return sameNum[0];
    }

    return undefined;
  };

  const fsData = await flashscorePromise;
  const hasFlashscoreLineups = Boolean(
    fsData?.lineups &&
      fsData.lineups.homeXI.length >= 11 &&
      fsData.lineups.awayXI.length >= 11
  );

  const wantsLineups =
    !params.standingsOnly &&
    !hasFlashscoreLineups &&
    Boolean(params.homeTeam || params.awayTeam) &&
    (Boolean(homeMatchEntry) || Boolean(awayMatchEntry));

  let currentEventSummary: EspnSummaryResponse | null = null;
  if (wantsLineups && currentMatchEventId && espnSport === 'soccer') {
    currentEventSummary = await fetchEspnEventSummary(currentMatchEventId);
  }

  // Fetch real team rosters (2026-27 squad players, jersey numbers, positions, nationality, coach, injuries)
  const fetchTeamRosterContext = async (
    entry: { teamId: string; row: LiveStandingRow } | undefined
  ): Promise<LiveTeamRosterContext | undefined> => {
    if (!entry || !entry.teamId || espnSport !== 'soccer') return undefined;
    try {
      const lastFinId = teamLastFinEventId.get(entry.teamId);
      const [rosterRes, tmSquad] = await Promise.all([
        fetch(
        `https://site.api.espn.com/apis/site/v2/sports/soccer/${chosenSlug}/teams/${entry.teamId}/roster`,
        { signal: AbortSignal.timeout(5000) }
        ),
        fetchTransfermarktSquad(entry.row.team),
      ]);
      const rd = rosterRes.ok ? ((await rosterRes.json()) as EspnRosterResponse) : {};
      const coachObj = rd.coach?.[0];
      const coachName = coachObj
        ? `${coachObj.firstName || ''} ${coachObj.lastName || ''}`.trim()
        : undefined;

      const squad: LiveRosterPlayer[] = [];
      const injuries: Array<{ name: string; reason: string; countryCode?: string; photoUrl?: string }> = [];
      const rosterLookup = new Map<string, { countryCode?: string; fullName?: string }>();

      for (const a of rd.athletes || []) {
        const full = (a.fullName || a.displayName || '').trim();
        if (!full) continue;
        const shortDisp = (a.shortName || full).trim();
        const last = (a.lastName || full.split(/\s+/).slice(-1)[0] || shortDisp).trim();
        const pos = mapPositionAbbrev(a.position?.abbreviation);
        const jersey = Number.parseInt(String(a.jersey || ''), 10);
        const num = Number.isFinite(jersey) && jersey > 0 ? jersey : squad.length + 1;
        let cc = mapCountryNameToIso2(a.citizenship, a.flag?.href);

        const tm = matchTmEntry(shortDisp, full, num, tmSquad);
        if (!cc && tm?.nationality?.[0]) {
          cc = mapCountryNameToIso2(tm.nationality[0]);
        }

        rosterLookup.set(normStr(full), { countryCode: cc, fullName: full });
        rosterLookup.set(normStr(shortDisp), { countryCode: cc, fullName: full });

        const injuryDesc =
          a.injuries?.[0]?.details?.type ||
          a.injuries?.[0]?.type?.description ||
          a.injuries?.[0]?.status;
        if (injuryDesc) {
          injuries.push({
            name: shortDisp || full,
            reason: injuryDesc,
            countryCode: cc,
            photoUrl: tm?.imageUrl,
          });
        }
        squad.push({
          number: num,
          name: shortDisp || full,
          shortName: last.slice(0, 18),
          fullName: full,
          position: pos,
          isGoalkeeper: pos === 'GK',
          isCaptain: Boolean(tm?.isCaptain),
          countryCode: cc,
          photoUrl: tm?.imageUrl,
          injuryNote: injuryDesc,
        });
      }

      let isOfficialLineup = false;
      let lineupsExtracted = extractTeamLineupFromSummary(
        currentEventSummary,
        entry.teamId,
        entry.row.team,
        rosterLookup,
        true
      );
      if (lineupsExtracted) {
        isOfficialLineup = true;
      } else if (lastFinId) {
        const lastSum = await fetchEspnEventSummary(lastFinId);
        lineupsExtracted = extractTeamLineupFromSummary(
          lastSum,
          entry.teamId,
          entry.row.team,
          rosterLookup,
          false
        );
      }

      const enrichWithTm = (list: LiveRosterPlayer[]): LiveRosterPlayer[] =>
        list.map((p) => {
          const tm = matchTmEntry(p.name, p.fullName, p.number, tmSquad);
          const cc = p.countryCode || (tm?.nationality?.[0] ? mapCountryNameToIso2(tm.nationality[0]) : undefined);
          return {
            ...p,
            countryCode: cc,
            photoUrl: p.photoUrl || tm?.imageUrl,
            isCaptain: p.isCaptain || Boolean(tm?.isCaptain) || undefined,
          };
        });

      const officialXI = lineupsExtracted ? enrichWithTm(lineupsExtracted.starters) : undefined;
      const officialSubs = lineupsExtracted ? enrichWithTm(lineupsExtracted.subs) : undefined;

      const missingNames: string[] = [];
      for (const p of [...(officialXI || []), ...(officialSubs || []), ...squad.slice(0, 24)]) {
        if (!p.photoUrl) missingNames.push(p.fullName || p.name);
      }
      for (const ab of injuries) {
        if (!ab.photoUrl) missingNames.push(ab.name);
      }
      if (missingNames.length > 0) {
        const wikiPhotos = await fetchWikipediaPhotosBatch(missingNames);
        const applyWiki = (list: LiveRosterPlayer[] | undefined) =>
          list?.map((p) => {
            if (p.photoUrl) return p;
            const hit =
              wikiPhotos.get(normStr(p.fullName || '')) ||
              wikiPhotos.get(normStr(p.name));
            return hit ? { ...p, photoUrl: hit } : p;
          });
        const finalXI = applyWiki(officialXI);
        const finalSubs = applyWiki(officialSubs);
        const finalSquad = applyWiki(squad) || squad;
        const finalInjuries = injuries.map((ab) => {
          if (ab.photoUrl) return ab;
          const hit = wikiPhotos.get(normStr(ab.name));
          return hit ? { ...ab, photoUrl: hit } : ab;
        });

        return {
          teamName: entry.row.team,
          coachName,
          isOfficialLineup,
          officialXI: finalXI,
          officialSubs: finalSubs,
          officialFormation: lineupsExtracted?.formation,
          squad: finalSquad.slice(0, 32),
          injuries: finalInjuries.slice(0, 8),
        };
      }

      return {
        teamName: entry.row.team,
        coachName,
        isOfficialLineup,
        officialXI,
        officialSubs,
        officialFormation: lineupsExtracted?.formation,
        squad: squad.slice(0, 32),
        injuries: injuries.slice(0, 8),
      };
    } catch {
      return undefined;
    }
  };

  const [homeTeamContext, awayTeamContext]: [
    LiveTeamRosterContext | undefined,
    LiveTeamRosterContext | undefined,
  ] = wantsLineups
    ? await Promise.all([
        fetchTeamRosterContext(homeMatchEntry),
        fetchTeamRosterContext(awayMatchEntry),
      ])
    : [undefined, undefined];

  const homeSnap = homeMatchEntry?.row
    ? {
        ...homeMatchEntry.row,
        form:
          homeMatchEntry.row.form ||
          (fsData?.homeForm5 ? fsData.homeForm5.replace(/-/g, '') : undefined),
      }
    : fsData?.homeSnapshot;

  const awaySnap = awayMatchEntry?.row
    ? {
        ...awayMatchEntry.row,
        form:
          awayMatchEntry.row.form ||
          (fsData?.awayForm5 ? fsData.awayForm5.replace(/-/g, '') : undefined),
      }
    : fsData?.awaySnapshot;

  const espnMatchedBoth = Boolean(
    (!params.homeTeam || homeMatchEntry) && (!params.awayTeam || awayMatchEntry)
  );
  const useFlashscoreStandings = Boolean(
    fsData &&
      fsData.standings.overall.length > 0 &&
      (espnSport !== 'soccer' || !espnMatchedBoth)
  );

  const finalStandings = useFlashscoreStandings && fsData
    ? {
        overall: fsData.standings.overall,
        home: fsData.standings.home.length > 0 ? fsData.standings.home : sortStandingRows(homeRows),
        away: fsData.standings.away.length > 0 ? fsData.standings.away : sortStandingRows(awayRows),
        form5: fsData.standings.form5.length > 0 ? fsData.standings.form5 : sortStandingRows(form5Rows),
        form10: fsData.standings.form10.length > 0 ? fsData.standings.form10 : sortStandingRows(form10Rows),
        form15: fsData.standings.form15.length > 0 ? fsData.standings.form15 : sortStandingRows(form15Rows),
      }
    : {
        overall,
        home: sortStandingRows(homeRows),
        away: sortStandingRows(awayRows),
        form5: sortStandingRows(form5Rows),
        form10: sortStandingRows(form10Rows),
        form15: sortStandingRows(form15Rows),
      };

  const bundle: LiveStandingsBundle = {
    leagueName: chosenLeagueDisplayName,
    espnSlug: chosenSlug,
    espnSport,
    fetchedAtIso: new Date().toISOString(),
    zonesLegend:
      useFlashscoreStandings && fsData && fsData.zonesLegend.length > 0
        ? fsData.zonesLegend
        : Array.from(zonesLegendMap.entries()).map(([label, color]) => ({ label, color })),
    standings: finalStandings,
    homeTeamContext,
    awayTeamContext,
    homeSnapshot: homeSnap,
    awaySnapshot: awaySnap,
    flashscore: fsData ?? undefined,
  };

  const bundleTtl =
    fsData?.lineups && !fsData.lineups.isProbable ? 25 * 1000 : LIVE_CACHE_TTL_MS;

    liveBundleCache.set(cacheKey, {
      expiresAt: Date.now() + bundleTtl,
      data: bundle,
    });

    return bundle;
  };

  const promise = executeBundleFetch();
  inFlightLiveBundle.set(cacheKey, promise);
  try {
    return await promise;
  } finally {
    if (inFlightLiveBundle.get(cacheKey) === promise) {
      inFlightLiveBundle.delete(cacheKey);
    }
  }
}
