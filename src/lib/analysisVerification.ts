import {
  extractMarkets,
  getMatchClock,
  getMatchScore,
  parseScoreBase,
  type FinishedGameRaw,
  type LiveMatchRaw,
} from '../types/liveFeed';
import type { MatchAiAnalysis } from '../types/radarMatch';

const STORAGE_KEY = 'radar_analysis_snapshots_v1';
const VERIFIED_CACHE_KEY = 'radar_verified_finished_v1';
const MAX_SNAPSHOTS = 150;

export interface AnalysisSnapshotRecord {
  matchId: number;
  matchKey: string;
  homeTeam: string;
  awayTeam: string;
  league: string;
  sportId?: number;
  sportName?: string;
  mode: 'live' | 'upcoming';
  minuteLabel: string;
  scoreAtAnalysis: string;
  savedAtIso: string;
  aiEngineLabel?: string;
  odds1x2?: {
    home?: number;
    draw?: number;
    away?: number;
  };
  analysis: MatchAiAnalysis;
}

export type PredictionOutcomeStatus = 'won' | 'lost' | 'unknown';

export interface VerifiedPredictionRow {
  id: string;
  category: string;
  pick: string;
  confidence: number;
  odds?: number;
  status: PredictionOutcomeStatus;
  actualNote?: string;
}

export interface AnalysisVerificationResult {
  snapshot: AnalysisSnapshotRecord;
  actualScore: string;
  actualHome: number;
  actualAway: number;
  predictedScore: string;
  predictedScore2: string | null;
  exactScoreHit: boolean;
  exactScoreHit1: boolean;
  exactScoreHit2: boolean;
  probableResultCode: 'V1' | 'X' | 'V2' | '—';
  confidence: number;
  predictabilityLabel: string;
  predictabilityTone: 'high' | 'mid' | 'low';
  wonCount: number;
  lostCount: number;
  evaluatedCount: number;
  accuracyPct: number;
  safePick: VerifiedPredictionRow | null;
  topPredictions: VerifiedPredictionRow[];
}

function normalizeTeamName(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(fc|cf|sc|ac|as|us|fk|sk|bk|nk|cd|ud|sd|ec|rc|afc|ssc|u19|u20|u21|u23|women|femmes|f)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function buildMatchKey(homeTeam: string, awayTeam: string): string {
  return `${normalizeTeamName(homeTeam)}|${normalizeTeamName(awayTeam)}`;
}

function readAllSnapshots(): AnalysisSnapshotRecord[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AnalysisSnapshotRecord[]) : [];
  } catch {
    return [];
  }
}

function writeAllSnapshots(list: AnalysisSnapshotRecord[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_SNAPSHOTS)));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function saveAnalysisSnapshot(
  match: LiveMatchRaw,
  mode: 'live' | 'upcoming',
  analysis: MatchAiAnalysis
): void {
  if (!match || !match.I || !match.O1 || !match.O2) return;
  const clock = getMatchClock(match);
  const score = getMatchScore(match);
  const markets = extractMarkets(match);
  const minuteLabel =
    mode === 'live'
      ? clock.minuteText && clock.minuteText !== '—'
        ? clock.minuteText
        : 'En direct'
      : 'Avant le match';

  const record: AnalysisSnapshotRecord = {
    matchId: match.I,
    matchKey: buildMatchKey(match.O1, match.O2),
    homeTeam: match.O1,
    awayTeam: match.O2,
    league: match.L || '',
    sportId: typeof match.SI === 'number' ? match.SI : undefined,
    sportName: match.SN || undefined,
    mode,
    minuteLabel,
    scoreAtAnalysis: `${score.s1} - ${score.s2}`,
    savedAtIso: new Date().toISOString(),
    aiEngineLabel: analysis.aiEngineLabel,
    odds1x2: {
      home: markets.oneXTwo.home?.C,
      draw: markets.oneXTwo.draw?.C,
      away: markets.oneXTwo.away?.C,
    },
    analysis,
  };

  const existing = readAllSnapshots();
  const isNewVirtual = isVirtualSnapshotOrGame(record.sportId, record.league);
  const newDay = record.savedAtIso.slice(0, 10);
  const filtered = existing.filter((item) => {
    if (item.matchId === record.matchId) return false;
    // For virtual matches (5x5 Rush, Penalty, etc.) teams repeat every few minutes: keep distinct matchIds!
    if (isNewVirtual || isVirtualSnapshotOrGame(item.sportId, item.league)) return true;
    // For real sports, dedupe matching teams only if saved on the same calendar day
    if (item.matchKey === record.matchKey && String(item.savedAtIso || '').slice(0, 10) === newDay) {
      return false;
    }
    return true;
  });
  writeAllSnapshots([record, ...filtered]);
}

