import {
  detectMatchFormat,
  isFifaVirtualFormat,
  isNoDisciplineFormat,
  isNoFirstHalfFormat,
  type MatchFormat,
} from '../shared/matchFormat.ts';

export interface EachTeamGoalsOption {
  line: number;
  yesOdd: number | null;
  noOdd: number | null;
  yesProbPct: number;
  noProbPct: number;
  blocked?: boolean;
  recommended?: 'yes' | 'no';
}

export interface RecommendedEachTeamPick {
  line: number;
  choice: 'yes' | 'no';
  odd: number | null;
  confidence: number;
  label: string;
}

export interface OneXBetAvailableMarkets {
  matchId: number;
  sourceFeed: 'live' | 'upcoming' | 'fallback';
  matchFormat: MatchFormat;
  hasOneXTwo: boolean;
  hasDoubleChance: boolean;
  hasTotalGoals: boolean;
  hasHandicap: boolean;
  hasStandardBtts: boolean;
  hasEachTeamGoals: boolean;
  hasFirstHalf: boolean;
  hasFirstHalfEachTeamGoals: boolean;
  hasCorners: boolean;
  hasYellowCards: boolean;
  hasFouls: boolean;
  availableOptions: string[];
  unavailableOptions: string[];
  eachTeamGoalsOptions: EachTeamGoalsOption[];
  firstHalfEachTeamGoalsOptions: EachTeamGoalsOption[];
  recommendedEachTeamPick?: RecommendedEachTeamPick;
  recommendedFirstHalfEachTeamPick?: RecommendedEachTeamPick;
  oneXTwo?: { w1: number | null; draw: number | null; w2: number | null };
  doubleChance?: { dc1X: number | null; dc12: number | null; dc2X: number | null };
  mainTotal?: { line: number; over: number | null; under: number | null };
  firstHalfMainTotal?: { line: number; over: number | null; under: number | null };
  mainHandicap?: { team: 'home' | 'away'; line: number; odd: number };
}

interface RawGeEvent {
  T?: number;
  P?: number;
  C?: number;
  G?: number;
  B?: boolean;
}

interface RawGeGroup {
  G?: number;
  E?: RawGeEvent[][];
}

interface RawSubGame {
  I?: number;
  P?: number;
  PN?: string;
  TG?: string;
  T?: number;
}

interface RawGameZipValue {
  I?: number;
  L?: string;
  SN?: string;
  SI?: number;
  GE?: RawGeGroup[];
  SG?: RawSubGame[];
}

const HOSTS = [
  'https://1xbit.com',
  'https://melbet.org',
  'https://1xbet.ci',
] as const;

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';
const CACHE_TTL_MS = 20 * 1000;
const marketsCache = new Map<string, { expiresAt: number; data: OneXBetAvailableMarkets }>();

function poissonProb(lambda: number, k: number): number {
  const safeLambda = Math.max(0.05, lambda);
  let fact = 1;
  for (let i = 2; i <= k; i++) fact *= i;
  return (Math.exp(-safeLambda) * Math.pow(safeLambda, k)) / fact;
}

