import { GoogleGenAI } from '@google/genai';
import { getGeminiApiKey } from './aiProviders.ts';
import { fetchOneXBetAvailableMarkets, type OneXBetAvailableMarkets } from './oneXBetMarketsService.ts';
import type { RawSportFixture } from './freeDailyPicksService.ts';
import { fetchFlashscoreMatchData } from './flashscoreService.ts';
import type {
  VipEliteDailyPackRecord,
  VipEliteFirstHalfZeroPick,
  VipEliteFlashscoreSummary,
  VipEliteHighExactScoreOption,
  VipEliteHighExactScorePick,
  VipEliteMultiSportPick,
  VipElitePickRecord,
  VipEliteSafePick,
  VipEliteSpecialStatPick,
  VipEliteSportId,
  VipEliteSportLabel,
  VipEliteStatPick,
} from './radarStore.ts';

export const VIP_ELITE_PACK_VERSION = 4;
export const VIP_ELITE_MAX_PICKS = 15;

export interface VerifiedOneXBetOption {
  optionKey: string;
  marketCategory: string;
  selection: string;
  odds: number;
  impliedProbPct: number;
}

interface PriorityCountryRule {
  country: string;
  countryCode: string;
  countryMatch: RegExp;
  div1Match: RegExp;
  div2Match: RegExp;
  excludeMatch?: RegExp;
}

const PRIORITY_COUNTRIES: PriorityCountryRule[] = [
  {
    country: 'Espagne',
    countryCode: 'ES',
    countryMatch: /\b(espagne|spain)\b/i,
    div1Match: /la\s*liga(?!\s*2)|\bprimera\s*divisi[oó]n\b/i,
    div2Match: /la\s*liga\s*2|\bsegunda\s*divisi[oó]n\b|hypermotion/i,
    excludeMatch: /rfef|tercera|juvenil|f[eé]m|women|reserve|u\d{2}|coupe|copa|super\s*coupe/i,
  },
  {
    country: 'Allemagne',
    countryCode: 'DE',
    countryMatch: /\b(allemagne|germany)\b/i,
    div1Match: /(?<!2\.\s*)(?<!2\s)\bbundesliga\b/i,
    div2Match: /\b2\.\s*bundesliga\b|\b2\s+bundesliga\b/i,
    excludeMatch: /3\.\s*liga|regionalliga|oberliga|frauen|women|f[eé]m|u\d{2}|coupe|cup|super\s*coupe/i,
  },
  {
    country: 'Portugal',
    countryCode: 'PT',
    countryMatch: /\bportugal\b/i,
    div1Match: /primeira\s*liga|liga\s*portugal(?!\s*2)/i,
    div2Match: /liga\s*portugal\s*2|segunda\s*liga|liga\s*pro\b/i,
    excludeMatch: /liga\s*3|campeonato\s*de\s*portugal|revelacao|u\d{2}|women|f[eé]m|futsal|coupe|cup/i,
  },
  {
    country: 'Pays-Bas',
    countryCode: 'NL',
    countryMatch: /\b(pays[- ]?bas|netherlands|holland)\b/i,
    div1Match: /\beredivisie\b/i,
    div2Match: /\beerste\s*divisie\b/i,
    excludeMatch: /vrouwen|women|f[eé]m|u\d{2}|tweede|derde|amateur|coupe|cup/i,
  },
  {
    country: 'Argentine',
    countryCode: 'AR',
    countryMatch: /\bargentin[ea]?\b/i,
    div1Match: /liga\s*profesional|primera\s*divisi[oó]n|copa\s*de\s*la\s*liga|torneo\s*betano/i,
    div2Match: /primera\s*nacional|primera\s*b\s*nacional/i,
    excludeMatch: /reserve|reserva|u\d{2}|f[eé]m|women|primera\s*c|primera\s*d|metropolitana/i,
  },
  {
    country: 'Angleterre',
    countryCode: 'EN',
    countryMatch: /\b(angleterre|england)\b/i,
    div1Match: /(?<!southern\s)(?<!northern\s)(?<!isthmian\s)\bpremier\s*league\b/i,
    div2Match: /\bchampionship\b/i,
    excludeMatch: /league\s*one|league\s*two|ligue\s*1|ligue\s*2|national\s*league|southern|northern|isthmian|trophy|fa\s*cup|efl\s*cup|carabao|u\d{2}|women|wsl|pl2|reserve|f[eé]m/i,
  },
  {
    country: 'États-Unis',
    countryCode: 'US',
    countryMatch: /[eé]tats[- ]?unis|\busa\b|united\s*states|\bmls\b/i,
    div1Match: /\bmls\b|major\s*league\s*soccer/i,
    div2Match: /\busl\s*championship\b/i,
    excludeMatch: /next\s*pro|nwsl|women|f[eé]m|u\d{2}|college|ncaa|league\s*one|league\s*two/i,
  },
  {
    country: 'Mali',
    countryCode: 'ML',
    countryMatch: /\bmali\b/i,
    div1Match: /premi[eè]re\s*division|ligue\s*1|championnat|mali/i,
    div2Match: /deuxi[eè]me\s*division|ligue\s*2/i,
    excludeMatch: /f[eé]m|women|u\d{2}/i,
  },
  {
    country: 'France',
    countryCode: 'FR',
    countryMatch: /\bfrance\b/i,
    div1Match: /\bligue\s*1\b/i,
    div2Match: /\bligue\s*2\b/i,
    excludeMatch: /national|f[eé]min|women|arkema|u\d{2}|r[eé]serve|gambardella|coupe/i,
  },
  {
    country: 'Danemark',
    countryCode: 'DK',
    countryMatch: /\b(danemark|denmark)\b/i,
    div1Match: /\bsuperliga\b/i,
    div2Match: /\b1\.?\s*division\b|\b1st\s*division\b/i,
    excludeMatch: /2\.\s*division|3\.\s*division|women|kvinder|f[eé]m|u\d{2}|reserve|coupe|cup/i,
  },
  {
    country: 'Norvège',
    countryCode: 'NO',
    countryMatch: /\b(norv[eè]ge|norway)\b/i,
    div1Match: /\beliteserien\b/i,
    div2Match: /obos[- ]?ligaen|\b1\.?\s*division\b|\b1st\s*division\b/i,
    excludeMatch: /2\.\s*division|3\.\s*division|toppserien|women|kvinner|f[eé]m|u\d{2}|coupe|cup/i,
  },
  {
    country: 'Autriche',
    countryCode: 'AT',
    countryMatch: /\b(autriche|austria)\b/i,
    div1Match: /\bbundesliga\b/i,
    div2Match: /\b2\.\s*liga\b|\b2\s+liga\b/i,
    excludeMatch: /regionalliga|frauen|women|f[eé]m|u\d{2}|amateur|coupe|cup/i,
  },
  {
    country: 'Italie',
    countryCode: 'IT',
    countryMatch: /\b(italie|italy)\b/i,
    div1Match: /\bserie\s*a\b/i,
    div2Match: /\bserie\s*b\b/i,
    excludeMatch: /serie\s*c|serie\s*d|primavera|femminile|women|f[eé]m|u\d{2}|coupe|coppa|super\s*coupe/i,
  },
  {
    country: 'Turquie',
    countryCode: 'TR',
    countryMatch: /\b(turquie|turkey|t[uü]rkiye)\b/i,
    div1Match: /s[uü]per\s*lig|super\s*lig|turquie|turkey/i,
    div2Match: /\b1\.\s*lig\b|\b1st\s*lig\b/i,
    excludeMatch: /2\.\s*lig|3\.\s*lig|women|f[eé]m|u\d{2}|u19|reserve/i,
  },
];

const EXACT_SCORE_HOSTS = [
  'https://1xbit.com',
  'https://melbet.org',
  'https://1xbet.ci',
] as const;

const EXACT_SCORE_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';

function isTurkeyLeague(league: string): boolean {
  return /\b(turquie|turkey|t[uü]rkiye|s[uü]per\s*lig)\b/i.test(league || '');
}

interface RawZipEvent {
  T?: number;
  P?: number;
  C?: number;
  G?: number;
}

interface RawZipGroup {
  G?: number;
  E?: RawZipEvent[][];
}

interface RawZipSubGame {
  I?: number;
  PN?: string;
  TG?: string;
  P?: number;
}

interface RealExactScoreMarketData {
  firstHalfZeroZeroOdd: number | null;
  highExactScores: Array<{ score: string; totalGoals: number; odds: number; impliedProb: number }>;
}

