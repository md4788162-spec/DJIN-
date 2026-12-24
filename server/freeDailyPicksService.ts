import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  FREE_DAILY_PICKS_VERSION,
  type FreeDailyPickRecord,
  type FreeDailyPicksRecord,
} from './radarStore.ts';

export interface RawSportFixture {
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
  SI?: number;
  S?: number;
  E?: Array<{ T: number; C: number; G: number; P?: number; CV?: string }>;
  SC?: {
    FS?: { S1?: number; S2?: number };
    TS?: number;
    TD?: number;
    SLS?: string;
    CPS?: string;
    ST?: unknown[];
  };
  WP?: { P1?: number; PX?: number; P2?: number };
}

const EXCLUDED_SPECIAL_RE =
  /statistiques|special|cartons|corners|tirs|fautes|hors-jeu|équipe\s*vs|équipes\s*vs|team\s*vs|teams\s*vs|vs\s*joueur|joueur\s*vs|alternatif|duels?\s*de\s*joueurs/i;

const EXCLUDED_VIRTUAL_RE =
  /esports?\s*battle|esoccer|virtual\s*ecomp|\bfifa\s*\d+|\bfc\s*2[4-9]\b|volta\s*daily|amateur\s*daily|cyber|\bvirtual\b/i;

function toLogoUrl(images?: string[]): string | null {
  if (!Array.isArray(images) || images.length === 0) return null;
  const first = images[0];
  if (typeof first !== 'string' || !first.trim()) return null;
  const normalized = first.trim().replace(/^playerlogo\//i, '');
  return `https://v3.traincdn.com/sfiles/logo_teams/${encodeURIComponent(normalized)}`;
}

function getDateKeyFromUnix(unix?: number | null): string {
  if (!unix || !Number.isFinite(unix)) return '';
  return new Date(unix * 1000).toISOString().slice(0, 10);
}

function normalizeFreeFixtureKey(home: string, away: string): string {
  const clean = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '');
  return `${clean(home)}::${clean(away)}`;
}

function isValidRealFixture(m: RawSportFixture, sportId: 1 | 3): boolean {
  if (!m?.I || !m.O1 || !m.O2) return false;
  const league = m.L || '';
  const teams = `${m.O1} ${m.O2}`;
  if (EXCLUDED_SPECIAL_RE.test(league)) return false;
  if (EXCLUDED_VIRTUAL_RE.test(league) || EXCLUDED_VIRTUAL_RE.test(teams)) return false;
  if (sportId === 3 && /\b3x3\b/i.test(league) && !Array.isArray(m.E)) return false;
  return true;
}

function hasLiveStarted(m: RawSportFixture, nowSec: number): boolean {
  const sc = m.SC;
  if (!sc || sc.TD === -1) return false;
  const label = `${sc.SLS ?? ''} ${sc.CPS ?? ''}`;
  if (/début|avant|start|in \d|dans \d|antes|non commencé|attente/i.test(label)) return false;
  if (typeof sc.TS === 'number' && sc.TS > 0) return true;
  if (/mi-temps|half|quart|quarter|en cours|1ère|2ème|3ème|4ème|1st|2nd|3rd|4th/i.test(label)) return true;
  const s1 = typeof sc.FS?.S1 === 'number' ? sc.FS.S1 : 0;
  const s2 = typeof sc.FS?.S2 === 'number' ? sc.FS.S2 : 0;
  if ((s1 > 0 || s2 > 0) && (!m.S || m.S <= nowSec)) return true;
  return false;
}

interface CandidateSummary {
  raw: RawSportFixture;
  sportId: 1 | 3;
  sportLabel: 'Football' | 'Basketball';
  matchId: number;
  league: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo: string | null;
  awayLogo: string | null;
  kickoffUnix: number | null;
  isLive: boolean;
  minuteText: string;
  currentScore: string;
  priority: number;
  odds: {
    o1: number;
    ox: number;
    o2: number;
    o1x: number;
    o2x: number;
    overLine?: number;
    overOdd?: number;
    underOdd?: number;
  };
  defaultPick: {
    marketCategory: string;
    selection: string;
    odds: number;
    confidence: number;
    rationale: string;
  };
}