export function poissonAtLeast(lambda: number, targetGoals: number): number {
  if (targetGoals <= 0) return 1;
  let less = 0;
  for (let k = 0; k < targetGoals; k++) {
    less += poissonProb(lambda, k);
  }
  return Math.max(0.005, Math.min(0.995, 1 - less));
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function flattenGeEvents(ge: RawGeGroup[] | undefined, groupId: number): RawGeEvent[] {
  if (!Array.isArray(ge)) return [];
  const out: RawGeEvent[] = [];
  for (const grp of ge) {
    if (grp?.G !== groupId || !Array.isArray(grp.E)) continue;
    for (const col of grp.E) {
      if (!Array.isArray(col)) continue;
      for (const ev of col) {
        if (ev && typeof ev.T === 'number' && typeof ev.C === 'number' && ev.C > 1) {
          out.push(ev);
        }
      }
    }
  }
  return out;
}

function extractEachTeamOptions(g19: RawGeEvent[]): EachTeamGoalsOption[] {
  // Real 1xBet "Chaque Équipe va marquer (P) Ou Plus - Oui (T=11273) / Non (T=11274)"
  const thresholdMap = new Map<
    number,
    { yesOdd: number | null; noOdd: number | null; blocked: boolean }
  >();
  for (const ev of g19) {
    if (ev.T !== 11273 && ev.T !== 11274) continue;
    const line = Number(ev.P);
    const odd = Number(ev.C);
    if (!Number.isFinite(line) || line < 1 || !Number.isFinite(odd) || odd <= 1) continue;
    const cur = thresholdMap.get(line) ?? { yesOdd: null, noOdd: null, blocked: false };
    if (ev.T === 11273) cur.yesOdd = Number(odd.toFixed(3));
    if (ev.T === 11274) cur.noOdd = Number(odd.toFixed(3));
    if (ev.B) cur.blocked = true;
    thresholdMap.set(line, cur);
  }

  return Array.from(thresholdMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([line, pair]) => {
      let yesProbPct = 50;
      let noProbPct = 50;
      if (pair.yesOdd && pair.noOdd) {
        const invY = 1 / pair.yesOdd;
        const invN = 1 / pair.noOdd;
        yesProbPct = Math.round((invY / (invY + invN)) * 100);
        noProbPct = Math.max(1, 100 - yesProbPct);
      } else if (pair.yesOdd) {
        yesProbPct = clamp(Math.round((1 / pair.yesOdd) * 95), 5, 95);
        noProbPct = Math.max(1, 100 - yesProbPct);
      } else if (pair.noOdd) {
        noProbPct = clamp(Math.round((1 / pair.noOdd) * 95), 5, 95);
        yesProbPct = Math.max(1, 100 - noProbPct);
      }
      return {
        line,
        yesOdd: pair.yesOdd,
        noOdd: pair.noOdd,
        yesProbPct,
        noProbPct,
        blocked: pair.blocked,
      };
    });
}

function extractMainTotal(g17: RawGeEvent[]): OneXBetAvailableMarkets['mainTotal'] {
  const overEvents = g17.filter((e) => e.T === 9 && typeof e.P === 'number');
  const underEvents = g17.filter((e) => e.T === 10 && typeof e.P === 'number');
  let mainTotal: OneXBetAvailableMarkets['mainTotal'];
  let bestDiff = Infinity;
  for (const ov of overEvents) {
    const un = underEvents.find((u) => u.P === ov.P);
    if (!un || typeof ov.P !== 'number') continue;
    const diff = Math.abs((ov.C ?? 2) - (un.C ?? 2));
    if (diff < bestDiff) {
      bestDiff = diff;
      mainTotal = { line: ov.P, over: ov.C ?? null, under: un.C ?? null };
    }
  }
  return mainTotal;
}

async function fetchGameZipFromMirror(
  matchId: number,
  feed: 'LiveFeed' | 'LineFeed'
): Promise<RawGameZipValue | null> {
  const path = `/service-api/${feed}/GetGameZip?id=${encodeURIComponent(
    String(matchId)
  )}&lng=fr&isSubGames=true&GroupEvents=true&allEventsGroupSubGames=true&countevents=250&grMode=4&marketType=1&isNewBuilder=true`;

  for (const host of HOSTS) {
    try {
      const res = await fetch(`${host}${path}`, {
        headers: { 'User-Agent': UA, Accept: 'application/json' },
        signal: AbortSignal.timeout(3500),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as { Value?: RawGameZipValue };
      const val = json?.Value;
      if (val && Array.isArray(val.GE) && val.GE.length > 0) {
        return val;
      }
    } catch {
      // Try next mirror
    }
  }
  return null;
}

function findFirstHalfSubGame(sg: RawSubGame[]): RawSubGame | null {
  for (const s of sg) {
    const txt = `${s?.PN || ''} ${s?.TG || ''}`;
    if (/corner|carton|yellow|faute|foul|touche|hors[- ]?jeu/i.test(txt)) continue;
    if (/1[èe]re\s*mi[- ]?temps|1st\s*half|1re\s*mi[- ]?temps|1re\s*mt|1st\s*period/i.test(txt)) {
      return s;
    }
  }
  // Fallback: subgame explicitly numbered period 1 with no non-goal type label
  for (const s of sg) {
    const txt = `${s?.PN || ''} ${s?.TG || ''}`.trim();
    if (s?.P === 1 && !/corner|carton|yellow|faute|foul/i.test(txt) && (!txt || /half|temps/i.test(txt))) {
      return s;
    }
  }
  return null;
}

function buildAvailableMarketsFromZip(
  val: RawGameZipValue,
  htVal: RawGameZipValue | null,
  sourceFeed: 'live' | 'upcoming',
  fallbackFormat: MatchFormat
): OneXBetAvailableMarkets {
  const format = detectMatchFormat(val.SI, val.SN, val.L) || fallbackFormat;
  const isFifaVirtual = isFifaVirtualFormat(format);
  const noFirstHalf = isNoFirstHalfFormat(format);
  const noDiscipline = isNoDisciplineFormat(format);
  const ge = Array.isArray(val.GE) ? val.GE : [];
  const sg = Array.isArray(val.SG) ? val.SG : [];

  const g1 = flattenGeEvents(ge, 1);
  const g8 = flattenGeEvents(ge, 8);
  const g17 = flattenGeEvents(ge, 17);
  const g2 = flattenGeEvents(ge, 2);
  const g19 = flattenGeEvents(ge, 19);

  // Match subgame categories strictly by text label (T=50 on 1xBet is period halves, NOT corners!)
  const hasSubGameText = (rx: RegExp): boolean =>
    sg.some((s) => rx.test(`${s?.TG || ''} ${s?.PN || ''}`));

  const rawHasFirstHalf = Boolean(findFirstHalfSubGame(sg)) || hasSubGameText(/mi[- ]?temps|1st\s*half|1re|1ère|half/i);
  const hasFirstHalf = noFirstHalf ? false : rawHasFirstHalf;

  // Strictly remove Corners, Cartons jaunes, Fautes on all 4x4 / 3x3 / 5x5 Rush / Penalty formats
  const hasCorners = noDiscipline ? false : hasSubGameText(/\bcorner/i);
  const hasYellowCards = noDiscipline ? false : hasSubGameText(/carton|yellow|avertissement|\bcard/i);
  const hasFouls = noDiscipline ? false : hasSubGameText(/faute|\bfoul/i);

  const hasOneXTwo = g1.length >= 2;
  const hasDoubleChance = g8.length >= 2;
  const hasTotalGoals = g17.length >= 2;
  const hasHandicap = g2.length >= 2;

  const standardBttsYes = g19.find((e) => e.T === 180)?.C ?? null;
  const standardBttsNo = g19.find((e) => e.T === 181)?.C ?? null;
  const hasStandardBtts = Boolean(standardBttsYes || standardBttsNo);

  // Threshold "Chaque équipe marque 2+/3+/4+/5+ Oui/Non" is strictly FIFA Virtual ONLY (never real Football)
  const eachTeamGoalsOptions = isFifaVirtual ? extractEachTeamOptions(g19) : [];
  const hasEachTeamGoals = eachTeamGoalsOptions.length > 0;

  // Extract real 1xBet 1ère mi-temps options (G=19 threshold Oui/Non ONLY for FIFA Virtual + G=17 total)
  const htGe = htVal && Array.isArray(htVal.GE) ? htVal.GE : [];
  const htG19 = flattenGeEvents(htGe, 19);
  const htG17 = flattenGeEvents(htGe, 17);
  const firstHalfEachTeamGoalsOptions =
    !isFifaVirtual || noFirstHalf ? [] : extractEachTeamOptions(htG19);
  const hasFirstHalfEachTeamGoals = firstHalfEachTeamGoalsOptions.length > 0;
  const firstHalfMainTotal = noFirstHalf ? undefined : extractMainTotal(htG17);

  // Extract main 1X2 / DC / Total / Handicap
  const w1 = g1.find((e) => e.T === 1)?.C ?? null;
  const draw = g1.find((e) => e.T === 2)?.C ?? null;
  const w2 = g1.find((e) => e.T === 3)?.C ?? null;

  const dc1X = g8.find((e) => e.T === 4)?.C ?? null;
  const dc12 = g8.find((e) => e.T === 5)?.C ?? null;
  const dc2X = g8.find((e) => e.T === 6)?.C ?? null;

  const mainTotal = extractMainTotal(g17);

  let mainHandicap: OneXBetAvailableMarkets['mainHandicap'];
  const hcpCandidates = g2.filter(
    (e): e is RawGeEvent & { P: number; C: number } =>
      (e.T === 7 || e.T === 8) &&
      typeof e.P === 'number' &&
      typeof e.C === 'number' &&
      e.C >= 1.45 &&
      e.C <= 2.35
  );
  hcpCandidates.sort((a, b) => Math.abs(a.C - 1.85) - Math.abs(b.C - 1.85));
  if (hcpCandidates[0]) {
    mainHandicap = {
      team: hcpCandidates[0].T === 7 ? 'home' : 'away',
      line: hcpCandidates[0].P,
      odd: hcpCandidates[0].C,
    };
  }

  const availableOptions: string[] = [];
  const unavailableOptions: string[] = [];
  if (hasOneXTwo) availableOptions.push('1X2');
  if (hasDoubleChance) availableOptions.push('Double Chance');
  else unavailableOptions.push('Double Chance');
  if (hasTotalGoals) availableOptions.push('Total Buts');
  if (hasHandicap) availableOptions.push('Handicap');
  if (hasEachTeamGoals) {
    const linesStr = eachTeamGoalsOptions.map((o) => `${o.line}+`).join('/');
    availableOptions.push(`Temps régl. Chaque équipe (${linesStr}) Oui/Non`);
  } else if (hasStandardBtts) {
    availableOptions.push('Deux équipes marquent (Oui/Non)');
  }
  if (hasFirstHalf) {
    if (hasFirstHalfEachTeamGoals) {
      const htLines = firstHalfEachTeamGoalsOptions.map((o) => `${o.line}+`).join('/');
      availableOptions.push(`1ère MT Chaque équipe (${htLines}) Oui/Non`);
    } else {
      availableOptions.push('1ère Mi-temps');
    }
  } else {
    unavailableOptions.push('1ère Mi-temps');
  }
  if (hasCorners) availableOptions.push('Corners');
  else unavailableOptions.push('Corners');
  if (hasYellowCards) availableOptions.push('Cartons jaunes');
  else unavailableOptions.push('Cartons jaunes');
  if (hasFouls) availableOptions.push('Fautes');
  else unavailableOptions.push('Fautes');

  return {
    matchId: Number(val.I || 0),
    sourceFeed,
    matchFormat: format,
    hasOneXTwo,
    hasDoubleChance,
    hasTotalGoals,
    hasHandicap,
    hasStandardBtts,
    hasEachTeamGoals,
    hasFirstHalf,
    hasFirstHalfEachTeamGoals,
    hasCorners,
    hasYellowCards,
    hasFouls,
    availableOptions,
    unavailableOptions,
    eachTeamGoalsOptions,
    firstHalfEachTeamGoalsOptions,
    ...(hasOneXTwo ? { oneXTwo: { w1, draw, w2 } } : {}),
    ...(hasDoubleChance ? { doubleChance: { dc1X, dc12, dc2X } } : {}),
    ...(mainTotal ? { mainTotal } : {}),
    ...(firstHalfMainTotal ? { firstHalfMainTotal } : {}),
    ...(mainHandicap ? { mainHandicap } : {}),
  };
}

export function buildFallbackAvailableMarkets(
  match: Record<string, unknown>,
  format: MatchFormat
): OneXBetAvailableMarkets {
  const noFirstHalf = isNoFirstHalfFormat(format);
  const noDiscipline = isNoDisciplineFormat(format);
  const events = Array.isArray(match.E) ? (match.E as RawGeEvent[]) : [];
  const hasDoubleChance = events.some((e) => e?.G === 8);
  const hasTotalGoals = events.some((e) => e?.G === 17);
  const hasHandicap = events.some((e) => e?.G === 2);
  const hasOneXTwo = events.some((e) => e?.G === 1);
  const hasStandardBtts =
    !noDiscipline && events.some((e) => e?.G === 19 && (e.T === 180 || e.T === 181));
  const hasCorners = !noDiscipline && format !== 'basketball' && format !== 'virtualFootball';
  const hasYellowCards = format === 'standard';
  const hasFouls = format === 'standard';
  const hasFirstHalf = !noFirstHalf;

  const availableOptions: string[] = [];
  const unavailableOptions: string[] = [];
  if (hasOneXTwo) availableOptions.push('1X2');
  if (hasDoubleChance) availableOptions.push('Double Chance');
  else if (format === 'penalty') unavailableOptions.push('Double Chance');
  if (hasTotalGoals) availableOptions.push('Total Buts');
  if (hasHandicap) availableOptions.push('Handicap');
  if (hasFirstHalf) availableOptions.push('1ère Mi-temps');
  else unavailableOptions.push('1ère Mi-temps');
  if (hasCorners) availableOptions.push('Corners');
  else unavailableOptions.push('Corners');
  if (hasYellowCards) availableOptions.push('Cartons jaunes');
  else unavailableOptions.push('Cartons jaunes');
  if (hasFouls) availableOptions.push('Fautes');
  else unavailableOptions.push('Fautes');

  return {
    matchId: Number(match.I || 0),
    sourceFeed: 'fallback',
    matchFormat: format,
    hasOneXTwo,
    hasDoubleChance,
    hasTotalGoals,
    hasHandicap,
    hasStandardBtts,
    hasEachTeamGoals: false,
    hasFirstHalf,
    hasFirstHalfEachTeamGoals: false,
    hasCorners,
    hasYellowCards,
    hasFouls,
    availableOptions,
    unavailableOptions,
    eachTeamGoalsOptions: [],
    firstHalfEachTeamGoalsOptions: [],
  };
}

function scoreAndPickEachTeamOption(
  options: EachTeamGoalsOption[],
  expectedHome: number,
  expectedAway: number,
  scope: 'full' | 'ht',
  format: MatchFormat
): { enriched: EachTeamGoalsOption[]; pick: RecommendedEachTeamPick } {
  const enriched = options.map((opt) => {
    const pHome = poissonAtLeast(expectedHome, opt.line);
    const pAway = poissonAtLeast(expectedAway, opt.line);
    const modelYes = pHome * pAway * 100;

    let yesProbPct = Math.round(modelYes);
    if (opt.yesOdd && opt.noOdd) {
      const invY = 1 / opt.yesOdd;
      const invN = 1 / opt.noOdd;
      const marketYes = (invY / (invY + invN)) * 100;
      yesProbPct = Math.round(marketYes * 0.65 + modelYes * 0.35);
    }
    yesProbPct = clamp(yesProbPct, 4, 96);
    const noProbPct = clamp(100 - yesProbPct, 4, 96);
    const recommended: 'yes' | 'no' = yesProbPct >= noProbPct ? 'yes' : 'no';
    return {
      ...opt,
      yesProbPct,
      noProbPct,
      recommended,
    };
  });

  // Target exact lines requested by the user per format & period:
  // - 4x4 & 3x3 Temps réglementaire: 5+, 6+, 7+, 8+
  // - 4x4 & 3x3 1ère mi-temps: 3+, 4+, 5+
  // - 5x5 Rush: 3+, 4+
  // - Penalty: 3+, 4+, 5+
  const preferredPool = enriched.filter((o) => {
    if (scope === 'ht') {
      return o.line === 3 || o.line === 4 || o.line === 5;
    }
    if (format === 'fifa4x4' || format === 'fifa3x3') {
      return o.line >= 5 && o.line <= 8;
    }
    if (format === 'penalty') {
      return o.line === 3 || o.line === 4 || o.line === 5;
    }
    if (format === 'rush5x5') {
      return o.line === 3 || o.line === 4;
    }
    return o.line >= 2 && o.line <= 5;
  });
  const candidates = preferredPool.length > 0 ? preferredPool : enriched;

  let best = candidates[0];
  let bestScore = -999;
  for (const c of candidates) {
    const choice: 'yes' | 'no' = c.yesProbPct >= c.noProbPct ? 'yes' : 'no';
    const conf = choice === 'yes' ? c.yesProbPct : c.noProbPct;
    const odd = choice === 'yes' ? c.yesOdd : c.noOdd;
    const targetOddBonus = odd && odd >= 1.28 && odd <= 2.35 ? 18 : odd && odd >= 1.15 ? 8 : 0;
    const sweetSpotBonus = conf >= 56 && conf <= 85 ? 15 : 0;
    const lineBonus =
      scope === 'ht' && (c.line === 3 || c.line === 4)
        ? 10
        : scope === 'full' && (format === 'fifa4x4' || format === 'fifa3x3') && (c.line === 6 || c.line === 7)
          ? 10
          : scope === 'full' && format === 'rush5x5' && c.line === 3
            ? 10
            : scope === 'full' && format === 'penalty' && (c.line === 4 || c.line === 3)
              ? 10
              : 0;
    const score = conf * 0.6 + targetOddBonus + sweetSpotBonus + lineBonus;
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }

  const bestChoice: 'yes' | 'no' = best.yesProbPct >= best.noProbPct ? 'yes' : 'no';
  const bestOdd = bestChoice === 'yes' ? best.yesOdd : best.noOdd;
  const bestConf = clamp(bestChoice === 'yes' ? best.yesProbPct : best.noProbPct, 48, 92);
  const choiceLabel = bestChoice === 'yes' ? 'Oui' : 'Non';
  const prefix = scope === 'ht' ? '1ère MT · Chaque équipe' : 'Chaque équipe marque';
  const label = `${prefix} ${best.line}+ buts : ${choiceLabel}${bestOdd ? ` @ ${bestOdd}` : ''}`;

  return {
    enriched,
    pick: {
      line: best.line,
      choice: bestChoice,
      odd: bestOdd,
      confidence: bestConf,
      label,
    },
  };
}

export function calibrateEachTeamGoalsRecommendation(
  markets: OneXBetAvailableMarkets,
  expectedHomeGoals: number,
  expectedAwayGoals: number
): OneXBetAvailableMarkets {
  // Never compute or attach 2+/3+/4+/5+ threshold BTTS recommendations on real Football
  if (!isFifaVirtualFormat(markets.matchFormat)) {
    return {
      ...markets,
      hasEachTeamGoals: false,
      hasFirstHalfEachTeamGoals: false,
      eachTeamGoalsOptions: [],
      firstHalfEachTeamGoalsOptions: [],
      recommendedEachTeamPick: undefined,
      recommendedFirstHalfEachTeamPick: undefined,
    };
  }

  let next: OneXBetAvailableMarkets = { ...markets };

  if (markets.eachTeamGoalsOptions && markets.eachTeamGoalsOptions.length > 0) {
    const { enriched, pick } = scoreAndPickEachTeamOption(
      markets.eachTeamGoalsOptions,
      expectedHomeGoals,
      expectedAwayGoals,
      'full',
      markets.matchFormat
    );
    next = {
      ...next,
      eachTeamGoalsOptions: enriched,
      recommendedEachTeamPick: pick,
    };
  }

  if (markets.firstHalfEachTeamGoalsOptions && markets.firstHalfEachTeamGoalsOptions.length > 0) {
    const htHome = Math.max(0.5, expectedHomeGoals * 0.48);
    const htAway = Math.max(0.5, expectedAwayGoals * 0.48);
    const { enriched, pick } = scoreAndPickEachTeamOption(
      markets.firstHalfEachTeamGoalsOptions,
      htHome,
      htAway,
      'ht',
      markets.matchFormat
    );
    next = {
      ...next,
      firstHalfEachTeamGoalsOptions: enriched,
      recommendedFirstHalfEachTeamPick: pick,
    };
  }

  return next;
}

export async function fetchOneXBetAvailableMarkets(
  match: Record<string, unknown>,
  mode: 'live' | 'upcoming'
): Promise<OneXBetAvailableMarkets> {
  const matchId = Number(match.I || 0);
  const format = detectMatchFormat(
    typeof match.SI === 'number' ? match.SI : undefined,
    typeof match.SN === 'string' ? match.SN : undefined,
    typeof match.L === 'string' ? match.L : undefined
  );

  if (!matchId || !Number.isFinite(matchId)) {
    return buildFallbackAvailableMarkets(match, format);
  }

  const cacheKey = `v3:${matchId}:${mode}`;
  const cached = marketsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const firstFeed: 'LiveFeed' | 'LineFeed' = mode === 'live' ? 'LiveFeed' : 'LineFeed';
  const secondFeed: 'LiveFeed' | 'LineFeed' = mode === 'live' ? 'LineFeed' : 'LiveFeed';

  let zip = await fetchGameZipFromMirror(matchId, firstFeed);
  let usedFeed: 'live' | 'upcoming' = firstFeed === 'LiveFeed' ? 'live' : 'upcoming';
  if (!zip) {
    zip = await fetchGameZipFromMirror(matchId, secondFeed);
    usedFeed = secondFeed === 'LiveFeed' ? 'live' : 'upcoming';
  }

  let htZip: RawGameZipValue | null = null;
  if (zip && !isNoFirstHalfFormat(format)) {
    const htSub = findFirstHalfSubGame(Array.isArray(zip.SG) ? zip.SG : []);
    if (htSub?.I && typeof htSub.I === 'number' && htSub.I !== matchId) {
      const feedName: 'LiveFeed' | 'LineFeed' = usedFeed === 'live' ? 'LiveFeed' : 'LineFeed';
      htZip = await fetchGameZipFromMirror(htSub.I, feedName);
    }
  }

  const result = zip
    ? buildAvailableMarketsFromZip(zip, htZip, usedFeed, format)
    : buildFallbackAvailableMarkets(match, format);

  marketsCache.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    data: result,
  });

  return result;
}
