import type { FlashscoreMatchData } from './flashscoreService.ts';
import type { LiveStandingsBundle, LiveStandingRow } from './liveStandingsService.ts';
import type { MatchAnalysisResult } from './geminiService.ts';
import {
  detectMatchFormat,
  isFifaVirtualFormat,
  isHighScoringFifaFormat,
  isNoDisciplineFormat,
  isNoFirstHalfFormat,
} from '../shared/matchFormat.ts';
import {
  buildFallbackAvailableMarkets,
  calibrateEachTeamGoalsRecommendation,
  type OneXBetAvailableMarkets,
} from './oneXBetMarketsService.ts';

interface MarketOddsEvent {
  G?: number;
  T?: number;
  C?: number;
  P?: number;
}

interface MatchStatRow {
  N?: string;
  S1?: string;
  S2?: string;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function factorial(k: number): number {
  if (k <= 1) return 1;
  let r = 1;
  for (let i = 2; i <= k; i++) r *= i;
  return r;
}

function poissonProb(lambda: number, k: number): number {
  if (lambda <= 0) return k === 0 ? 1 : 0;
  return (Math.exp(-lambda) * Math.pow(lambda, k)) / factorial(k);
}

function parseStatNumber(raw: string | undefined): number | null {
  if (!raw) return null;
  const num = Number.parseFloat(String(raw).replace(/[^\d.-]/g, ''));
  return Number.isFinite(num) ? num : null;
}

function extractLiveStatsMap(match: Record<string, unknown>) {
  const st = Array.isArray(match.ST) ? match.ST : [];
  const items: Array<{ name: string; s1: number; s2: number }> = [];
  for (const group of st) {
    const grp = group as { Value?: MatchStatRow[] };
    if (!Array.isArray(grp.Value)) continue;
    for (const row of grp.Value) {
      const s1 = parseStatNumber(row.S1);
      const s2 = parseStatNumber(row.S2);
      if (row.N && s1 !== null && s2 !== null) {
        items.push({ name: row.N.toLowerCase(), s1, s2 });
      }
    }
  }

  const findPair = (patterns: RegExp[]): [number, number] | null => {
    for (const item of items) {
      if (patterns.some((p) => p.test(item.name))) {
        return [item.s1, item.s2];
      }
    }
    return null;
  };

  return {
    count: items.length,
    possession: findPair([/possession/i]),
    shotsOnTarget: findPair([/cadr|on target|shots on goal/i]),
    shotsOffTarget: findPair([/non cadr|off target|wide/i]),
    attacks: findPair([/^attaques$|^attacks$/i]),
    dangerousAttacks: findPair([/dangereuses|dangerous/i]),
    corners: findPair([/corner/i]),
    yellowCards: findPair([/cartons?\s*jaunes?|yellow/i]),
    fouls: findPair([/fautes?|fouls?/i]),
  };
}

function extractMarketsFromMatch(match: Record<string, unknown>) {
  const events = Array.isArray(match.E) ? (match.E as MarketOddsEvent[]) : [];
  const findOdd = (g: number, t: number, p?: number): number | null => {
    const hit = events.find(
      (e) =>
        e.G === g &&
        e.T === t &&
        typeof e.C === 'number' &&
        e.C > 1.0 &&
        (p === undefined || Math.abs((e.P ?? 0) - p) < 0.01)
    );
    return hit?.C ?? null;
  };

  const w1 = findOdd(1, 1);
  const draw = findOdd(1, 2);
  const w2 = findOdd(1, 3);

  const dc1X = findOdd(8, 4);
  const dc12 = findOdd(8, 5);
  const dc2X = findOdd(8, 6);

  const bttsYes = findOdd(19, 180);
  const bttsNo = findOdd(19, 181);

  const totalCandidates = events
    .filter((e) => e.G === 17 && (e.T === 9 || e.T === 10) && typeof e.P === 'number' && typeof e.C === 'number')
    .sort((a, b) => Math.abs((a.C ?? 2) - 1.85) - Math.abs((b.C ?? 2) - 1.85));

  const mainTotalLine =
    totalCandidates.find((e) => Math.abs((e.P ?? 0) - 2.5) < 0.01)?.P ??
    totalCandidates[0]?.P ??
    2.5;
  const overOdd = findOdd(17, 9, mainTotalLine);
  const underOdd = findOdd(17, 10, mainTotalLine);

  const hcpCandidates = events.filter(
    (e) => e.G === 2 && (e.T === 7 || e.T === 8) && typeof e.P === 'number' && typeof e.C === 'number'
  );
  const bestHcp =
    hcpCandidates.sort((a, b) => Math.abs((a.C ?? 2) - 1.85) - Math.abs((b.C ?? 2) - 1.85))[0] ??
    null;

  return {
    oddsCount: events.length,
    w1,
    draw,
    w2,
    dc1X,
    dc12,
    dc2X,
    bttsYes,
    bttsNo,
    mainTotalLine,
    overOdd,
    underOdd,
    bestHcp,
  };
}

function scoreFormString(form: string | undefined): number {
  if (!form) return 0.5;
  const chars = form.toUpperCase().replace(/[^VWNDL]/g, '').split('');
  if (chars.length === 0) return 0.5;
  let pts = 0;
  for (const ch of chars) {
    if (ch === 'V' || ch === 'W') pts += 1;
    else if (ch === 'N' || ch === 'D') pts += 0.4;
  }
  return clamp(pts / chars.length, 0.1, 0.95);
}

function buildStandingSnapshotOutput(
  teamName: string,
  row: LiveStandingRow | undefined,
  form5: string,
  form10Pts: number,
  form15Pts: number,
  isHome: boolean
) {
  return {
    team: row?.team || teamName,
    rank: row?.rank ?? 0,
    matchesPlayed: row?.mj ?? 0,
    points: row?.pts ?? 0,
    goalsFor: row?.goalsFor ?? 0,
    goalsAgainst: row?.goalsAgainst ?? 0,
    form5: form5 || row?.form || 'N/A',
    form10Pts: form10Pts || row?.pts || 0,
    form15Pts: form15Pts || row?.pts || 0,
    homeOrAwayNote: row
      ? `${isHome ? 'Domicile' : 'Extérieur'} · #${row.rank} (${row.pts} pts, ${row.goalsFor}:${row.goalsAgainst})`
      : `${isHome ? 'Domicile' : 'Extérieur'} · Classement non remonté`,
  };
}

export async function analyzeMatchWithServerEngine(params: {
  match: Record<string, unknown>;
  mode: 'live' | 'upcoming';
  lang: string;
  isVip: boolean;
  liveBundle: LiveStandingsBundle | null;
  oneXBetMarkets?: OneXBetAvailableMarkets | null;
  startedAt: number;
}): Promise<MatchAnalysisResult> {
  const { match, mode, lang, liveBundle, startedAt } = params;
  const homeTeam = String(match.O1 || 'Équipe Domicile').trim();
  const awayTeam = String(match.O2 || 'Équipe Extérieur').trim();
  const sport = String(match.SN || 'Football').trim();
  const sportId = typeof match.SI === 'number' ? match.SI : 1;
  const league = String(liveBundle?.leagueName || match.L || 'Compétition').trim();
  const matchFormat = detectMatchFormat(sportId, sport, league);
  const isBasketball = matchFormat === 'basketball';
  const isRush5x5 = matchFormat === 'rush5x5';
  const isPenalty = matchFormat === 'penalty';
  const isFifa4x4 = matchFormat === 'fifa4x4';
  const isFifa3x3 = matchFormat === 'fifa3x3';
  const isFifaSmallSided = isFifa4x4 || isFifa3x3;
  const isHighScoringFifa = isHighScoringFifaFormat(matchFormat);
  const isNoDiscipline = isNoDisciplineFormat(matchFormat);
  const isFifa =
    Boolean(liveBundle?.flashscore?.isFifaVirtual) ||
    matchFormat === 'virtualFootball' ||
    isHighScoringFifa;

  let resolvedOneXBet =
    params.oneXBetMarkets ?? buildFallbackAvailableMarkets(match, matchFormat);
  const noFirstHalf = isNoFirstHalfFormat(matchFormat) || !resolvedOneXBet.hasFirstHalf;
  const allowDoubleChance = resolvedOneXBet.hasDoubleChance !== false && !isPenalty;
  const allowCorners = !isNoDiscipline && resolvedOneXBet.hasCorners !== false;
  const allowYellowCards = !isNoDiscipline && resolvedOneXBet.hasYellowCards !== false;
  const allowFouls = !isNoDiscipline && resolvedOneXBet.hasFouls !== false;

  const sc = (match.SC as Record<string, unknown> | undefined) ?? {};
  const fsScore = (sc.FS as Record<string, unknown> | undefined) ?? {};
  const currentHomeScore = Math.max(0, Number(fsScore.S1 ?? 0) || 0);
  const currentAwayScore = Math.max(0, Number(fsScore.S2 ?? 0) || 0);
  const clockSeconds = typeof sc.TS === 'number' ? sc.TS : 0;
  const currentMinute = mode === 'live' ? clamp(Math.floor(clockSeconds / 60), 0, 120) : 0;
  const remainingFraction =
    mode === 'live'
      ? isBasketball
        ? clamp((48 * 60 - clockSeconds) / (48 * 60), 0.08, 1)
        : isHighScoringFifa
          ? clamp((10 * 60 - clockSeconds) / (10 * 60), 0.12, 1)
          : clamp((90 - currentMinute) / 90, 0.06, 1)
      : 1;

  const markets = extractMarketsFromMatch(match);
  if (!markets.w1 && resolvedOneXBet.oneXTwo?.w1) markets.w1 = resolvedOneXBet.oneXTwo.w1;
  if (!markets.draw && resolvedOneXBet.oneXTwo?.draw) markets.draw = resolvedOneXBet.oneXTwo.draw;
  if (!markets.w2 && resolvedOneXBet.oneXTwo?.w2) markets.w2 = resolvedOneXBet.oneXTwo.w2;
  if (!markets.dc1X && resolvedOneXBet.doubleChance?.dc1X) markets.dc1X = resolvedOneXBet.doubleChance.dc1X;
  if (!markets.dc12 && resolvedOneXBet.doubleChance?.dc12) markets.dc12 = resolvedOneXBet.doubleChance.dc12;
  if (!markets.dc2X && resolvedOneXBet.doubleChance?.dc2X) markets.dc2X = resolvedOneXBet.doubleChance.dc2X;
  if (resolvedOneXBet.mainTotal) {
    markets.mainTotalLine = resolvedOneXBet.mainTotal.line;
    markets.overOdd = resolvedOneXBet.mainTotal.over ?? markets.overOdd;
    markets.underOdd = resolvedOneXBet.mainTotal.under ?? markets.underOdd;
  }
  const liveStats = extractLiveStatsMap(match);
  const fsData: FlashscoreMatchData | undefined = liveBundle?.flashscore;
  const liveHome = liveBundle?.homeSnapshot ?? fsData?.homeSnapshot;
  const liveAway = liveBundle?.awaySnapshot ?? fsData?.awaySnapshot;
  const homeAtHomeRow = liveBundle?.standings?.home?.find((r) => r.isHomeTeam);
  const awayAtAwayRow = liveBundle?.standings?.away?.find((r) => r.isAwayTeam);

  // Pure sporting-performance stats helper (NO 1xBet team odds used!)
  const calcRecentStats = (list: FlashscoreMatchData['homeRecentMatches'] | undefined) => {
    const items = (list ?? []).slice(0, 10);
    if (items.length === 0) {
      return { count: 0, winRate: 0.36, drawRate: 0.26, lossRate: 0.38, ppg: 1.34, weightedPpg: 1.34, avgFor: 0, avgAgainst: 0, bttsRate: 0.5, overRate: 0.5 };
    }
    let wins = 0;
    let draws = 0;
    let losses = 0;
    let gf = 0;
    let ga = 0;
    let btts = 0;
    let over = 0;
    let wSum = 0;
    let wPts = 0;
    const overThreshold = isBasketball ? 164 : isFifaSmallSided ? 14 : isPenalty ? 8 : isRush5x5 ? 6 : 2.5;
    items.forEach((m, idx) => {
      const myG = m.isHome ? m.homeGoals : m.awayGoals;
      const oppG = m.isHome ? m.awayGoals : m.homeGoals;
      gf += myG;
      ga += oppG;
      if (m.homeGoals > 0 && m.awayGoals > 0) btts += 1;
      if (m.homeGoals + m.awayGoals > overThreshold) over += 1;
      const pts = m.outcome === 'V' ? 3 : m.outcome === 'N' ? 1 : 0;
      if (m.outcome === 'V') wins += 1;
      else if (m.outcome === 'N') draws += 1;
      else losses += 1;
      const weight = idx < 5 ? 1.35 : 0.85;
      wSum += weight;
      wPts += pts * weight;
    });
    const n = items.length;
    return {
      count: n,
      winRate: wins / n,
      drawRate: draws / n,
      lossRate: losses / n,
      ppg: (wins * 3 + draws) / n,
      weightedPpg: wSum > 0 ? wPts / wSum : (wins * 3 + draws) / n,
      avgFor: gf / n,
      avgAgainst: ga / n,
      bttsRate: btts / n,
      overRate: over / n,
    };
  };

  const hRecentStats = calcRecentStats(fsData?.homeRecentMatches);
  const aRecentStats = calcRecentStats(fsData?.awayRecentMatches);
  const h2hList = (fsData?.headToHead ?? []).slice(0, 10);
  const h2hTotal = fsData?.h2hTotals?.total ?? h2hList.length;
  const h2hHomeAvg = h2hList.length > 0
    ? h2hList.reduce((s, h) => s + (h.homeGoals ?? 0), 0) / h2hList.length
    : 0;
  const h2hAwayAvg = h2hList.length > 0
    ? h2hList.reduce((s, h) => s + (h.awayGoals ?? 0), 0) / h2hList.length
    : 0;
  const h2hBttsRate = h2hTotal > 0 ? (fsData?.h2hTotals?.bttsCount ?? 0) / h2hTotal : 0.5;

  // 1. Pure sporting-data 1X2 probabilities (H2H + Form + Standings + Points + Home/Away Splits + Live Score)
  const homeFormScore = scoreFormString(fsData?.homeForm5 || liveHome?.form);
  const awayFormScore = scoreFormString(fsData?.awayForm5 || liveAway?.form);

  // Component A: Recent matches performance (wins/draws/losses + goal/point difference)
  const recentHomeEdge =
    hRecentStats.count > 0 || aRecentStats.count > 0
      ? (hRecentStats.weightedPpg - aRecentStats.weightedPpg) / 3
      : homeFormScore - awayFormScore;

  // Component B: Official standings points-per-game, rank gap & home/away split
  const leagueSize = Math.max(
    liveBundle?.standings?.overall?.length ?? 0,
    liveHome?.rank ?? 0,
    liveAway?.rank ?? 0,
    12
  );
  const homePpgStandings = liveHome && liveHome.mj > 0 ? liveHome.pts / liveHome.mj : hRecentStats.ppg;
  const awayPpgStandings = liveAway && liveAway.mj > 0 ? liveAway.pts / liveAway.mj : aRecentStats.ppg;
  const standingsPpgEdge = clamp((homePpgStandings - awayPpgStandings) / 3, -0.5, 0.5);
  const rankEdge =
    liveHome && liveAway && liveHome.rank > 0 && liveAway.rank > 0
      ? clamp((liveAway.rank - liveHome.rank) / leagueSize, -0.5, 0.5)
      : 0;
  const splitEdge =
    homeAtHomeRow && awayAtAwayRow && homeAtHomeRow.mj > 0 && awayAtAwayRow.mj > 0
      ? clamp((homeAtHomeRow.pts / homeAtHomeRow.mj - awayAtAwayRow.pts / awayAtAwayRow.mj) / 3, -0.4, 0.4)
      : 0;

  // Component C: Direct H2H record
  const h2hEdge =
    h2hTotal > 0
      ? ((fsData?.h2hTotals?.homeWins ?? 0) - (fsData?.h2hTotals?.awayWins ?? 0)) / Math.max(3, h2hTotal)
      : 0;

  // Component D: Goal/point difference strength
  const hGd =
    liveHome && liveHome.mj > 0
      ? (liveHome.goalsFor - liveHome.goalsAgainst) / liveHome.mj
      : hRecentStats.avgFor - hRecentStats.avgAgainst;
  const aGd =
    liveAway && liveAway.mj > 0
      ? (liveAway.goalsFor - liveAway.goalsAgainst) / liveAway.mj
      : aRecentStats.avgFor - aRecentStats.avgAgainst;
  const gdScale = isBasketball ? 16 : isFifaSmallSided ? 5.5 : isHighScoringFifa ? 3.2 : 1.6;
  const gdEdge = clamp((hGd - aGd) / (gdScale * 2), -0.45, 0.45);

  // Component E: Live match score & real-time telemetry pressure
  const liveScoreEdge =
    mode === 'live'
      ? clamp(
          ((currentHomeScore - currentAwayScore) / (isBasketball ? 24 : isHighScoringFifa ? 4 : 2.2)) *
            (1 - remainingFraction * 0.45),
          -0.55,
          0.55
        )
      : 0;

  // Slight sporting home-field advantage (lower on virtuals / neutral games)
  const homeAdv = isFifa ? 0.03 : isBasketball ? 0.07 : 0.08;
  const netEdge =
    homeAdv +
    recentHomeEdge * 0.28 +
    standingsPpgEdge * 0.2 +
    rankEdge * 0.14 +
    splitEdge * 0.1 +
    h2hEdge * 0.2 +
    gdEdge * 0.18 +
    liveScoreEdge * 0.55;

  const h2hDrawRate = h2hTotal >= 3 ? (fsData?.h2hTotals?.draws ?? 0) / h2hTotal : 0.25;
  const recentDrawRate =
    hRecentStats.count > 0 && aRecentStats.count > 0
      ? (hRecentStats.drawRate + aRecentStats.drawRate) / 2
      : 0.25;
  const rawDrawP = isBasketball
    ? 0.03
    : clamp(
        (h2hDrawRate * 0.4 + recentDrawRate * 0.6) * (1 - Math.min(0.65, Math.abs(netEdge) * 0.9)),
        isHighScoringFifa ? 0.08 : 0.1,
        0.38
      );
  const nonDrawShare = 1 - rawDrawP;
  const homeNonDrawRatio = clamp(0.5 + netEdge * 0.72, 0.12, 0.88);
  let homeWinProb = Math.round(clamp(nonDrawShare * homeNonDrawRatio * 100, 6, 90));
  let drawProb = isBasketball
    ? Math.round(clamp(rawDrawP * 100, 1, 8))
    : Math.round(clamp(rawDrawP * 100, 6, 42));
  let awayWinProb = Math.max(5, 100 - homeWinProb - drawProb);
  const totalProbSum = homeWinProb + drawProb + awayWinProb;
  homeWinProb = Math.round((homeWinProb / totalProbSum) * 100);
  drawProb = Math.round((drawProb / totalProbSum) * 100);
  awayWinProb = Math.max(1, 100 - homeWinProb - drawProb);

  // 2. Expected goals / points calculation purely from historical scoring & conceding stats + H2H
  const defaultTotal =
    isBasketball
      ? 164.5
      : isFifaSmallSided
        ? 14.5
        : isPenalty
          ? 8.5
          : isRush5x5
            ? 6.5
            : isFifa
              ? 3.6
              : 2.55;

  const hGF =
    hRecentStats.count > 0
      ? hRecentStats.avgFor
      : liveHome && liveHome.mj > 0
        ? liveHome.goalsFor / liveHome.mj
        : defaultTotal * 0.52;
  const hGA =
    hRecentStats.count > 0
      ? hRecentStats.avgAgainst
      : liveHome && liveHome.mj > 0
        ? liveHome.goalsAgainst / liveHome.mj
        : defaultTotal * 0.48;
  const aGF =
    aRecentStats.count > 0
      ? aRecentStats.avgFor
      : liveAway && liveAway.mj > 0
        ? liveAway.goalsFor / liveAway.mj
        : defaultTotal * 0.48;
  const aGA =
    aRecentStats.count > 0
      ? aRecentStats.avgAgainst
      : liveAway && liveAway.mj > 0
        ? liveAway.goalsAgainst / liveAway.mj
        : defaultTotal * 0.52;

  const homeAttackBase = (hGF + aGA) / 2;
  const awayAttackBase = (aGF + hGA) / 2;
  const blendedHomeAttack =
    h2hList.length >= 2 ? homeAttackBase * 0.72 + h2hHomeAvg * 0.28 : homeAttackBase;
  const blendedAwayAttack =
    h2hList.length >= 2 ? awayAttackBase * 0.72 + h2hAwayAvg * 0.28 : awayAttackBase;

  const minGoalTotal = isBasketball ? 110 : isFifaSmallSided ? 9.5 : isPenalty ? 5.5 : isRush5x5 ? 4.2 : 1.3;
  const maxGoalTotal = isBasketball ? 245 : isFifaSmallSided ? 20.5 : isPenalty ? 11.5 : isRush5x5 ? 10.0 : 5.4;
  let baseTotalGoals = clamp(blendedHomeAttack + blendedAwayAttack, minGoalTotal, maxGoalTotal);
  if (isBasketball && hRecentStats.count === 0 && aRecentStats.count === 0 && h2hList.length === 0) {
    baseTotalGoals = markets.mainTotalLine > 80 ? markets.mainTotalLine : 164.5;
  }

  const attackDenom = Math.max(0.2, blendedHomeAttack + blendedAwayAttack);
  const homeShare = clamp((blendedHomeAttack / attackDenom) * 0.7 + (homeWinProb / Math.max(1, homeWinProb + awayWinProb)) * 0.3, 0.25, 0.75);
  const awayShare = 1 - homeShare;

  const homeShotsOnTarget = liveStats.shotsOnTarget?.[0] ?? 0;
  const awayShotsOnTarget = liveStats.shotsOnTarget?.[1] ?? 0;
  const homeDanger = liveStats.dangerousAttacks?.[0] ?? 0;
  const awayDanger = liveStats.dangerousAttacks?.[1] ?? 0;

  let homeSeasonAvgXg = round1(clamp(hGF, 0.4, isBasketball ? 135 : 12.5));
  let awaySeasonAvgXg = round1(clamp(aGF, 0.4, isBasketball ? 135 : 12.5));

  const maxRemLambda = isFifaSmallSided ? 10.5 : isPenalty ? 6.5 : isRush5x5 ? 5.6 : 3.6;
  let remHomeLambda = isBasketball
    ? Math.max(6, (baseTotalGoals * homeShare - currentHomeScore) * remainingFraction)
    : clamp(baseTotalGoals * homeShare * remainingFraction + homeShotsOnTarget * 0.08, 0.15, maxRemLambda);
  let remAwayLambda = isBasketball
    ? Math.max(6, (baseTotalGoals * awayShare - currentAwayScore) * remainingFraction)
    : clamp(baseTotalGoals * awayShare * remainingFraction + awayShotsOnTarget * 0.08, 0.15, maxRemLambda);

  const homeExpectedGoals = isBasketball
    ? Math.round(currentHomeScore + remHomeLambda)
    : round1(currentHomeScore + remHomeLambda);
  const awayExpectedGoals = isBasketball
    ? Math.round(currentAwayScore + remAwayLambda)
    : round1(currentAwayScore + remAwayLambda);

  // 3. Poisson Final Score Matrix (for Football/FIFA/etc.) or Points projection (Basketball)
  let bestScoreHome = currentHomeScore;
  let bestScoreAway = currentAwayScore;
  let possibleScoresList: Array<{ score: string; confidence: number; note: string }> = [];
  let over05 = 88;
  let over15 = 65;
  let over25 = 45;
  let over35 = 24;
  let bttsYes = 50;

  if (isBasketball) {
    const projH = Math.max(currentHomeScore + 4, Math.round(baseTotalGoals * homeShare));
    const projA = Math.max(currentAwayScore + 4, Math.round(baseTotalGoals * awayShare));
    bestScoreHome = projH;
    bestScoreAway = projA;
    possibleScoresList = [
      { score: `${projH + 4} - ${projA - 2}`, confidence: 26, note: 'Scénario rythme élevé' },
      { score: `${projH - 3} - ${projA + 3}`, confidence: 22, note: 'Fin de match serrée' },
    ];
    over05 = 99;
    over15 = 96;
    over25 = 68;
    over35 = 42;
    bttsYes = 99;
  } else {
    const matrix: Array<{ h: number; a: number; p: number }> = [];
    let pOver05 = 0;
    let pOver15 = 0;
    let pOver25 = 0;
    let pOver35 = 0;
    let pBtts = 0;

    const maxGrid = isFifaSmallSided ? 14 : isHighScoringFifa ? 9 : 5;
    for (let dh = 0; dh <= maxGrid; dh++) {
      const ph = poissonProb(remHomeLambda, dh);
      for (let da = 0; da <= maxGrid; da++) {
        const pa = poissonProb(remAwayLambda, da);
        const p = ph * pa;
        const fh = currentHomeScore + dh;
        const fa = currentAwayScore + da;
        matrix.push({ h: fh, a: fa, p });
        const tot = fh + fa;
        if (tot >= 1) pOver05 += p;
        if (tot >= 2) pOver15 += p;
        if (tot >= 3) pOver25 += p;
        if (tot >= 4) pOver35 += p;
        if (fh >= 1 && fa >= 1) pBtts += p;
      }
    }

    matrix.sort((x, y) => y.p - x.p);
    bestScoreHome = matrix[0]?.h ?? currentHomeScore;
    bestScoreAway = matrix[0]?.a ?? currentAwayScore;

    // Coherent alignment with 1X2 winner when probabilities strongly favor one side
    if (homeWinProb >= awayWinProb + 16 && bestScoreHome <= bestScoreAway && matrix[1] && matrix[1].h > matrix[1].a) {
      bestScoreHome = matrix[1].h;
      bestScoreAway = matrix[1].a;
    } else if (awayWinProb >= homeWinProb + 16 && bestScoreAway <= bestScoreHome && matrix[1] && matrix[1].a > matrix[1].h) {
      bestScoreHome = matrix[1].h;
      bestScoreAway = matrix[1].a;
    }

    const altCandidates = matrix.filter(
      (item) => !(item.h === bestScoreHome && item.a === bestScoreAway)
    );
    possibleScoresList = altCandidates.slice(0, 2).map((item, idx) => ({
      score: `${item.h} - ${item.a}`,
      confidence: clamp(Math.round(item.p * 180), 14, 42),
      note: idx === 0 ? 'Alternative statistique #1' : 'Scénario secondaire Poisson',
    }));

    over05 = clamp(Math.round(pOver05 * 100), 25, 99);
    over15 = clamp(Math.round(pOver15 * 100), 15, over05);
    over25 = clamp(Math.round(pOver25 * 100), 8, over15);
    over35 = clamp(Math.round(pOver35 * 100), 4, over25);
    // Pure sporting BTTS probability from Poisson + recent matches BTTS rate + H2H BTTS rate
    const histBtts =
      hRecentStats.count > 0 || aRecentStats.count > 0
        ? (hRecentStats.bttsRate + aRecentStats.bttsRate) / 2
        : pBtts;
    const blendedBtts =
      h2hTotal >= 2
        ? pBtts * 0.45 + histBtts * 0.3 + h2hBttsRate * 0.25
        : pBtts * 0.6 + histBtts * 0.4;
    bttsYes = clamp(Math.round(blendedBtts * 100), 12, 92);
  }

  const finalExactScore = `${bestScoreHome} - ${bestScoreAway}`;

  // First-half estimation
  const htHome = isBasketball
    ? Math.round(bestScoreHome * 0.49)
    : mode === 'live' && currentMinute >= 45
      ? Math.min(bestScoreHome, currentHomeScore)
      : Math.min(bestScoreHome, Math.round(bestScoreHome * 0.45));
  const htAway = isBasketball
    ? Math.round(bestScoreAway * 0.49)
    : mode === 'live' && currentMinute >= 45
      ? Math.min(bestScoreAway, currentAwayScore)
      : Math.min(bestScoreAway, Math.round(bestScoreAway * 0.45));
  const firstHalfExactScore = noFirstHalf ? '' : `${htHome} - ${htAway}`;
  const halfTimeLeader = noFirstHalf
    ? ''
    : htHome > htAway
      ? homeTeam
      : htAway > htHome
        ? awayTeam
        : 'Match Nul';

  // Calibrate real 1xBet "Chaque Équipe va marquer (X) Ou Plus - Oui/Non" options
  resolvedOneXBet = calibrateEachTeamGoalsRecommendation(
    resolvedOneXBet,
    homeExpectedGoals,
    awayExpectedGoals
  );

  // 4. Primary Pick Recommendations grounded STRICTLY in sporting performance (NO 1xBet odds)
  let oneXTwoPick = 'Match Nul';
  let oneXTwoConf = 62;
  if (homeWinProb >= awayWinProb && homeWinProb >= drawProb) {
    oneXTwoPick = `Victoire ${homeTeam}`;
    oneXTwoConf = clamp(homeWinProb + 10, 50, 93);
  } else if (awayWinProb >= homeWinProb && awayWinProb >= drawProb) {
    oneXTwoPick = `Victoire ${awayTeam}`;
    oneXTwoConf = clamp(awayWinProb + 10, 50, 93);
  } else {
    oneXTwoConf = clamp(drawProb + 20, 46, 78);
  }

  let doubleChancePick = '';
  let dcConf = clamp(homeWinProb + awayWinProb, 62, 95);
  if (allowDoubleChance) {
    doubleChancePick = `12 (${homeTeam} ou ${awayTeam})`;
    if (homeWinProb >= awayWinProb + 6 && drawProb >= 22) {
      doubleChancePick = `1X (${homeTeam} ou Nul)`;
      dcConf = clamp(homeWinProb + drawProb, 64, 96);
    } else if (awayWinProb >= homeWinProb + 6 && drawProb >= 22) {
      doubleChancePick = `2X (Nul ou ${awayTeam})`;
      dcConf = clamp(awayWinProb + drawProb, 64, 96);
    }
  }

  const totalLineNum =
    markets.mainTotalLine || (isBasketball ? 164.5 : isFifaSmallSided ? 14.5 : isPenalty ? 8.5 : isRush5x5 ? 6.5 : 2.5);
  const totalLineStr = String(totalLineNum);
  const expectedTotal = homeExpectedGoals + awayExpectedGoals;
  const preferOver = isBasketball
    ? expectedTotal >= totalLineNum
    : isHighScoringFifa
      ? expectedTotal >= totalLineNum
      : (hRecentStats.count > 0 || aRecentStats.count > 0
          ? over25 * 0.65 + ((hRecentStats.overRate + aRecentStats.overRate) / 2) * 35 >= 52
          : over25 >= 52);
  const totalGoalsPick = preferOver
    ? `Plus de ${totalLineStr} ${isBasketball ? 'points' : 'buts'}`
    : `Moins de ${totalLineStr} ${isBasketball ? 'points' : 'buts'}`;
  const totalGoalsConf = clamp(
    preferOver ? Math.max(over25, 56) : Math.max(100 - over25, 56),
    52,
    88
  );

  // Use real 1xBet "Chaque Équipe va marquer (5+/6+/7+/8+ ou 3+/4+) Oui/Non" when available!
  const poissonAtLeastLocal = (lambda: number, kMin: number) => {
    let less = 0;
    for (let k = 0; k < kMin; k++) less += poissonProb(lambda, k);
    return clamp(1 - less, 0.01, 0.99);
  };

  const isFifaVirtualOnly = isFifaVirtualFormat(matchFormat);

  let bttsPick = '';
  let bttsConf = 66;
  if (isFifaVirtualOnly && resolvedOneXBet.recommendedEachTeamPick) {
    bttsPick = resolvedOneXBet.recommendedEachTeamPick.label;
    bttsConf = resolvedOneXBet.recommendedEachTeamPick.confidence;
  } else if (isBasketball) {
    bttsPick = 'Total Équipes Élevé';
    bttsConf = 66;
  } else if (isHighScoringFifa) {
    const targetLine = isFifaSmallSided ? 6 : isPenalty ? 4 : 3;
    const yesProb = Math.round(
      clamp(
        poissonAtLeastLocal(homeExpectedGoals, targetLine) *
          poissonAtLeastLocal(awayExpectedGoals, targetLine) *
          100,
        12,
        88
      )
    );
    const pickYes = yesProb >= 52;
    bttsPick = `Chaque équipe marque ${targetLine}+ buts : ${pickYes ? 'Oui' : 'Non'}`;
    bttsConf = clamp(pickYes ? yesProb : 100 - yesProb, 52, 86);
  } else {
    bttsPick =
      bttsYes >= 53
        ? 'Les deux marquent : Oui'
        : 'Les deux marquent : Non';
    bttsConf = clamp(bttsYes >= 53 ? bttsYes : 100 - bttsYes, 50, 86);
  }

  let firstHalfBttsPick = '';
  let firstHalfBttsConf = clamp(Math.round(bttsConf * 0.96), 50, 88);
  if (isFifaVirtualOnly && !noFirstHalf && resolvedOneXBet.recommendedFirstHalfEachTeamPick) {
    firstHalfBttsPick = resolvedOneXBet.recommendedFirstHalfEachTeamPick.label;
    firstHalfBttsConf = resolvedOneXBet.recommendedFirstHalfEachTeamPick.confidence;
  } else if (!noFirstHalf && isFifaSmallSided) {
    const htTarget = 3;
    const yesProbHt = Math.round(
      clamp(
        poissonAtLeastLocal(homeExpectedGoals * 0.48, htTarget) *
          poissonAtLeastLocal(awayExpectedGoals * 0.48, htTarget) *
          100,
        12,
        88
      )
    );
    const pickYesHt = yesProbHt >= 52;
    firstHalfBttsPick = `1ère MT · Chaque équipe ${htTarget}+ buts : ${pickYesHt ? 'Oui' : 'Non'}`;
    firstHalfBttsConf = clamp(pickYesHt ? yesProbHt : 100 - yesProbHt, 52, 86);
  }

  const hcpTeam = homeWinProb >= awayWinProb ? homeTeam : awayTeam;
  const handicapPick = resolvedOneXBet.mainHandicap
    ? `${resolvedOneXBet.mainHandicap.team === 'home' ? homeTeam : awayTeam} ${
        resolvedOneXBet.mainHandicap.line > 0
          ? `+${resolvedOneXBet.mainHandicap.line}`
          : resolvedOneXBet.mainHandicap.line
      } @ ${resolvedOneXBet.mainHandicap.odd}`
    : markets.bestHcp
      ? `${markets.bestHcp.T === 7 ? homeTeam : awayTeam} ${markets.bestHcp.P && markets.bestHcp.P > 0 ? `+${markets.bestHcp.P}` : markets.bestHcp.P} @ ${markets.bestHcp.C}`
      : `${hcpTeam} ${homeWinProb >= 62 || awayWinProb >= 62 ? '-0.5' : '+0.5'}`;

  // 5. Corners, Yellow Cards & Fouls grounded strictly in 1xBet availability & Flashscore streaks
  const cc = fsData?.cornersCardsAnalysis;
  const cornersPick = !allowCorners
    ? ''
    : cc?.recommendedCornersLine
      ? `${cc.recommendedCornersLine}${cc.h2hStreaks[0] ? ` (${cc.h2hStreaks[0].hits}/${cc.h2hStreaks[0].total})` : ''}`
      : liveStats.corners
        ? `Total Corners : ${liveStats.corners[0] + liveStats.corners[1] >= 5 ? 'Plus de 8.5' : 'Plus de 7.5'}`
        : 'Plus de 7.5 corners';
  const yellowCardsPick = !allowYellowCards
    ? ''
    : cc?.recommendedYellowCardsLine
      ? cc.recommendedYellowCardsLine
      : liveStats.yellowCards
        ? `Cartons jaunes : ${liveStats.yellowCards[0] + liveStats.yellowCards[1] >= 3 ? 'Plus de 3.5' : 'Moins de 4.5'}`
        : 'Plus de 2.5 cartons jaunes';
  const foulsPick = !allowFouls
    ? ''
    : cc?.recommendedFoulsLine
      ? cc.recommendedFoulsLine
      : 'Rythme fautes standard (18–24)';

  // 6. Scorers & Assisters (strictly from real roster context if available)
  const buildRosterImpact = (team: 'home' | 'away', ctx: LiveStandingsBundle['homeTeamContext']) => {
    const pool = ctx?.officialXI?.length ? ctx.officialXI : ctx?.squad ?? [];
    const attackers = pool.filter((p) => p.position === 'FWD' || p.position === 'MID');
    if (attackers.length > 0) {
      return attackers.slice(0, 2).map((p, idx) => ({
        player: p.fullName || p.name,
        team,
        probability: clamp(46 - idx * 11, 18, 62),
        note: `${p.position} · ${team === 'home' ? homeTeam : awayTeam}`,
      }));
    }
    return [
      {
        player: `Attaquant clé (${team === 'home' ? homeTeam : awayTeam})`,
        team,
        probability: team === 'home' ? clamp(Math.round(homeWinProb * 0.55), 22, 56) : clamp(Math.round(awayWinProb * 0.55), 20, 52),
        note: 'Profil offensif principal (compo détaillée non remontée)',
      },
    ];
  };

  const estimatedScorers = [
    ...buildRosterImpact('home', liveBundle?.homeTeamContext),
    ...buildRosterImpact('away', liveBundle?.awayTeamContext),
  ].slice(0, 3);

  const estimatedAssisters = estimatedScorers.slice(0, 2).map((s) => ({
    player: s.player,
    team: s.team,
    probability: clamp(s.probability - 8, 15, 45),
    note: 'Création d’occasions',
  }));

  // 7. Data Inventory & Risk Assessment (purely sporting sources, NO bookmaker odds analysis)
  const providedData: string[] = [];
  if (mode === 'live') {
    providedData.push(`Score en direct (${currentHomeScore}-${currentAwayScore}, ${currentMinute}e min)`);
  } else {
    providedData.push('Match à venir (analyse avant-match sur performances réelles)');
  }
  if (liveHome || liveAway) {
    providedData.push('Classement officiel, points et buts/points de la compétition');
  }
  if (liveStats.count > 0) {
    providedData.push(`${liveStats.count} statistiques de match en direct`);
  }
  if (fsData && (fsData.homeRecentMatches.length > 0 || fsData.headToHead.length > 0)) {
    providedData.push(
      `Historique réel (${fsData.homeRecentMatches.length}M dom. / ${fsData.awayRecentMatches.length}M ext. / ${fsData.headToHead.length} H2H)`
    );
  }

  const missingDataLimits: string[] = [];
  if (liveStats.count === 0) {
    missingDataLimits.push(
      mode === 'live'
        ? 'Statistiques de tirs/attaques en direct non disponibles.'
        : 'Match pas encore démarré (aucune statistique en direct).'
    );
  }
  if (!liveHome && !liveAway) {
    missingDataLimits.push('Classement officiel non remonté pour cette compétition.');
  }
  if (!fsData || (fsData.homeRecentMatches.length === 0 && fsData.awayRecentMatches.length === 0)) {
    missingDataLimits.push('Derniers matchs détaillés indisponibles pour cette rencontre.');
  }
  if (!liveBundle?.homeTeamContext?.isOfficialLineup) {
    missingDataLimits.push('Compositions officielles et météo stade non fournies dans le flux.');
  }

  const sourcesUsed = ['Moteur Serveur Radar Match (H2H, Stats, Points & Classement)'];
  if (fsData) {
    sourcesUsed.push(fsData.isFifaVirtual ? '1xBet & MelBet FIFA Virtuel' : 'Flashscore Temps Réel');
  }

  const hasSportingHistory = Boolean(
    hRecentStats.count >= 3 || aRecentStats.count >= 3 || h2hTotal >= 2 || (liveHome && liveAway)
  );
  const leadDiff = Math.abs(homeWinProb - awayWinProb);
  const confidenceTier: 'faible' | 'modéré' | 'élevé' =
    leadDiff >= 22 && hasSportingHistory
      ? 'élevé'
      : hasSportingHistory || liveStats.count >= 3
        ? 'modéré'
        : 'faible';

  const overallConfidence = clamp(
    Math.round(Math.max(homeWinProb, awayWinProb, drawProb) * 0.5 + dcConf * 0.45),
    48,
    92
  );

  const h2hLast5 = (fsData?.headToHead ?? []).slice(0, 5).map((h) => ({
    date: h.date || 'Récent',
    homeTeam: h.homeTeam,
    awayTeam: h.awayTeam,
    score: h.score,
    winner: h.winner || 'N/A',
    note: h.competition || league,
  }));

  const impliedBest = Math.max(homeWinProb, awayWinProb);

  const homeAiRatingVal = round1(clamp(5.2 + (homeWinProb / 100) * 4, 5.0, 9.2));
  const awayAiRatingVal = round1(clamp(5.2 + (awayWinProb / 100) * 4, 5.0, 9.2));

  const momentumLeader =
    mode === 'live'
      ? currentHomeScore > currentAwayScore || homeDanger > awayDanger + 6 || homeShotsOnTarget > awayShotsOnTarget
        ? homeTeam
        : currentAwayScore > currentHomeScore || awayDanger > homeDanger + 6 || awayShotsOnTarget > homeShotsOnTarget
          ? awayTeam
          : 'Équilibre'
      : homeWinProb >= awayWinProb
        ? homeTeam
        : awayTeam;

  const homeAtHome = liveBundle?.standings?.home?.find((r) => r.isHomeTeam);
  const awayAtAway = liveBundle?.standings?.away?.find((r) => r.isAwayTeam);
  const unitLabel = isBasketball ? 'points' : 'buts';

  const formatRate = (totalVal: number, mj: number) =>
    mj > 0 ? (totalVal / mj).toFixed(2) : null;

  const summarizeRecentList = (
    matches: NonNullable<FlashscoreMatchData['homeRecentMatches']>,
    team: string
  ) => {
    const slice = matches.slice(0, 5);
    if (slice.length === 0) return null;
    const wins = slice.filter((m) => m.outcome === 'V').length;
    const draws = slice.filter((m) => m.outcome === 'N').length;
    const losses = slice.filter((m) => m.outcome === 'D').length;
    const details = slice
      .slice(0, 3)
      .map((m) => `${m.shortDate || m.date || ''} ${m.homeTeam} ${m.score} ${m.awayTeam}`.trim())
      .join(', ');
    return { wins, draws, losses, count: slice.length, details, team };
  };

  const buildComprehensiveSummary = (): string => {
    if (lang === 'en') {
      const p1 = liveHome || liveAway
        ? `${homeTeam}${liveHome ? ` (#${liveHome.rank}, ${liveHome.pts} pts in ${liveHome.mj} matches, ${liveHome.goalsFor}:${liveHome.goalsAgainst})` : ''} hosts ${awayTeam}${liveAway ? ` (#${liveAway.rank}, ${liveAway.pts} pts in ${liveAway.mj} matches, ${liveAway.goalsFor}:${liveAway.goalsAgainst})` : ''} in ${league}. Model expected output projects ${homeExpectedGoals} vs ${awayExpectedGoals} ${unitLabel} (season averages ${homeSeasonAvgXg} vs ${awaySeasonAvgXg}).`
        : `${homeTeam} faces ${awayTeam} in ${league}. Based on sporting performance, H2H, and scoring/conceding stats (without bookmaker odds), the model projects ${homeExpectedGoals} ${unitLabel} for ${homeTeam} against ${awayExpectedGoals} for ${awayTeam}.`;

      const p2 = `Comparative AI rating stands at ${homeAiRatingVal}/10 for ${homeTeam} vs ${awayAiRatingVal}/10 for ${awayTeam} (${homeWinProb}% / ${drawProb}% / ${awayWinProb}% 1X2 split), pointing to ${Math.abs(homeWinProb - awayWinProb) >= 16 ? `a clear edge toward ${homeWinProb > awayWinProb ? homeTeam : awayTeam}` : 'a tight tactical balance where one decisive phase can tilt the result'}.`;

      const hRec = summarizeRecentList(fsData?.homeRecentMatches ?? [], homeTeam);
      const aRec = summarizeRecentList(fsData?.awayRecentMatches ?? [], awayTeam);
      const p3 = hRec || aRec
        ? `Recent dated results: ${hRec ? `${homeTeam} recorded ${hRec.wins}W-${hRec.draws}D-${hRec.losses}L in its last ${hRec.count} matches (${hRec.details})` : `${homeTeam} recent match log unavailable`}; ${aRec ? `${awayTeam} recorded ${aRec.wins}W-${aRec.draws}D-${aRec.losses}L in its last ${aRec.count} matches (${aRec.details})` : `${awayTeam} recent match log unavailable`}.`
        : `Detailed dated 5-match logs were not provided in the feed; recent strength is derived from available form and team scoring averages.`;

      const h2hItems = (fsData?.headToHead ?? []).slice(0, 5);
      const p4 = h2hItems.length > 0
        ? `Head-to-Head (${fsData!.h2hTotals.total} meetings): ${homeTeam} ${fsData!.h2hTotals.homeWins}W, ${fsData!.h2hTotals.draws}D, ${awayTeam} ${fsData!.h2hTotals.awayWins}W (BTTS ${fsData!.h2hTotals.bttsCount}/${fsData!.h2hTotals.total}), including ${h2hItems.slice(0, 3).map((h) => `${h.shortDate || h.date} ${h.homeTeam} ${h.score} ${h.awayTeam}`).join(', ')}.`
        : `Head-to-Head history between ${homeTeam} and ${awayTeam} is unavailable in the real-time feed.`;

      const p5 = `Sporting picks (no 1xBet team odds used): ${oneXTwoPick}, ${doubleChancePick}, ${totalGoalsPick} (Over 2.5 at ${over25}%), and ${bttsPick} (${bttsYes}%). ${cc ? `Discipline averages sit at ${cc.homeAvg.avgTotalCorners}/${cc.awayAvg.avgTotalCorners} corners and ${cc.homeAvg.avgTotalYellowCards}/${cc.awayAvg.avgTotalYellowCards} yellow cards.` : 'Card and corner projections remain indicative because historical card averages are unavailable.'}`;

      const p6 = mode === 'live'
        ? `Live status (${currentMinute}', score ${currentHomeScore}-${currentAwayScore}): momentum leans toward ${momentumLeader}${liveStats.count > 0 ? ` with ${[
            liveStats.possession ? `possession ${liveStats.possession[0]}%-${liveStats.possession[1]}%` : '',
            liveStats.shotsOnTarget ? `shots on target ${liveStats.shotsOnTarget[0]}-${liveStats.shotsOnTarget[1]}` : '',
            liveStats.dangerousAttacks ? `dangerous attacks ${liveStats.dangerousAttacks[0]}-${liveStats.dangerousAttacks[1]}` : '',
          ].filter(Boolean).join(', ')}` : ''}.`
        : `Real-time match status: Unavailable (pre-match). ${liveBundle?.homeTeamContext?.isOfficialLineup ? 'Confirmed lineups loaded in telemetry.' : 'Official starting XI not yet released before kickoff.'}`;

      const p7 = `Model confidence is ${overallConfidence}% (${confidenceTier}; sporting index built from H2H, standings, points/goals and recent form), with alternative score ${possibleScoresList[0]?.score || finalExactScore}. Final predicted exact score: ${finalExactScore}.`;

      return [p1, p2, p3, p4, p5, p6, p7].join('\n\n');
    }

    // French comprehensive dossier matching Previscore real-time structure
    const homeSplitFor = homeAtHome ? formatRate(homeAtHome.goalsFor, homeAtHome.mj) : null;
    const homeSplitAg = homeAtHome ? formatRate(homeAtHome.goalsAgainst, homeAtHome.mj) : null;
    const awaySplitFor = awayAtAway ? formatRate(awayAtAway.goalsFor, awayAtAway.mj) : null;
    const awaySplitAg = awayAtAway ? formatRate(awayAtAway.goalsAgainst, awayAtAway.mj) : null;

    const p1 = liveHome || liveAway || homeAtHome || awayAtAway
      ? `Les résultats à domicile de ${homeTeam}${
          homeAtHome && homeAtHome.mj > 0
            ? ` (#${homeAtHome.rank} à la maison, ${homeAtHome.pts} pts en ${homeAtHome.mj} matchs, ${homeSplitFor} ${unitLabel} marqués et ${homeSplitAg} encaissés/match)`
            : liveHome
              ? ` (#${liveHome.rank}, ${liveHome.pts} pts en ${liveHome.mj} matchs, bilan ${liveHome.goalsFor}:${liveHome.goalsAgainst})`
              : ''
        } sont confrontés au rendement à l'extérieur de ${awayTeam}${
          awayAtAway && awayAtAway.mj > 0
            ? ` (#${awayAtAway.rank} en déplacement, ${awayAtAway.pts} pts en ${awayAtAway.mj} matchs, ${awaySplitFor} ${unitLabel} marqués et ${awaySplitAg} encaissés/match)`
            : liveAway
              ? ` (#${liveAway.rank}, ${liveAway.pts} pts en ${liveAway.mj} matchs, bilan ${liveAway.goalsFor}:${liveAway.goalsAgainst})`
              : ''
        } en ${league}. En production attendue, le modèle estime ${homeExpectedGoals} ${unitLabel} pour ${homeTeam} contre ${awayExpectedGoals} pour ${awayTeam} (moyennes saisonnières ${homeSeasonAvgXg} contre ${awaySeasonAvgXg}).`
      : `Dans cette affiche de ${league}, ${homeTeam} reçoit ${awayTeam} avec un différentiel offensif projeté à ${homeExpectedGoals} ${unitLabel} attendus à domicile contre ${awayExpectedGoals} à l'extérieur (référence ${homeSeasonAvgXg} contre ${awaySeasonAvgXg}). Le classement complet n'étant pas remonté par la ligue, la hiérarchie repose sur les statistiques de performance, l'historique H2H et les derniers résultats.`;

    const rankGapNote =
      liveHome && liveAway && liveHome.rank > 0 && liveAway.rank > 0
        ? ` Au classement général, ${liveHome.rank < liveAway.rank ? homeTeam : awayTeam} devance son adversaire (#${liveHome.rank} avec ${liveHome.pts} pts contre #${liveAway.rank} avec ${liveAway.pts} pts).`
        : '';
    const p2 = `${homeTeam} affiche un indice de force IA de ${homeAiRatingVal}/10 contre ${awayAiRatingVal}/10 pour ${awayTeam}, soit une répartition 1X2 de ${homeWinProb}% / ${drawProb}% / ${awayWinProb}%.${rankGapNote} ${
      Math.abs(homeWinProb - awayWinProb) >= 18
        ? `L'écart de potentiel donne un avantage concret à ${homeWinProb > awayWinProb ? homeTeam : awayTeam}, même si l'efficacité dans la surface restera déterminante.`
        : `Cet écart reste modéré et ne suffit pas à écarter un scénario disputé où l'avantage du terrain et la rigueur défensive pèseront lourd.`
    }`;

    const hRec = summarizeRecentList(fsData?.homeRecentMatches ?? [], homeTeam);
    const aRec = summarizeRecentList(fsData?.awayRecentMatches ?? [], awayTeam);
    const streakNote =
      fsData?.activeStreaks && fsData.activeStreaks.length > 0
        ? ` Tendance notable : ${fsData.activeStreaks[0].title}.`
        : '';
    const p3 = hRec || aRec
      ? `Les résultats datés sur les derniers matchs montrent pour ${homeTeam} ${
          hRec
            ? `${hRec.wins} victoire(s), ${hRec.draws} nul(s) et ${hRec.losses} défaite(s) sur ${hRec.count} rencontres (forme ${fsData?.homeForm5 || 'N/A'}, ${fsData?.homeForm10Pts ?? 0} pts sur 10M), dont ${hRec.details}`
            : 'une série récente non détaillée'
        }. De son côté, ${awayTeam} présente ${
          aRec
            ? `${aRec.wins} victoire(s), ${aRec.draws} nul(s) et ${aRec.losses} défaite(s) sur ${aRec.count} matchs (forme ${fsData?.awayForm5 || 'N/A'}, ${fsData?.awayForm10Pts ?? 0} pts sur 10M), notamment ${aRec.details}`
            : 'une série récente non détaillée'
        }.${streakNote}`
      : `Les fiches détaillées match par match des 5 dernières journées ne sont pas remontées pour cette rencontre ; l'évaluation de dynamique s'appuie sur la forme disponible (${fsData?.homeForm5 || liveHome?.form || 'N/A'} vs ${fsData?.awayForm5 || liveAway?.form || 'N/A'}) et les moyennes de buts/points.`;

    const h2hItems = (fsData?.headToHead ?? []).slice(0, 5);
    const p4 = h2hItems.length > 0
      ? `Les ${fsData!.h2hTotals.total} confrontations directes récentes indiquent ${fsData!.h2hTotals.homeWins} victoire(s) pour ${homeTeam}, ${fsData!.h2hTotals.draws} nul(s) et ${fsData!.h2hTotals.awayWins} victoire(s) pour ${awayTeam} (les deux équipes marquent dans ${fsData!.h2hTotals.bttsCount}/${fsData!.h2hTotals.total} duels), avec notamment ${h2hItems
          .slice(0, 3)
          .map((h) => `${h.shortDate || h.date} ${h.homeTeam} ${h.score} ${h.awayTeam}`)
          .join(', ')}. ${
          fsData!.h2hTotals.total <= 2
            ? `Cet échantillon reste limité mais éclaire l'équilibre tactique entre les deux formations.`
            : `Cet historique direct confirme les tendances de rythme et d'efficacité devant le but.`
        }`
      : `Aucun historique récent de confrontations directes (H2H) n'est remonté entre ${homeTeam} et ${awayTeam} dans le flux temps réel, ce qui réduit le poids des duels passés dans l'estimation.`;

    const ccDesc = isHighScoringFifa
      ? [
          resolvedOneXBet.eachTeamGoalsOptions.length > 0
            ? `Options disponibles Temps régl. « Chaque équipe va marquer » : ${resolvedOneXBet.eachTeamGoalsOptions
                .map((o) => `${o.line}+`)
                .join(' · ')}.`
            : '',
          !noFirstHalf && resolvedOneXBet.firstHalfEachTeamGoalsOptions.length > 0
            ? `1ère mi-temps « Chaque équipe va marquer » : ${resolvedOneXBet.firstHalfEachTeamGoalsOptions
                .map((o) => `${o.line}+`)
                .join(' · ')}.`
            : noFirstHalf
              ? `Marché 1ère mi-temps non proposé sur ce format.`
              : '',
          `Marchés Corners, Cartons et Fautes indisponibles et retirés sur ce format.`,
        ]
          .filter(Boolean)
          .join(' ')
      : cc
        ? `Côté discipline et coups de pied arrêtés (Flashscore), les moyennes s'établissent à ${cc.homeAvg.avgTotalCorners} / ${cc.awayAvg.avgTotalCorners} corners et ${cc.homeAvg.avgTotalYellowCards} / ${cc.awayAvg.avgTotalYellowCards} cartons jaunes par match (${cornersPick}, ${yellowCardsPick}).`
        : `Les estimations de cartons (${yellowCardsPick}) et de corners (${cornersPick}) restent indicatives car les moyennes historiques détaillées ne sont pas remontées pour ce match.`;
    const p5 = `Sur la base exclusive des performances sportives (H2H, buts/points, classement et derniers matchs — sans utiliser les cotes bookmaker), le modèle retient ${oneXTwoPick}${doubleChancePick ? ` et ${doubleChancePick} (${dcConf}% de couverture)` : ''}. Pour les ${unitLabel}, ${totalGoalsPick} et ${bttsPick} (${bttsConf}%)${firstHalfBttsPick ? ` · ${firstHalfBttsPick} (${firstHalfBttsConf}%)` : ''}. ${ccDesc}`;

    const liveMetricsParts = [
      liveStats.possession ? `possession ${liveStats.possession[0]}% – ${liveStats.possession[1]}%` : '',
      liveStats.shotsOnTarget ? `tirs cadrés ${liveStats.shotsOnTarget[0]} – ${liveStats.shotsOnTarget[1]}` : '',
      liveStats.dangerousAttacks ? `attaques dangereuses ${liveStats.dangerousAttacks[0]} – ${liveStats.dangerousAttacks[1]}` : '',
      liveStats.corners ? `corners ${liveStats.corners[0]} – ${liveStats.corners[1]}` : '',
      liveStats.yellowCards ? `cartons jaunes ${liveStats.yellowCards[0]} – ${liveStats.yellowCards[1]}` : '',
    ].filter(Boolean);
    const homeInjCount = liveBundle?.homeTeamContext?.injuries?.length ?? fsData?.lineups?.homeAbsents?.length ?? 0;
    const awayInjCount = liveBundle?.awayTeamContext?.injuries?.length ?? fsData?.lineups?.awayAbsents?.length ?? 0;
    const p6 = mode === 'live'
      ? `Situation en direct (${currentMinute}e minute, score actuel ${currentHomeScore} - ${currentAwayScore}) : la dynamique penche vers ${momentumLeader === 'Équilibre' ? 'un match équilibré' : momentumLeader}${
          liveMetricsParts.length > 0 ? ` (${liveMetricsParts.join(', ')})` : ''
        }, avec une projection restante de ${round1(remHomeLambda)} ${unitLabel} pour ${homeTeam} et ${round1(remAwayLambda)} pour ${awayTeam}.`
      : `Situation temps réel : Non disponible (avant-match). ${
          liveBundle?.homeTeamContext?.isOfficialLineup || fsData?.lineups?.homeXI?.length
            ? `Les compositions sont disponibles (${homeTeam} en ${fsData?.lineups?.homeFormation || liveBundle?.homeTeamContext?.officialFormation || 'schéma standard'}, ${homeInjCount} absent(s) domicile / ${awayInjCount} absent(s) extérieur).`
            : `Les compositions officielles et la télémétrie de terrain ne sont pas encore publiées avant le coup d'envoi (${homeInjCount + awayInjCount > 0 ? `${homeInjCount} absence(s) signalée(s) domicile, ${awayInjCount} extérieur` : 'aucune absence majeure remontée'}).`
        }`;

    const p7 = `Niveau de confiance global : ${overallConfidence}% (palier ${confidenceTier}, indice sportif basé sur H2H, classement, points/buts et forme récente). ${
      Math.abs(homeWinProb - awayWinProb) < 14
        ? `Les équipes étant proches en stats et en dynamique récente, un écart d'un but peut décider de l'issue ; le scénario alternatif le plus crédible reste ${possibleScoresList[0]?.score || finalExactScore}.`
        : `Le scénario principal privilégie la supériorité sportive mesurée de ${homeWinProb > awayWinProb ? homeTeam : awayTeam}, avec comme alternative statistique ${possibleScoresList[0]?.score || finalExactScore}.`
    } En synthèse des données sportives disponibles, la lecture la plus cohérente conduit à un ${finalExactScore}. ${mode === 'live' ? `Score final projeté : ${finalExactScore}.` : `Score exact final prédit : ${finalExactScore}.`}`;

    return [p1, p2, p3, p4, p5, p6, p7].join('\n\n');
  };

  const summary = buildComprehensiveSummary();

  return {
    matchFormat,
    availableMarkets: resolvedOneXBet,
    oneXTwoPick,
    doubleChancePick,
    totalGoalsPick,
    bttsPick,
    ...(firstHalfBttsPick ? { firstHalfBttsPick } : {}),
    handicapPick,
    firstHalfTotalGoals: noFirstHalf
      ? ''
      : resolvedOneXBet.firstHalfMainTotal
        ? `Plus de ${resolvedOneXBet.firstHalfMainTotal.line} buts${
            resolvedOneXBet.firstHalfMainTotal.over ? ` @ ${resolvedOneXBet.firstHalfMainTotal.over}` : ''
          }`
        : isBasketball
          ? `Mi-temps : Plus de ${Math.round(baseTotalGoals * 0.45)} pts`
          : isFifaSmallSided
            ? `Plus de ${Math.round(baseTotalGoals * 0.48) - 0.5} buts`
            : htHome + htAway >= 2
              ? 'Plus de 0.5 but'
              : 'Moins de 1.5 buts',
    firstHalfExactScore,
    halfTimeLeader,
    finalExactScore,
    possibleScores: possibleScoresList,
    ...(noFirstHalf
      ? {}
      : {
          mtFinPossible: {
            pick: `${halfTimeLeader === 'Match Nul' ? 'N' : halfTimeLeader === homeTeam ? '1' : '2'}/${bestScoreHome > bestScoreAway ? '1' : bestScoreAway > bestScoreHome ? '2' : 'N'}`,
            scorePair: `${firstHalfExactScore} → ${finalExactScore}`,
            confidence: clamp(Math.round(overallConfidence * 0.65), 32, 72),
          },
        }),
    cornersPick,
    yellowCardsPick,
    foulsPick,
    marketConfidences: {
      oneXTwoConfidence: oneXTwoConf,
      doubleChanceConfidence: dcConf,
      firstHalfConfidence: clamp(Math.round(overallConfidence * 0.85), 48, 88),
      firstHalfBttsConfidence: firstHalfBttsConf,
      totalGoalsConfidence: totalGoalsConf,
      bttsConfidence: bttsConf,
      handicapConfidence: clamp(Math.round(oneXTwoConf * 0.92), 48, 88),
      cornersConfidence: cc?.h2hStreaks[0] ? clamp(Math.round((cc.h2hStreaks[0].hits / Math.max(1, cc.h2hStreaks[0].total)) * 100), 50, 90) : 64,
      yellowCardsConfidence: 62,
      foulsConfidence: 60,
    },
    ...(mode === 'live'
      ? {
          liveAnalysis: {
            matchMinute: `${currentMinute}'`,
            currentScore: `${currentHomeScore} - ${currentAwayScore}`,
            momentumLeader,
            liveVerdict: `À la ${currentMinute}e minute (${currentHomeScore}-${currentAwayScore}), l’avantage statistique penche vers ${momentumLeader === 'Équilibre' ? 'un match équilibré' : momentumLeader}.`,
            nextGoalTiming:
              currentMinute < 70 && remHomeLambda + remAwayLambda >= 0.65
                ? `But probable avant la ${Math.min(90, currentMinute + 20)}e min`
                : 'Fin de match sous contrôle',
            nextGoalConfidence: clamp(Math.round((remHomeLambda + remAwayLambda) * 42), 38, 86),
            liveActionAdvice: `${doubleChancePick} · ${totalGoalsPick}`,
            liveStatsHighlights: [
              ...(liveStats.possession ? [`Possession : ${liveStats.possession[0]}% – ${liveStats.possession[1]}%`] : []),
              ...(liveStats.shotsOnTarget ? [`Tirs cadrés : ${liveStats.shotsOnTarget[0]} – ${liveStats.shotsOnTarget[1]}`] : []),
              ...(liveStats.dangerousAttacks ? [`Attaques dangereuses : ${liveStats.dangerousAttacks[0]} – ${liveStats.dangerousAttacks[1]}`] : []),
              ...(liveStats.corners ? [`Corners : ${liveStats.corners[0]} – ${liveStats.corners[1]}`] : []),
            ],
          },
        }
      : {}),
    confidence: overallConfidence,
    riskLevel: confidenceTier === 'élevé' ? 'Faible' : confidenceTier === 'modéré' ? 'Modéré' : 'Élevé',
    riskAssessment: {
      confidenceTier,
      confidenceJustification: `Calcul sportif basé sur ${
        hasSportingHistory ? 'le H2H, le classement, les points/buts et la forme récente' : 'les données disponibles et la dynamique en cours'
      }${mode === 'live' ? ` (score direct ${currentHomeScore}-${currentAwayScore} à ${currentMinute}')` : ' (avant-match)'}, sans utiliser les cotes d’équipes 1xBet.`,
      numericEstimate: finalExactScore,
      providedData,
      missingDataLimits,
      favorableFactors: [
        `Probabilité dominante : ${oneXTwoPick} (${Math.max(homeWinProb, awayWinProb, drawProb)}%)`,
        `Double chance solide : ${doubleChancePick} (${dcConf}%)`,
      ],
      unfavorableFactors: [
        missingDataLimits[0] || 'Variance sportive inhérente aux rencontres en direct.',
      ],
      plausibleAlternativeScenario: `Score alternatif probable : ${possibleScoresList[0]?.score || finalExactScore}.`,
      sourcesUsed,
      disclaimer:
        lang === 'en'
          ? 'Informational server statistical projection; sports outcomes remain uncertain.'
          : 'Projection statistique du Moteur Serveur à titre informatif ; aucun résultat sportif n’est garanti.',
    },
    summary,
    keyFactors: [
      `Probabilités 1X2 : ${homeTeam} ${homeWinProb}% · Nul ${drawProb}% · ${awayTeam} ${awayWinProb}%`,
      liveHome || liveAway
        ? `Classement : ${homeTeam} ${liveHome ? `#${liveHome.rank} (${liveHome.pts} pts)` : 'N/A'} vs ${awayTeam} ${liveAway ? `#${liveAway.rank} (${liveAway.pts} pts)` : 'N/A'}`
        : `Production attendue : ${homeExpectedGoals} vs ${awayExpectedGoals} ${unitLabel}`,
      fsData
        ? `Forme récente (5M) : ${homeTeam} (${fsData.homeForm5 || 'N/A'}) vs ${awayTeam} (${fsData.awayForm5 || 'N/A'})`
        : `Marché buts : ${totalGoalsPick} (+2,5 à ${over25}% · BTTS ${bttsYes}%)`,
      fsData?.headToHead?.length
        ? `H2H (${fsData.h2hTotals.total}M) : ${homeTeam} ${fsData.h2hTotals.homeWins}V · ${fsData.h2hTotals.draws}N · ${awayTeam} ${fsData.h2hTotals.awayWins}V`
        : `Double chance recommandée : ${doubleChancePick} (${dcConf}%)`,
      `Score exact final prédit : ${finalExactScore} (alternatif ${possibleScoresList[0]?.score || finalExactScore})`,
    ],
    scenarioTitle: homeWinProb >= awayWinProb + 14 ? `Avantage ${homeTeam}` : awayWinProb >= homeWinProb + 14 ? `Avantage ${awayTeam}` : 'Duel serré & tactique',
    homeWinProb,
    drawProb,
    awayWinProb,
    homeExpectedGoals,
    awayExpectedGoals,
    homeSeasonAvgXg,
    awaySeasonAvgXg,
    homeFirstHalfGoalProb: clamp(Math.round(homeWinProb * 0.65), 20, 78),
    awayFirstHalfGoalProb: clamp(Math.round(awayWinProb * 0.65), 18, 75),
    homeSecondHalfGoalProb: clamp(Math.round(homeWinProb * 0.78), 25, 85),
    awaySecondHalfGoalProb: clamp(Math.round(awayWinProb * 0.78), 22, 82),
    homeTerritoryControl: liveStats.possession?.[0] ?? clamp(Math.round(50 + (homeWinProb - awayWinProb) * 0.25), 32, 68),
    homeShotsEst: Math.max(liveStats.shotsOnTarget?.[0] ?? 0, Math.round(5 + homeShare * 10)),
    awayShotsEst: Math.max(liveStats.shotsOnTarget?.[1] ?? 0, Math.round(5 + awayShare * 10)),
    homeShotsOnTargetEst: Math.max(liveStats.shotsOnTarget?.[0] ?? 0, Math.round(2 + homeShare * 5)),
    awayShotsOnTargetEst: Math.max(liveStats.shotsOnTarget?.[1] ?? 0, Math.round(2 + awayShare * 5)),
    homeBigChancesEst: Math.max(1, Math.round(homeShare * 4)),
    awayBigChancesEst: Math.max(1, Math.round(awayShare * 4)),
    headerGoalProb: 22,
    freeKickGoalProb: 14,
    goalProjection: {
      over05,
      over15,
      over25,
      over35,
      bttsYes,
    },
    estimatedScorers,
    estimatedAssisters,
    sigmaRadar: [
      { axis: 'Enjeux', home: liveHome && liveHome.rank > 0 ? clamp(round1(9 - liveHome.rank * 0.25), 5, 9.2) : 7.0, away: liveAway && liveAway.rank > 0 ? clamp(round1(9 - liveAway.rank * 0.25), 5, 9.2) : 6.8 },
      { axis: 'Force', home: round1(clamp(5 + homeWinProb / 20, 4.8, 9.2)), away: round1(clamp(5 + awayWinProb / 20, 4.8, 9.2)) },
      { axis: 'Absences', home: 7.0, away: 7.0 },
      { axis: 'Style', home: round1(clamp(5.5 + homeShare * 4, 5, 9)), away: round1(clamp(5.5 + awayShare * 4, 5, 9)) },
      { axis: 'H2H', home: round1(clamp(5 + h2hEdge * 4, 4.5, 9.4)), away: round1(clamp(5 - h2hEdge * 4, 4.5, 9.4)) },
      { axis: 'Forme', home: round1(clamp(4.5 + homeFormScore * 5, 4.5, 9.4)), away: round1(clamp(4.5 + awayFormScore * 5, 4.5, 9.4)) },
    ],
    homeAiRating: round1(clamp(5.2 + (homeWinProb / 100) * 4, 5.0, 9.2)),
    awayAiRating: round1(clamp(5.2 + (awayWinProb / 100) * 4, 5.0, 9.2)),
    momentumTurningPoint: mode === 'live' ? `Pression autour de la ${Math.min(88, currentMinute + 12)}e min` : 'Dernier quart d’heure décisif (75\'–90\')',
    actionZones: {
      home: { leftWing: 34, center: 36, rightWing: 30 },
      away: { leftWing: 32, center: 35, rightWing: 33 },
    },
    keyDuel: {
      title: `${homeTeam} vs ${awayTeam}`,
      summary: `Bataille statistique entre ${homeTeam} (${homeWinProb}%) et ${awayTeam} (${awayWinProb}%).`,
      xFactors: ['Efficacité dans la surface', 'Transition rapide', 'Coups de pied arrêtés'],
    },
    absencesImpact: {
      homeSummary: liveBundle?.homeTeamContext?.injuries?.length
        ? `${liveBundle.homeTeamContext.injuries.length} absent(s) signalé(s)`
        : 'Aucune absence critique remontée dans le flux',
      awaySummary: liveBundle?.awayTeamContext?.injuries?.length
        ? `${liveBundle.awayTeamContext.injuries.length} absent(s) signalé(s)`
        : 'Aucune absence critique remontée dans le flux',
      impactLevel: 'Modéré',
    },
    styleAndTempo: {
      tempoLabel: over25 >= 58 ? 'Rythme soutenu' : 'Rythme maîtrisé',
      homeStyle: homeWinProb >= 55 ? 'Initiative & pressing haut' : 'Bloc structuré & transitions',
      awayStyle: awayWinProb >= 55 ? 'Initiative & pressing haut' : 'Bloc compact & contre-attaques',
      pressingHome: clamp(Math.round(52 + homeShare * 35), 40, 88),
      pressingAway: clamp(Math.round(52 + awayShare * 35), 40, 88),
      directPlayHome: 58,
      directPlayAway: 56,
    },
    weatherAnalysis: isFifa
      ? {
          condition: 'Arène FIFA Virtuelle',
          temperatureC: 20,
          windKmh: 0,
          pitchImpact: 'Simulation FIFA temps réel sans impact météo',
        }
      : {
          condition: 'Données météo non fournies',
          temperatureC: 18,
          windKmh: 8,
          pitchImpact: 'Conditions standards retenues par le modèle serveur',
        },
    standingsFormAnalysis: {
      leagueName: league,
      home: buildStandingSnapshotOutput(
        homeTeam,
        liveHome,
        fsData?.homeForm5 || '',
        fsData?.homeForm10Pts || 0,
        fsData?.homeForm15Pts || 0,
        true
      ),
      away: buildStandingSnapshotOutput(
        awayTeam,
        liveAway,
        fsData?.awayForm5 || '',
        fsData?.awayForm10Pts || 0,
        fsData?.awayForm15Pts || 0,
        false
      ),
      verdict: `Comparaison serveur : ${oneXTwoPick} · ${doubleChancePick}`,
    },
    strengthComparison: [
      { label: 'Attaque', home: clamp(Math.round(45 + homeShare * 50), 35, 92), away: clamp(Math.round(45 + awayShare * 50), 35, 92) },
      { label: 'Milieu', home: clamp(Math.round(50 + homeShare * 40), 38, 90), away: clamp(Math.round(50 + awayShare * 40), 38, 90) },
      { label: 'Défense', home: clamp(Math.round(50 + (1 - awayShare) * 40), 38, 90), away: clamp(Math.round(50 + (1 - homeShare) * 40), 38, 90) },
      { label: 'Forme', home: Math.round(homeFormScore * 100), away: Math.round(awayFormScore * 100) },
      { label: 'H2H / Duel', home: clamp(Math.round(50 + h2hEdge * 38), 25, 88), away: clamp(Math.round(50 - h2hEdge * 38), 25, 88) },
    ],
    goalTiming: [
      { interval: "0–15'", homeProb: 16, awayProb: 14 },
      { interval: "16–30'", homeProb: 18, awayProb: 16 },
      { interval: "31–45'", homeProb: 22, awayProb: 19 },
      { interval: "46–60'", homeProb: 21, awayProb: 18 },
      { interval: "61–75'", homeProb: 24, awayProb: 21 },
      { interval: "76–90'", homeProb: 28, awayProb: 24 },
    ],
    goalTypes: [
      { label: 'Jeu placé', pct: 62 },
      { label: 'Contre-attaque', pct: 24 },
      { label: 'Coups de pied arrêtés', pct: 14 },
    ],
    h2hSummary: fsData?.h2hTotals.total
      ? `${fsData.h2hTotals.total} H2H récents : ${homeTeam} ${fsData.h2hTotals.homeWins}V, ${fsData.h2hTotals.draws}N, ${awayTeam} ${fsData.h2hTotals.awayWins}V (BTTS ${fsData.h2hTotals.bttsCount}/${fsData.h2hTotals.total}).`
      : `Aucun historique H2H détaillé remonté ; calcul sportif basé sur les performances, points et buts/points de chaque équipe.`,
    headToHeadLast5: h2hLast5,
    aiValueAnalysis: {
      valueRating: confidenceTier === 'élevé' ? 'Avantage statistique net' : confidenceTier === 'modéré' ? 'Écart modéré' : 'Match ouvert',
      impliedProbability: impliedBest,
      bookmakerProbability: 50,
      edgePercentage: Math.round(impliedBest - 50),
      recommendedStake: confidenceTier === 'élevé' ? 'Indice élevé (H2H + Forme + Classement)' : 'Indice prudent (données partielles)',
      valueComment: `Analyse 100% sportive (H2H, classement, points/buts et derniers matchs) : probabilité dominante ${impliedBest}% sans influence des cotes d’équipes 1xBet.`,
    },
    ...(fsData ? { flashscore: fsData } : {}),
    aiEngineUsed: 'server',
    aiEngineLabel: 'Moteur Serveur (H2H, Stats & Classement)',
    aiLatencyMs: Math.max(12, Date.now() - startedAt),
  };
}