async function fetchGameZipRaw(id: number, isSubGames: boolean): Promise<{ GE?: RawZipGroup[]; SG?: RawZipSubGame[] } | null> {
  const path = `/service-api/LineFeed/GetGameZip?id=${encodeURIComponent(
    String(id)
  )}&lng=fr&isSubGames=${isSubGames ? 'true' : 'false'}&GroupEvents=true&countevents=300&grMode=4&marketType=1`;
  for (const host of EXACT_SCORE_HOSTS) {
    try {
      const res = await fetch(`${host}${path}`, {
        headers: { 'User-Agent': EXACT_SCORE_UA, Accept: 'application/json' },
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as { Value?: { GE?: RawZipGroup[]; SG?: RawZipSubGame[] } };
      if (json?.Value && Array.isArray(json.Value.GE) && json.Value.GE.length > 0) {
        return json.Value;
      }
    } catch {
      // Try next mirror
    }
  }
  return null;
}

function decodeExactScoreP(rawP: number | undefined): { home: number; away: number; label: string } | null {
  const p = typeof rawP === 'number' && Number.isFinite(rawP) ? rawP : 0;
  if (p < 0 || p > 12) return null;
  const home = Math.floor(p + 1e-6);
  const away = Math.round((p - home) * 1000);
  if (home < 0 || away < 0 || home > 9 || away > 9) return null;
  return { home, away, label: `${home} - ${away}` };
}

async function fetchRealExactScoresFrom1xBet(matchId: number): Promise<RealExactScoreMarketData> {
  const out: RealExactScoreMarketData = { firstHalfZeroZeroOdd: null, highExactScores: [] };
  const val = await fetchGameZipRaw(matchId, true);
  if (!val) return out;

  // 1) Full-time high exact scores from G=136, T=731 (P = home + away / 1000)
  const ft136 = (val.GE ?? []).find((g) => g.G === 136);
  if (ft136 && Array.isArray(ft136.E)) {
    const seen = new Set<string>();
    for (const col of ft136.E) {
      if (!Array.isArray(col)) continue;
      for (const ev of col) {
        if (ev?.T !== 731 || typeof ev.C !== 'number' || ev.C < 4.5 || ev.C > 35) continue;
        const decoded = decodeExactScoreP(ev.P);
        if (!decoded) continue;
        const totalGoals = decoded.home + decoded.away;
        // Strictly "Score Élevé": >= 3 total goals (e.g., 2-1, 3-0, 3-1, 2-2, 3-2, 1-2, 1-3, 4-1...)
        if (totalGoals < 3 || totalGoals > 6) continue;
        if (seen.has(decoded.label)) continue;
        seen.add(decoded.label);
        out.highExactScores.push({
          score: decoded.label,
          totalGoals,
          odds: roundOdd(ev.C),
          impliedProb: Math.max(4, Math.min(28, Math.round((1 / ev.C) * 90))),
        });
      }
    }
    out.highExactScores.sort((a, b) => a.odds - b.odds);
  }

  // 2) First-half 0-0 exact score odd from 1ère mi-temps subgame
  const sg = Array.isArray(val.SG) ? val.SG : [];
  const htSub = sg.find((s) => {
    const txt = `${s?.PN || ''} ${s?.TG || ''}`;
    if (/corner|carton|yellow|faute|foul|touche|hors[- ]?jeu/i.test(txt)) return false;
    return /1[èe]re\s*mi[- ]?temps|1st\s*half|1re\s*mi[- ]?temps|1re\s*mt/i.test(txt);
  });
  if (htSub?.I) {
    const htVal = await fetchGameZipRaw(htSub.I, false);
    if (htVal?.GE) {
      const ht136 = htVal.GE.find((g) => g.G === 136);
      if (ht136 && Array.isArray(ht136.E)) {
        for (const col of ht136.E) {
          if (!Array.isArray(col)) continue;
          for (const ev of col) {
            if (ev?.T !== 731 || typeof ev.C !== 'number' || ev.C <= 1.2) continue;
            const p = typeof ev.P === 'number' && Number.isFinite(ev.P) ? ev.P : 0;
            if (Math.abs(p) < 0.0001) {
              out.firstHalfZeroZeroOdd = roundOdd(ev.C);
              break;
            }
          }
          if (out.firstHalfZeroZeroOdd) break;
        }
      }
      // Fallback exact equivalent: 1ère MT Moins de 0.5 buts (G=17, T=10, P=0.5)
      if (!out.firstHalfZeroZeroOdd) {
        const ht17 = htVal.GE.find((g) => g.G === 17);
        if (ht17 && Array.isArray(ht17.E)) {
          for (const col of ht17.E) {
            if (!Array.isArray(col)) continue;
            const under05 = col.find((ev) => ev?.T === 10 && Math.abs((ev.P ?? -1) - 0.5) < 0.01 && typeof ev.C === 'number' && ev.C > 1.2);
            if (under05?.C) {
              out.firstHalfZeroZeroOdd = roundOdd(under05.C);
              break;
            }
          }
        }
      }
    }
  }

  return out;
}

interface StatLineCandidate {
  line: number;
  overOdd: number;
  underOdd: number;
}

function extractBalancedStatLines(ge: RawZipGroup[] | undefined): StatLineCandidate[] {
  const g17 = (ge ?? []).find((g) => g.G === 17);
  if (!g17 || !Array.isArray(g17.E)) return [];
  const map = new Map<number, { over?: number; under?: number }>();
  for (const col of g17.E) {
    if (!Array.isArray(col)) continue;
    for (const ev of col) {
      if (typeof ev?.P !== 'number' || typeof ev?.C !== 'number' || ev.C <= 1.05) continue;
      if (ev.T !== 9 && ev.T !== 10) continue;
      const entry = map.get(ev.P) ?? {};
      if (ev.T === 9) entry.over = ev.C;
      if (ev.T === 10) entry.under = ev.C;
      map.set(ev.P, entry);
    }
  }
  const list: StatLineCandidate[] = [];
  for (const [line, pair] of map.entries()) {
    if (pair.over && pair.under) {
      list.push({ line, overOdd: pair.over, underOdd: pair.under });
    }
  }
  return list.sort((a, b) => Math.abs(a.overOdd - a.underOdd) - Math.abs(b.overOdd - b.underOdd));
}

function pickStatMarket(
  candidates: StatLineCandidate[],
  avgExpected: number | null | undefined
): VipEliteStatPick | undefined {
  if (candidates.length === 0) return undefined;
  const best = candidates[0];
  let direction: 'over' | 'under';
  let odds: number;
  let probPct: number;

  if (typeof avgExpected === 'number' && Number.isFinite(avgExpected) && avgExpected > 0) {
    // Compare real Flashscore average vs real 1xBet line
    if (avgExpected >= best.line) {
      direction = 'over';
      odds = best.overOdd;
      const edge = Math.min(18, Math.max(2, Math.round((avgExpected - best.line) * 4)));
      const invO = 1 / best.overOdd;
      const invU = 1 / best.underOdd;
      probPct = Math.round((invO / (invO + invU)) * 100) + edge;
    } else {
      direction = 'under';
      odds = best.underOdd;
      const edge = Math.min(18, Math.max(2, Math.round((best.line - avgExpected) * 4)));
      const invO = 1 / best.overOdd;
      const invU = 1 / best.underOdd;
      probPct = Math.round((invU / (invO + invU)) * 100) + edge;
    }
  } else {
    // Pick the higher-probability side directly from real 1xBet odds
    if (best.overOdd <= best.underOdd) {
      direction = 'over';
      odds = best.overOdd;
    } else {
      direction = 'under';
      odds = best.underOdd;
    }
    const invO = 1 / best.overOdd;
    const invU = 1 / best.underOdd;
    const chosenInv = direction === 'over' ? invO : invU;
    probPct = Math.round((chosenInv / (invO + invU)) * 100);
  }

  return {
    direction,
    line: best.line,
    odds: roundOdd(odds),
    probability: Math.max(40, Math.min(82, probPct)),
    avgExpected:
      typeof avgExpected === 'number' && Number.isFinite(avgExpected) && avgExpected > 0
        ? Number(avgExpected.toFixed(1))
        : null,
  };
}

async function fetchStatsMarketsAndFlashscore(params: {
  matchId: number;
  homeTeam: string;
  awayTeam: string;
  league: string;
  kickoffUnix: number;
}): Promise<{
  statsMarkets?: VipElitePickRecord['statsMarkets'];
  flashscore?: VipEliteFlashscoreSummary;
}> {
  const [zipVal, fsData] = await Promise.all([
    fetchGameZipRaw(params.matchId, true).catch(() => null),
    fetchFlashscoreMatchData({
      homeTeam: params.homeTeam,
      awayTeam: params.awayTeam,
      league: params.league,
      sportId: 1,
      kickoffUnix: params.kickoffUnix,
    }).catch(() => null),
  ]);

  let flashscore: VipEliteFlashscoreSummary | undefined;
  let avgCorners: number | null = null;
  let avgFouls: number | null = null;
  let avgYellowCards: number | null = null;

  if (fsData) {
    const cca = fsData.cornersCardsAnalysis;
    if (cca) {
      const hC = cca.homeAvg?.avgTotalCorners ?? 0;
      const aC = cca.awayAvg?.avgTotalCorners ?? 0;
      const h2hC = cca.h2hAvg?.avgTotalCorners ?? 0;
      if (h2hC > 0) avgCorners = h2hC;
      else if (hC > 0 && aC > 0) avgCorners = (hC + aC) / 2;
      else if (hC > 0 || aC > 0) avgCorners = Math.max(hC, aC);

      const hF = cca.homeAvg?.avgTotalFouls ?? 0;
      const aF = cca.awayAvg?.avgTotalFouls ?? 0;
      const h2hF = cca.h2hAvg?.avgTotalFouls ?? 0;
      if (h2hF > 0) avgFouls = h2hF;
      else if (hF > 0 && aF > 0) avgFouls = (hF + aF) / 2;
      else if (hF > 0 || aF > 0) avgFouls = Math.max(hF, aF);

      const hY = cca.homeAvg?.avgTotalYellowCards ?? 0;
      const aY = cca.awayAvg?.avgTotalYellowCards ?? 0;
      const h2hY = cca.h2hAvg?.avgTotalYellowCards ?? 0;
      if (h2hY > 0) avgYellowCards = h2hY;
      else if (hY > 0 && aY > 0) avgYellowCards = (hY + aY) / 2;
      else if (hY > 0 || aY > 0) avgYellowCards = Math.max(hY, aY);
    }

    const hasUsefulFs =
      Boolean(fsData.homeForm5) ||
      Boolean(fsData.awayForm5) ||
      (fsData.h2hTotals?.total ?? 0) > 0 ||
      Boolean(fsData.homeSnapshot) ||
      Boolean(fsData.awaySnapshot);

    if (hasUsefulFs) {
      const cleanForm = (raw: string | undefined) =>
        (raw || '').toUpperCase().replace(/[^VNDWL]/g, '').slice(0, 5);
      flashscore = {
        homeForm5: cleanForm(fsData.homeForm5),
        awayForm5: cleanForm(fsData.awayForm5),
        homeRank:
          fsData.homeSnapshot && fsData.homeSnapshot.rank > 0 ? fsData.homeSnapshot.rank : null,
        homePts:
          fsData.homeSnapshot && fsData.homeSnapshot.rank > 0
            ? fsData.homeSnapshot.pts ?? null
            : null,
        awayRank:
          fsData.awaySnapshot && fsData.awaySnapshot.rank > 0 ? fsData.awaySnapshot.rank : null,
        awayPts:
          fsData.awaySnapshot && fsData.awaySnapshot.rank > 0
            ? fsData.awaySnapshot.pts ?? null
            : null,
        h2hTotal: fsData.h2hTotals?.total ?? 0,
        h2hHomeWins: fsData.h2hTotals?.homeWins ?? 0,
        h2hDraws: fsData.h2hTotals?.draws ?? 0,
        h2hAwayWins: fsData.h2hTotals?.awayWins ?? 0,
        h2hOver25: fsData.h2hTotals?.over25Count ?? 0,
        h2hBtts: fsData.h2hTotals?.bttsCount ?? 0,
        avgCorners: avgCorners && avgCorners > 0 ? Number(avgCorners.toFixed(1)) : null,
        avgFouls: avgFouls && avgFouls > 0 ? Number(avgFouls.toFixed(1)) : null,
        avgYellowCards: avgYellowCards && avgYellowCards > 0 ? Number(avgYellowCards.toFixed(1)) : null,
      };
    }
  }

  let statsMarkets: VipElitePickRecord['statsMarkets'];
  if (zipVal?.SG && Array.isArray(zipVal.SG)) {
    const findFullSub = (rx: RegExp) =>
      zipVal.SG!.find((s) => {
        const pn = (s?.PN || '').trim();
        const tg = (s?.TG || '').trim();
        if (pn && /mi[- ]?temps|half|period/i.test(pn)) return false;
        if (s?.P === 1 || s?.P === 2) return false;
        return rx.test(tg);
      });

    const cornersSub = findFullSub(/^corners?$/i);
    const foulsSub = findFullSub(/^fautes?$|^fouls?$/i);
    const cardsSub = findFullSub(/cartons?\s*jaunes?|yellow\s*cards?/i);

    const [cZip, fZip, yZip] = await Promise.all([
      cornersSub?.I ? fetchGameZipRaw(cornersSub.I, false).catch(() => null) : Promise.resolve(null),
      foulsSub?.I ? fetchGameZipRaw(foulsSub.I, false).catch(() => null) : Promise.resolve(null),
      cardsSub?.I ? fetchGameZipRaw(cardsSub.I, false).catch(() => null) : Promise.resolve(null),
    ]);

    const corners = cZip ? pickStatMarket(extractBalancedStatLines(cZip.GE), avgCorners) : undefined;
    const fouls = fZip ? pickStatMarket(extractBalancedStatLines(fZip.GE), avgFouls) : undefined;
    const yellowCards = yZip ? pickStatMarket(extractBalancedStatLines(yZip.GE), avgYellowCards) : undefined;

    if (corners || fouls || yellowCards) {
      statsMarkets = { corners, fouls, yellowCards };
    }
  }

  return { statsMarkets, flashscore };
}

const EXCLUDED_SPECIAL_RE =
  /statistiques|special|cartons|corners|tirs|fautes|hors[- ]jeu|équipe\s*vs|équipes\s*vs|team\s*vs|teams\s*vs|vs\s*joueur|joueur\s*vs|alternatif|duels?\s*de\s*joueurs|futsal|beach\s*soccer|handicap\s*spécial|buts\s*de\s*la\s*journée/i;

const EXCLUDED_VIRTUAL_RE =
  /esports?\s*battle|esoccer|virtual\s*ecomp|\bfifa\s*\d+|\bfc\s*2[4-9]\b|volta\s*daily|amateur\s*daily|cyber|\bvirtual\b|\bsrl\b|simulated|short\s*football/i;

const EXCLUDED_NOISE_RE =
  /\bu1[6-9]\b|\bu2[0-3]\b|women|f[eé]minin|fem\.?\b|vrouwen|frauen|kvinder|kvinner|femminile|juvenil|reserve|reserva|\bii\b/i;

function toLogoUrl(images?: string[]): string | null {
  if (!Array.isArray(images) || images.length === 0) return null;
  const first = images[0];
  if (typeof first !== 'string' || !first.trim()) return null;
  const normalized = first.trim().replace(/^playerlogo\//i, '');
  return `https://v3.traincdn.com/sfiles/logo_teams/${encodeURIComponent(normalized)}`;
}

export function normalizeVipEliteFixtureKey(home: string, away: string): string {
  const clean = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\b(fc|cf|sc|ac|as|us|cd|ud|sd|rc|ca|bk|fk|sk|if|sv|vfb|vfl|tsg|rb|ssc|afc)\b/g, '')
      .replace(/[^a-z0-9]/g, '');
  const a = clean(home);
  const b = clean(away);
  return a <= b ? `${a}::${b}` : `${b}::${a}`;
}

function getDateKeyFromUnix(unix?: number | null): string {
  if (!unix || !Number.isFinite(unix)) return '';
  return new Date(unix * 1000).toISOString().slice(0, 10);
}

interface LeagueClassification {
  isPriority: boolean;
  countryLabel: string;
  countryCode: string;
  divisionLabel: string;
  priorityScore: number;
}

function classifyLeague(leagueName: string): LeagueClassification {
  const clean = leagueName.trim();
  for (let i = 0; i < PRIORITY_COUNTRIES.length; i++) {
    const rule = PRIORITY_COUNTRIES[i];
    if (!rule.countryMatch.test(clean)) continue;
    // Prevent France from matching Mali Ligue 1 and vice-versa
    if (rule.country === 'France' && /\bmali\b/i.test(clean)) continue;
    if (rule.country === 'Allemagne' && /autriche|austria/i.test(clean)) continue;
    if (rule.country === 'Autriche' && /allemagne|germany/i.test(clean)) continue;
    if (rule.country === 'Angleterre' && /ecosse|scotland|irlande|ireland|russie|russia|ukraine|egypte|egypt|maroc|morocco|ghana|nigeria|afrique|africa/i.test(clean)) {
      continue;
    }
    if (rule.excludeMatch && rule.excludeMatch.test(clean)) continue;

    if (rule.div1Match.test(clean)) {
      return {
        isPriority: true,
        countryLabel: rule.country,
        countryCode: rule.countryCode,
        divisionLabel: 'Ligue 1',
        priorityScore: 1000 - i,
      };
    }
    if (rule.div2Match.test(clean)) {
      return {
        isPriority: true,
        countryLabel: rule.country,
        countryCode: rule.countryCode,
        divisionLabel: 'Ligue 2',
        priorityScore: 900 - i,
      };
    }
  }

  // Extract a readable country prefix if formatted as "Pays. Compétition"
  const dotIdx = clean.indexOf('.');
  const countryGuess = dotIdx > 1 && dotIdx < 28 ? clean.slice(0, dotIdx).trim() : 'Football';
  const isYouthOrWomen = EXCLUDED_NOISE_RE.test(clean);
  return {
    isPriority: false,
    countryLabel: countryGuess,
    countryCode: 'INT',
    divisionLabel: 'Autre championnat',
    priorityScore: isYouthOrWomen ? 10 : 200,
  };
}

function isValidRealFootballFixture(m: RawSportFixture, nowSec: number, targetDateKey: string): boolean {
  if (!m?.I || !m.O1 || !m.O2) return false;
  if (typeof m.S !== 'number' || !Number.isFinite(m.S)) return false;
  // Must not have already kicked off
  if (m.S <= nowSec + 5 * 60) return false;
  // Must belong to today's UTC calendar date
  if (getDateKeyFromUnix(m.S) !== targetDateKey) return false;
  const league = m.L || '';
  const teams = `${m.O1} ${m.O2}`;
  if (EXCLUDED_SPECIAL_RE.test(league)) return false;
  if (EXCLUDED_VIRTUAL_RE.test(league) || EXCLUDED_VIRTUAL_RE.test(teams)) return false;
  if (!Array.isArray(m.E) || m.E.length === 0) return false;
  return true;
}

function roundOdd(val: number): number {
  return Number(val.toFixed(2));
}

function normalizePairProb(oddA: number | null, oddB: number | null, target: 'a' | 'b'): number {
  if (oddA && oddA > 1 && oddB && oddB > 1) {
    const invA = 1 / oddA;
    const invB = 1 / oddB;
    const pctA = Math.round((invA / (invA + invB)) * 100);
    return target === 'a' ? Math.max(5, Math.min(95, pctA)) : Math.max(5, Math.min(95, 100 - pctA));
  }
  const odd = target === 'a' ? oddA : oddB;
  if (odd && odd > 1) {
    return Math.max(5, Math.min(92, Math.round((1 / odd) * 94)));
  }
  return 50;
}

function extractVerifiedOptionsFromRaw(fixture: RawSportFixture): VerifiedOneXBetOption[] {
  const events = Array.isArray(fixture.E) ? fixture.E : [];
  const home = fixture.O1 || 'Domicile';
  const away = fixture.O2 || 'Extérieur';
  const options: VerifiedOneXBetOption[] = [];
  const seenKeys = new Set<string>();

  const pushOpt = (opt: VerifiedOneXBetOption) => {
    if (!Number.isFinite(opt.odds) || opt.odds < 1.12 || opt.odds > 25) return;
    if (seenKeys.has(opt.optionKey)) return;
    seenKeys.add(opt.optionKey);
    options.push({
      ...opt,
      odds: roundOdd(opt.odds),
      impliedProbPct: Math.max(5, Math.min(92, Math.round(opt.impliedProbPct))),
    });
  };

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

  // 1X2
  const w1 = findOdd(1, 1);
  const draw = findOdd(1, 2);
  const w2 = findOdd(1, 3);
  const sum1x2 = (w1 ? 1 / w1 : 0) + (draw ? 1 / draw : 0) + (w2 ? 1 / w2 : 0);
  if (w1) {
    pushOpt({
      optionKey: '1X2_1',
      marketCategory: '1X2',
      selection: `Victoire ${home}`,
      odds: w1,
      impliedProbPct: sum1x2 > 0 ? ((1 / w1) / sum1x2) * 100 : (1 / w1) * 94,
    });
  }
  if (draw) {
    pushOpt({
      optionKey: '1X2_X',
      marketCategory: '1X2',
      selection: 'Match nul',
      odds: draw,
      impliedProbPct: sum1x2 > 0 ? ((1 / draw) / sum1x2) * 100 : (1 / draw) * 94,
    });
  }
  if (w2) {
    pushOpt({
      optionKey: '1X2_2',
      marketCategory: '1X2',
      selection: `Victoire ${away}`,
      odds: w2,
      impliedProbPct: sum1x2 > 0 ? ((1 / w2) / sum1x2) * 100 : (1 / w2) * 94,
    });
  }

  // Double chance
  const dc1X = findOdd(8, 4);
  const dc12 = findOdd(8, 5);
  const dc2X = findOdd(8, 6);
  if (dc1X) {
    pushOpt({
      optionKey: 'DC_1X',
      marketCategory: 'Double chance',
      selection: `1X (${home} ou Nul)`,
      odds: dc1X,
      impliedProbPct: (1 / dc1X) * 94,
    });
  }
  if (dc12) {
    pushOpt({
      optionKey: 'DC_12',
      marketCategory: 'Double chance',
      selection: `12 (${home} ou ${away})`,
      odds: dc12,
      impliedProbPct: (1 / dc12) * 94,
    });
  }
  if (dc2X) {
    pushOpt({
      optionKey: 'DC_X2',
      marketCategory: 'Double chance',
      selection: `X2 (Nul ou ${away})`,
      odds: dc2X,
      impliedProbPct: (1 / dc2X) * 94,
    });
  }

  // BTTS
  const bttsYes = findOdd(19, 180);
  const bttsNo = findOdd(19, 181);
  if (bttsYes) {
    pushOpt({
      optionKey: 'BTTS_YES',
      marketCategory: 'Les 2 équipes marquent',
      selection: 'Les 2 équipes marquent : Oui',
      odds: bttsYes,
      impliedProbPct: normalizePairProb(bttsYes, bttsNo, 'a'),
    });
  }
  if (bttsNo) {
    pushOpt({
      optionKey: 'BTTS_NO',
      marketCategory: 'Les 2 équipes marquent',
      selection: 'Les 2 équipes marquent : Non',
      odds: bttsNo,
      impliedProbPct: normalizePairProb(bttsYes, bttsNo, 'b'),
    });
  }

  // Total Goals (keep common clean lines 1.5, 2.5, 3.5 or main line)
  const totalLines = new Set<number>();
  for (const e of events) {
    if (e.G === 17 && (e.T === 9 || e.T === 10) && typeof e.P === 'number') {
      if (e.P >= 1.5 && e.P <= 3.5) {
        totalLines.add(e.P);
      }
    }
  }
  if (totalLines.size === 0) {
    for (const e of events) {
      if (e.G === 17 && (e.T === 9 || e.T === 10) && typeof e.P === 'number' && e.P > 0 && e.P <= 4.5) {
        totalLines.add(e.P);
      }
    }
  }
  for (const line of Array.from(totalLines).sort((a, b) => a - b)) {
    const ov = findOdd(17, 9, line);
    const un = findOdd(17, 10, line);
    if (ov) {
      pushOpt({
        optionKey: `OVER_${line}`,
        marketCategory: 'Total de buts',
        selection: `Plus de ${line} buts`,
        odds: ov,
        impliedProbPct: normalizePairProb(ov, un, 'a'),
      });
    }
    if (un) {
      pushOpt({
        optionKey: `UNDER_${line}`,
        marketCategory: 'Total de buts',
        selection: `Moins de ${line} buts`,
        odds: un,
        impliedProbPct: normalizePairProb(ov, un, 'b'),
      });
    }
  }

  // Handicap (balanced line near 1.60–2.20)
  const hcpEvents = events
    .filter((e) => e.G === 2 && (e.T === 7 || e.T === 8) && typeof e.P === 'number' && typeof e.C === 'number' && e.C >= 1.35 && e.C <= 2.4)
    .sort((a, b) => Math.abs((a.C ?? 2) - 1.85) - Math.abs((b.C ?? 2) - 1.85));
  const bestHcp = hcpEvents[0];
  if (bestHcp && typeof bestHcp.P === 'number' && typeof bestHcp.C === 'number') {
    const team = bestHcp.T === 7 ? home : away;
    const sign = bestHcp.P > 0 ? `+${bestHcp.P}` : `${bestHcp.P}`;
    pushOpt({
      optionKey: `HCP_${bestHcp.T}_${bestHcp.P}`,
      marketCategory: 'Handicap',
      selection: `${team} (${sign})`,
      odds: bestHcp.C,
      impliedProbPct: (1 / bestHcp.C) * 93,
    });
  }

  return options;
}

function mergeGameZipOptions(
  baseOptions: VerifiedOneXBetOption[],
  markets: OneXBetAvailableMarkets | null,
  home: string,
  away: string
): VerifiedOneXBetOption[] {
  if (!markets || markets.sourceFeed === 'fallback') return baseOptions;
  const byKey = new Map<string, VerifiedOneXBetOption>();
  for (const o of baseOptions) {
    byKey.set(o.optionKey, o);
  }
  const upsert = (opt: VerifiedOneXBetOption) => {
    if (!Number.isFinite(opt.odds) || opt.odds < 1.12 || opt.odds > 25) return;
    byKey.set(opt.optionKey, {
      ...opt,
      odds: roundOdd(opt.odds),
      impliedProbPct: Math.max(5, Math.min(92, Math.round(opt.impliedProbPct))),
    });
  };

  if (markets.oneXTwo) {
    const { w1, draw, w2 } = markets.oneXTwo;
    const sum = (w1 ? 1 / w1 : 0) + (draw ? 1 / draw : 0) + (w2 ? 1 / w2 : 0);
    if (w1) upsert({ optionKey: '1X2_1', marketCategory: '1X2', selection: `Victoire ${home}`, odds: w1, impliedProbPct: sum > 0 ? ((1 / w1) / sum) * 100 : (1 / w1) * 94 });
    if (draw) upsert({ optionKey: '1X2_X', marketCategory: '1X2', selection: 'Match nul', odds: draw, impliedProbPct: sum > 0 ? ((1 / draw) / sum) * 100 : (1 / draw) * 94 });
    if (w2) upsert({ optionKey: '1X2_2', marketCategory: '1X2', selection: `Victoire ${away}`, odds: w2, impliedProbPct: sum > 0 ? ((1 / w2) / sum) * 100 : (1 / w2) * 94 });
  }
  if (markets.doubleChance) {
    const { dc1X, dc12, dc2X } = markets.doubleChance;
    if (dc1X) upsert({ optionKey: 'DC_1X', marketCategory: 'Double chance', selection: `1X (${home} ou Nul)`, odds: dc1X, impliedProbPct: (1 / dc1X) * 94 });
    if (dc12) upsert({ optionKey: 'DC_12', marketCategory: 'Double chance', selection: `12 (${home} ou ${away})`, odds: dc12, impliedProbPct: (1 / dc12) * 94 });
    if (dc2X) upsert({ optionKey: 'DC_X2', marketCategory: 'Double chance', selection: `X2 (Nul ou ${away})`, odds: dc2X, impliedProbPct: (1 / dc2X) * 94 });
  }
  if (markets.mainTotal) {
    const { line, over, under } = markets.mainTotal;
    if (over) upsert({ optionKey: `OVER_${line}`, marketCategory: 'Total de buts', selection: `Plus de ${line} buts`, odds: over, impliedProbPct: normalizePairProb(over, under, 'a') });
    if (under) upsert({ optionKey: `UNDER_${line}`, marketCategory: 'Total de buts', selection: `Moins de ${line} buts`, odds: under, impliedProbPct: normalizePairProb(over, under, 'b') });
  }
  if (markets.hasFirstHalf && markets.firstHalfMainTotal) {
    const { line, over, under } = markets.firstHalfMainTotal;
    if (over) upsert({ optionKey: `HT_OVER_${line}`, marketCategory: '1ère mi-temps', selection: `1ère MT : Plus de ${line} buts`, odds: over, impliedProbPct: normalizePairProb(over, under, 'a') });
    if (under) upsert({ optionKey: `HT_UNDER_${line}`, marketCategory: '1ère mi-temps', selection: `1ère MT : Moins de ${line} buts`, odds: under, impliedProbPct: normalizePairProb(over, under, 'b') });
  }
  if (markets.mainHandicap) {
    const { team, line, odd } = markets.mainHandicap;
    const tName = team === 'home' ? home : away;
    const sign = line > 0 ? `+${line}` : `${line}`;
    upsert({
      optionKey: `HCP_${team === 'home' ? 'H' : 'A'}_${line}`,
      marketCategory: 'Handicap',
      selection: `${tName} (${sign})`,
      odds: odd,
      impliedProbPct: (1 / odd) * 93,
    });
  }

  return Array.from(byKey.values());
}

function getAiClient(): GoogleGenAI {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error('Clé GEMINI_API_KEY non configurée sur le serveur.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 45000,
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

function isTransientQuotaOrServerError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /\b429\b|rate.?limit|quota|resource_exhausted|\b500\b|\b503\b|internal\s*server|overloaded|unavailable/i.test(msg);
}

interface CandidateMatch {
  fixture: RawSportFixture;
  matchId: number;
  fixtureKey: string;
  league: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo: string | null;
  awayLogo: string | null;
  kickoffUnix: number;
  classification: LeagueClassification;
  verifiedOptions: VerifiedOneXBetOption[];
  availableMarketCategories: string[];
}

interface GeminiSelectionItem {
  matchId: number;
  optionKey: string;
  probability: number;
  riskLevel: 'faible' | 'modéré' | 'élevé';
  analysis: string;
}

const SELECTION_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    picks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          matchId: { type: 'integer' },
          optionKey: { type: 'string' },
          probability: { type: 'integer' },
          riskLevel: { type: 'string', enum: ['faible', 'modéré', 'élevé'] },
          analysis: { type: 'string' },
        },
        required: ['matchId', 'optionKey', 'probability', 'riskLevel', 'analysis'],
      },
    },
  },
  required: ['picks'],
};

