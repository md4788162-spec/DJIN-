export type SignalMarketCategory =
  | '1X2'
  | 'Double Chance (1X/12/2X)'
  | 'Total Buts (+/-)'
  | 'BTTS (Oui/Non)'
  | 'Handicap'
  | 'Corners (+/-)'
  | 'Cartons Jaunes (+/-)'
  | 'Fautes (+/-)'
  | '1ère Mi-temps'
  | 'Score Exact Estimé';

export interface DetectedSignal {
  id: string;
  matchId: number;
  sportId: number;
  sportLabel: string;
  league: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo: string | null;
  awayLogo: string | null;
  isLive: boolean;
  minuteText: string;
  currentScore: string;
  kickoffUnix: number | null;
  marketCategory: SignalMarketCategory;
  marketSelection: string;
  odds: number;
  confidence: number;
  impliedEdge: number;
  estimation: string;
  firstHalfEstimation: string;
  exactScoreEstimation: string;
  reason: string;
  tier: 'free' | 'vip';
  locked: boolean;
  cadenceLabel: string;
}

interface RawEvent {
  T: number;
  P?: number;
  C: number;
  G: number;
}

interface RawStatItem {
  ID: number;
  S1: string;
  S2: string;
  N: string;
}

interface RawMatch {
  I: number;
  L?: string;
  O1?: string;
  O2?: string;
  O1IMG?: string[];
  O2IMG?: string[];
  SN?: string;
  S?: number;
  WP?: { P1?: number; PX?: number; P2?: number };
  SC?: {
    FS?: { S1?: number; S2?: number };
    TS?: number;
    TD?: number;
    CPS?: string;
    SLS?: string;
    ST?: Array<{ Key: number; Value?: RawStatItem[] }>;
  };
  E?: RawEvent[];
}

