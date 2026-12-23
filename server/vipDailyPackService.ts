import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  VIP_DAILY_PACK_VERSION,
  type AutoRecordedSignalRecord,
  type VipDailyExactScoreMatch,
  type VipDailyFifaMatch,
  type VipDailyFirstHalfMatch,
  type VipDailyPackRecord,
  type VipDailySafeMatch,
  type VipDailyTopFiveMatch,
  type VipHistoryRecord,
} from './radarStore.ts';

let hydrogenPackCooldownUntilMs = 0;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('Clé GEMINI_API_KEY non configurée sur le serveur.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 24000,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface VipScheduleInfo {
  dateKey: string;
  releaseHourLabel: string;
  isReleasedTime: boolean;
  nextReleaseAtMs: number;
}

/**
 * Daily VIP Premium pack releases every day starting at 10:30 UTC (GMT+0 / Mali local time),
 * strictly analyzing upcoming matches kicking off between 14:00 and 23:59 (excluding finished/morning matches).
 */
export function getVipScheduleInfo(now = new Date()): VipScheduleInfo {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const d = now.getUTCDate();
  const dateKey = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

  const currentMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  const releaseMinutes = 10 * 60 + 30; // 10:30
  const isReleasedTime = currentMinutes >= releaseMinutes;

  const todayReleaseMs = Date.UTC(y, m, d, 10, 30, 0, 0);
  const tomorrowReleaseMs = Date.UTC(y, m, d + 1, 10, 30, 0, 0);
  const nextReleaseAtMs = isReleasedTime ? tomorrowReleaseMs : todayReleaseMs;

  return {
    dateKey,
    releaseHourLabel: '10:30',
    isReleasedTime,
    nextReleaseAtMs,
  };
}

export interface RawFootballFixture {
  I: number;
  L?: string;
  O1?: string;
  O2?: string;
  O1IMG?: string[];
  O2IMG?: string[];
  S?: number;
  E?: Array<{ T: number; C: number; G: number; P?: number }>;
  SC?: {
    FS?: { S1?: number; S2?: number };
    TS?: number;
    TD?: number;
    SLS?: string;
    CPS?: string;
  };
}

const NON_GAMER_PAREN_RE =
  /^(femmes?|women|jeunesse|youth|amateur|reserves?|u\d+|19|20|21|23|b|ii|iii|esp|eng|bra|arg|ita|ger|fra|por|ned|bel|mex|usa|ksa|uae|qat|egy|mar|tun|alg|rsa|col|chi|uru|per|par|ecu|bol|ven|rj|sp|mg|rs|pr|ba|pe|ce|go|sc|df)$/i;

function hasGamerTag(teamName: string): boolean {
  const matches = teamName.match(/\(([^)]+)\)/g);
  if (!matches) return false;
  return matches.some((raw) => {
    const inner = raw.slice(1, -1).trim();
    if (!inner || NON_GAMER_PAREN_RE.test(inner)) return false;
    if (/virtual|esport|cyber/i.test(inner)) return true;
    return /^[a-z][a-z0-9_.-]{1,}$/.test(inner) || /\d{2,}$/.test(inner);
  });
}

function isRealFootballFixture(m: RawFootballFixture): boolean {
  if (!m?.I || !m.O1 || !m.O2) return false;
  const league = m.L || '';
  const teams = `${m.O1} ${m.O2}`;
  if (
    /statistiques|special|cartons|corners|tirs|fautes|hors-jeu|équipe\s*vs|équipes\s*vs|team\s*vs|teams\s*vs|vs\s*joueur|joueur\s*vs|alternatif|duels?\s*de\s*joueurs/i.test(
      league
    )
  ) {
    return false;
  }
  if (
    /esports?\s*battle|esoccer|virtual\s*ecomp|\bfifa\s*\d+|\bfc\s*2[4-9]\b|volta\s*daily|amateur\s*daily|cyber/i.test(
      league
    )
  ) {
    return false;
  }
  if (/\(\s*virtual[^)]*\)/i.test(teams)) return false;
  if (hasGamerTag(m.O1) && hasGamerTag(m.O2)) return false;
  return true;
}

function hasStartedOrFinished(
  m: RawFootballFixture,
  nowSec = Math.floor(Date.now() / 1000)
): boolean {
  const sc = m.SC;
  if (!sc) return false;
  if (sc.TD === -1) return false;
  const label = `${sc.SLS ?? ''} ${sc.CPS ?? ''}`;
  if (/début|avant|start|in \d|dans \d|antes|non commencé|attente/i.test(label)) return false;
  const startSec = typeof m.S === 'number' && Number.isFinite(m.S) ? m.S : 0;
  const s1 = typeof sc.FS?.S1 === 'number' ? sc.FS.S1 : 0;
  const s2 = typeof sc.FS?.S2 === 'number' ? sc.FS.S2 : 0;
  const hasActiveClockLabel = /mi-temps|half|termine|fin|en cours|1ère|2ème|1st|2nd/i.test(label);
  if (startSec > nowSec + 15 && s1 === 0 && s2 === 0 && !hasActiveClockLabel) return false;
  if (typeof sc.TS === 'number' && sc.TS > 0) return true;
  if (hasActiveClockLabel) return true;
  return false;
}

export function isValidFootballEveningWindow(kickoffUnix: number | null, nowSec: number): boolean {
  if (!kickoffUnix || !Number.isFinite(kickoffUnix)) return false;
  if (kickoffUnix <= nowSec + 15 * 60) return false; // Exclude finished, live, or imminent kickoffs
  const utcHour = new Date(kickoffUnix * 1000).getUTCHours();
  return utcHour >= 14 && utcHour <= 23; // Strictly 14:00 to 23:59 UTC/GMT
}