export function getCachedVerifiedFinishedGames(): FinishedGameRaw[] {
  try {
    const raw = window.localStorage.getItem(VERIFIED_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as FinishedGameRaw[]) : [];
  } catch {
    return [];
  }
}

export function saveVerifiedFinishedGames(games: FinishedGameRaw[]): FinishedGameRaw[] {
  if (!Array.isArray(games) || games.length === 0) {
    return getCachedVerifiedFinishedGames();
  }
  const byId = new Map<number, FinishedGameRaw>();
  for (const prev of getCachedVerifiedFinishedGames()) {
    if (prev && typeof prev.id === 'number') byId.set(prev.id, prev);
  }
  for (const g of games) {
    if (g && typeof g.id === 'number') byId.set(g.id, g);
  }
  const merged = Array.from(byId.values())
    .sort((a, b) => (Number(b.dateStart || 0) - Number(a.dateStart || 0)))
    .slice(0, MAX_SNAPSHOTS);
  try {
    window.localStorage.setItem(VERIFIED_CACHE_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage quota errors cleanly
  }
  return merged;
}

function teamsLooselyMatch(a: string, b: string): boolean {
  const na = normalizeTeamName(a);
  const nb = normalizeTeamName(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.length >= 4 && nb.length >= 4 && (na.includes(nb) || nb.includes(na))) return true;
  return false;
}

export function getSavedAnalysisSnapshots(): AnalysisSnapshotRecord[] {
  return readAllSnapshots();
}

export interface CompactVerificationSnapshot {
  matchId: number;
  homeTeam: string;
  awayTeam: string;
  league: string;
  sportId?: number;
  sportName?: string;
  savedAtIso?: string;
}

export function getSnapshotsForVerification(max = 150): CompactVerificationSnapshot[] {
  return readAllSnapshots()
    .slice(0, max)
    .map((item) => ({
      matchId: item.matchId,
      homeTeam: item.homeTeam,
      awayTeam: item.awayTeam,
      league: item.league,
      sportId: item.sportId,
      sportName: item.sportName,
      savedAtIso: item.savedAtIso,
    }));
}

export function getSavedAnalysisPriorityLeagues(max = 12): string[] {
  const all = readAllSnapshots();
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of all) {
    const raw = String(item.league || '').trim();
    if (!raw) continue;
    // Strip leading country prefix if overly specific when matching championship titles
    const parts = raw.split(/\.\s*/).map((p) => p.trim()).filter(Boolean);
    const candidate = parts.length >= 2 ? parts.slice(-1)[0] : raw;
    const key = candidate.toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(candidate.slice(0, 60));
    if (result.length >= max) break;
  }
  return result;
}

const VIRTUAL_SPORT_IDS = new Set([85, 40, 276, 91, 89, 94]);

function isVirtualSnapshotOrGame(sportId?: number, league?: string): boolean {
  if (typeof sportId === 'number' && VIRTUAL_SPORT_IDS.has(sportId)) return true;
  return /fifa|fc\s*2[4-9]|5\s*[x×]\s*5|4\s*[x×]\s*4|\brush\b|\bpenalty\b|esports?\s*battle|esoccer|volta\s*daily|virtual/i.test(
    String(league || '')
  );
}

export function findMatchingAnalysisSnapshot(
  game: FinishedGameRaw,
  preloaded?: AnalysisSnapshotRecord[]
): AnalysisSnapshotRecord | null {
  const all = preloaded ?? readAllSnapshots();
  if (all.length === 0) return null;

  const byId = all.find((item) => item.matchId === game.id);
  if (byId) return byId;

  // Virtual matches repeat team pairings every few minutes: only match by exact matchId
  if (isVirtualSnapshotOrGame(game.sportId, game.champName)) {
    return null;
  }

  const targetKey = buildMatchKey(game.opp1, game.opp2);
  const byExactKey = all.find(
    (item) => !isVirtualSnapshotOrGame(item.sportId, item.league) && item.matchKey === targetKey
  );
  if (byExactKey) return byExactKey;

  return (
    all.find(
      (item) =>
        !isVirtualSnapshotOrGame(item.sportId, item.league) &&
        teamsLooselyMatch(item.homeTeam, game.opp1) &&
        teamsLooselyMatch(item.awayTeam, game.opp2)
    ) ?? null
  );
}