async function runGeminiSelection(
  dateKey: string,
  candidates: CandidateMatch[]
): Promise<{ selections: Map<number, GeminiSelectionItem>; modelUsed: string }> {
  const ai = getAiClient();

  const compactInput = candidates.map((c) => ({
    matchId: c.matchId,
    championnat: `${c.classification.countryLabel} (${c.classification.divisionLabel}) · ${c.league}`,
    prioritaire: c.classification.isPriority,
    match: `${c.homeTeam} vs ${c.awayTeam}`,
    heureUTC: new Date(c.kickoffUnix * 1000).toISOString().slice(11, 16),
    options1xBet: c.verifiedOptions.slice(0, 12).map((o) => ({
      optionKey: o.optionKey,
      marche: o.marketCategory,
      selection: o.selection,
      cote: o.odds,
      probaImplicite: o.impliedProbPct,
    })),
  }));

  const systemInstruction = `Tu es l'analyste sportif senior de VIP Élite.
Ta mission : analyser objectivement chaque match de football du jour (${dateKey}) et choisir **EXACTEMENT 1** option de pari disponible sur 1xBet par match (AUCUN doublon de matchId, AUCUNE double prédiction).
Règles strictes :
- Tu DOIS utiliser exactement un \`optionKey\` présent dans \`options1xBet\` du match correspondant. N'invente jamais de cote ni de marché.
- Privilégie la valeur et la probabilité réaliste (généralement entre 52% et 82%), avec des cotes équilibrées et jouables (évite les cotes ridicules sauf justification solide).
- Varie les marchés intelligemment selon le profil du match (1X2, Double chance, Total de buts, Les 2 équipes marquent, 1ère mi-temps, Handicap).
- \`probability\` : entier entre 40 et 88 reflétant une estimation prudente et cohérente avec la cote 1xBet.
- \`analysis\` : 1 à 2 phrases courtes en français clair, factuelles et orientées probabilités / marché choisi (pas de promesses de gain garanti).`;

  const prompt = `Analyse ces ${candidates.length} matchs uniques du ${dateKey} et retourne exactement 1 pronostic 1xBet par match :\n${JSON.stringify(compactInput)}`;

  const attempts: Array<{ model: string; thinkingLevel: 'low' | 'minimal' }> = [
    { model: 'gemini-helium', thinkingLevel: 'low' },
    { model: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal' },
  ];

  let lastErr: unknown = null;
  for (const attempt of attempts) {
    try {
      const interaction = await ai.interactions.create({
        model: attempt.model,
        input: prompt,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: attempt.thinkingLevel },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: SELECTION_RESPONSE_SCHEMA,
        },
        store: false,
      });
      const text = interaction.output_text?.trim();
      if (!text) {
        throw new Error(`Réponse vide du modèle ${attempt.model}.`);
      }
      const parsed = JSON.parse(text) as { picks?: GeminiSelectionItem[] };
      const rawPicks = Array.isArray(parsed?.picks) ? parsed.picks : [];
      const map = new Map<number, GeminiSelectionItem>();
      for (const item of rawPicks) {
        if (!item || !Number.isFinite(item.matchId) || typeof item.optionKey !== 'string') continue;
        if (!map.has(item.matchId)) {
          map.set(item.matchId, item);
        }
      }
      if (map.size === 0) {
        throw new Error('Aucun pronostic exploitable retourné par Gemini.');
      }
      return { selections: map, modelUsed: attempt.model };
    } catch (err) {
      lastErr = err;
      if (!isTransientQuotaOrServerError(err)) {
        break;
      }
    }
  }

  const msg = lastErr instanceof Error ? lastErr.message : 'Service Gemini indisponible.';
  if (/429|quota|rate.?limit/i.test(msg)) {
    throw new Error('Quota Gemini temporairement atteint. Réessayez dans un instant.');
  }
  throw new Error(`Analyse Gemini indisponible : ${msg}`);
}