function toLogoUrl(images?: string[]): string | null {
  if (!Array.isArray(images) || images.length === 0) return null;
  const first = images[0];
  if (typeof first !== 'string' || !first.trim()) return null;
  const normalized = first.trim().replace(/^playerlogo\//i, '');
  return `https://v3.traincdn.com/sfiles/logo_teams/${encodeURIComponent(normalized)}`;
}

function summarizeFixture(m: RawFootballFixture, dateKey: string, nowSec: number) {
  const oddsMap = { o1: 0, ox: 0, o2: 0, o1x: 0, o12: 0, o2x: 0, over25: 0, under25: 0 };
  if (Array.isArray(m.E)) {
    for (const ev of m.E) {
      if (ev.G === 1) {
        if (ev.T === 1) oddsMap.o1 = ev.C;
        if (ev.T === 2) oddsMap.ox = ev.C;
        if (ev.T === 3) oddsMap.o2 = ev.C;
      } else if (ev.G === 8) {
        if (ev.T === 4) oddsMap.o1x = ev.C;
        if (ev.T === 5) oddsMap.o12 = ev.C;
        if (ev.T === 6) oddsMap.o2x = ev.C;
      } else if (ev.G === 17 && ev.P === 2.5) {
        if (ev.T === 9) oddsMap.over25 = ev.C;
        if (ev.T === 10) oddsMap.under25 = ev.C;
      }
    }
  }

  const kickoffUnix = typeof m.S === 'number' && Number.isFinite(m.S) ? m.S : null;
  let kDate = '';
  let priority = 1;
  if (kickoffUnix) {
    const d = new Date(kickoffUnix * 1000);
    kDate = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
      d.getUTCDate()
    ).padStart(2, '0')}`;
    if (kDate === dateKey) priority += 200;
    else priority += 10;
    if (kickoffUnix >= nowSec && kickoffUnix <= nowSec + 18 * 3600) priority += 12;
  }
  const hasStrongOdds = oddsMap.o1 > 0 && oddsMap.o2 > 0;
  if (hasStrongOdds) priority += 8;

  const kickoffLabel = kickoffUnix
    ? new Date(kickoffUnix * 1000).toISOString().slice(11, 16) + ' UTC'
    : '14:00-23:00';

  return {
    matchId: m.I,
    league: m.L || 'Football',
    homeTeam: m.O1 || 'Équipe 1',
    awayTeam: m.O2 || 'Équipe 2',
    homeLogo: toLogoUrl(m.O1IMG),
    awayLogo: toLogoUrl(m.O2IMG),
    kickoffUnix,
    kDate,
    kickoffLabel,
    priority,
    oddsMap,
    oddsSummary: `1:${oddsMap.o1 || '-'} X:${oddsMap.ox || '-'} 2:${oddsMap.o2 || '-'} | 1X:${oddsMap.o1x || '-'} 2X:${oddsMap.o2x || '-'} | +2.5:${oddsMap.over25 || '-'} -2.5:${oddsMap.under25 || '-'}`,
  };
}

export function normalizeFixtureKey(home: string, away: string): string {
  const clean = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '');
  return `${clean(home)}::${clean(away)}`;
}

type SummarizedFixture = ReturnType<typeof summarizeFixture>;

function buildQuantitativeFallbackRawPack(
  pool: SummarizedFixture[],
  fifaPool: SummarizedFixture[]
) {
  const exactScoreMatches = pool.slice(0, 3).map((c) => {
    const { o1, o2, over25 } = c.oddsMap;
    const isHighTotal = over25 > 0 && over25 <= 1.85;
    let primaryScore = '2 - 1';
    let secondaryScore = '1 - 1';
    if (o1 > 0 && (o2 === 0 || o1 <= o2 * 0.78)) {
      primaryScore = isHighTotal ? '2 - 1' : '2 - 0';
      secondaryScore = isHighTotal ? '3 - 1' : '1 - 0';
    } else if (o2 > 0 && (o1 === 0 || o2 <= o1 * 0.78)) {
      primaryScore = isHighTotal ? '1 - 2' : '0 - 2';
      secondaryScore = isHighTotal ? '1 - 3' : '0 - 1';
    } else if (isHighTotal) {
      primaryScore = '2 - 1';
      secondaryScore = '2 - 2';
    }
    return {
      matchId: c.matchId,
      primaryScore,
      primaryOdds: 8.2,
      primaryConfidence: 77,
      secondaryScore,
      secondaryOdds: 10.5,
      secondaryConfidence: 69,
      overallConfidence: 82,
      rationale: 'Projection basée sur les cotes 1xBet en cours et la dynamique offensive.',
    };
  });

  const htPool = pool.length > 3 ? pool.slice(3, 5) : pool.slice(0, 2);
  const firstHalfExactMatches = htPool.map((c) => {
    const { o1, o2 } = c.oddsMap;
    const altScore = o2 > 0 && (o1 === 0 || o2 < o1) ? '0 - 1' : '1 - 0';
    return {
      matchId: c.matchId,
      exactScore: '0 - 0',
      altScore,
      odds: 2.7,
      confidence: 78,
      rationale: 'Équilibre défensif attendu sur la première période selon les cotes 1xBet.',
    };
  });

  const topFiveMatches = pool.slice(0, 5).map((c) => {
    const { o1, o2, o1x, o2x, over25, under25 } = c.oddsMap;
    let marketCategory = '1X2';
    let selection = `Victoire ${c.homeTeam}`;
    let odds = 1.75;

    if (o1 >= 1.35 && o1 <= 1.95) {
      marketCategory = '1X2';
      selection = `Victoire ${c.homeTeam}`;
      odds = o1;
    } else if (o2 >= 1.35 && o2 <= 1.95) {
      marketCategory = '1X2';
      selection = `Victoire ${c.awayTeam}`;
      odds = o2;
    } else if (over25 >= 1.45 && over25 <= 2.15) {
      marketCategory = 'Total Buts';
      selection = 'Plus de 2.5 buts';
      odds = over25;
    } else if (under25 >= 1.45 && under25 <= 2.15) {
      marketCategory = 'Total Buts';
      selection = 'Moins de 2.5 buts';
      odds = under25;
    } else if (o1x >= 1.25 && o1x <= 1.65) {
      marketCategory = 'Double Chance';
      selection = `${c.homeTeam} ou Nul (1X)`;
      odds = o1x;
    } else if (o2x >= 1.25 && o2x <= 1.65) {
      marketCategory = 'Double Chance';
      selection = `Nul ou ${c.awayTeam} (X2)`;
      odds = o2x;
    } else if (o2 > 0 && (o1 === 0 || o2 < o1)) {
      marketCategory = '1X2';
      selection = `Victoire ${c.awayTeam}`;
      odds = clampOdds(o2, 1.35, 3.5, 1.75);
    } else if (o1 > 0) {
      marketCategory = '1X2';
      selection = `Victoire ${c.homeTeam}`;
      odds = clampOdds(o1, 1.35, 3.5, 1.75);
    }

    return {
      matchId: c.matchId,
      marketCategory,
      selection,
      odds,
      confidence: 85,
      rationale: 'Option unique sélectionnée sur le marché le plus cohérent des cotes 1xBet.',
    };
  });

  let safePick:
    | {
        matchId: number;
        marketCategory: string;
        selection: string;
        odds: number;
        confidence: number;
        rationale: string;
      }
    | undefined;

  if (pool.length > 0) {
    let bestScore = Number.POSITIVE_INFINITY;
    for (const c of pool) {
      const candidates = [
        { cat: '1X2', sel: `Victoire ${c.homeTeam}`, odds: c.oddsMap.o1 },
        { cat: '1X2', sel: `Victoire ${c.awayTeam}`, odds: c.oddsMap.o2 },
        { cat: 'Total Buts', sel: 'Plus de 2.5 buts', odds: c.oddsMap.over25 },
        { cat: 'Total Buts', sel: 'Moins de 2.5 buts', odds: c.oddsMap.under25 },
        { cat: 'Double Chance', sel: `${c.homeTeam} ou Nul (1X)`, odds: c.oddsMap.o1x },
        { cat: 'Double Chance', sel: `Nul ou ${c.awayTeam} (X2)`, odds: c.oddsMap.o2x },
      ];
      for (const opt of candidates) {
        if (opt.odds >= 1.5 && opt.odds <= 2.05) {
          const dist = Math.abs(opt.odds - 1.62);
          if (dist < bestScore) {
            bestScore = dist;
            safePick = {
              matchId: c.matchId,
              marketCategory: opt.cat,
              selection: opt.sel,
              odds: opt.odds,
              confidence: 90,
              rationale: 'Sélection haute sécurité validée avec cote ≥ 1.50 sur les cotes 1xBet.',
            };
          }
        }
      }
    }
    if (!safePick) {
      const first = pool[0];
      const favorHome = first.oddsMap.o1 === 0 || (first.oddsMap.o2 > 0 && first.oddsMap.o1 <= first.oddsMap.o2);
      safePick = {
        matchId: first.matchId,
        marketCategory: 'Combo · Safe ⭐️',
        selection: favorHome
          ? `${first.homeTeam} ou Nul & +1.5 buts`
          : `Nul ou ${first.awayTeam} & +1.5 buts`,
        odds: 1.58,
        confidence: 89,
        rationale: 'Sélection haute sécurité validée avec cote minimum 1.50 sur le programme du jour.',
      };
    }
  }

  const fifaUpcomingMatches = fifaPool.slice(0, 3).map((c) => {
    const { o1, o2, over25 } = c.oddsMap;
    let marketCategory = 'Total Buts';
    let selection = 'Plus de 2.5 buts';
    let odds = over25 >= 1.35 && over25 <= 2.4 ? over25 : 1.72;
    let exactScore = '2 - 1';

    if (o1 >= 1.4 && o1 <= 1.95) {
      marketCategory = '1X2';
      selection = `Victoire ${c.homeTeam}`;
      odds = o1;
      exactScore = '2 - 1';
    } else if (o2 >= 1.4 && o2 <= 1.95) {
      marketCategory = '1X2';
      selection = `Victoire ${c.awayTeam}`;
      odds = o2;
      exactScore = '1 - 2';
    }

    return {
      matchId: c.matchId,
      marketCategory,
      selection,
      exactScore,
      odds,
      confidence: 83,
      rationale: 'Option ciblée sur la cadence offensive de ce duel FIFA Virtuel à venir.',
    };
  });

  return {
    exactScoreMatches,
    firstHalfExactMatches,
    topFiveMatches,
    safePick,
    fifaUpcomingMatches,
  };
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function clampOdds(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
}

export async function generateVipDailyPackWithGemini(params: {
  dateKey: string;
  upcomingMatches: RawFootballFixture[];
  fifaUpcomingMatches?: RawFootballFixture[];
  excludedMatchIds?: Iterable<number>;
  excludedFixtureKeys?: Iterable<string>;
}): Promise<VipDailyPackRecord> {
  const nowSec = Math.floor(Date.now() / 1000);
  const externalExcludedIds = new Set<number>(params.excludedMatchIds ?? []);
  const externalExcludedKeys = new Set<string>(params.excludedFixtureKeys ?? []);

  // 1) Football strictly upcoming (never started/finished), strictly 14:00 - 23:59 UTC, same match day prioritized
  const seenIds = new Set<number>(externalExcludedIds);
  const seenFixtures = new Set<string>(externalExcludedKeys);
  const poolRaw: Array<ReturnType<typeof summarizeFixture>> = [];

  for (const m of params.upcomingMatches) {
    if (!isRealFootballFixture(m) || hasStartedOrFinished(m) || seenIds.has(m.I)) continue;
    const kickoffUnix = typeof m.S === 'number' && Number.isFinite(m.S) ? m.S : null;
    if (!isValidFootballEveningWindow(kickoffUnix, nowSec)) continue;
    const fixKey = normalizeFixtureKey(String(m.O1), String(m.O2));
    if (seenFixtures.has(fixKey)) continue;
    seenIds.add(m.I);
    seenFixtures.add(fixKey);
    poolRaw.push(summarizeFixture(m, params.dateKey, nowSec));
  }

  poolRaw.sort((a, b) => b.priority - a.priority || (a.kickoffUnix ?? 0) - (b.kickoffUnix ?? 0));
  const todayPool = poolRaw.filter((c) => c.kDate === params.dateKey);
  const pool = (todayPool.length >= 11 ? todayPool : poolRaw).slice(0, 28);

  // 2) FIFA Virtuel À Venir strictly pre-start unstarted matches
  const fifaIds = new Set<number>();
  const fifaPoolRaw: Array<ReturnType<typeof summarizeFixture>> = [];
  for (const m of params.fifaUpcomingMatches ?? []) {
    if (!m?.I || !m.O1 || !m.O2 || hasStartedOrFinished(m) || fifaIds.has(m.I)) continue;
    const kickoffUnix = typeof m.S === 'number' && Number.isFinite(m.S) ? m.S : null;
    if (kickoffUnix !== null && kickoffUnix <= nowSec + 45) continue;
    fifaIds.add(m.I);
    fifaPoolRaw.push(summarizeFixture(m, params.dateKey, nowSec));
  }
  fifaPoolRaw.sort((a, b) => (a.kickoffUnix ?? Number.MAX_SAFE_INTEGER) - (b.kickoffUnix ?? Number.MAX_SAFE_INTEGER));
  const fifaPool = fifaPoolRaw.slice(0, 14);

  if (pool.length < 1 && fifaPool.length < 1) {
    throw new Error(
      'Aucun match Football (14h–23h à venir) ni match FIFA Virtuel à venir disponible pour le moment.'
    );
  }

  const systemInstruction = [
    'Tu es un analyste quantitatif football et FIFA Virtuel senior (niveau VIP Premium Radar Match).',
    'À partir EXCLUSIVEMENT des matchs réels à venir fournis (matchId exact), produis le Pack VIP Premium Quotidien structuré en français.',
    'Ne jamais inventer de match, d’équipe ni de matchId absent de la liste.',
    'Tous les matchs Football fournis sont strictement dans le créneau 14h–23h à venir (aucun match terminé ou commencé).',
    'Toutes les probabilités, confiances et cotes doivent être réalistes et cohérentes avec les cotes 1xBet réelles fournies.',
    'Réponds uniquement en JSON valide conforme au schéma.',
  ].join(' ');

  const promptLines = [
    `Date du Pack VIP Premium : ${params.dateKey} (publication quotidienne après 10:30 · matchs 14h à 23h uniquement).`,
    `Construis le Pack VIP Premium complet :`,
    ``,
  ];

  if (pool.length > 0) {
    promptLines.push(
      `1) exactScoreMatches : EXACTEMENT ${Math.min(3, pool.length)} matchs de football (14h-23h) très bien réfléchis pour Score Exact final.`,
      `   - Chaque match propose 2 Scores Exacts à forte probabilité/valeur (primaryScore et secondaryScore, ex: "2 - 1" et "3 - 1", ou "2 - 0" et "3 - 0", ou "2 - 2" / "3 - 2").`,
      `   - Fournis primaryOdds, primaryConfidence (60-88), secondaryOdds, secondaryConfidence (55-82), overallConfidence (75-92) et une justification tactique concise.`,
      ``,
      `2) firstHalfExactMatches : EXACTEMENT ${Math.min(2, pool.length)} matchs (14h-23h) très bien réfléchis pour Score Exact 1ère Mi-temps.`,
      `   - Privilégie "0 - 0" lorsque la solidité défensive / fermeture tactique domine en 1ère MT (avec altScore comme "1 - 0" ou "0 - 1"), ou le score exact HT le plus élevé/cohérent.`,
      `   - Fournis odds, confidence (68-90) et justification 1ère MT.`,
      ``,
      `3) topFiveMatches : EXACTEMENT ${Math.min(5, pool.length)} Top matchs VIP (14h-23h).`,
      `   - RÈGLE STRICTE : UNE SEULE OPTION DE PRÉDICTION PAR MATCH (ne donne pas plusieurs marchés pour un même match).`,
      `   - Choisis l'unique meilleure option la plus fiable et rentable parmi : "1X2", "Total Buts", "BTTS", "Cartons jaunes", "Corners (4.5/5.5/6.5)", "Fautes", "Handicap", "Équipe & Total Buts (0.5/1.5/2.5)", ou "Équipe 1X2 & Corners (4.5/5.5/6.5)".`,
      `   - Fournis marketCategory, selection (ex: "Victoire [Équipe] & Plus de 4.5 corners" ou "[Équipe] · Plus de 1.5 buts"), odds, confidence (78-95) et rationale concis.`,
      ``,
      `4) safePick : EXACTEMENT 1 match SAFE ⭐️ ultra-réfléchi (14h-23h).`,
      `   - La cote DOIT être au minimum 1.50 (cible idéale entre 1.50 et 2.15, jamais en dessous de 1.50).`,
      `   - Sélection très solide avec confiance élevée (86-96%) et explication claire.`,
      ``
    );
  }

  if (fifaPool.length > 0) {
    promptLines.push(
      `5) fifaUpcomingMatches : EXACTEMENT ${Math.min(3, fifaPool.length)} matchs FIFA Virtuel à venir (liste FIFA ci-dessous).`,
      `   - Pour chaque match FIFA à venir, donne UNE SEULE OPTION de prédiction principale (marketCategory, selection), un exactScore estimé (ex: "2 - 1" ou "3 - 2"), odds, confidence (74-92) et rationale court.`,
      ``
    );
  }

  promptLines.push(
    `RÈGLE ABSOLUE : Chaque matchId ne peut être sélectionné QU'UNE SEULE FOIS dans tout le pack du jour (aucun doublon entre Safe, Scores Exacts, 1ère MT et Top 5).`,
    ``,
    `Matchs Football à venir 14h–23h disponibles (${pool.length}) :`,
    ...(pool.length > 0
      ? pool.map(
          (c) =>
            `matchId=${c.matchId} | ${c.kickoffLabel} | ${c.league} | ${c.homeTeam} vs ${c.awayTeam} | Cotes(${c.oddsSummary})`
        )
      : ['Aucun match Football 14h–23h dans cette liste.']),
    ``,
    `Matchs FIFA Virtuel à venir disponibles (${fifaPool.length}) :`,
    ...(fifaPool.length > 0
      ? fifaPool.map(
          (c) =>
            `matchId=${c.matchId} | ${c.kickoffLabel} | ${c.league} | ${c.homeTeam} vs ${c.awayTeam} | Cotes(${c.oddsSummary})`
        )
      : ['Aucun match FIFA Virtuel à venir dans cette liste.'])
  );

  const prompt = promptLines.join('\n');

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      exactScoreMatches: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            matchId: { type: Type.INTEGER },
            primaryScore: { type: Type.STRING },
            primaryOdds: { type: Type.NUMBER },
            primaryConfidence: { type: Type.INTEGER },
            secondaryScore: { type: Type.STRING },
            secondaryOdds: { type: Type.NUMBER },
            secondaryConfidence: { type: Type.INTEGER },
            overallConfidence: { type: Type.INTEGER },
            rationale: { type: Type.STRING },
          },
          required: [
            'matchId',
            'primaryScore',
            'primaryOdds',
            'primaryConfidence',
            'secondaryScore',
            'secondaryOdds',
            'secondaryConfidence',
            'overallConfidence',
            'rationale',
          ],
        },
      },
      firstHalfExactMatches: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            matchId: { type: Type.INTEGER },
            exactScore: { type: Type.STRING },
            altScore: { type: Type.STRING },
            odds: { type: Type.NUMBER },
            confidence: { type: Type.INTEGER },
            rationale: { type: Type.STRING },
          },
          required: ['matchId', 'exactScore', 'altScore', 'odds', 'confidence', 'rationale'],
        },
      },
      topFiveMatches: {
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
      safePick: {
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
      fifaUpcomingMatches: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            matchId: { type: Type.INTEGER },
            marketCategory: { type: Type.STRING },
            selection: { type: Type.STRING },
            exactScore: { type: Type.STRING },
            odds: { type: Type.NUMBER },
            confidence: { type: Type.INTEGER },
            rationale: { type: Type.STRING },
          },
          required: [
            'matchId',
            'marketCategory',
            'selection',
            'exactScore',
            'odds',
            'confidence',
            'rationale',
          ],
        },
      },
    },
    required: [
      'exactScoreMatches',
      'firstHalfExactMatches',
      'topFiveMatches',
      'safePick',
      'fifaUpcomingMatches',
    ],
  };

  interface RawPackResponse {
    exactScoreMatches?: Array<{
      matchId: number;
      primaryScore: string;
      primaryOdds: number;
      primaryConfidence: number;
      secondaryScore: string;
      secondaryOdds: number;
      secondaryConfidence: number;
      overallConfidence: number;
      rationale: string;
    }>;
    firstHalfExactMatches?: Array<{
      matchId: number;
      exactScore: string;
      altScore: string;
      odds: number;
      confidence: number;
      rationale: string;
    }>;
    topFiveMatches?: Array<{
      matchId: number;
      marketCategory: string;
      selection: string;
      odds: number;
      confidence: number;
      rationale: string;
    }>;
    safePick?: {
      matchId: number;
      marketCategory: string;
      selection: string;
      odds: number;
      confidence: number;
      rationale: string;
    };
    fifaUpcomingMatches?: Array<{
      matchId: number;
      marketCategory: string;
      selection: string;
      exactScore: string;
      odds: number;
      confidence: number;
      rationale: string;
    }>;
  }

  let parsedRaw: RawPackResponse | null = null;

  try {
    const ai = getAiClient();
    const nowMs = Date.now();
    const deadlineMs = nowMs + 24000;
    const modelsToTry: Array<{ name: string; thinking: ThinkingLevel; delayMs: number }> =
      nowMs < hydrogenPackCooldownUntilMs
        ? [
            { name: 'gemini-helium', thinking: ThinkingLevel.LOW, delayMs: 0 },
            { name: 'gemini-helium', thinking: ThinkingLevel.MINIMAL, delayMs: 120 },
            { name: 'gemini-3.5-flash-lite', thinking: ThinkingLevel.MINIMAL, delayMs: 120 },
          ]
        : [
            { name: 'gemini-helium', thinking: ThinkingLevel.LOW, delayMs: 0 },
            { name: 'gemini-4-hydrogen', thinking: ThinkingLevel.LOW, delayMs: 120 },
            { name: 'gemini-3.5-flash-lite', thinking: ThinkingLevel.MINIMAL, delayMs: 120 },
          ];

    for (const modelCfg of modelsToTry) {
      const remainingBeforeDelay = deadlineMs - Date.now();
      if (remainingBeforeDelay < 2500) break;
      if (modelCfg.delayMs > 0) {
        await new Promise((r) => setTimeout(r, Math.min(modelCfg.delayMs, Math.max(0, remainingBeforeDelay - 2500))));
      }
      const remainingMs = deadlineMs - Date.now();
      if (remainingMs < 2500) break;
      const attemptTimeoutMs = Math.max(2500, Math.min(13000, remainingMs - 200));
      try {
        const response = await ai.models.generateContent({
          model: modelCfg.name,
          contents: prompt,
          config: {
            abortSignal: AbortSignal.timeout(attemptTimeoutMs),
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema,
            thinkingConfig: { thinkingLevel: modelCfg.thinking },
          },
        });
        const text = (response.text ?? '').trim();
        if (!text) throw new Error('Réponse vide du modèle.');
        const candidate = JSON.parse(text) as RawPackResponse;
        const hasFootball =
          pool.length === 0 ||
          ((candidate.exactScoreMatches?.length ?? 0) > 0 &&
            (candidate.topFiveMatches?.length ?? 0) > 0);
        const hasFifa = fifaPool.length === 0 || (candidate.fifaUpcomingMatches?.length ?? 0) > 0;
        if (candidate && hasFootball && hasFifa) {
          parsedRaw = candidate;
          break;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          modelCfg.name === 'gemini-4-hydrogen' &&
          /429|503|504|RESOURCE_EXHAUSTED|UNAVAILABLE|high demand|timeout|aborted|abort|DEADLINE_EXCEEDED/i.test(
            msg
          )
        ) {
          hydrogenPackCooldownUntilMs = Date.now() + 10 * 60 * 1000;
        }
      }
    }
  } catch {
    // Fallback to quantitative 1xBet odds analysis below
  }

  if (!parsedRaw) {
    parsedRaw = buildQuantitativeFallbackRawPack(pool, fifaPool);
  }

  const byId = new Map(pool.map((c) => [c.matchId, c]));
  const fifaById = new Map(fifaPool.map((c) => [c.matchId, c]));
  const fallbackRaw = buildQuantitativeFallbackRawPack(pool, fifaPool);

  // Enforce strict daily uniqueness across ALL Football sections (1 match = 1 selection max per day)
  const usedFootIds = new Set<number>(externalExcludedIds);
  const usedFootPairs = new Set<string>(externalExcludedKeys);

  const isFootAvailable = (info: SummarizedFixture | undefined | null): info is SummarizedFixture => {
    if (!info) return false;
    if (usedFootIds.has(info.matchId)) return false;
    const pairKey = normalizeFixtureKey(info.homeTeam, info.awayTeam);
    return !usedFootPairs.has(pairKey);
  };

  const claimFootCandidate = (info: SummarizedFixture | undefined | null): SummarizedFixture | null => {
    if (!isFootAvailable(info)) return null;
    usedFootIds.add(info.matchId);
    usedFootPairs.add(normalizeFixtureKey(info.homeTeam, info.awayTeam));
    return info;
  };

  const buildFallbackExact = (info: SummarizedFixture): VipDailyExactScoreMatch => {
    const { o1, o2, over25 } = info.oddsMap;
    const isHighTotal = over25 > 0 && over25 <= 1.85;
    let primaryScore = '2 - 1';
    let secondaryScore = '1 - 1';
    if (o1 > 0 && (o2 === 0 || o1 <= o2 * 0.78)) {
      primaryScore = isHighTotal ? '2 - 1' : '2 - 0';
      secondaryScore = isHighTotal ? '3 - 1' : '1 - 0';
    } else if (o2 > 0 && (o1 === 0 || o2 <= o1 * 0.78)) {
      primaryScore = isHighTotal ? '1 - 2' : '0 - 2';
      secondaryScore = isHighTotal ? '1 - 3' : '0 - 1';
    } else if (isHighTotal) {
      primaryScore = '2 - 1';
      secondaryScore = '2 - 2';
    }
    return {
      matchId: info.matchId,
      league: info.league,
      homeTeam: info.homeTeam,
      awayTeam: info.awayTeam,
      homeLogo: info.homeLogo,
      awayLogo: info.awayLogo,
      kickoffUnix: info.kickoffUnix,
      primaryScore,
      primaryOdds: 8.2,
      primaryConfidence: 77,
      secondaryScore,
      secondaryOdds: 10.5,
      secondaryConfidence: 69,
      overallConfidence: 82,
      rationale: 'Projection basée sur le différentiel offensif et les cotes 1xBet.',
    };
  };

  const buildFallbackTop5 = (info: SummarizedFixture): VipDailyTopFiveMatch => {
    const { o1, o2, o1x, o2x, over25, under25 } = info.oddsMap;
    let marketCategory = '1X2';
    let selection = `Victoire ${info.homeTeam}`;
    let odds = 1.75;
    if (o1 >= 1.35 && o1 <= 1.95) {
      marketCategory = '1X2';
      selection = `Victoire ${info.homeTeam}`;
      odds = o1;
    } else if (o2 >= 1.35 && o2 <= 1.95) {
      marketCategory = '1X2';
      selection = `Victoire ${info.awayTeam}`;
      odds = o2;
    } else if (over25 >= 1.45 && over25 <= 2.15) {
      marketCategory = 'Total Buts';
      selection = 'Plus de 2.5 buts';
      odds = over25;
    } else if (under25 >= 1.45 && under25 <= 2.15) {
      marketCategory = 'Total Buts';
      selection = 'Moins de 2.5 buts';
      odds = under25;
    } else if (o1x >= 1.25 && o1x <= 1.65) {
      marketCategory = 'Double Chance';
      selection = `${info.homeTeam} ou Nul (1X)`;
      odds = o1x;
    } else if (o2x >= 1.25 && o2x <= 1.65) {
      marketCategory = 'Double Chance';
      selection = `Nul ou ${info.awayTeam} (X2)`;
      odds = o2x;
    } else if (o2 > 0 && (o1 === 0 || o2 < o1)) {
      marketCategory = '1X2';
      selection = `Victoire ${info.awayTeam}`;
      odds = clampOdds(o2, 1.35, 3.5, 1.75);
    } else if (o1 > 0) {
      marketCategory = '1X2';
      selection = `Victoire ${info.homeTeam}`;
      odds = clampOdds(o1, 1.35, 3.5, 1.75);
    }
    return {
      matchId: info.matchId,
      league: info.league,
      homeTeam: info.homeTeam,
      awayTeam: info.awayTeam,
      homeLogo: info.homeLogo,
      awayLogo: info.awayLogo,
      kickoffUnix: info.kickoffUnix,
      marketCategory,
      selection,
      odds,
      confidence: 85,
      rationale: 'Option unique retenue pour sa solidité sur les cotes 1xBet.',
    };
  };

  // 1) Select 1 Safe ⭐️ Match FIRST so it never duplicates Exact/HT/Top5
  const rawSafe = parsedRaw.safePick ?? fallbackRaw.safePick;
  let safeInfo = claimFootCandidate(rawSafe ? byId.get(Number(rawSafe.matchId)) : null);
  let safePick: VipDailySafeMatch | null = null;
  if (safeInfo) {
    safePick = {
      matchId: safeInfo.matchId,
      league: safeInfo.league,
      homeTeam: safeInfo.homeTeam,
      awayTeam: safeInfo.awayTeam,
      homeLogo: safeInfo.homeLogo,
      awayLogo: safeInfo.awayLogo,
      kickoffUnix: safeInfo.kickoffUnix,
      marketCategory: String(rawSafe?.marketCategory || 'Safe ⭐️ · Combo / 1X2').trim().slice(0, 80),
      selection: String(rawSafe?.selection || `${safeInfo.homeTeam} ou Nul & +1.5 buts`).trim().slice(0, 140),
      odds: clampOdds(rawSafe?.odds, 1.5, 3.2, 1.62),
      confidence: clampInt(rawSafe?.confidence, 85, 96, 91),
      rationale: String(
        rawSafe?.rationale ||
          'Sélection haute sécurité avec cote minimum 1.50 validée sur les statistiques du jour.'
      ).slice(0, 300),
    };
  } else {
    const fallbackSafeCand = pool.find((c) => isFootAvailable(c));
    safeInfo = claimFootCandidate(fallbackSafeCand);
    if (safeInfo) {
      const favorHome =
        safeInfo.oddsMap.o1 === 0 ||
        (safeInfo.oddsMap.o2 > 0 && safeInfo.oddsMap.o1 <= safeInfo.oddsMap.o2);
      safePick = {
        matchId: safeInfo.matchId,
        league: safeInfo.league,
        homeTeam: safeInfo.homeTeam,
        awayTeam: safeInfo.awayTeam,
        homeLogo: safeInfo.homeLogo,
        awayLogo: safeInfo.awayLogo,
        kickoffUnix: safeInfo.kickoffUnix,
        marketCategory: 'Combo · Safe ⭐️',
        selection: favorHome
          ? `${safeInfo.homeTeam} ou Nul & +1.5 buts`
          : `Nul ou ${safeInfo.awayTeam} & +1.5 buts`,
        odds: 1.58,
        confidence: 89,
        rationale: 'Sélection haute sécurité validée avec cote minimum 1.50 sur le programme du jour.',
      };
    }
  }

  // 2) 3 Exact Score Matches (strictly unique matches)
  const exactScoreMatches: VipDailyExactScoreMatch[] = [];
  for (const item of parsedRaw.exactScoreMatches ?? []) {
    const info = claimFootCandidate(byId.get(Number(item.matchId)));
    if (!info) continue;
    exactScoreMatches.push({
      matchId: info.matchId,
      league: info.league,
      homeTeam: info.homeTeam,
      awayTeam: info.awayTeam,
      homeLogo: info.homeLogo,
      awayLogo: info.awayLogo,
      kickoffUnix: info.kickoffUnix,
      primaryScore: String(item.primaryScore || '2 - 1').trim().slice(0, 20),
      primaryOdds: clampOdds(item.primaryOdds, 4.0, 45.0, 8.2),
      primaryConfidence: clampInt(item.primaryConfidence, 55, 92, 76),
      secondaryScore: String(item.secondaryScore || '3 - 1').trim().slice(0, 20),
      secondaryOdds: clampOdds(item.secondaryOdds, 4.5, 60.0, 11.5),
      secondaryConfidence: clampInt(item.secondaryConfidence, 48, 88, 68),
      overallConfidence: clampInt(item.overallConfidence, 70, 94, 82),
      rationale: String(
        item.rationale || 'Projection basée sur le différentiel offensif et les cotes 1xBet.'
      ).slice(0, 260),
    });
    if (exactScoreMatches.length >= 3) break;
  }
  while (exactScoreMatches.length < 3) {
    const info = claimFootCandidate(pool.find((c) => isFootAvailable(c)));
    if (!info) break;
    exactScoreMatches.push(buildFallbackExact(info));
  }

  // 3) 2 First Half Exact Score Matches (strictly unique matches)
  const firstHalfExactMatches: VipDailyFirstHalfMatch[] = [];
  for (const item of parsedRaw.firstHalfExactMatches ?? []) {
    const info = claimFootCandidate(byId.get(Number(item.matchId)));
    if (!info) continue;
    firstHalfExactMatches.push({
      matchId: info.matchId,
      league: info.league,
      homeTeam: info.homeTeam,
      awayTeam: info.awayTeam,
      homeLogo: info.homeLogo,
      awayLogo: info.awayLogo,
      kickoffUnix: info.kickoffUnix,
      exactScore: String(item.exactScore || '0 - 0').trim().slice(0, 20),
      altScore: String(item.altScore || '1 - 0').trim().slice(0, 20),
      odds: clampOdds(item.odds, 2.0, 18.0, 2.75),
      confidence: clampInt(item.confidence, 62, 93, 79),
      rationale: String(
        item.rationale || 'Rythme prudent attendu sur les 45 premières minutes.'
      ).slice(0, 260),
    });
    if (firstHalfExactMatches.length >= 2) break;
  }
  while (firstHalfExactMatches.length < 2) {
    const info = claimFootCandidate(pool.find((c) => isFootAvailable(c)));
    if (!info) break;
    const altScore = info.oddsMap.o2 > 0 && (info.oddsMap.o1 === 0 || info.oddsMap.o2 < info.oddsMap.o1) ? '0 - 1' : '1 - 0';
    firstHalfExactMatches.push({
      matchId: info.matchId,
      league: info.league,
      homeTeam: info.homeTeam,
      awayTeam: info.awayTeam,
      homeLogo: info.homeLogo,
      awayLogo: info.awayLogo,
      kickoffUnix: info.kickoffUnix,
      exactScore: '0 - 0',
      altScore,
      odds: 2.7,
      confidence: 78,
      rationale: 'Rythme prudent attendu sur les 45 premières minutes.',
    });
  }

  // 4) Top 5 Single-Option Matches (strictly unique matches)
  const topFiveMatches: VipDailyTopFiveMatch[] = [];
  for (const item of parsedRaw.topFiveMatches ?? []) {
    const info = claimFootCandidate(byId.get(Number(item.matchId)));
    if (!info) continue;
    topFiveMatches.push({
      matchId: info.matchId,
      league: info.league,
      homeTeam: info.homeTeam,
      awayTeam: info.awayTeam,
      homeLogo: info.homeLogo,
      awayLogo: info.awayLogo,
      kickoffUnix: info.kickoffUnix,
      marketCategory: String(item.marketCategory || '1X2').trim().slice(0, 60),
      selection: String(item.selection || `Victoire ${info.homeTeam}`).trim().slice(0, 120),
      odds: clampOdds(item.odds, 1.2, 12.0, 1.75),
      confidence: clampInt(item.confidence, 74, 96, 86),
      rationale: String(
        item.rationale || 'Option unique retenue pour sa solidité sur les cotes 1xBet.'
      ).slice(0, 260),
    });
    if (topFiveMatches.length >= 5) break;
  }
  while (topFiveMatches.length < 5) {
    const info = claimFootCandidate(pool.find((c) => isFootAvailable(c)));
    if (!info) break;
    topFiveMatches.push(buildFallbackTop5(info));
  }

  // 5) 3 FIFA Virtuel À Venir Matches
  const fifaUpcomingMatches: VipDailyFifaMatch[] = [];
  const usedFifaIds = new Set<number>();
  for (const item of parsedRaw.fifaUpcomingMatches ?? []) {
    const info = fifaById.get(Number(item.matchId));
    if (!info || usedFifaIds.has(info.matchId)) continue;
    usedFifaIds.add(info.matchId);
    fifaUpcomingMatches.push({
      matchId: info.matchId,
      league: info.league,
      homeTeam: info.homeTeam,
      awayTeam: info.awayTeam,
      homeLogo: info.homeLogo,
      awayLogo: info.awayLogo,
      kickoffUnix: info.kickoffUnix,
      marketCategory: String(item.marketCategory || 'FIFA · 1X2 / Buts').trim().slice(0, 60),
      selection: String(item.selection || 'Plus de 2.5 buts').trim().slice(0, 120),
      exactScore: String(item.exactScore || '2 - 1').trim().slice(0, 20),
      odds: clampOdds(item.odds, 1.25, 12.0, 1.8),
      confidence: clampInt(item.confidence, 72, 95, 84),
      rationale: String(
        item.rationale || 'Rythme offensif élevé attendu sur ce duel FIFA Virtuel à venir.'
      ).slice(0, 240),
    });
    if (fifaUpcomingMatches.length >= 3) break;
  }

  return {
    packVersion: VIP_DAILY_PACK_VERSION,
    dateKey: params.dateKey,
    releaseHourLabel: '10:30',
    publishedAt: new Date().toISOString(),
    sourceCount: pool.length,
    fifaSourceCount: fifaPool.length,
    exactScoreMatches,
    firstHalfExactMatches,
    topFiveMatches,
    safePick,
    fifaUpcomingMatches,
  };
}