export function getAnalyzedMatchLookup(): { ids: Set<number>; keys: Set<string> } {
  const all = readAllSnapshots();
  return {
    ids: new Set(all.map((x) => x.matchId)),
    keys: new Set(all.map((x) => x.matchKey)),
  };
}

export interface VerifiedGamesSummary {
  byGameId: Map<number, AnalysisVerificationResult>;
  matchedCount: number;
  exactScoreHits: number;
  mainPickWon: number;
  mainPickLost: number;
  totalWon: number;
  totalEvaluated: number;
  accuracyPct: number;
  totalSavedSnapshots: number;
}

export function summarizeVerifiedGames(games: FinishedGameRaw[]): VerifiedGamesSummary {
  const snapshots = readAllSnapshots();
  const byGameId = new Map<number, AnalysisVerificationResult>();
  let exactScoreHits = 0;
  let mainPickWon = 0;
  let mainPickLost = 0;
  let totalWon = 0;
  let totalEvaluated = 0;

  if (snapshots.length > 0) {
    const usedSnapshotIds = new Set<number>();
    // First pass: exact matchId matches take priority so each snapshot verifies at most one game
    const orderedGames = [
      ...games.filter((g) => snapshots.some((s) => s.matchId === g.id)),
      ...games.filter((g) => !snapshots.some((s) => s.matchId === g.id)),
    ];

    for (const game of orderedGames) {
      if (byGameId.has(game.id)) continue;
      const available = snapshots.filter((s) => !usedSnapshotIds.has(s.matchId));
      const snap = findMatchingAnalysisSnapshot(game, available);
      if (!snap) continue;
      const result = evaluateAnalysisAgainstResult(snap, game);
      if (!result) continue;
      usedSnapshotIds.add(snap.matchId);
      byGameId.set(game.id, result);
      if (result.exactScoreHit) exactScoreHits += 1;
      if (result.safePick?.status === 'won') mainPickWon += 1;
      else if (result.safePick?.status === 'lost') mainPickLost += 1;
      totalWon += result.wonCount;
      totalEvaluated += result.evaluatedCount;
    }
  }

  return {
    byGameId,
    matchedCount: byGameId.size,
    exactScoreHits,
    mainPickWon,
    mainPickLost,
    totalWon,
    totalEvaluated,
    accuracyPct: totalEvaluated > 0 ? Math.round((totalWon / totalEvaluated) * 100) : 0,
    totalSavedSnapshots: snapshots.length,
  };
}

function parsePairNumbers(raw: string): [number, number] | null {
  const m = String(raw || '').match(/(\d+)\s*[-:–]\s*(\d+)/);
  if (!m) return null;
  const h = Number.parseInt(m[1], 10);
  const a = Number.parseInt(m[2], 10);
  if (!Number.isFinite(h) || !Number.isFinite(a)) return null;
  return [h, a];
}

function parseHalfTimeScore(scoreAdd?: string): [number, number] | null {
  if (!scoreAdd) return null;
  const m = scoreAdd.match(/(\d+)\s*[:\-]\s*(\d+)/);
  if (!m) return null;
  const h = Number.parseInt(m[1], 10);
  const a = Number.parseInt(m[2], 10);
  if (!Number.isFinite(h) || !Number.isFinite(a)) return null;
  return [h, a];
}

function parseSubGameTotal(game: FinishedGameRaw, pattern: RegExp): number | null {
  const list = Array.isArray(game.subGame) ? game.subGame : [];
  const item = list.find((sg) => pattern.test(sg.title || ''));
  if (!item?.score) return null;
  const pair = parsePairNumbers(item.score);
  return pair ? pair[0] + pair[1] : null;
}

function extractOddsFromPick(pick: string): number | undefined {
  const m = String(pick || '').match(/@\s*(\d+(?:[.,]\d+)?)/);
  if (!m) return undefined;
  const n = Number.parseFloat(m[1].replace(',', '.'));
  return Number.isFinite(n) && n > 1 ? n : undefined;
}

