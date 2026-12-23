import type {
  AutoRecordedSignalRecord,
  VipHistoryRecord,
  VipHistoryStatus,
} from './radarStore.ts';

export interface FinishedSubGameRaw {
  title?: string;
  score?: string;
}

export interface FinishedGameSettlementItem {
  id: number;
  mainGameId?: number;
  sportId: number;
  champName?: string;
  opp1: string;
  opp2: string;
  scoreBase?: string;
  scoreAdd?: string;
  dopInfo?: string;
  dateStart?: number;
  subGame?: FinishedSubGameRaw[];
}

function normalizeTeamName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function parseColonScore(raw?: string): { s1: number; s2: number } | null {
  if (!raw) return null;
  const m = raw.match(/(\d+)\s*[:\-]\s*(\d+)/);
  if (!m) return null;
  const s1 = Number.parseInt(m[1], 10);
  const s2 = Number.parseInt(m[2], 10);
  if (!Number.isFinite(s1) || !Number.isFinite(s2)) return null;
  return { s1, s2 };
}

function parseFirstHalfScore(scoreAdd?: string): { s1: number; s2: number } | null {
  if (!scoreAdd) return null;
  const m = scoreAdd.match(/\(?\s*(\d+)\s*:\s*(\d+)/);
  if (!m) return null;
  const s1 = Number.parseInt(m[1], 10);
  const s2 = Number.parseInt(m[2], 10);
  if (!Number.isFinite(s1) || !Number.isFinite(s2)) return null;
  return { s1, s2 };
}

function findSubGameTotal(subGame: FinishedSubGameRaw[] | undefined, regex: RegExp): number | null {
  if (!Array.isArray(subGame)) return null;
  const found = subGame.find((sg) => sg.title && regex.test(sg.title));
  if (!found || !found.score) return null;
  const parsed = parseColonScore(found.score);
  return parsed ? parsed.s1 + parsed.s2 : null;
}

function extractLineAndDir(prediction: string): { isOver: boolean; line: number } | null {
  const lineMatch = prediction.match(/(\d+(?:[.,]\d+)?)/);
  if (!lineMatch) return null;
  const line = Number.parseFloat(lineMatch[1].replace(',', '.'));
  if (!Number.isFinite(line)) return null;
  const isUnder = /moins|under|menos|أقل/i.test(prediction);
  return { isOver: !isUnder, line };
}

export function evaluateSignalOutcome(
  signal: AutoRecordedSignalRecord,
  finishedGames: FinishedGameSettlementItem[]
): { status: 'won' | 'lost' | 'cancelled'; finalScore: string } | null {
  const normHome = normalizeTeamName(signal.homeTeam);
  const normAway = normalizeTeamName(signal.awayTeam);

  const createdUnix = Math.floor(Date.parse(signal.createdAt) / 1000);
  const isVirtualSport = signal.sportId === 85 || signal.sportId === 40 || signal.sportId === 276;
  const maxKickoffDiffSec = isVirtualSport ? 600 : 2700;

  const match = finishedGames.find((g) => {
    if (g.id === signal.matchId || g.mainGameId === signal.matchId) return true;
    const sameTeams =
      normalizeTeamName(g.opp1 || '') === normHome &&
      normalizeTeamName(g.opp2 || '') === normAway;
    if (!sameTeams || typeof g.dateStart !== 'number') return false;

    if (signal.kickoffUnix && signal.kickoffUnix > 0) {
      return Math.abs(g.dateStart - signal.kickoffUnix) <= maxKickoffDiffSec;
    }
    return Number.isFinite(createdUnix) && g.dateStart >= createdUnix - (isVirtualSport ? 600 : 3600);
  });

  if (!match) return null;

  const infoText = `${match.dopInfo ?? ''} ${match.scoreBase ?? ''}`;
  if (/annul|cancel|postpon|abandon|report|interromp/i.test(infoText)) {
    return { status: 'cancelled', finalScore: match.scoreBase || 'Annulé' };
  }

  const parsed = parseColonScore(match.scoreBase);
  if (!parsed) return null;

  const { s1, s2 } = parsed;
  const finalScore = `${s1} - ${s2}`;
  const market = signal.marketType;
  const pred = signal.prediction;

  if (market === '1X2') {
    if (/^1\b/.test(pred) || normalizeTeamName(pred).includes(normHome)) {
      return { status: s1 > s2 ? 'won' : 'lost', finalScore };
    }
    if (/^2\b/.test(pred) || normalizeTeamName(pred).includes(normAway)) {
      return { status: s2 > s1 ? 'won' : 'lost', finalScore };
    }
    if (/^X\b|nul|draw/i.test(pred)) {
      return { status: s1 === s2 ? 'won' : 'lost', finalScore };
    }
  }

  if (market === 'Double Chance (1X/12/2X)') {
    if (/^1X\b/i.test(pred)) return { status: s1 >= s2 ? 'won' : 'lost', finalScore };
    if (/^2X\b|^X2\b/i.test(pred)) return { status: s2 >= s1 ? 'won' : 'lost', finalScore };
    if (/^12\b/i.test(pred)) return { status: s1 !== s2 ? 'won' : 'lost', finalScore };
  }

  if (market === 'Total Buts (+/-)') {
    const ld = extractLineAndDir(pred);
    if (ld) {
      const total = s1 + s2;
      const won = ld.isOver ? total > ld.line : total < ld.line;
      return { status: won ? 'won' : 'lost', finalScore };
    }
  }

  if (market === 'BTTS (Oui/Non)') {
    const isNo = /\bnon\b|\bno\b|لا/i.test(pred);
    const bothScored = s1 > 0 && s2 > 0;
    return { status: (isNo ? !bothScored : bothScored) ? 'won' : 'lost', finalScore };
  }

  if (market === 'Score Exact Estimé') {
    const exp = parseColonScore(signal.exactScorePrediction || pred);
    if (exp) {
      return { status: exp.s1 === s1 && exp.s2 === s2 ? 'won' : 'lost', finalScore };
    }
  }

  if (market === '1ère Mi-temps') {
    const ht = parseFirstHalfScore(match.scoreAdd);
    if (ht) {
      const htTotal = ht.s1 + ht.s2;
      const ld = extractLineAndDir(pred);
      if (ld) {
        const won = ld.isOver ? htTotal > ld.line : htTotal < ld.line;
        return { status: won ? 'won' : 'lost', finalScore: `${finalScore} (MT ${ht.s1}-${ht.s2})` };
      }
      return { status: htTotal > 0 ? 'won' : 'lost', finalScore: `${finalScore} (MT ${ht.s1}-${ht.s2})` };
    }
    return { status: 'cancelled', finalScore };
  }

  if (market === 'Corners (+/-)') {
    const totalCorners = findSubGameTotal(match.subGame, /corner|coin/i);
    const ld = extractLineAndDir(pred);
    if (totalCorners !== null && ld) {
      const won = ld.isOver ? totalCorners > ld.line : totalCorners < ld.line;
      return { status: won ? 'won' : 'lost', finalScore: `${finalScore} (${totalCorners} corn.)` };
    }
    return { status: 'cancelled', finalScore };
  }

  if (market === 'Cartons Jaunes (+/-)') {
    const totalCards = findSubGameTotal(match.subGame, /jaune|yellow|carton|card/i);
    const ld = extractLineAndDir(pred);
    if (totalCards !== null && ld) {
      const won = ld.isOver ? totalCards > ld.line : totalCards < ld.line;
      return { status: won ? 'won' : 'lost', finalScore: `${finalScore} (${totalCards} cart.)` };
    }
    return { status: 'cancelled', finalScore };
  }

  if (market === 'Fautes (+/-)') {
    const totalFouls = findSubGameTotal(match.subGame, /faute|foul/i);
    const ld = extractLineAndDir(pred);
    if (totalFouls !== null && ld) {
      const won = ld.isOver ? totalFouls > ld.line : totalFouls < ld.line;
      return { status: won ? 'won' : 'lost', finalScore: `${finalScore} (${totalFouls} fautes)` };
    }
    return { status: 'cancelled', finalScore };
  }

  if (market === 'Handicap') {
    const hcpMatch = pred.match(/\((-?\d+(?:[.,]\d+)?)\)/);
    const hcp = hcpMatch ? Number.parseFloat(hcpMatch[1].replace(',', '.')) : 0;
    const isAway = /^Handicap\s*2\b/i.test(pred);
    const diff = isAway ? s2 + hcp - s1 : s1 + hcp - s2;
    if (diff === 0) return { status: 'cancelled', finalScore };
    return { status: diff > 0 ? 'won' : 'lost', finalScore };
  }

  return null;
}

function evaluateSingleClause(
  clause: string,
  marketCategory: string,
  normHome: string,
  normAway: string,
  s1: number,
  s2: number,
  subGame?: FinishedSubGameRaw[]
): 'won' | 'lost' | null {
  const normClause = normalizeTeamName(clause);
  const catLower = marketCategory.toLowerCase();

  // Corners / Cartons / Fautes subgames
  if (/corner|coin/i.test(clause) || /corner/i.test(catLower)) {
    const totalCorners = findSubGameTotal(subGame, /corner|coin/i);
    const ld = extractLineAndDir(clause);
    if (totalCorners === null || !ld) return null;
    return (ld.isOver ? totalCorners > ld.line : totalCorners < ld.line) ? 'won' : 'lost';
  }
  if (/carton|jaune|yellow|card/i.test(clause) || /carton/i.test(catLower)) {
    const totalCards = findSubGameTotal(subGame, /jaune|yellow|carton|card/i);
    const ld = extractLineAndDir(clause);
    if (totalCards === null || !ld) return null;
    return (ld.isOver ? totalCards > ld.line : totalCards < ld.line) ? 'won' : 'lost';
  }
  if (/faute|foul/i.test(clause) || /faute/i.test(catLower)) {
    const totalFouls = findSubGameTotal(subGame, /faute|foul/i);
    const ld = extractLineAndDir(clause);
    if (totalFouls === null || !ld) return null;
    return (ld.isOver ? totalFouls > ld.line : totalFouls < ld.line) ? 'won' : 'lost';
  }

  // Handicap
  if (/handicap/i.test(catLower) || /[+-]\d+(?:[.,]\d+)?/.test(clause)) {
    const hcpMatch = clause.match(/([+-]?\d+(?:[.,]\d+)?)/);
    if (hcpMatch && (/handicap/i.test(catLower) || !/but|goal/i.test(clause))) {
      const hcp = Number.parseFloat(hcpMatch[1].replace(',', '.'));
      if (Number.isFinite(hcp)) {
        const isAway = normAway.length > 0 && normClause.includes(normAway);
        const diff = isAway ? s2 + hcp - s1 : s1 + hcp - s2;
        if (diff === 0) return null;
        return diff > 0 ? 'won' : 'lost';
      }
    }
  }

  // Double Chance (1X / X2 / 2X / 12 / "Team ou Nul" / "Nul ou Team")
  if (
    /\b1X\b|\bX2\b|\b2X\b|\b12\b/i.test(clause) ||
    /ou\s+nul|nul\s+ou|double\s+chance/i.test(clause)
  ) {
    if (/\b12\b/i.test(clause)) return s1 !== s2 ? 'won' : 'lost';
    if (/\b1X\b/i.test(clause) || (normHome.length > 0 && normClause.includes(normHome))) {
      return s1 >= s2 ? 'won' : 'lost';
    }
    if (/\b2X\b|\bX2\b/i.test(clause) || (normAway.length > 0 && normClause.includes(normAway))) {
      return s2 >= s1 ? 'won' : 'lost';
    }
  }

  // BTTS
  if (/btts|les deux|both teams|marquent/i.test(clause) || /btts/i.test(catLower)) {
    const isNo = /\bnon\b|\bno\b/i.test(clause);
    const both = s1 > 0 && s2 > 0;
    return (isNo ? !both : both) ? 'won' : 'lost';
  }

  // Team Total Goals or Basketball Total Points (e.g. "Arsenal · Plus de 1.5 buts" or "Plus de 165.5 points")
  if (/but|goal|point|\+\d|\-\d/i.test(clause)) {
    const ld = extractLineAndDir(clause);
    if (ld) {
      const mentionsHome = normHome.length >= 3 && normClause.includes(normHome);
      const mentionsAway = normAway.length >= 3 && normClause.includes(normAway);
      const goals =
        mentionsHome && !mentionsAway
          ? s1
          : mentionsAway && !mentionsHome
            ? s2
            : s1 + s2;
      return (ld.isOver ? goals > ld.line : goals < ld.line) ? 'won' : 'lost';
    }
  }

  // 1X2
  if (/\bnul\b|\bdraw\b|^X$/i.test(clause.trim())) {
    return s1 === s2 ? 'won' : 'lost';
  }
  if (/^1\b/.test(clause.trim()) || (normHome.length >= 2 && normClause.includes(normHome))) {
    return s1 > s2 ? 'won' : 'lost';
  }
  if (/^2\b/.test(clause.trim()) || (normAway.length >= 2 && normClause.includes(normAway))) {
    return s2 > s1 ? 'won' : 'lost';
  }

  return null;
}

export function evaluateVipHistoryEntry(
  entry: VipHistoryRecord,
  finishedGames: FinishedGameSettlementItem[]
): { status: VipHistoryStatus; finalScore: string; halfTimeScore?: string } | null {
  const normHome = normalizeTeamName(entry.homeTeam);
  const normAway = normalizeTeamName(entry.awayTeam);
  const isVirtual = entry.sportId === 85 || entry.category === 'fifa';
  const maxKickoffDiffSec = isVirtual ? 900 : 3600;
  const pubUnix = Math.floor(Date.parse(entry.publishedAt) / 1000);

  const match = finishedGames.find((g) => {
    if (g.id === entry.matchId || g.mainGameId === entry.matchId) return true;
    const sameTeams =
      normalizeTeamName(g.opp1 || '') === normHome &&
      normalizeTeamName(g.opp2 || '') === normAway;
    if (!sameTeams || typeof g.dateStart !== 'number') return false;
    if (entry.kickoffUnix && entry.kickoffUnix > 0) {
      return Math.abs(g.dateStart - entry.kickoffUnix) <= maxKickoffDiffSec;
    }
    return Number.isFinite(pubUnix) && g.dateStart >= pubUnix - 3600;
  });

  if (!match) return null;

  const infoText = `${match.dopInfo ?? ''} ${match.scoreBase ?? ''}`;
  if (/annul|cancel|postpon|abandon|report|interromp/i.test(infoText)) {
    return { status: 'cancelled', finalScore: match.scoreBase || 'Annulé' };
  }

  const parsed = parseColonScore(match.scoreBase);
  if (!parsed) return null;
  const { s1, s2 } = parsed;
  const finalScore = `${s1} - ${s2}`;
  const ht = parseFirstHalfScore(match.scoreAdd);
  const halfTimeScore = ht ? `${ht.s1} - ${ht.s2}` : undefined;

  if (entry.category === 'exact') {
    const p1 = parseColonScore(entry.selection);
    const p2 = parseColonScore(entry.secondarySelection);
    if (!p1 && !p2) return null;
    const won =
      (p1 !== null && p1.s1 === s1 && p1.s2 === s2) ||
      (p2 !== null && p2.s1 === s1 && p2.s2 === s2);
    return { status: won ? 'won' : 'lost', finalScore, halfTimeScore };
  }

  if (entry.category === 'first_half') {
    const p1 = parseColonScore(entry.selection);
    if (ht) {
      const won = p1 !== null && p1.s1 === ht.s1 && p1.s2 === ht.s2;
      return { status: won ? 'won' : 'lost', finalScore, halfTimeScore };
    }
    if (s1 === 0 && s2 === 0 && p1 && p1.s1 === 0 && p1.s2 === 0) {
      return { status: 'won', finalScore, halfTimeScore: '0 - 0' };
    }
    return null;
  }

  if (entry.category === 'corners' || entry.category === 'yellow_cards' || entry.category === 'fouls') {
    const ld = extractLineAndDir(entry.selection);
    if (!ld) return null;
    const rx =
      entry.category === 'corners'
        ? /corner|coin/i
        : entry.category === 'yellow_cards'
          ? /jaune|yellow|carton|card/i
          : /faute|foul/i;
    const unit =
      entry.category === 'corners'
        ? 'corn.'
        : entry.category === 'yellow_cards'
          ? 'cart.'
          : 'fautes';
    const totalStat = findSubGameTotal(match.subGame, rx);
    if (totalStat === null) return null;
    const scoreWithStat = `${finalScore} (${totalStat} ${unit})`;
    if (totalStat === ld.line) {
      return { status: 'cancelled', finalScore: scoreWithStat, halfTimeScore };
    }
    const won = ld.isOver ? totalStat > ld.line : totalStat < ld.line;
    return { status: won ? 'won' : 'lost', finalScore: scoreWithStat, halfTimeScore };
  }

  // Handle integer handicap push cleanly as cancelled
  if (/handicap/i.test(entry.marketCategory.toLowerCase())) {
    const hcpMatch = entry.selection.match(/([+-]?\d+(?:[.,]\d+)?)/);
    if (hcpMatch) {
      const hcp = Number.parseFloat(hcpMatch[1].replace(',', '.'));
      if (Number.isFinite(hcp)) {
        const normSel = normalizeTeamName(entry.selection);
        const isAway = normAway.length > 0 && normSel.includes(normAway);
        const diff = isAway ? s2 + hcp - s1 : s1 + hcp - s2;
        if (diff === 0) {
          return { status: 'cancelled', finalScore, halfTimeScore };
        }
      }
    }
  }

  // Handle 1ère MT Over/Under, BTTS, or 1X2 selections against the real first-half score (never FT)
  if (/1[eè]re\s*mt|1st\s*half|mi[- ]?temps/i.test(`${entry.marketCategory} ${entry.selection}`)) {
    if (!ht) return null;
    const htTotal = ht.s1 + ht.s2;
    const selLower = entry.selection.toLowerCase();
    if (/btts|les deux|marquent/i.test(selLower)) {
      const isNo = /\bnon\b|\bno\b/i.test(selLower);
      const both = ht.s1 > 0 && ht.s2 > 0;
      return { status: (isNo ? !both : both) ? 'won' : 'lost', finalScore, halfTimeScore };
    }
    const ld = extractLineAndDir(entry.selection);
    if (ld && /but|goal|plus|moins|over|under/i.test(selLower)) {
      if (htTotal === ld.line) {
        return { status: 'cancelled', finalScore, halfTimeScore };
      }
      const won = ld.isOver ? htTotal > ld.line : htTotal < ld.line;
      return { status: won ? 'won' : 'lost', finalScore, halfTimeScore };
    }
    const htClauseRes = evaluateSingleClause(
      entry.selection.replace(/1[eè]re\s*mt\s*[:\-·]?\s*/i, '').trim(),
      entry.marketCategory,
      normHome,
      normAway,
      ht.s1,
      ht.s2,
      match.subGame
    );
    if (htClauseRes !== null) {
      return { status: htClauseRes, finalScore, halfTimeScore };
    }
    return null;
  }

  // Safe, Top 5, FIFA, VIP Élite
  const clauses = entry.selection
    .split(/\s*&\s*|\s+\+\s+(?=\d|\D)/)
    .map((c) => c.trim())
    .filter(Boolean);

  if (clauses.length === 0) return null;

  let allWon = true;
  for (const clause of clauses) {
    const res = evaluateSingleClause(
      clause,
      entry.marketCategory,
      normHome,
      normAway,
      s1,
      s2,
      match.subGame
    );
    if (res === null) return null;
    if (res === 'lost') {
      allWon = false;
      break;
    }
  }

  return {
    status: allWon ? 'won' : 'lost',
    finalScore,
    halfTimeScore,
  };
}