export const VIP_ELITE_SAFE_MIN_ODDS = 1.8;

const EXCLUDED_MULTI_NOISE_RE =
  /esports?|esoccer|cyber|\bvirtual\b|virtuel|\bsrl\b|simulated|short\s*football|alt\.\s*matches|special|statistiques|team\s*vs|teams\s*vs|duels?\s*de\s*joueurs|u1[4-9]\b|youth|junior|boys|girls|simulated\s*reality|3x3\s*cyber|e-?basketball|e-?hockey|e-?tennis|table\s*tennis|ip\s*cup/i;

function isValidRealMultiSportFixture(
  m: RawSportFixture,
  nowSec: number,
  targetDateKey: string,
  allowNextDayFallback: boolean
): boolean {
  if (!m?.I || !m.O1 || !m.O2) return false;
  if (typeof m.S !== 'number' || !Number.isFinite(m.S)) return false;
  if (m.S <= nowSec + 5 * 60) return false;
  if (m.S > nowSec + 36 * 3600) return false;
  if (!allowNextDayFallback && getDateKeyFromUnix(m.S) !== targetDateKey) return false;
  const league = m.L || '';
  const teams = `${m.O1} ${m.O2}`;
  if (EXCLUDED_MULTI_NOISE_RE.test(league) || EXCLUDED_MULTI_NOISE_RE.test(teams)) return false;
  if (EXCLUDED_VIRTUAL_RE.test(league) || EXCLUDED_VIRTUAL_RE.test(teams)) return false;
  if (!Array.isArray(m.E) || m.E.length === 0) return false;
  return true;
}