function infer1x2Outcome(
  pick: string,
  homeTeam: string,
  awayTeam: string
): 'home' | 'draw' | 'away' | null {
  const low = String(pick || '').toLowerCase();
  if (/\b(nul|draw|empate|match nul)\b|\b(x)\b/.test(low) && !/\b(1x|2x)\b/.test(low)) {
    return 'draw';
  }
  const nPick = normalizeTeamName(pick);
  const nHome = normalizeTeamName(homeTeam);
  const nAway = normalizeTeamName(awayTeam);
  const hasHome = Boolean(nHome && nPick.includes(nHome));
  const hasAway = Boolean(nAway && nPick.includes(nAway));
  if (hasHome && !hasAway) return 'home';
  if (hasAway && !hasHome) return 'away';
  if (/\b(domicile|home|v1|1)\b/.test(low) && !/\b(exterieur|away|v2)\b/.test(low)) return 'home';
  if (/\b(exterieur|extérieur|away|v2|2)\b/.test(low)) return 'away';
  return null;
}

function evaluateOverUnder(pick: string, actualTotal: number | null): PredictionOutcomeStatus {
  if (actualTotal === null) return 'unknown';
  const low = String(pick || '').toLowerCase();
  const numMatch = low.match(/(\d+(?:[.,]\d+)?)/);
  if (!numMatch) return 'unknown';
  const line = Number.parseFloat(numMatch[1].replace(',', '.'));
  if (!Number.isFinite(line)) return 'unknown';

  const isOver = /\b(plus|over|\+)\b/.test(low) || low.includes('+');
  const isUnder = /\b(moins|under|-)\b/.test(low);
  if (isOver && !isUnder) {
    return actualTotal > line ? 'won' : 'lost';
  }
  if (isUnder && !isOver) {
    return actualTotal < line ? 'won' : 'lost';
  }
  return 'unknown';
}

function evaluateDoubleChance(
  pick: string,
  actualWinner: 'home' | 'draw' | 'away',
  homeTeam: string,
  awayTeam: string
): PredictionOutcomeStatus {
  const raw = String(pick || '').toUpperCase();
  if (/\b1X\b/.test(raw)) return actualWinner === 'home' || actualWinner === 'draw' ? 'won' : 'lost';
  if (/\b12\b/.test(raw)) return actualWinner === 'home' || actualWinner === 'away' ? 'won' : 'lost';
  if (/\b2X\b|\bX2\b/.test(raw)) return actualWinner === 'away' || actualWinner === 'draw' ? 'won' : 'lost';

  const low = raw.toLowerCase();
  const nHome = normalizeTeamName(homeTeam);
  const nAway = normalizeTeamName(awayTeam);
  if (nHome && low.includes(nHome) && /nul|draw/.test(low)) {
    return actualWinner === 'home' || actualWinner === 'draw' ? 'won' : 'lost';
  }
  if (nAway && low.includes(nAway) && /nul|draw/.test(low)) {
    return actualWinner === 'away' || actualWinner === 'draw' ? 'won' : 'lost';
  }
  if (nHome && nAway && low.includes(nHome) && low.includes(nAway)) {
    return actualWinner === 'home' || actualWinner === 'away' ? 'won' : 'lost';
  }
  return 'unknown';
}

function evaluateBtts(pick: string, h: number, a: number): PredictionOutcomeStatus {
  const low = String(pick || '').toLowerCase();
  const thresholdMatch = low.match(/\b(\d+)\s*\+|\(\s*(\d+)\s*\)|marquer\s+(\d+)/);
  const minGoals = thresholdMatch
    ? Number.parseInt(thresholdMatch[1] || thresholdMatch[2] || thresholdMatch[3], 10)
    : 1;
  const bothHit = h >= minGoals && a >= minGoals;
  if (/\b(oui|yes|si)\b/.test(low) && !/\b(non|no)\b/.test(low)) {
    return bothHit ? 'won' : 'lost';
  }
  if (/\b(non|no)\b/.test(low)) {
    return !bothHit ? 'won' : 'lost';
  }
  return 'unknown';
}

function evaluateHandicap(
  pick: string,
  h: number,
  a: number,
  homeTeam: string,
  awayTeam: string
): PredictionOutcomeStatus {
  const m = String(pick || '').match(/([+-]\s*\d+(?:[.,]\d+)?)/);
  if (!m) return 'unknown';
  const line = Number.parseFloat(m[1].replace(/\s+/g, '').replace(',', '.'));
  if (!Number.isFinite(line)) return 'unknown';
  const side = infer1x2Outcome(pick, homeTeam, awayTeam);
  if (side === 'home') {
    if (h + line === a) return 'unknown';
    return h + line > a ? 'won' : 'lost';
  }
  if (side === 'away') {
    if (a + line === h) return 'unknown';
    return a + line > h ? 'won' : 'lost';
  }
  return 'unknown';
}