function extractFixtureOdds(m: RawSportFixture) {
  const res = {
    o1: 0,
    ox: 0,
    o2: 0,
    o1x: 0,
    o2x: 0,
    overLine: undefined as number | undefined,
    overOdd: undefined as number | undefined,
    underOdd: undefined as number | undefined,
  };
  if (!Array.isArray(m.E)) return res;
  for (const ev of m.E) {
    if (ev.G === 1) {
      if (ev.T === 1) res.o1 = ev.C;
      if (ev.T === 2) res.ox = ev.C;
      if (ev.T === 3) res.o2 = ev.C;
    } else if (ev.G === 8) {
      if (ev.T === 4) res.o1x = ev.C;
      if (ev.T === 6) res.o2x = ev.C;
    } else if (ev.G === 17) {
      if (ev.T === 9 && (!res.overOdd || (ev.P === 2.5 && res.overLine !== 2.5))) {
        res.overLine = ev.P;
        res.overOdd = ev.C;
      }
      if (ev.T === 10 && (!res.underOdd || (res.overLine !== undefined && ev.P === res.overLine))) {
        res.underOdd = ev.C;
      }
    }
  }
  return res;
}

function buildDefaultQuantitativePick(
  sportId: 1 | 3,
  homeTeam: string,
  awayTeam: string,
  odds: ReturnType<typeof extractFixtureOdds>
) {
  if (sportId === 1) {
    if (odds.o1 >= 1.38 && odds.o1 <= 2.05) {
      return {
        marketCategory: '1X2',
        selection: `Victoire ${homeTeam}`,
        odds: odds.o1,
        confidence: odds.o1 <= 1.65 ? 86 : 82,
        rationale: 'Avantage domicile et dynamique favorable confirmée par les cotes 1xBet du jour.',
      };
    }
    if (odds.o2 >= 1.38 && odds.o2 <= 2.05) {
      return {
        marketCategory: '1X2',
        selection: `Victoire ${awayTeam}`,
        odds: odds.o2,
        confidence: odds.o2 <= 1.65 ? 85 : 81,
        rationale: 'Supériorité statistique à l’extérieur validée sur les marchés 1xBet.',
      };
    }
    if (odds.overOdd && odds.overOdd >= 1.45 && odds.overOdd <= 2.15 && odds.overLine) {
      return {
        marketCategory: 'Total Buts',
        selection: `Plus de ${odds.overLine} buts`,
        odds: odds.overOdd,
        confidence: 83,
        rationale: 'Profil offensif élevé des deux équipes selon la ligne de buts 1xBet.',
      };
    }
    if (odds.o1x >= 1.25 && odds.o1x <= 1.75) {
      return {
        marketCategory: 'Double Chance',
        selection: `${homeTeam} ou Nul (1X)`,
        odds: odds.o1x,
        confidence: 87,
        rationale: 'Option sécurisée en Double Chance sur un duel équilibré à domicile.',
      };
    }
    if (odds.o2x >= 1.25 && odds.o2x <= 1.75) {
      return {
        marketCategory: 'Double Chance',
        selection: `Nul ou ${awayTeam} (X2)`,
        odds: odds.o2x,
        confidence: 86,
        rationale: 'Solidité défensive extérieure couverte par la Double Chance X2.',
      };
    }
    const fallbackOdd = odds.o1 > 1.1 ? odds.o1 : odds.o2 > 1.1 ? odds.o2 : 1.72;
    const favorAway = odds.o2 > 0 && (odds.o1 === 0 || odds.o2 < odds.o1);
    return {
      marketCategory: '1X2',
      selection: favorAway ? `Victoire ${awayTeam}` : `Victoire ${homeTeam}`,
      odds: Math.round(fallbackOdd * 100) / 100,
      confidence: 80,
      rationale: 'Sélection gratuite du jour basée sur l’équilibre des cotes 1xBet.',
    };
  }

  // Basketball (sportId === 3)
  if (odds.o1 >= 1.32 && odds.o1 <= 2.15) {
    return {
      marketCategory: 'Vainqueur (12)',
      selection: `Victoire ${homeTeam}`,
      odds: odds.o1,
      confidence: odds.o1 <= 1.6 ? 86 : 82,
      rationale: 'Supériorité au parquet et différentiel de cotes favorable en Basketball.',
    };
  }
  if (odds.o2 >= 1.32 && odds.o2 <= 2.15) {
    return {
      marketCategory: 'Vainqueur (12)',
      selection: `Victoire ${awayTeam}`,
      odds: odds.o2,
      confidence: odds.o2 <= 1.6 ? 85 : 81,
      rationale: 'Équipe visiteuse favorite sur les cotes 1xBet Basketball du jour.',
    };
  }
  if (odds.overOdd && odds.overOdd >= 1.5 && odds.overOdd <= 2.1 && odds.overLine) {
    return {
      marketCategory: 'Total Points',
      selection: `Plus de ${odds.overLine} points`,
      odds: odds.overOdd,
      confidence: 82,
      rationale: 'Cadence offensive élevée attendue autour de la ligne de points 1xBet.',
    };
  }
  const basketOdd = odds.o1 > 1.1 ? odds.o1 : odds.o2 > 1.1 ? odds.o2 : 1.68;
  const basketAwayFav = odds.o2 > 0 && (odds.o1 === 0 || odds.o2 < odds.o1);
  return {
    marketCategory: 'Vainqueur (12)',
    selection: basketAwayFav ? `Victoire ${awayTeam}` : `Victoire ${homeTeam}`,
    odds: Math.round(basketOdd * 100) / 100,
    confidence: 81,
    rationale: 'Sélection Basketball gratuite du jour basée sur les cotes officielles 1xBet.',
  };
}