export function sanitizeVipDailyPack(
  pack: VipDailyPackRecord | null,
  nowSec = Math.floor(Date.now() / 1000)
): VipDailyPackRecord | null {
  if (!pack || pack.packVersion !== VIP_DAILY_PACK_VERSION) return null;

  const isFootballValid = (unix: number | null) =>
    Boolean(unix && unix > nowSec && isValidFootballEveningWindow(unix, nowSec - 15 * 60));

  const isFifaValid = (unix: number | null) => unix === null || unix > nowSec;

  const exactScoreMatches = (pack.exactScoreMatches ?? []).filter((m) =>
    isFootballValid(m.kickoffUnix)
  );
  const firstHalfExactMatches = (pack.firstHalfExactMatches ?? []).filter((m) =>
    isFootballValid(m.kickoffUnix)
  );
  const topFiveMatches = (pack.topFiveMatches ?? []).filter((m) => isFootballValid(m.kickoffUnix));
  const safePick =
    pack.safePick && isFootballValid(pack.safePick.kickoffUnix) ? pack.safePick : null;
  const fifaUpcomingMatches = (pack.fifaUpcomingMatches ?? []).filter((m) =>
    isFifaValid(m.kickoffUnix)
  );

  if (
    exactScoreMatches.length === 0 &&
    firstHalfExactMatches.length === 0 &&
    topFiveMatches.length === 0 &&
    !safePick &&
    fifaUpcomingMatches.length === 0
  ) {
    return null;
  }

  return {
    ...pack,
    exactScoreMatches,
    firstHalfExactMatches,
    topFiveMatches,
    safePick,
    fifaUpcomingMatches,
  };
}