function extractMultiSportOptionsFromRaw(
  fixture: RawSportFixture,
  sportId: VipEliteSportId
): VerifiedOneXBetOption[] {
  if (sportId === 1) return extractVerifiedOptionsFromRaw(fixture);
  const events = Array.isArray(fixture.E) ? fixture.E : [];
  const home = (fixture.O1 || 'Domicile').trim();
  const away = (fixture.O2 || 'Extérieur').trim();
  const options: VerifiedOneXBetOption[] = [];
  const seenKeys = new Set<string>();

  const pushOpt = (opt: VerifiedOneXBetOption) => {
    if (!Number.isFinite(opt.odds) || opt.odds < 1.15 || opt.odds > 12) return;
    if (seenKeys.has(opt.optionKey)) return;
    seenKeys.add(opt.optionKey);
    options.push({
      ...opt,
      odds: roundOdd(opt.odds),
      impliedProbPct: Math.max(8, Math.min(90, Math.round(opt.impliedProbPct))),
    });
  };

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

  const isTwoWay = sportId === 3 || sportId === 4;
  const w1 = findOdd(1, 1);
  const draw = isTwoWay ? null : findOdd(1, 2);
  const w2 = findOdd(1, 3);
  const sumMain = (w1 ? 1 / w1 : 0) + (draw ? 1 / draw : 0) + (w2 ? 1 / w2 : 0);

  if (w1) {
    pushOpt({
      optionKey: '1X2_1',
      marketCategory: isTwoWay ? 'Vainqueur' : '1X2',
      selection: `Victoire ${home}`,
      odds: w1,
      impliedProbPct: sumMain > 0 ? ((1 / w1) / sumMain) * 100 : (1 / w1) * 94,
    });
  }
  if (draw) {
    pushOpt({
      optionKey: '1X2_X',
      marketCategory: '1X2',
      selection: 'Match nul',
      odds: draw,
      impliedProbPct: sumMain > 0 ? ((1 / draw) / sumMain) * 100 : (1 / draw) * 94,
    });
  }
  if (w2) {
    pushOpt({
      optionKey: '1X2_2',
      marketCategory: isTwoWay ? 'Vainqueur' : '1X2',
      selection: `Victoire ${away}`,
      odds: w2,
      impliedProbPct: sumMain > 0 ? ((1 / w2) / sumMain) * 100 : (1 / w2) * 94,
    });
  }

  // Double chance (Hockey / Football)
  if (!isTwoWay) {
    const dc1X = findOdd(8, 4);
    const dc12 = findOdd(8, 5);
    const dc2X = findOdd(8, 6);
    if (dc1X) {
      pushOpt({
        optionKey: 'DC_1X',
        marketCategory: 'Double chance',
        selection: `1X (${home} ou Nul)`,
        odds: dc1X,
        impliedProbPct: (1 / dc1X) * 94,
      });
    }
    if (dc12) {
      pushOpt({
        optionKey: 'DC_12',
        marketCategory: 'Double chance',
        selection: `12 (${home} ou ${away})`,
        odds: dc12,
        impliedProbPct: (1 / dc12) * 94,
      });
    }
    if (dc2X) {
      pushOpt({
        optionKey: 'DC_X2',
        marketCategory: 'Double chance',
        selection: `X2 (Nul ou ${away})`,
        odds: dc2X,
        impliedProbPct: (1 / dc2X) * 94,
      });
    }
  }

  // Total (Points for Basket, Jeux for Tennis, Buts for Hockey)
  const unit = sportId === 3 ? 'points' : sportId === 4 ? 'jeux' : 'buts';
  const minLine = sportId === 3 ? 105 : sportId === 4 ? 14 : 2.5;
  const maxLine = sportId === 3 ? 270 : sportId === 4 ? 52 : 8.5;
  const totalLabel = sportId === 3 ? 'Total points' : sportId === 4 ? 'Total jeux' : 'Total buts';

  const lineScores = new Map<number, number>();
  for (const e of events) {
    if (e.G === 17 && (e.T === 9 || e.T === 10) && typeof e.P === 'number' && typeof e.C === 'number') {
      if (e.P < minLine || e.P > maxLine) continue;
      const dist = Math.abs(e.C - 1.88);
      const prev = lineScores.get(e.P);
      if (prev === undefined || dist < prev) lineScores.set(e.P, dist);
    }
  }
  const bestLines = Array.from(lineScores.entries())
    .sort((a, b) => a[1] - b[1])
    .slice(0, 3)
    .map(([line]) => line);

  for (const line of bestLines) {
    const ov = findOdd(17, 9, line);
    const un = findOdd(17, 10, line);
    if (ov) {
      pushOpt({
        optionKey: `OVER_${line}`,
        marketCategory: totalLabel,
        selection: `Plus de ${line} ${unit}`,
        odds: ov,
        impliedProbPct: normalizePairProb(ov, un, 'a'),
      });
    }
    if (un) {
      pushOpt({
        optionKey: `UNDER_${line}`,
        marketCategory: totalLabel,
        selection: `Moins de ${line} ${unit}`,
        odds: un,
        impliedProbPct: normalizePairProb(ov, un, 'b'),
      });
    }
  }

  // Handicap (balanced line near 1.85)
  const hcpEvents = events
    .filter(
      (e) =>
        e.G === 2 &&
        (e.T === 7 || e.T === 8) &&
        typeof e.P === 'number' &&
        typeof e.C === 'number' &&
        e.C >= 1.35 &&
        e.C <= 2.35
    )
    .sort((a, b) => Math.abs((a.C ?? 2) - 1.88) - Math.abs((b.C ?? 2) - 1.88));
  for (const bestHcp of hcpEvents.slice(0, 2)) {
    if (typeof bestHcp.P !== 'number' || typeof bestHcp.C !== 'number') continue;
    const team = bestHcp.T === 7 ? home : away;
    const sign = bestHcp.P > 0 ? `+${bestHcp.P}` : `${bestHcp.P}`;
    pushOpt({
      optionKey: `HCP_${bestHcp.T}_${bestHcp.P}`,
      marketCategory: 'Handicap',
      selection: `${team} (${sign})`,
      odds: bestHcp.C,
      impliedProbPct: (1 / bestHcp.C) * 93,
    });
  }

  return options;
}

interface MultiSportCandidate {
  sportId: VipEliteSportId;
  sportLabel: VipEliteSportLabel;
  matchId: number;
  fixtureKey: string;
  league: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo: string | null;
  awayLogo: string | null;
  kickoffUnix: number;
  options: VerifiedOneXBetOption[];
  availableMarkets: string[];
}

function collectMultiSportCandidates(
  fixtures: RawSportFixture[],
  sportId: VipEliteSportId,
  sportLabel: VipEliteSportLabel,
  nowSec: number,
  dateKey: string
): MultiSportCandidate[] {
  const buildList = (allowNextDay: boolean): MultiSportCandidate[] => {
    const seenIds = new Set<number>();
    const seenKeys = new Set<string>();
    const out: MultiSportCandidate[] = [];
    for (const fixture of fixtures) {
      if (!isValidRealMultiSportFixture(fixture, nowSec, dateKey, allowNextDay)) continue;
      if (seenIds.has(fixture.I)) continue;
      const homeTeam = (fixture.O1 || '').trim();
      const awayTeam = (fixture.O2 || '').trim();
      if (!homeTeam || !awayTeam) continue;
      const fixtureKey = normalizeVipEliteFixtureKey(homeTeam, awayTeam);
      if (seenKeys.has(fixtureKey)) continue;

      const options = extractMultiSportOptionsFromRaw(fixture, sportId);
      if (options.length === 0) continue;

      seenIds.add(fixture.I);
      seenKeys.add(fixtureKey);
      out.push({
        sportId,
        sportLabel,
        matchId: fixture.I,
        fixtureKey,
        league: (fixture.L || sportLabel).trim(),
        homeTeam,
        awayTeam,
        homeLogo: toLogoUrl(fixture.O1IMG),
        awayLogo: toLogoUrl(fixture.O2IMG),
        kickoffUnix: Number(fixture.S),
        options,
        availableMarkets: Array.from(new Set(options.map((o) => o.marketCategory))),
      });
    }
    return out;
  };

  const todayOnly = buildList(false);
  if (todayOnly.length >= 2) return todayOnly;
  return buildList(true);
}

function buildMultiSportPick(
  c: MultiSportCandidate,
  opt: VerifiedOneXBetOption
): VipEliteMultiSportPick {
  const probability = Math.max(45, Math.min(86, opt.impliedProbPct));
  const riskLevel: 'faible' | 'modéré' | 'élevé' =
    opt.odds <= 1.55 ? 'faible' : opt.odds <= 2.15 ? 'modéré' : 'élevé';
  return {
    sportId: c.sportId,
    sportLabel: c.sportLabel,
    matchId: c.matchId,
    fixtureKey: c.fixtureKey,
    league: c.league,
    homeTeam: c.homeTeam,
    awayTeam: c.awayTeam,
    homeLogo: c.homeLogo,
    awayLogo: c.awayLogo,
    kickoffUnix: c.kickoffUnix,
    marketCategory: opt.marketCategory,
    selection: opt.selection,
    optionKey: opt.optionKey,
    odds: opt.odds,
    probability,
    impliedProbability: opt.impliedProbPct,
    riskLevel,
    analysis: `Option ${opt.marketCategory} vérifiée sur 1xBet (${c.sportLabel}) à ${opt.odds.toFixed(2)} · Probabilité implicite estimée à ${probability}%.`,
    availableMarkets: c.availableMarkets,
    availableOptionsCount: c.options.length,
  };
}