export function evaluateAnalysisAgainstResult(
  snapshot: AnalysisSnapshotRecord,
  game: FinishedGameRaw
): AnalysisVerificationResult | null {
  const { s1, s2 } = parseScoreBase(game.scoreBase);
  const actualHome = Number.parseInt(s1, 10);
  const actualAway = Number.parseInt(s2, 10);
  if (!Number.isFinite(actualHome) || !Number.isFinite(actualAway)) return null;

  const actualTotal = actualHome + actualAway;
  const actualWinner: 'home' | 'draw' | 'away' =
    actualHome > actualAway ? 'home' : actualAway > actualHome ? 'away' : 'draw';
  const a = snapshot.analysis;
  const mc = a.marketConfidences;
  const baseConf = Math.min(96, Math.max(40, Math.round(Number(a.confidence ?? 68))));

  const predPair = parsePairNumbers(a.finalExactScore);
  const predictedScore = predPair ? `${predPair[0]} - ${predPair[1]}` : a.finalExactScore || '—';
  const exactScoreHit1 = Boolean(predPair && predPair[0] === actualHome && predPair[1] === actualAway);

  let predPair2: [number, number] | null = null;
  let predictedScore2: string | null = null;
  if (Array.isArray(a.possibleScores)) {
    for (const candidate of a.possibleScores) {
      const parsed = parsePairNumbers(candidate?.score);
      if (!parsed) continue;
      if (!predPair || parsed[0] !== predPair[0] || parsed[1] !== predPair[1]) {
        predPair2 = parsed;
        predictedScore2 = `${parsed[0]} - ${parsed[1]}`;
        break;
      }
    }
  }
  const exactScoreHit2 = Boolean(predPair2 && predPair2[0] === actualHome && predPair2[1] === actualAway);
  const exactScoreHit = exactScoreHit1 || exactScoreHit2;

  const oneXTwoSide = infer1x2Outcome(a.oneXTwoPick, snapshot.homeTeam, snapshot.awayTeam);
  const probableResultCode: 'V1' | 'X' | 'V2' | '—' =
    oneXTwoSide === 'home'
      ? 'V1'
      : oneXTwoSide === 'draw'
        ? 'X'
        : oneXTwoSide === 'away'
          ? 'V2'
          : '—';

  const oneXTwoStatus: PredictionOutcomeStatus = oneXTwoSide
    ? oneXTwoSide === actualWinner
      ? 'won'
      : 'lost'
    : 'unknown';

  const htScore = parseHalfTimeScore(game.scoreAdd);
  const cornersTotal = parseSubGameTotal(game, /corner/i);
  const yellowTotal = parseSubGameTotal(game, /carton.*jaune|yellow/i);
  const foulsTotal = parseSubGameTotal(game, /faute|foul/i);

  const rows: VerifiedPredictionRow[] = [
    {
      id: 'dc',
      category: 'Double Chance',
      pick: a.doubleChancePick || '—',
      confidence: Math.min(98, Math.max(40, Math.round(mc?.doubleChanceConfidence ?? Math.min(94, baseConf + 10)))),
      status: evaluateDoubleChance(a.doubleChancePick, actualWinner, snapshot.homeTeam, snapshot.awayTeam),
    },
    {
      id: '1x2',
      category: 'Résultat (1X2)',
      pick: a.oneXTwoPick || '—',
      confidence: Math.min(96, Math.max(40, Math.round(mc?.oneXTwoConfidence ?? baseConf))),
      odds:
        extractOddsFromPick(a.oneXTwoPick) ??
        (oneXTwoSide === 'home'
          ? snapshot.odds1x2?.home
          : oneXTwoSide === 'draw'
            ? snapshot.odds1x2?.draw
            : oneXTwoSide === 'away'
              ? snapshot.odds1x2?.away
              : undefined),
      status: oneXTwoStatus,
    },
    {
      id: 'goals',
      category: 'Total Buts',
      pick: a.totalGoalsPick || '—',
      confidence: Math.min(96, Math.max(40, Math.round(mc?.totalGoalsConfidence ?? baseConf))),
      status: evaluateOverUnder(a.totalGoalsPick, actualTotal),
      actualNote: `${actualTotal} buts`,
    },
    {
      id: 'btts',
      category: 'Les deux marquent',
      pick: a.bttsPick || '—',
      confidence: Math.min(96, Math.max(40, Math.round(mc?.bttsConfidence ?? Math.max(45, baseConf - 4)))),
      status: evaluateBtts(a.bttsPick, actualHome, actualAway),
    },
    {
      id: 'handicap',
      category: 'Handicap',
      pick: a.handicapPick || '—',
      confidence: Math.min(95, Math.max(40, Math.round(mc?.handicapConfidence ?? Math.max(45, baseConf - 5)))),
      status: evaluateHandicap(a.handicapPick, actualHome, actualAway, snapshot.homeTeam, snapshot.awayTeam),
    },
  ];

  if (a.firstHalfTotalGoals) {
    rows.push({
      id: 'ht_goals',
      category: '1ère Mi-temps (Total)',
      pick: a.firstHalfTotalGoals,
      confidence: Math.min(95, Math.max(40, Math.round(mc?.firstHalfConfidence ?? Math.max(45, baseConf - 6)))),
      status: htScore ? evaluateOverUnder(a.firstHalfTotalGoals, htScore[0] + htScore[1]) : 'unknown',
      actualNote: htScore ? `MT ${htScore[0]}-${htScore[1]}` : undefined,
    });
  }

  if (a.firstHalfBttsPick) {
    rows.push({
      id: 'ht_btts',
      category: '1ère MT (Chaque équipe)',
      pick: a.firstHalfBttsPick,
      confidence: Math.min(
        95,
        Math.max(40, Math.round(mc?.firstHalfBttsConfidence ?? mc?.firstHalfConfidence ?? baseConf - 4))
      ),
      status: htScore ? evaluateBtts(a.firstHalfBttsPick, htScore[0], htScore[1]) : 'unknown',
      actualNote: htScore ? `MT ${htScore[0]}-${htScore[1]}` : undefined,
    });
  }

  if (a.cornersPick) {
    rows.push({
      id: 'corners',
      category: 'Corners',
      pick: a.cornersPick,
      confidence: Math.min(94, Math.max(40, Math.round(mc?.cornersConfidence ?? Math.max(42, baseConf - 7)))),
      status: evaluateOverUnder(a.cornersPick, cornersTotal),
      actualNote: cornersTotal !== null ? `${cornersTotal} corners` : undefined,
    });
  }

  if (a.yellowCardsPick) {
    rows.push({
      id: 'yellow',
      category: 'Cartons jaunes',
      pick: a.yellowCardsPick,
      confidence: Math.min(94, Math.max(40, Math.round(mc?.yellowCardsConfidence ?? Math.max(42, baseConf - 8)))),
      status: evaluateOverUnder(a.yellowCardsPick, yellowTotal),
      actualNote: yellowTotal !== null ? `${yellowTotal} cartons` : undefined,
    });
  }

  if (a.foulsPick) {
    rows.push({
      id: 'fouls',
      category: 'Fautes',
      pick: a.foulsPick,
      confidence: Math.min(94, Math.max(40, Math.round(mc?.foulsConfidence ?? Math.max(42, baseConf - 9)))),
      status: evaluateOverUnder(a.foulsPick, foulsTotal),
      actualNote: foulsTotal !== null ? `${foulsTotal} fautes` : undefined,
    });
  }

  rows.sort((x, y) => y.confidence - x.confidence);

  const evaluated = rows.filter((r) => r.status === 'won' || r.status === 'lost');
  const wonCount = evaluated.filter((r) => r.status === 'won').length;
  const lostCount = evaluated.filter((r) => r.status === 'lost').length;
  const evaluatedCount = evaluated.length;
  const accuracyPct = evaluatedCount > 0 ? Math.round((wonCount / evaluatedCount) * 100) : 0;

  const safePick =
    rows.find((r) => r.id === '1x2' && r.confidence >= 72) ??
    rows.find((r) => r.status !== 'unknown') ??
    rows[0] ??
    null;

  const predictabilityLabel =
    baseConf >= 78 ? 'Très prévisible' : baseConf >= 62 ? 'Prévisibilité modérée' : 'Match incertain';
  const predictabilityTone: 'high' | 'mid' | 'low' =
    baseConf >= 78 ? 'high' : baseConf >= 62 ? 'mid' : 'low';

  return {
    snapshot,
    actualScore: `${actualHome} - ${actualAway}`,
    actualHome,
    actualAway,
    predictedScore,
    predictedScore2,
    exactScoreHit,
    exactScoreHit1,
    exactScoreHit2,
    probableResultCode,
    confidence: baseConf,
    predictabilityLabel,
    predictabilityTone,
    wonCount,
    lostCount,
    evaluatedCount,
    accuracyPct,
    safePick,
    topPredictions: rows,
  };
}