export interface VipLockedMatchPreview {
  key: string;
  category: 'safe' | 'exact' | 'first_half' | 'top5' | 'fifa';
  categoryLabel: string;
  matchId: number;
  league: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo: string | null;
  awayLogo: string | null;
  kickoffUnix: number | null;
}

export interface VipDailyPackApiResponse {
  isVip: boolean;
  isAdmin: boolean;
  isLocked: boolean;
  dateKey: string;
  releaseHourLabel: string;
  isReleasedToday: boolean;
  isAfterReleaseTime: boolean;
  nextReleaseAtMs: number;
  generating: boolean;
  error?: string | null;
  preview?: {
    dateKey: string;
    publishedAt: string;
    exactScoreCount: number;
    firstHalfCount: number;
    topFiveCount: number;
    fifaUpcomingCount: number;
    safeMinOdds: number;
    leaguesPreview: string[];
    safeLeaguePreview: string;
  } | null;
  lockedMatches?: VipLockedMatchPreview[];
  pack: VipDailyPackRecord | null;
}

export function buildVipDailyPackPayload(options: {
  pack: VipDailyPackRecord | null;
  schedule: VipScheduleInfo;
  isVip: boolean;
  isAdmin: boolean;
  generating: boolean;
  error?: string | null;
}): VipDailyPackApiResponse {
  const { schedule, isVip, isAdmin, generating, error } = options;
  const cleanPack = sanitizeVipDailyPack(options.pack);
  const isReleasedToday = Boolean(cleanPack && cleanPack.dateKey === schedule.dateKey);

  if (!cleanPack) {
    return {
      isVip,
      isAdmin,
      isLocked: !isVip,
      dateKey: schedule.dateKey,
      releaseHourLabel: schedule.releaseHourLabel,
      isReleasedToday: false,
      isAfterReleaseTime: schedule.isReleasedTime,
      nextReleaseAtMs: schedule.nextReleaseAtMs,
      generating,
      error: error ?? null,
      preview: null,
      pack: null,
    };
  }

  const fifaCount = Array.isArray(cleanPack.fifaUpcomingMatches)
    ? cleanPack.fifaUpcomingMatches.length
    : 0;

  if (!isVip) {
    const leaguesSet = new Set<string>();
    const lockedMatches: VipLockedMatchPreview[] = [];

    if (cleanPack.safePick) {
      leaguesSet.add(cleanPack.safePick.league);
      lockedMatches.push({
        key: `safe_${cleanPack.safePick.matchId}`,
        category: 'safe',
        categoryLabel: 'Safe ⭐️',
        matchId: cleanPack.safePick.matchId,
        league: cleanPack.safePick.league,
        homeTeam: cleanPack.safePick.homeTeam,
        awayTeam: cleanPack.safePick.awayTeam,
        homeLogo: cleanPack.safePick.homeLogo,
        awayLogo: cleanPack.safePick.awayLogo,
        kickoffUnix: cleanPack.safePick.kickoffUnix,
      });
    }
    for (const m of cleanPack.exactScoreMatches) {
      leaguesSet.add(m.league);
      lockedMatches.push({
        key: `exact_${m.matchId}`,
        category: 'exact',
        categoryLabel: 'Score Exact',
        matchId: m.matchId,
        league: m.league,
        homeTeam: m.homeTeam,
        awayTeam: m.awayTeam,
        homeLogo: m.homeLogo,
        awayLogo: m.awayLogo,
        kickoffUnix: m.kickoffUnix,
      });
    }
    for (const m of cleanPack.firstHalfExactMatches) {
      leaguesSet.add(m.league);
      lockedMatches.push({
        key: `ht_${m.matchId}`,
        category: 'first_half',
        categoryLabel: '1ère MT',
        matchId: m.matchId,
        league: m.league,
        homeTeam: m.homeTeam,
        awayTeam: m.awayTeam,
        homeLogo: m.homeLogo,
        awayLogo: m.awayLogo,
        kickoffUnix: m.kickoffUnix,
      });
    }
    for (const m of cleanPack.topFiveMatches) {
      leaguesSet.add(m.league);
      lockedMatches.push({
        key: `top5_${m.matchId}`,
        category: 'top5',
        categoryLabel: 'Top 5',
        matchId: m.matchId,
        league: m.league,
        homeTeam: m.homeTeam,
        awayTeam: m.awayTeam,
        homeLogo: m.homeLogo,
        awayLogo: m.awayLogo,
        kickoffUnix: m.kickoffUnix,
      });
    }
    for (const m of cleanPack.fifaUpcomingMatches) {
      leaguesSet.add(m.league);
      lockedMatches.push({
        key: `fifa_${m.matchId}`,
        category: 'fifa',
        categoryLabel: 'FIFA Virtuel',
        matchId: m.matchId,
        league: m.league,
        homeTeam: m.homeTeam,
        awayTeam: m.awayTeam,
        homeLogo: m.homeLogo,
        awayLogo: m.awayLogo,
        kickoffUnix: m.kickoffUnix,
      });
    }

    return {
      isVip: false,
      isAdmin: false,
      isLocked: true,
      dateKey: cleanPack.dateKey,
      releaseHourLabel: cleanPack.releaseHourLabel,
      isReleasedToday,
      isAfterReleaseTime: schedule.isReleasedTime,
      nextReleaseAtMs: schedule.nextReleaseAtMs,
      generating,
      error: error ?? null,
      preview: {
        dateKey: cleanPack.dateKey,
        publishedAt: cleanPack.publishedAt,
        exactScoreCount: cleanPack.exactScoreMatches.length,
        firstHalfCount: cleanPack.firstHalfExactMatches.length,
        topFiveCount: cleanPack.topFiveMatches.length,
        fifaUpcomingCount: fifaCount,
        safeMinOdds: Math.max(1.5, cleanPack.safePick?.odds ?? 1.5),
        leaguesPreview: Array.from(leaguesSet).slice(0, 6),
        safeLeaguePreview: cleanPack.safePick?.league ?? 'Football',
      },
      lockedMatches,
      pack: null,
    };
  }

  return {
    isVip: true,
    isAdmin,
    isLocked: false,
    dateKey: cleanPack.dateKey,
    releaseHourLabel: cleanPack.releaseHourLabel,
    isReleasedToday,
    isAfterReleaseTime: schedule.isReleasedTime,
    nextReleaseAtMs: schedule.nextReleaseAtMs,
    generating,
    error: error ?? null,
    preview: {
      dateKey: cleanPack.dateKey,
      publishedAt: cleanPack.publishedAt,
      exactScoreCount: cleanPack.exactScoreMatches.length,
      firstHalfCount: cleanPack.firstHalfExactMatches.length,
      topFiveCount: cleanPack.topFiveMatches.length,
      fifaUpcomingCount: fifaCount,
      safeMinOdds: Math.max(1.5, cleanPack.safePick?.odds ?? 1.5),
      leaguesPreview: [],
      safeLeaguePreview: cleanPack.safePick?.league ?? 'Football',
    },
    pack: cleanPack,
  };
}