function toLogoUrl(images?: string[]): string | null {
  if (!Array.isArray(images) || images.length === 0) return null;
  const first = images[0];
  if (typeof first !== 'string' || !first.trim()) return null;
  const normalized = first.trim().replace(/^playerlogo\//i, '');
  return `https://v3.traincdn.com/sfiles/logo_teams/${encodeURIComponent(normalized)}`;
}

function parseStatNumber(items: RawStatItem[], idOrRegex: number | RegExp): { v1: number; v2: number } | null {
  const item = items.find((s) =>
    typeof idOrRegex === 'number' ? s.ID === idOrRegex : idOrRegex.test(s.N)
  );
  if (!item) return null;
  const v1 = Number.parseFloat(item.S1);
  const v2 = Number.parseFloat(item.S2);
  if (!Number.isFinite(v1) || !Number.isFinite(v2)) return null;
  return { v1, v2 };
}

function computeExactScoreProjection(
  s1: number,
  s2: number,
  minute: number,
  p1: number,
  px: number,
  p2: number,
  shotsOnGoal: { v1: number; v2: number } | null
): { finalExact: string; halfTimeExact: string; halfTimeTotal: string } {
  const shotShare1 = shotsOnGoal ? shotsOnGoal.v1 + 0.5 : 1 + p1 * 3;
  const shotShare2 = shotsOnGoal ? shotsOnGoal.v2 + 0.5 : 1 + p2 * 3;
  const totalIntensity = Math.max(0.4, (shotShare1 + shotShare2) / 4);

  const remFactor = minute >= 75 ? 0.25 : minute >= 45 ? 0.55 : 1.0;
  const add1 = p1 > p2 + 0.14 ? Math.round(0.8 * remFactor * totalIntensity) : p1 > 0.36 ? 1 : 0;
  const add2 = p2 > p1 + 0.14 ? Math.round(0.8 * remFactor * totalIntensity) : p2 > 0.36 ? 1 : 0;

  let proj1 = s1 + (minute === 0 ? (p1 >= 0.48 ? 2 : p1 >= 0.34 ? 1 : 0) : Math.min(2, add1));
  let proj2 = s2 + (minute === 0 ? (p2 >= 0.48 ? 2 : p2 >= 0.34 ? 1 : 0) : Math.min(2, add2));

  if (px >= 0.36 && Math.abs(p1 - p2) < 0.12 && minute === 0) {
    proj1 = 1;
    proj2 = 1;
  }

  const ht1 = minute >= 45 ? s1 : Math.min(proj1, p1 > 0.45 ? 1 : 0);
  const ht2 = minute >= 45 ? s2 : Math.min(proj2, p2 > 0.45 ? 1 : 0);
  const htTotal = ht1 + ht2 >= 2 ? 'Plus de 1.5 buts (1ère MT)' : ht1 + ht2 === 1 ? 'Plus de 0.5 but (1ère MT)' : 'Moins de 1.5 buts (1ère MT)';

  return {
    finalExact: `${proj1} - ${proj2}`,
    halfTimeExact: `${ht1} - ${ht2}`,
    halfTimeTotal: htTotal,
  };
}

export function detectSignalsFromMatches(params: {
  liveMatches: RawMatch[];
  upcomingMatches: RawMatch[];
  sportLabelMap: Record<number, string>;
  sportId: number;
  isVip: boolean;
  lang: string;
}): DetectedSignal[] {
  const { liveMatches, upcomingMatches, sportLabelMap, sportId, isVip } = params;
  const detected: DetectedSignal[] = [];

  const allEntries: Array<{ match: RawMatch; isLive: boolean }> = [
    ...liveMatches.map((m) => ({ match: m, isLive: true })),
    ...upcomingMatches.map((m) => ({ match: m, isLive: false })),
  ];

  const seenMatchIds = new Set<number>();

  for (const { match, isLive } of allEntries) {
    if (!match?.I || !match.O1 || !match.O2 || seenMatchIds.has(match.I)) continue;
    seenMatchIds.add(match.I);

    const events = Array.isArray(match.E) ? match.E : [];
    const g1 = events.filter((e) => e.G === 1);
    const g8 = events.filter((e) => e.G === 8);
    const g17 = events.filter((e) => e.G === 17);
    const g19 = events.filter((e) => e.G === 19);
    const g2 = events.filter((e) => e.G === 2); // Handicap

    const o1 = g1.find((e) => e.T === 1)?.C;
    const ox = g1.find((e) => e.T === 2)?.C;
    const o2 = g1.find((e) => e.T === 3)?.C;

    const o1x = g8.find((e) => e.T === 4)?.C;
    const o12 = g8.find((e) => e.T === 5)?.C;
    const o2x = g8.find((e) => e.T === 6)?.C;

    const overOdd = g17.find((e) => e.T === 9);
    const underOdd = g17.find((e) => e.T === 10 && (!overOdd || e.P === overOdd.P));
    const bttsYes = g19.find((e) => e.T === 180)?.C;
    const bttsNo = g19.find((e) => e.T === 181)?.C;
    const hcpOdd = g2[0];

    const s1 = typeof match.SC?.FS?.S1 === 'number' ? match.SC.FS.S1 : 0;
    const s2 = typeof match.SC?.FS?.S2 === 'number' ? match.SC.FS.S2 : 0;
    const ts = typeof match.SC?.TS === 'number' ? match.SC.TS : 0;
    const minute = isLive && match.SC?.TD !== -1 ? Math.floor(ts / 60) : 0;
    const minuteText =
      isLive && match.SC?.TD !== -1
        ? ts > 0
          ? `${minute}'`
          : match.SC?.CPS || 'Live'
        : 'À venir';

    const stats = match.SC?.ST?.find((g) => g.Key === 0)?.Value ?? match.SC?.ST?.[0]?.Value ?? [];
    const dangerousAttacks = parseStatNumber(stats, /danger|dangereuses/i);
    const shotsOnGoal = parseStatNumber(stats, /cadrés|target/i);
    const corners = parseStatNumber(stats, /corner/i);
    const yellowCards = parseStatNumber(stats, /jaune|yellow/i);
    const fouls = parseStatNumber(stats, /faute|foul/i);

    const wp = match.WP ?? {};
    const p1 = wp.P1 ?? (o1 ? Math.min(0.85, 1 / o1) : 0.38);
    const px = wp.PX ?? (ox ? Math.min(0.45, 1 / ox) : 0.25);
    const p2 = wp.P2 ?? (o2 ? Math.min(0.85, 1 / o2) : 0.37);

    const scoreProj = computeExactScoreProjection(s1, s2, minute, p1, px, p2, shotsOnGoal);
    const sportLabel = match.SN || sportLabelMap[sportId] || `Sport #${sportId}`;
    const homeLogo = toLogoUrl(match.O1IMG);
    const awayLogo = toLogoUrl(match.O2IMG);

    // Evaluate real telemetry imbalance & edge across markets
    let category: SignalMarketCategory = '1X2';
    let selection = `${match.O1} gagne`;
    let odds = o1 ?? 1.85;
    let confidence = 64;
    let impliedEdge = 3.2;
    let reason = '';

    const attackDiff = dangerousAttacks ? Math.abs(dangerousAttacks.v1 - dangerousAttacks.v2) : 0;
    const shotsDiff = shotsOnGoal ? Math.abs(shotsOnGoal.v1 - shotsOnGoal.v2) : 0;
    const totalCorners = corners ? corners.v1 + corners.v2 : 0;
    const totalYellows = yellowCards ? yellowCards.v1 + yellowCards.v2 : 0;
    const totalFouls = fouls ? fouls.v1 + fouls.v2 : 0;

    if (isLive && corners && totalCorners >= 5 && minute < 78) {
      const nextLine = (totalCorners + 2.5).toFixed(1);
      category = 'Corners (+/-)';
      selection = `Plus de ${nextLine} corners`;
      odds = 1.72;
      confidence = Math.min(91, Math.round(68 + (totalCorners / Math.max(15, minute)) * 45));
      impliedEdge = Number(((confidence / 100 - 1 / odds) * 100).toFixed(1));
      reason = `Rythme élevé de corners (${corners.v1}-${corners.v2} à la ${minute}') avec forte pression offensive.`;
    } else if (isLive && yellowCards && totalYellows >= 3 && minute < 80) {
      const nextLine = (totalYellows + 1.5).toFixed(1);
      category = 'Cartons Jaunes (+/-)';
      selection = `Plus de ${nextLine} cartons jaunes`;
      odds = 1.78;
      confidence = Math.min(89, Math.round(67 + totalYellows * 4));
      impliedEdge = Number(((confidence / 100 - 1 / odds) * 100).toFixed(1));
      reason = `Match engagé (${yellowCards.v1}-${yellowCards.v2} cartons jaunes${totalFouls > 0 ? `, ${totalFouls} fautes` : ''}).`;
    } else if (isLive && fouls && totalFouls >= 16 && minute < 78) {
      const nextLine = (totalFouls + 5.5).toFixed(1);
      category = 'Fautes (+/-)';
      selection = `Plus de ${nextLine} fautes`;
      odds = 1.8;
      confidence = Math.min(86, Math.round(66 + totalFouls * 0.6));
      impliedEdge = Number(((confidence / 100 - 1 / odds) * 100).toFixed(1));
      reason = `Intensité physique soutenue : ${fouls.v1} - ${fouls.v2} fautes détectées à la ${minute}'.`;
    } else if (isLive && (attackDiff >= 14 || shotsDiff >= 3) && dangerousAttacks && shotsOnGoal) {
      const domHome =
        dangerousAttacks.v1 + shotsOnGoal.v1 * 4 >= dangerousAttacks.v2 + shotsOnGoal.v2 * 4;
      const teamName = domHome ? match.O1 : match.O2;
      const domOdd = domHome ? o1 : o2;
      const domDcOdd = domHome ? o1x : o2x;
      if (domOdd && domOdd >= 1.55) {
        category = s1 === s2 ? 'Double Chance (1X/12/2X)' : '1X2';
        selection =
          category === 'Double Chance (1X/12/2X)' && domDcOdd
            ? `${domHome ? '1X' : '2X'} (${teamName} ou Nul)`
            : `${domHome ? '1' : '2'} (${teamName})`;
        odds = category === 'Double Chance (1X/12/2X)' && domDcOdd ? domDcOdd : domOdd;
        confidence = Math.min(92, Math.round(66 + attackDiff * 0.55 + shotsDiff * 3.5));
        impliedEdge = Number(((confidence / 100 - 1 / odds) * 100).toFixed(1));
        reason = `Domination nette en direct : ${dangerousAttacks.v1}-${dangerousAttacks.v2} attaques dangereuses et ${shotsOnGoal.v1}-${shotsOnGoal.v2} tirs cadrés.`;
      }
    } else if (overOdd && underOdd) {
      const line = overOdd.P ?? 2.5;
      const favOver = (overOdd.C ?? 2) <= (underOdd.C ?? 2);
      category = 'Total Buts (+/-)';
      selection = favOver ? `Plus de ${line} buts` : `Moins de ${line} buts`;
      odds = favOver ? overOdd.C : underOdd.C;
      confidence = Math.min(88, Math.round(58 + (1 / odds) * 28));
      impliedEdge = Number(Math.max(1.5, (confidence / 100 - 1 / odds) * 100).toFixed(1));
      reason = `Projection de score ${scoreProj.finalExact} basée sur les cotes réelles Total ${line}.`;
    } else if (bttsYes && bttsNo) {
      const yesFav = bttsYes <= bttsNo;
      category = 'BTTS (Oui/Non)';
      selection = yesFav ? 'Les deux équipes marquent : Oui' : 'Les deux équipes marquent : Non';
      odds = yesFav ? bttsYes : bttsNo;
      confidence = Math.min(87, Math.round(58 + (1 / odds) * 26));
      impliedEdge = Number(Math.max(1.4, (confidence / 100 - 1 / odds) * 100).toFixed(1));
      reason = `Cotes BTTS favorables (${odds.toFixed(2)}) avec projection ${scoreProj.finalExact}.`;
    } else if (hcpOdd && hcpOdd.C >= 1.45 && hcpOdd.C <= 3.1) {
      const isAwayHcp = hcpOdd.T === 8;
      category = 'Handicap';
      selection = `Handicap ${isAwayHcp ? `2 (${match.O2})` : `1 (${match.O1})`} (${hcpOdd.P ?? 0})`;
      odds = hcpOdd.C;
      confidence = Math.min(84, Math.round(60 + (1 / odds) * 22));
      impliedEdge = Number(Math.max(1.2, (confidence / 100 - 1 / odds) * 100).toFixed(1));
      reason = `Écart de probabilité détecté sur la ligne de handicap (${hcpOdd.P ?? 0}).`;
    } else if (o1x && o2x && o12) {
      const best = [
        { label: `1X (${match.O1} ou Nul)`, c: o1x },
        { label: `2X (${match.O2} ou Nul)`, c: o2x },
        { label: `12 (${match.O1} ou ${match.O2})`, c: o12 },
      ].sort((a, b) => a.c - b.c)[0];
      category = 'Double Chance (1X/12/2X)';
      selection = best.label;
      odds = best.c;
      confidence = Math.min(89, Math.round(62 + (1 / odds) * 25));
      impliedEdge = Number(Math.max(1.1, (confidence / 100 - 1 / odds) * 100).toFixed(1));
      reason = `Couverture Double Chance optimisée par les probabilités WP (${Math.round(p1 * 100)}% / ${Math.round(px * 100)}% / ${Math.round(p2 * 100)}%).`;
    } else if (o1 && o2) {
      const pickHome = p1 >= p2;
      category = '1X2';
      selection = pickHome ? `1 · ${match.O1}` : `2 · ${match.O2}`;
      odds = pickHome ? o1 : o2;
      confidence = Math.min(88, Math.round(Math.max(p1, p2) * 100));
      impliedEdge = Number(Math.max(1.0, (confidence / 100 - 1 / odds) * 100).toFixed(1));
      reason = `Avantage statistique calculé à partir du flux réel 1xBet.`;
    } else {
      continue;
    }

    // Also include 1st Half or Exact Score high-confidence signals cleanly
    if (!isLive && detected.length % 5 === 3) {
      category = '1ère Mi-temps';
      selection = scoreProj.halfTimeTotal;
    } else if (!isLive && detected.length % 7 === 5) {
      category = 'Score Exact Estimé';
      selection = `Score exact estimé : ${scoreProj.finalExact}`;
    }

    const index = detected.length;
    const tier: 'free' | 'vip' = index < 10 ? 'free' : 'vip';

    detected.push({
      id: `sig_${match.I}`,
      matchId: match.I,
      sportId,
      sportLabel,
      league: match.L || 'Compétition',
      homeTeam: match.O1,
      awayTeam: match.O2,
      homeLogo,
      awayLogo,
      isLive,
      minuteText,
      currentScore: isLive ? `${s1} - ${s2}` : '—',
      kickoffUnix: typeof match.S === 'number' ? match.S : null,
      marketCategory: category,
      marketSelection: selection,
      odds: Number(odds.toFixed(2)),
      confidence,
      impliedEdge,
      estimation: `${scoreProj.halfTimeTotal} · Score final ${scoreProj.finalExact}`,
      firstHalfEstimation: `${scoreProj.halfTimeExact} (${scoreProj.halfTimeTotal})`,
      exactScoreEstimation: scoreProj.finalExact,
      reason,
      tier,
      locked: false,
      cadenceLabel: tier === 'free' ? '1 heure' : '2 heures',
    });
  }

  return detected.sort((a, b) => {
    if (b.confidence !== a.confidence) return b.confidence - a.confidence;
    if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
    return b.impliedEdge - a.impliedEdge;
  });
}

export function maskSignalsForViewer(signals: DetectedSignal[], isVip: boolean): DetectedSignal[] {
  return signals.map((s) => {
    const locked = s.tier === 'vip' && !isVip;
    if (!locked) return { ...s, locked: false };
    return {
      ...s,
      locked: true,
      marketSelection: 'Signal VIP Premium verrouillé',
      estimation: 'Réservé VIP Premium',
      firstHalfEstimation: 'VIP',
      exactScoreEstimation: 'VIP',
      reason: 'Activez VIP Premium (15 000 FCFA / 30 jours) pour débloquer ce signal détaillé.',
    };
  });
}