function summarizeCandidates(
  matches: RawSportFixture[],
  sportId: 1 | 3,
  dateKey: string,
  nowSec: number,
  isLiveList: boolean
): CandidateSummary[] {
  const out: CandidateSummary[] = [];
  for (const m of matches) {
    if (!isValidRealFixture(m, sportId)) continue;
    const kickoffUnix = typeof m.S === 'number' && Number.isFinite(m.S) ? m.S : null;
    const kDate = getDateKeyFromUnix(kickoffUnix);
    const liveActive = isLiveList && hasLiveStarted(m, nowSec);

    // Exclude already-started matches from upcoming list
    if (!isLiveList && kickoffUnix !== null && kickoffUnix <= nowSec + 5 * 60) {
      continue;
    }

    const odds = extractFixtureOdds(m);
    const hasOdds = odds.o1 > 1 || odds.o2 > 1 || Boolean(odds.overOdd);
    let priority = 0;
    if (!isLiveList) priority += 40; // Prefer upcoming so users can analyze/bet before kickoff
    if (kDate === dateKey) priority += 200; // Strictly prefer today's match day
    else if (kickoffUnix && kickoffUnix <= nowSec + 36 * 3600) priority += 10;
    if (hasOdds) priority += 25;
    if (odds.o1 >= 1.35 && odds.o1 <= 2.15) priority += 10;
    if (odds.o2 >= 1.35 && odds.o2 <= 2.15) priority += 10;
    if (Array.isArray(m.O1IMG) && m.O1IMG.length > 0 && Array.isArray(m.O2IMG) && m.O2IMG.length > 0) {
      priority += 6;
    }

    const seconds = typeof m.SC?.TS === 'number' ? m.SC.TS : 0;
    const s1 = typeof m.SC?.FS?.S1 === 'number' ? m.SC.FS.S1 : 0;
    const s2 = typeof m.SC?.FS?.S2 === 'number' ? m.SC.FS.S2 : 0;
    const minuteText = liveActive
      ? seconds > 0
        ? `${Math.floor(seconds / 60)}'`
        : m.SC?.CPS || m.SC?.SLS || 'Live'
      : '';
    const currentScore = liveActive ? `${s1} - ${s2}` : '';

    const homeTeam = (m.O1 || 'Équipe 1').trim();
    const awayTeam = (m.O2 || 'Équipe 2').trim();

    out.push({
      raw: {
        ...m,
        SI: sportId,
        SN: sportId === 1 ? 'Football' : 'Basketball',
      },
      sportId,
      sportLabel: sportId === 1 ? 'Football' : 'Basketball',
      matchId: m.I,
      league: (m.L || (sportId === 1 ? 'Football' : 'Basketball')).trim(),
      homeTeam,
      awayTeam,
      homeLogo: toLogoUrl(m.O1IMG),
      awayLogo: toLogoUrl(m.O2IMG),
      kickoffUnix,
      isLive: liveActive,
      minuteText,
      currentScore,
      priority,
      odds,
      defaultPick: buildDefaultQuantitativePick(sportId, homeTeam, awayTeam, odds),
    });
  }
  return out;
}