export function buildVipHistoryPayload(options: {
  isVip: boolean;
  entries: VipHistoryRecord[];
  autoSignals?: AutoRecordedSignalRecord[];
}) {
  const { isVip, entries, autoSignals = [] } = options;
  const seenKeys = new Set<string>();
  const combined: VipHistoryRecord[] = [];

  for (const item of entries) {
    seenKeys.add(`${item.dateKey}:${item.category}:${item.matchId}`);
    combined.push(item);
  }

  for (const sig of autoSignals) {
    if (sig.tier !== 'vip') continue;
    const dateKey = (sig.settledAt || sig.createdAt || new Date().toISOString()).slice(0, 10);
    if (seenKeys.has(`${dateKey}:signal:${sig.matchId}`)) continue;
    seenKeys.add(`${dateKey}:signal:${sig.matchId}`);
    combined.push({
      id: `sig:${sig.id}`,
      dateKey,
      matchId: sig.matchId,
      sportId: sig.sportId,
      category: 'signal',
      categoryLabel: 'Signal VIP',
      league: sig.league,
      homeTeam: sig.homeTeam,
      awayTeam: sig.awayTeam,
      homeLogo: sig.homeLogo,
      awayLogo: sig.awayLogo,
      kickoffUnix: sig.kickoffUnix,
      marketCategory: sig.marketType,
      selection: sig.prediction,
      secondarySelection: sig.exactScorePrediction || undefined,
      odds: sig.odds,
      confidence: sig.confidence,
      status: sig.status === 'active' ? 'pending' : sig.status,
      finalScore: sig.finalScore,
      publishedAt: sig.createdAt,
      settledAt: sig.settledAt,
    });
  }

  combined.sort(
    (a, b) =>
      b.dateKey.localeCompare(a.dateKey) ||
      (b.kickoffUnix ?? 0) - (a.kickoffUnix ?? 0) ||
      b.publishedAt.localeCompare(a.publishedAt)
  );

  // Only show finished matches (won / lost / cancelled) in Historique — never unfinished matches
  const finishedOnly = combined.filter((item) => item.status !== 'pending');

  let won = 0;
  let lost = 0;
  let cancelled = 0;
  const pending = 0;
  const dateSet = new Set<string>();

  const items = finishedOnly.map((item) => {
    dateSet.add(item.dateKey);
    if (item.status === 'won') won += 1;
    else if (item.status === 'lost') lost += 1;
    else if (item.status === 'cancelled') cancelled += 1;

    return item;
  });

  const settled = won + lost;
  const winRate = settled > 0 ? Math.round((won / settled) * 100) : 0;

  return {
    fetchedAt: new Date().toISOString(),
    isVip,
    stats: {
      total: items.length,
      settled,
      won,
      lost,
      cancelled,
      pending,
      winRate,
    },
    dates: Array.from(dateSet).sort((a, b) => b.localeCompare(a)),
    items,
  };
}