function selectTopTwoForSport(candidates: MultiSportCandidate[]): VipEliteMultiSportPick[] {
  const ranked = candidates
    .map((c) => {
      const sortedOpts = [...c.options].sort((a, b) => {
        const scoreOpt = (o: VerifiedOneXBetOption) => {
          let s = o.impliedProbPct;
          if (o.odds >= 1.28 && o.odds <= 2.15) s += 22;
          else if (o.odds > 2.15 && o.odds <= 2.45) s += 8;
          if (/double chance/i.test(o.marketCategory)) s += 8;
          else if (/total/i.test(o.marketCategory)) s += 5;
          else if (/vainqueur|1x2/i.test(o.marketCategory)) s += 4;
          return s;
        };
        return scoreOpt(b) - scoreOpt(a);
      });
      const bestOpt = sortedOpts[0];
      const matchScore =
        bestOpt.impliedProbPct +
        Math.min(10, c.options.length * 1.5) +
        (bestOpt.odds >= 1.3 && bestOpt.odds <= 2.1 ? 15 : 0);
      return { c, bestOpt, matchScore };
    })
    .sort((a, b) => b.matchScore - a.matchScore || a.c.kickoffUnix - b.c.kickoffUnix);

  const out: VipEliteMultiSportPick[] = [];
  const usedIds = new Set<number>();
  const usedKeys = new Set<string>();
  for (const item of ranked) {
    if (out.length >= 2) break;
    if (usedIds.has(item.c.matchId) || usedKeys.has(item.c.fixtureKey)) continue;
    usedIds.add(item.c.matchId);
    usedKeys.add(item.c.fixtureKey);
    out.push(buildMultiSportPick(item.c, item.bestOpt));
  }
  return out;
}

function selectSafeCrossSportPick(
  allCandidates: MultiSportCandidate[],
  preferredExcludedIds: Set<number>
): VipEliteSafePick | null {
  interface ScoredSafe {
    c: MultiSportCandidate;
    opt: VerifiedOneXBetOption;
    score: number;
  }
  const scored: ScoredSafe[] = [];

  for (const c of allCandidates) {
    for (const opt of c.options) {
      // Strictly enforce minimum odd >= 1.80
      if (opt.odds < VIP_ELITE_SAFE_MIN_ODDS || opt.odds > 2.6) continue;
      let score = opt.impliedProbPct;
      // Sweet spot right around 1.80 – 2.10 ("cote minimum 1.8, 2")
      if (opt.odds >= 1.8 && opt.odds <= 2.1) score += 28;
      else if (opt.odds > 2.1 && opt.odds <= 2.25) score += 16;
      else score -= 8;
      if (/double chance/i.test(opt.marketCategory)) score += 10;
      else if (/total/i.test(opt.marketCategory)) score += 8;
      else if (/handicap/i.test(opt.marketCategory)) score += 6;
      else if (/vainqueur|1x2/i.test(opt.marketCategory)) score += 4;
      score += Math.min(8, c.options.length);
      if (!preferredExcludedIds.has(c.matchId)) score += 6;
      scored.push({ c, opt, score });
    }
  }

  if (scored.length === 0) return null;
  scored.sort((a, b) => b.score - a.score || a.opt.odds - b.opt.odds);
  const top = scored[0];
  const base = buildMultiSportPick(top.c, top.opt);
  return {
    ...base,
    riskLevel: top.opt.odds <= 2.0 ? 'faible' : 'modéré',
    minOddsTarget: VIP_ELITE_SAFE_MIN_ODDS,
    analysis: `Pronostic Safe vérifié 1xBet (${top.c.sportLabel}) · ${top.opt.marketCategory} à cote ${top.opt.odds.toFixed(2)} (≥ 1.80) · Probabilité estimée ${base.probability}%.`,
  };
}

export function generateVipEliteMultiSportSections(options: {
  dateKey: string;
  footballFixtures?: RawSportFixture[];
  basketballFixtures?: RawSportFixture[];
  tennisFixtures?: RawSportFixture[];
  hockeyFixtures?: RawSportFixture[];
}): {
  basketballPicks: VipEliteMultiSportPick[];
  tennisPicks: VipEliteMultiSportPick[];
  hockeyPicks: VipEliteMultiSportPick[];
  safePick: VipEliteSafePick | null;
} {
  const nowSec = Math.floor(Date.now() / 1000);
  const footballCandidates = collectMultiSportCandidates(
    options.footballFixtures ?? [],
    1,
    'Football',
    nowSec,
    options.dateKey
  );
  const basketCandidates = collectMultiSportCandidates(
    options.basketballFixtures ?? [],
    3,
    'Basketball',
    nowSec,
    options.dateKey
  );
  const tennisCandidates = collectMultiSportCandidates(
    options.tennisFixtures ?? [],
    4,
    'Tennis',
    nowSec,
    options.dateKey
  );
  const hockeyCandidates = collectMultiSportCandidates(
    options.hockeyFixtures ?? [],
    2,
    'Hockey sur glace',
    nowSec,
    options.dateKey
  );

  const basketballPicks = selectTopTwoForSport(basketCandidates);
  const tennisPicks = selectTopTwoForSport(tennisCandidates);
  const hockeyPicks = selectTopTwoForSport(hockeyCandidates);

  const usedIds = new Set<number>([
    ...basketballPicks.map((p) => p.matchId),
    ...tennisPicks.map((p) => p.matchId),
    ...hockeyPicks.map((p) => p.matchId),
  ]);

  const safePick = selectSafeCrossSportPick(
    [...footballCandidates, ...basketCandidates, ...tennisCandidates, ...hockeyCandidates],
    usedIds
  );

  return {
    basketballPicks,
    tennisPicks,
    hockeyPicks,
    safePick,
  };
}