function sanitizeCompactRawMatch(m: RawSportFixture, sportId: 1 | 3): Record<string, unknown> {
  return {
    I: m.I,
    SI: sportId,
    SN: sportId === 1 ? 'Football' : 'Basketball',
    L: m.L,
    LE: m.LE,
    O1: m.O1,
    O2: m.O2,
    O1E: m.O1E,
    O2E: m.O2E,
    O1IMG: Array.isArray(m.O1IMG) ? m.O1IMG.slice(0, 1) : undefined,
    O2IMG: Array.isArray(m.O2IMG) ? m.O2IMG.slice(0, 1) : undefined,
    S: m.S,
    WP: m.WP,
    SC: m.SC,
    E: Array.isArray(m.E) ? m.E.slice(0, 24) : undefined,
  };
}

function toFreePickRecord(
  candidate: CandidateSummary,
  override?: { marketCategory?: string; selection?: string; odds?: number; confidence?: number; rationale?: string }
): FreeDailyPickRecord {
  const oddsVal =
    typeof override?.odds === 'number' && Number.isFinite(override.odds) && override.odds >= 1.1 && override.odds <= 15
      ? Math.round(override.odds * 100) / 100
      : candidate.defaultPick.odds;
  const confVal =
    typeof override?.confidence === 'number' && Number.isFinite(override.confidence)
      ? Math.min(95, Math.max(70, Math.round(override.confidence)))
      : candidate.defaultPick.confidence;

  return {
    matchId: candidate.matchId,
    sportId: candidate.sportId,
    sportLabel: candidate.sportLabel,
    league: candidate.league,
    homeTeam: candidate.homeTeam,
    awayTeam: candidate.awayTeam,
    homeLogo: candidate.homeLogo,
    awayLogo: candidate.awayLogo,
    homeImages: Array.isArray(candidate.raw.O1IMG) ? candidate.raw.O1IMG.slice(0, 1) : undefined,
    awayImages: Array.isArray(candidate.raw.O2IMG) ? candidate.raw.O2IMG.slice(0, 1) : undefined,
    kickoffUnix: candidate.kickoffUnix,
    isLive: candidate.isLive,
    minuteText: candidate.minuteText || undefined,
    currentScore: candidate.currentScore || undefined,
    marketCategory: String(override?.marketCategory || candidate.defaultPick.marketCategory).slice(0, 60),
    selection: String(override?.selection || candidate.defaultPick.selection).slice(0, 120),
    odds: oddsVal,
    confidence: confVal,
    rationale: String(override?.rationale || candidate.defaultPick.rationale).slice(0, 240),
    rawMatch: sanitizeCompactRawMatch(candidate.raw, candidate.sportId),
  };
}