export async function generateVipEliteDailyPack(options: {
  dateKey: string;
  upcomingFixtures: RawSportFixture[];
  basketballFixtures?: RawSportFixture[];
  tennisFixtures?: RawSportFixture[];
  hockeyFixtures?: RawSportFixture[];
}): Promise<VipEliteDailyPackRecord> {
  const { dateKey, upcomingFixtures } = options;
  const nowSec = Math.floor(Date.now() / 1000);

  // Deduplicate and filter strictly to real upcoming Football matches kicking off today
  const seenIds = new Set<number>();
  const seenFixtureKeys = new Set<string>();
  const pool: CandidateMatch[] = [];

  for (const fixture of upcomingFixtures) {
    if (!isValidRealFootballFixture(fixture, nowSec, dateKey)) continue;
    if (seenIds.has(fixture.I)) continue;
    const homeTeam = (fixture.O1 || '').trim();
    const awayTeam = (fixture.O2 || '').trim();
    if (!homeTeam || !awayTeam) continue;
    const fixtureKey = normalizeVipEliteFixtureKey(homeTeam, awayTeam);
    if (seenFixtureKeys.has(fixtureKey)) continue;

    const league = (fixture.L || '').trim();
    const classification = classifyLeague(league);
    const verifiedOptions = extractVerifiedOptionsFromRaw(fixture);
    if (verifiedOptions.length === 0) continue;

    seenIds.add(fixture.I);
    seenFixtureKeys.add(fixtureKey);

    pool.push({
      fixture,
      matchId: fixture.I,
      fixtureKey,
      league,
      homeTeam,
      awayTeam,
      homeLogo: toLogoUrl(fixture.O1IMG),
      awayLogo: toLogoUrl(fixture.O2IMG),
      kickoffUnix: fixture.S!,
      classification,
      verifiedOptions,
      availableMarketCategories: Array.from(new Set(verifiedOptions.map((o) => o.marketCategory))),
    });
  }

  // Sort: priority 13 countries first (D1 then D2), then liquidity (market count), then earliest kickoff
  pool.sort((a, b) => {
    if (a.classification.isPriority !== b.classification.isPriority) {
      return a.classification.isPriority ? -1 : 1;
    }
    if (a.classification.priorityScore !== b.classification.priorityScore) {
      return b.classification.priorityScore - a.classification.priorityScore;
    }
    if (a.verifiedOptions.length !== b.verifiedOptions.length) {
      return b.verifiedOptions.length - a.verifiedOptions.length;
    }
    return a.kickoffUnix - b.kickoffUnix;
  });

  const selected = pool.slice(0, VIP_ELITE_MAX_PICKS);
  const priorityCount = selected.filter((c) => c.classification.isPriority).length;

  // No real matches available today -> explicit clean empty pack
  if (selected.length === 0) {
    return {
      packVersion: VIP_ELITE_PACK_VERSION,
      dateKey,
      publishedAt: new Date().toISOString(),
      status: 'no_matches_today',
      sourceCount: 0,
      priorityCount: 0,
      fallbackCount: 0,
      aiModelUsed: 'none',
      picks: [],
    };
  }

  // Enrich with real 1xBet GetGameZip markets concurrently (capped to 8s total so generation stays snappy)
  await Promise.race([
    Promise.allSettled(
      selected.map(async (c) => {
        try {
          const markets = await fetchOneXBetAvailableMarkets(
            c.fixture as unknown as Record<string, unknown>,
            'upcoming'
          );
          c.verifiedOptions = mergeGameZipOptions(
            c.verifiedOptions,
            markets,
            c.homeTeam,
            c.awayTeam
          );
          c.availableMarketCategories = Array.from(
            new Set(c.verifiedOptions.map((o) => o.marketCategory))
          );
        } catch {
          // Keep verified raw 1xBet E-array options
        }
      })
    ),
    new Promise((resolve) => setTimeout(resolve, 8000)),
  ]);

  // Run Gemini AI selection strictly grounded in real 1xBet options
  const { selections, modelUsed } = await runGeminiSelection(dateKey, selected);

  const picks: VipElitePickRecord[] = [];
  const finalSeenIds = new Set<number>();
  const finalSeenKeys = new Set<string>();

  for (const c of selected) {
    if (finalSeenIds.has(c.matchId) || finalSeenKeys.has(c.fixtureKey)) continue;
    const aiPick = selections.get(c.matchId);
    // Match exact verified 1xBet optionKey; if Gemini returned a non-matching key, use best playable real 1xBet option
    let chosenOpt = aiPick
      ? c.verifiedOptions.find((o) => o.optionKey === aiPick.optionKey)
      : undefined;
    if (!chosenOpt) {
      const balanced = [...c.verifiedOptions].sort((a, b) => {
        const aScore = a.odds >= 1.25 && a.odds <= 2.3 ? a.impliedProbPct + 20 : a.impliedProbPct;
        const bScore = b.odds >= 1.25 && b.odds <= 2.3 ? b.impliedProbPct + 20 : b.impliedProbPct;
        return bScore - aScore;
      });
      chosenOpt = balanced[0];
    }
    if (!chosenOpt) continue;

    finalSeenIds.add(c.matchId);
    finalSeenKeys.add(c.fixtureKey);

    const rawProb = aiPick?.probability;
    const probability =
      typeof rawProb === 'number' && Number.isFinite(rawProb)
        ? Math.max(40, Math.min(88, Math.round(rawProb)))
        : Math.max(40, Math.min(85, chosenOpt.impliedProbPct));

    const riskLevel: 'faible' | 'modéré' | 'élevé' =
      aiPick?.riskLevel === 'faible' || aiPick?.riskLevel === 'modéré' || aiPick?.riskLevel === 'élevé'
        ? aiPick.riskLevel
        : chosenOpt.odds <= 1.55
          ? 'faible'
          : chosenOpt.odds <= 2.15
            ? 'modéré'
            : 'élevé';

    const analysis =
      aiPick?.analysis && aiPick.analysis.trim().length > 8
        ? aiPick.analysis.trim()
        : `Option ${chosenOpt.marketCategory} disponible sur 1xBet sélectionnée avec une probabilité estimée à ${probability}%.`;

    picks.push({
      matchId: c.matchId,
      fixtureKey: c.fixtureKey,
      league: c.league,
      countryLabel: c.classification.countryLabel,
      countryCode: c.classification.countryCode,
      divisionLabel: c.classification.divisionLabel,
      isPriorityLeague: c.classification.isPriority,
      homeTeam: c.homeTeam,
      awayTeam: c.awayTeam,
      homeLogo: c.homeLogo,
      awayLogo: c.awayLogo,
      kickoffUnix: c.kickoffUnix,
      marketCategory: chosenOpt.marketCategory,
      selection: chosenOpt.selection,
      optionKey: chosenOpt.optionKey,
      odds: chosenOpt.odds,
      probability,
      impliedProbability: chosenOpt.impliedProbPct,
      riskLevel,
      analysis,
      availableMarkets: c.availableMarketCategories,
      availableOptionsCount: c.verifiedOptions.length,
    });
  }

  // Enrich the 15 daily picks with real 1xBet Corners / Fautes / Cartons jaunes + real Flashscore H2H/Form/Stats
  await Promise.race([
    Promise.allSettled(
      picks.map(async (pick) => {
        try {
          const extra = await fetchStatsMarketsAndFlashscore({
            matchId: pick.matchId,
            homeTeam: pick.homeTeam,
            awayTeam: pick.awayTeam,
            league: pick.league,
            kickoffUnix: pick.kickoffUnix,
          });
          if (extra.statsMarkets) pick.statsMarkets = extra.statsMarkets;
          if (extra.flashscore) pick.flashscore = extra.flashscore;
        } catch {
          // Leave undefined cleanly when unavailable
        }
      })
    ),
    new Promise((resolve) => setTimeout(resolve, 12000)),
  ]);

  // ---- Special Sections across ALL real championships today (including Turquie!) ----
  const getOptionOdd = (c: CandidateMatch, key: string): number | null =>
    c.verifiedOptions.find((o) => o.optionKey === key)?.odds ?? null;

  // Pool for 3x 1ère MT 0 - 0: tightest/lowest-scoring matches across ALL leagues (lowest Under 2.5 odd)
  const htCandidatePool = [...pool]
    .filter((c) => !EXCLUDED_NOISE_RE.test(c.league))
    .map((c) => {
      const under25 = getOptionOdd(c, 'UNDER_2.5');
      const over25 = getOptionOdd(c, 'OVER_2.5');
      const bttsNo = getOptionOdd(c, 'BTTS_NO');
      const turkey = isTurkeyLeague(c.league);
      // Lower score = tighter defensive match more likely 0-0 at HT
      const tightScore =
        (under25 ?? 2.35) * 10 +
        (bttsNo ?? 2.2) * 4 -
        (over25 && over25 < 1.65 ? -3 : 0) -
        (c.classification.isPriority ? 1.5 : 0) -
        (turkey ? 0.6 : 0);
      return { c, tightScore, turkey };
    })
    .sort((a, b) => a.tightScore - b.tightScore)
    .slice(0, 10);

  // Pool for 2x High Exact Score (2 scores each): highest-scoring matches across ALL leagues (Turquie boosted!)
  const highCandidatePool = [...pool]
    .filter((c) => !EXCLUDED_NOISE_RE.test(c.league))
    .map((c) => {
      const over25 = getOptionOdd(c, 'OVER_2.5');
      const over35 = getOptionOdd(c, 'OVER_3.5');
      const bttsYes = getOptionOdd(c, 'BTTS_YES');
      const turkey = isTurkeyLeague(c.league);
      // Higher score = more open/high-scoring match (Turquie strongly rewarded!)
      const attackScore =
        (over25 ? Math.max(0, 2.5 - over25) * 14 : 0) +
        (over35 ? Math.max(0, 3.2 - over35) * 8 : 0) +
        (bttsYes ? Math.max(0, 2.4 - bttsYes) * 10 : 0) +
        (c.classification.isPriority ? 3.5 : 0) +
        (turkey ? 8.0 : 0);
      return { c, attackScore, turkey };
    })
    .sort((a, b) => b.attackScore - a.attackScore)
    .slice(0, 10);

  const exactMatchIds = Array.from(
    new Set([...htCandidatePool.map((x) => x.c.matchId), ...highCandidatePool.map((x) => x.c.matchId)])
  );
  const exactMap = new Map<number, RealExactScoreMarketData>();
  await Promise.race([
    Promise.allSettled(
      exactMatchIds.map(async (mid) => {
        const data = await fetchRealExactScoresFrom1xBet(mid);
        exactMap.set(mid, data);
      })
    ),
    new Promise((resolve) => setTimeout(resolve, 9000)),
  ]);

  // Build 3 unique matches for Score Exact 1ère MT 0 - 0
  const usedSpecialIds = new Set<number>();
  const usedSpecialKeys = new Set<string>();
  const firstHalfZeroZeroPicks: VipEliteFirstHalfZeroPick[] = [];

  const rankedHt = htCandidatePool
    .map((item) => ({
      ...item,
      odd00: exactMap.get(item.c.matchId)?.firstHalfZeroZeroOdd ?? null,
    }))
    .filter((item) => typeof item.odd00 === 'number' && item.odd00 > 1.2)
    .sort((a, b) => (a.odd00 ?? 99) - (b.odd00 ?? 99));

  for (const item of rankedHt) {
    if (firstHalfZeroZeroPicks.length >= 3) break;
    if (usedSpecialIds.has(item.c.matchId) || usedSpecialKeys.has(item.c.fixtureKey)) continue;
    const odd00 = item.odd00!;
    usedSpecialIds.add(item.c.matchId);
    usedSpecialKeys.add(item.c.fixtureKey);
    firstHalfZeroZeroPicks.push({
      matchId: item.c.matchId,
      fixtureKey: item.c.fixtureKey,
      league: item.c.league,
      countryLabel: item.c.classification.countryLabel,
      homeTeam: item.c.homeTeam,
      awayTeam: item.c.awayTeam,
      homeLogo: item.c.homeLogo,
      awayLogo: item.c.awayLogo,
      kickoffUnix: item.c.kickoffUnix,
      isTurkey: item.turkey,
      score: '0 - 0',
      odds: odd00,
      probability: Math.max(22, Math.min(60, Math.round((1 / odd00) * 93))),
    });
  }

  // Build 2 unique matches (distinct from 1H 0-0!) with 2 real high exact scores each
  const highExactScorePicks: VipEliteHighExactScorePick[] = [];
  const rankedHigh = highCandidatePool
    .map((item) => ({
      ...item,
      highScores: exactMap.get(item.c.matchId)?.highExactScores ?? [],
    }))
    .filter((item) => item.highScores.length >= 2)
    .sort((a, b) => b.attackScore - a.attackScore);

  for (const item of rankedHigh) {
    if (highExactScorePicks.length >= 2) break;
    if (usedSpecialIds.has(item.c.matchId) || usedSpecialKeys.has(item.c.fixtureKey)) continue;
    const topTwo: VipEliteHighExactScoreOption[] = item.highScores.slice(0, 2).map((s) => ({
      score: s.score,
      odds: s.odds,
      probability: s.impliedProb,
    }));
    usedSpecialIds.add(item.c.matchId);
    usedSpecialKeys.add(item.c.fixtureKey);
    highExactScorePicks.push({
      matchId: item.c.matchId,
      fixtureKey: item.c.fixtureKey,
      league: item.c.league,
      countryLabel: item.c.classification.countryLabel,
      homeTeam: item.c.homeTeam,
      awayTeam: item.c.awayTeam,
      homeLogo: item.c.homeLogo,
      awayLogo: item.c.awayLogo,
      kickoffUnix: item.c.kickoffUnix,
      isTurkey: item.turkey,
      scores: topTwo,
    });
  }

  // ---- Special Stat Sections: 2 Cartons jaunes + 1 Fautes + 2 Corners (distinct matches) ----
  const pickScoreForStat = (
    stat: VipEliteStatPick,
    meta: { isPriorityLeague: boolean; isTurkey: boolean; hasH2h: boolean }
  ) => {
    const avgBoost = typeof stat.avgExpected === 'number' && stat.avgExpected > 0 ? 18 : 0;
    const edgeBoost =
      typeof stat.avgExpected === 'number' && stat.avgExpected > 0
        ? Math.min(12, Math.abs(stat.avgExpected - stat.line) * 3)
        : 0;
    return (
      stat.probability * 1.4 +
      avgBoost +
      edgeBoost +
      (meta.isPriorityLeague ? 4 : 0) +
      (meta.isTurkey ? 3 : 0) +
      (meta.hasH2h ? 4 : 0)
    );
  };

  interface SpecialStatSource {
    matchId: number;
    fixtureKey: string;
    league: string;
    countryLabel: string;
    homeTeam: string;
    awayTeam: string;
    homeLogo: string | null;
    awayLogo: string | null;
    kickoffUnix: number;
    isPriorityLeague: boolean;
    isTurkey: boolean;
    statsMarkets?: VipElitePickRecord['statsMarkets'];
    flashscore?: VipEliteFlashscoreSummary;
  }

  const statSources: SpecialStatSource[] = picks.map((p) => ({
    matchId: p.matchId,
    fixtureKey: p.fixtureKey,
    league: p.league,
    countryLabel: p.countryLabel,
    homeTeam: p.homeTeam,
    awayTeam: p.awayTeam,
    homeLogo: p.homeLogo,
    awayLogo: p.awayLogo,
    kickoffUnix: p.kickoffUnix,
    isPriorityLeague: p.isPriorityLeague,
    isTurkey: isTurkeyLeague(p.league),
    statsMarkets: p.statsMarkets,
    flashscore: p.flashscore,
  }));

  const countWithStat = (k: 'fouls' | 'yellowCards' | 'corners') =>
    statSources.filter((s) => Boolean(s.statsMarkets?.[k])).length;

  // Top up from additional real matches only if enriched daily picks don't have enough coverage
  if (countWithStat('fouls') < 1 || countWithStat('yellowCards') < 2 || countWithStat('corners') < 2) {
    const existingIds = new Set(statSources.map((s) => s.matchId));
    const extras = pool
      .filter((c) => !existingIds.has(c.matchId) && !EXCLUDED_NOISE_RE.test(c.league))
      .sort((a, b) => {
        const aScore = (a.classification.isPriority ? 10 : 0) + (isTurkeyLeague(a.league) ? 5 : 0);
        const bScore = (b.classification.isPriority ? 10 : 0) + (isTurkeyLeague(b.league) ? 5 : 0);
        return bScore - aScore || a.kickoffUnix - b.kickoffUnix;
      })
      .slice(0, 6);

    if (extras.length > 0) {
      await Promise.race([
        Promise.allSettled(
          extras.map(async (c) => {
            try {
              const extra = await fetchStatsMarketsAndFlashscore({
                matchId: c.matchId,
                homeTeam: c.homeTeam,
                awayTeam: c.awayTeam,
                league: c.league,
                kickoffUnix: c.kickoffUnix,
              });
              if (extra.statsMarkets) {
                statSources.push({
                  matchId: c.matchId,
                  fixtureKey: c.fixtureKey,
                  league: c.league,
                  countryLabel: c.classification.countryLabel,
                  homeTeam: c.homeTeam,
                  awayTeam: c.awayTeam,
                  homeLogo: c.homeLogo,
                  awayLogo: c.awayLogo,
                  kickoffUnix: c.kickoffUnix,
                  isPriorityLeague: c.classification.isPriority,
                  isTurkey: isTurkeyLeague(c.league),
                  statsMarkets: extra.statsMarkets,
                  flashscore: extra.flashscore,
                });
              }
            } catch {
              // ignore individual timeout/error
            }
          })
        ),
        new Promise((resolve) => setTimeout(resolve, 6000)),
      ]);
    }
  }

  const usedStatMatchIds = new Set<number>();
  const usedStatFixtureKeys = new Set<string>();

  const selectSpecialStatBucket = (
    statType: 'yellowCards' | 'fouls' | 'corners',
    limit: number
  ): VipEliteSpecialStatPick[] => {
    const ranked = statSources
      .filter((s) => Boolean(s.statsMarkets?.[statType]))
      .map((s) => ({
        s,
        stat: s.statsMarkets![statType]!,
        score: pickScoreForStat(s.statsMarkets![statType]!, {
          isPriorityLeague: s.isPriorityLeague,
          isTurkey: s.isTurkey,
          hasH2h: (s.flashscore?.h2hTotal ?? 0) > 0,
        }),
      }))
      .sort((a, b) => b.score - a.score);

    const out: VipEliteSpecialStatPick[] = [];
    const pickPass = (allowReuse: boolean) => {
      for (const { s, stat } of ranked) {
        if (out.length >= limit) break;
        if (out.some((o) => o.matchId === s.matchId || o.fixtureKey === s.fixtureKey)) continue;
        if (!allowReuse && (usedStatMatchIds.has(s.matchId) || usedStatFixtureKeys.has(s.fixtureKey))) {
          continue;
        }
        usedStatMatchIds.add(s.matchId);
        usedStatFixtureKeys.add(s.fixtureKey);
        out.push({
          statType,
          matchId: s.matchId,
          fixtureKey: s.fixtureKey,
          league: s.league,
          countryLabel: s.countryLabel,
          homeTeam: s.homeTeam,
          awayTeam: s.awayTeam,
          homeLogo: s.homeLogo,
          awayLogo: s.awayLogo,
          kickoffUnix: s.kickoffUnix,
          isTurkey: s.isTurkey,
          direction: stat.direction,
          line: stat.line,
          odds: stat.odds,
          probability: stat.probability,
          avgExpected: stat.avgExpected ?? null,
          flashscore: s.flashscore,
        });
      }
    };

    // Strict non-overlap first; reuse across different stat categories only if total pool is tiny
    pickPass(false);
    if (out.length < limit) pickPass(true);
    return out;
  };

  // Pick scarcest market first for maximum distinct match coverage (1 Fouls + 2 Cartons + 2 Corners)
  const foulsSpecialPicks = selectSpecialStatBucket('fouls', 1);
  const yellowCardsSpecialPicks = selectSpecialStatBucket('yellowCards', 2);
  const cornersSpecialPicks = selectSpecialStatBucket('corners', 2);

  const multiSport = generateVipEliteMultiSportSections({
    dateKey,
    footballFixtures: upcomingFixtures,
    basketballFixtures: options.basketballFixtures,
    tennisFixtures: options.tennisFixtures,
    hockeyFixtures: options.hockeyFixtures,
  });

  return {
    packVersion: VIP_ELITE_PACK_VERSION,
    dateKey,
    publishedAt: new Date().toISOString(),
    status: picks.length > 0 ? 'ready' : 'no_matches_today',
    sourceCount: pool.length,
    priorityCount,
    fallbackCount: Math.max(0, picks.length - priorityCount),
    aiModelUsed: modelUsed,
    picks,
    firstHalfZeroZeroPicks,
    highExactScorePicks,
    yellowCardsSpecialPicks,
    foulsSpecialPicks,
    cornersSpecialPicks,
    basketballPicks: multiSport.basketballPicks,
    tennisPicks: multiSport.tennisPicks,
    hockeyPicks: multiSport.hockeyPicks,
    safePick: multiSport.safePick,
  };
}