export async function generateFreeDailyPicks(params: {
  dateKey: string;
  footballUpcoming: RawSportFixture[];
  footballLive: RawSportFixture[];
  basketballUpcoming: RawSportFixture[];
  basketballLive: RawSportFixture[];
  excludedMatchIds?: Iterable<number>;
  excludedFixtureKeys?: Iterable<string>;
}): Promise<FreeDailyPicksRecord> {
  const nowSec = Math.floor(Date.now() / 1000);
  const excludedIds = new Set<number>(params.excludedMatchIds ?? []);
  const excludedPairs = new Set<string>(params.excludedFixtureKeys ?? []);

  const dedupeCandidates = (items: CandidateSummary[]) => {
    const byId = new Map<number, CandidateSummary>(
      Array.from(excludedIds).map((id) => [id, null as unknown as CandidateSummary])
    );
    const byPair = new Set<string>(excludedPairs);
    const sorted = [...items].sort(
      (a, b) => b.priority - a.priority || (a.kickoffUnix ?? 0) - (b.kickoffUnix ?? 0)
    );
    const out: CandidateSummary[] = [];
    for (const item of sorted) {
      if (byId.has(item.matchId)) continue;
      const pairKey = normalizeFreeFixtureKey(item.homeTeam, item.awayTeam);
      if (byPair.has(pairKey)) continue;
      byId.set(item.matchId, item);
      byPair.add(pairKey);
      out.push(item);
    }
    return out;
  };

  const allFootball = dedupeCandidates([
    ...summarizeCandidates(params.footballUpcoming, 1, params.dateKey, nowSec, false),
    ...summarizeCandidates(params.footballLive, 1, params.dateKey, nowSec, true),
  ]);
  const todayFootball = allFootball.filter((c) => getDateKeyFromUnix(c.kickoffUnix) === params.dateKey);
  const footballPool = (todayFootball.length >= 2 ? todayFootball : allFootball).slice(0, 14);

  const allBasketball = dedupeCandidates([
    ...summarizeCandidates(params.basketballUpcoming, 3, params.dateKey, nowSec, false),
    ...summarizeCandidates(params.basketballLive, 3, params.dateKey, nowSec, true),
  ]);
  const todayBasketball = allBasketball.filter((c) => getDateKeyFromUnix(c.kickoffUnix) === params.dateKey);
  const basketballPool = (todayBasketball.length >= 1 ? todayBasketball : allBasketball).slice(0, 10);

  let aiSelection: {
    footballPicks?: Array<{
      matchId: number;
      marketCategory: string;
      selection: string;
      odds: number;
      confidence: number;
      rationale: string;
    }>;
    basketballPick?: {
      matchId: number;
      marketCategory: string;
      selection: string;
      odds: number;
      confidence: number;
      rationale: string;
    };
  } | null = null;

  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey && (footballPool.length > 0 || basketballPool.length > 0)) {
    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { timeout: 12000, headers: { 'User-Agent': 'aistudio-build' } },
      });

      const promptLines = [
        `Date du jour : ${params.dateKey}.`,
        `Sélectionne automatiquement pour la rubrique GRATUIT en tête de l'accueil :`,
        `- EXACTEMENT ${Math.min(2, footballPool.length)} matchs de Football (les plus sûrs/clairs du jour)`,
        `- EXACTEMENT ${Math.min(1, basketballPool.length)} match de Basketball (le plus sûr/clair du jour)`,
        `Ne jamais inventer un match ou un matchId absent des listes ci-dessous.`,
        ``,
        `Football disponibles (${footballPool.length}) :`,
        ...footballPool.map(
          (f) =>
            `matchId=${f.matchId} | ${f.league} | ${f.homeTeam} vs ${f.awayTeam} | 1:${f.odds.o1 || '-'} X:${f.odds.ox || '-'} 2:${f.odds.o2 || '-'} | 1X:${f.odds.o1x || '-'}`
        ),
        ``,
        `Basketball disponibles (${basketballPool.length}) :`,
        ...basketballPool.map(
          (b) =>
            `matchId=${b.matchId} | ${b.league} | ${b.homeTeam} vs ${b.awayTeam} | 1:${b.odds.o1 || '-'} 2:${b.odds.o2 || '-'} | Total(${b.odds.overLine ?? '-'}): +${b.odds.overOdd ?? '-'} / -${b.odds.underOdd ?? '-'}`
        ),
      ];

      const freeModels: Array<{ model: string; thinking: ThinkingLevel }> = [
        { model: 'gemini-helium', thinking: ThinkingLevel.LOW },
        { model: 'gemini-3.5-flash-lite', thinking: ThinkingLevel.MINIMAL },
      ];
      const freeDeadlineMs = Date.now() + 15000;
      for (const cfg of freeModels) {
        const remainingMs = freeDeadlineMs - Date.now();
        if (remainingMs < 2500) break;
        try {
          const response = await ai.models.generateContent({
            model: cfg.model,
            contents: promptLines.join('\n'),
            config: {
              abortSignal: AbortSignal.timeout(Math.min(9500, remainingMs - 150)),
              systemInstruction:
                'Tu es un analyste sportif senior. Sélectionne exactement 2 matchs Football et 1 match Basketball réels (3 matchs gratuits par jour) pour le bloc Gratuit du jour. Réponds uniquement en JSON valide en français.',
              responseMimeType: 'application/json',
              thinkingConfig: { thinkingLevel: cfg.thinking },
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  footballPicks: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        matchId: { type: Type.INTEGER },
                        marketCategory: { type: Type.STRING },
                        selection: { type: Type.STRING },
                        odds: { type: Type.NUMBER },
                        confidence: { type: Type.INTEGER },
                        rationale: { type: Type.STRING },
                      },
                      required: ['matchId', 'marketCategory', 'selection', 'odds', 'confidence', 'rationale'],
                    },
                  },
                  basketballPick: {
                    type: Type.OBJECT,
                    properties: {
                      matchId: { type: Type.INTEGER },
                      marketCategory: { type: Type.STRING },
                      selection: { type: Type.STRING },
                      odds: { type: Type.NUMBER },
                      confidence: { type: Type.INTEGER },
                      rationale: { type: Type.STRING },
                    },
                    required: ['matchId', 'marketCategory', 'selection', 'odds', 'confidence', 'rationale'],
                  },
                },
                required: ['footballPicks'],
              },
            },
          });
          const rawText = (response.text ?? '').trim();
          if (rawText) {
            aiSelection = JSON.parse(rawText);
            break;
          }
        } catch {
          // Try next fast model or deterministic fallback
        }
      }
    } catch {
      // Deterministic quantitative 1xBet odds selection fallback below
    }
  }

  const footById = new Map(footballPool.map((c) => [c.matchId, c]));
  const footballPicks: FreeDailyPickRecord[] = [];
  const usedFootIds = new Set<number>();

  for (const item of aiSelection?.footballPicks ?? []) {
    const candidate = footById.get(Number(item.matchId));
    if (!candidate || usedFootIds.has(candidate.matchId)) continue;
    usedFootIds.add(candidate.matchId);
    footballPicks.push(toFreePickRecord(candidate, item));
    if (footballPicks.length >= 2) break;
  }
  for (const candidate of footballPool) {
    if (footballPicks.length >= 2) break;
    if (usedFootIds.has(candidate.matchId)) continue;
    usedFootIds.add(candidate.matchId);
    footballPicks.push(toFreePickRecord(candidate));
  }

  const basketById = new Map(basketballPool.map((c) => [c.matchId, c]));
  let basketballPick: FreeDailyPickRecord | null = null;
  if (aiSelection?.basketballPick) {
    const candidate = basketById.get(Number(aiSelection.basketballPick.matchId));
    if (candidate) {
      basketballPick = toFreePickRecord(candidate, aiSelection.basketballPick);
    }
  }
  if (!basketballPick && basketballPool.length > 0) {
    basketballPick = toFreePickRecord(basketballPool[0]);
  }

  return {
    version: FREE_DAILY_PICKS_VERSION,
    dateKey: params.dateKey,
    generatedAt: new Date().toISOString(),
    footballPicks,
    basketballPick,
  };
}

export function enrichFreeDailyPicksWithLiveState(
  record: FreeDailyPicksRecord,
  footballLive: RawSportFixture[],
  basketballLive: RawSportFixture[]
): FreeDailyPicksRecord {
  const nowSec = Math.floor(Date.now() / 1000);
  const footMap = new Map(footballLive.map((m) => [m.I, m]));
  const basketMap = new Map(basketballLive.map((m) => [m.I, m]));

  const refreshItem = (item: FreeDailyPickRecord, map: Map<number, RawSportFixture>): FreeDailyPickRecord => {
    const live = map.get(item.matchId);
    if (!live) return item;
    const isLive = hasLiveStarted(live, nowSec);
    const seconds = typeof live.SC?.TS === 'number' ? live.SC.TS : 0;
    const s1 = typeof live.SC?.FS?.S1 === 'number' ? live.SC.FS.S1 : 0;
    const s2 = typeof live.SC?.FS?.S2 === 'number' ? live.SC.FS.S2 : 0;
    return {
      ...item,
      isLive,
      minuteText: isLive
        ? seconds > 0
          ? `${Math.floor(seconds / 60)}'`
          : live.SC?.CPS || live.SC?.SLS || 'Live'
        : item.minuteText,
      currentScore: isLive ? `${s1} - ${s2}` : item.currentScore,
      rawMatch: sanitizeCompactRawMatch({ ...live, SI: item.sportId, SN: item.sportLabel }, item.sportId),
    };
  };

  return {
    ...record,
    footballPicks: record.footballPicks.map((p) => refreshItem(p, footMap)),
    basketballPick: record.basketballPick ? refreshItem(record.basketballPick, basketMap) : null,
  };
}