export function buildVipElitePayload(options: {
  pack: VipEliteDailyPackRecord | null;
  dateKey: string;
  isVip: boolean;
  isAdmin: boolean;
  generating: boolean;
  error: string | null;
}) {
  const { pack, dateKey, isVip, isAdmin, generating, error } = options;
  const unlocked = Boolean(isVip || isAdmin);

  if (!pack) {
    return {
      dateKey,
      publishedAt: null,
      status: generating ? 'generating' : 'no_matches_today',
      isLocked: !unlocked,
      isVip,
      isAdmin,
      generating,
      error,
      sourceCount: 0,
      priorityCount: 0,
      fallbackCount: 0,
      totalPicks: 0,
      maxPicks: VIP_ELITE_MAX_PICKS,
      aiLabel: 'Intelligence Artificielle Gemini',
      priorityCountries: PRIORITY_COUNTRIES.map((c) => c.country),
      picks: [],
      firstHalfZeroZeroPicks: [],
      highExactScorePicks: [],
      yellowCardsSpecialPicks: [],
      foulsSpecialPicks: [],
      cornersSpecialPicks: [],
      basketballPicks: [],
      tennisPicks: [],
      hockeyPicks: [],
      safePick: null,
    };
  }

  const sanitizedPicks = pack.picks.map((p) => {
    if (unlocked) {
      return p;
    }
    // Server-side gating for non-VIP visitors: never leak selection, odds, probability, or analysis
    return {
      matchId: p.matchId,
      fixtureKey: p.fixtureKey,
      league: p.league,
      countryLabel: p.countryLabel,
      countryCode: p.countryCode,
      divisionLabel: p.divisionLabel,
      isPriorityLeague: p.isPriorityLeague,
      homeTeam: p.homeTeam,
      awayTeam: p.awayTeam,
      homeLogo: p.homeLogo,
      awayLogo: p.awayLogo,
      kickoffUnix: p.kickoffUnix,
      marketCategory: null,
      selection: null,
      optionKey: null,
      odds: null,
      probability: null,
      impliedProbability: null,
      riskLevel: null,
      analysis: null,
      availableMarkets: [],
      availableOptionsCount: p.availableOptionsCount,
    };
  });

  const sanitizedFirstHalf = (pack.firstHalfZeroZeroPicks ?? []).map((p) => {
    if (unlocked) return p;
    return {
      matchId: p.matchId,
      fixtureKey: p.fixtureKey,
      league: p.league,
      countryLabel: p.countryLabel,
      homeTeam: p.homeTeam,
      awayTeam: p.awayTeam,
      homeLogo: p.homeLogo,
      awayLogo: p.awayLogo,
      kickoffUnix: p.kickoffUnix,
      isTurkey: p.isTurkey,
      score: null,
      odds: null,
      probability: null,
    };
  });

  const sanitizedHighScores = (pack.highExactScorePicks ?? []).map((p) => {
    if (unlocked) return p;
    return {
      matchId: p.matchId,
      fixtureKey: p.fixtureKey,
      league: p.league,
      countryLabel: p.countryLabel,
      homeTeam: p.homeTeam,
      awayTeam: p.awayTeam,
      homeLogo: p.homeLogo,
      awayLogo: p.awayLogo,
      kickoffUnix: p.kickoffUnix,
      isTurkey: p.isTurkey,
      scores: [],
    };
  });

  const sanitizeSpecialStatList = (list?: VipEliteSpecialStatPick[]) =>
    (list ?? []).map((p) => {
      if (unlocked) return p;
      return {
        statType: p.statType,
        matchId: p.matchId,
        fixtureKey: p.fixtureKey,
        league: p.league,
        countryLabel: p.countryLabel,
        homeTeam: p.homeTeam,
        awayTeam: p.awayTeam,
        homeLogo: p.homeLogo,
        awayLogo: p.awayLogo,
        kickoffUnix: p.kickoffUnix,
        isTurkey: p.isTurkey,
        direction: null,
        line: null,
        odds: null,
        probability: null,
      };
    });

  const sanitizeMultiSportList = (list?: VipEliteMultiSportPick[]) =>
    (list ?? []).map((p) => {
      if (unlocked) return p;
      return {
        sportId: p.sportId,
        sportLabel: p.sportLabel,
        matchId: p.matchId,
        fixtureKey: p.fixtureKey,
        league: p.league,
        homeTeam: p.homeTeam,
        awayTeam: p.awayTeam,
        homeLogo: p.homeLogo,
        awayLogo: p.awayLogo,
        kickoffUnix: p.kickoffUnix,
        marketCategory: null,
        selection: null,
        optionKey: null,
        odds: null,
        probability: null,
        impliedProbability: null,
        riskLevel: null,
        analysis: null,
        availableMarkets: [],
        availableOptionsCount: p.availableOptionsCount,
      };
    });

  const sanitizedSafePick = pack.safePick
    ? unlocked
      ? pack.safePick
      : {
          sportId: pack.safePick.sportId,
          sportLabel: pack.safePick.sportLabel,
          matchId: pack.safePick.matchId,
          fixtureKey: pack.safePick.fixtureKey,
          league: pack.safePick.league,
          homeTeam: pack.safePick.homeTeam,
          awayTeam: pack.safePick.awayTeam,
          homeLogo: pack.safePick.homeLogo,
          awayLogo: pack.safePick.awayLogo,
          kickoffUnix: pack.safePick.kickoffUnix,
          marketCategory: null,
          selection: null,
          optionKey: null,
          odds: null,
          probability: null,
          impliedProbability: null,
          riskLevel: null,
          analysis: null,
          availableMarkets: [],
          availableOptionsCount: pack.safePick.availableOptionsCount,
          minOddsTarget: pack.safePick.minOddsTarget,
        }
    : null;

  return {
    dateKey: pack.dateKey,
    publishedAt: pack.publishedAt,
    status: pack.status,
    isLocked: !unlocked,
    isVip,
    isAdmin,
    generating,
    error,
    sourceCount: pack.sourceCount,
    priorityCount: pack.priorityCount,
    fallbackCount: pack.fallbackCount,
    totalPicks: pack.picks.length,
    maxPicks: VIP_ELITE_MAX_PICKS,
    aiLabel: 'Intelligence Artificielle Gemini',
    priorityCountries: PRIORITY_COUNTRIES.map((c) => c.country),
    picks: sanitizedPicks,
    firstHalfZeroZeroPicks: sanitizedFirstHalf,
    highExactScorePicks: sanitizedHighScores,
    yellowCardsSpecialPicks: sanitizeSpecialStatList(pack.yellowCardsSpecialPicks),
    foulsSpecialPicks: sanitizeSpecialStatList(pack.foulsSpecialPicks),
    cornersSpecialPicks: sanitizeSpecialStatList(pack.cornersSpecialPicks),
    basketballPicks: sanitizeMultiSportList(pack.basketballPicks),
    tennisPicks: sanitizeMultiSportList(pack.tennisPicks),
    hockeyPicks: sanitizeMultiSportList(pack.hockeyPicks),
    safePick: sanitizedSafePick,
  };
}
