import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CloudSun,
  Crosshair,
  Crown,
  Flame,
  Gauge,
  ShieldAlert,
  Sparkles,
  Swords,
  Target,
  UserCheck,
} from 'lucide-react';
import type { MatchAiAnalysis } from '../types/radarMatch';

interface PredictionGoldSectionProps {
  homeTeam: string;
  awayTeam: string;
  analysis: MatchAiAnalysis;
  probs: { p1: number; px: number; p2: number };
}

function clamp(n: number, min = 0, max = 100): number {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function clampFloat(n: number, min = 0, max = 10): number {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, Math.round(n * 10) / 10));
}

function polarToCartesian(cx: number, cy: number, radius: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

export function PredictionGoldSection({
  homeTeam,
  awayTeam,
  analysis,
  probs,
}: PredictionGoldSectionProps) {
  const [expanded, setExpanded] = useState<boolean>(true);

  const radarAxes =
    Array.isArray(analysis.sigmaRadar) && analysis.sigmaRadar.length >= 6
      ? analysis.sigmaRadar.slice(0, 6)
      : [
          { axis: 'Enjeux', home: clampFloat(6 + probs.p1 / 30, 3, 9.5), away: clampFloat(5.8 + probs.p2 / 30, 3, 9.5) },
          { axis: "Force d'équipe", home: clampFloat(5.5 + probs.p1 / 25, 3, 9.5), away: clampFloat(5.4 + probs.p2 / 25, 3, 9.5) },
          { axis: 'Absences', home: 7.0, away: 6.5 },
          { axis: 'Style & Tempo', home: 6.8, away: 6.2 },
          { axis: 'Cotes & Lignes', home: clampFloat(5 + probs.p1 / 22, 3, 9.5), away: clampFloat(5 + probs.p2 / 22, 3, 9.5) },
          { axis: 'Forme Dom/Ext', home: clampFloat(5.8 + probs.p1 / 26, 3, 9.5), away: clampFloat(5.2 + probs.p2 / 26, 3, 9.5) },
        ];

  const homeRating = clampFloat(analysis.homeAiRating ?? 5.5 + probs.p1 / 30, 3.5, 9.6);
  const awayRating = clampFloat(analysis.awayAiRating ?? 5.3 + probs.p2 / 30, 3.5, 9.6);

  const homeShots = analysis.homeShotsEst ?? Math.max(6, Math.round(probs.p1 / 4));
  const awayShots = analysis.awayShotsEst ?? Math.max(5, Math.round(probs.p2 / 4));
  const homeSot = analysis.homeShotsOnTargetEst ?? Math.max(2, Math.round(homeShots * 0.38));
  const awaySot = analysis.awayShotsOnTargetEst ?? Math.max(2, Math.round(awayShots * 0.36));

  const headerProb = clamp(analysis.headerGoalProb ?? 24, 5, 65);
  const freeKickProb = clamp(analysis.freeKickGoalProb ?? 14, 3, 45);

  const goalProj = analysis.goalProjection ?? {
    over05: 88,
    over15: 72,
    over25: 51,
    over35: 28,
    bttsYes: 54,
  };

  const scorers =
    Array.isArray(analysis.estimatedScorers) && analysis.estimatedScorers.length > 0
      ? analysis.estimatedScorers.slice(0, 4)
      : [
          { player: `Attaquant #9 (${homeTeam.slice(0, 12)})`, team: 'home' as const, probability: 44, note: 'Finition dans la surface' },
          { player: `Ailier / Meneur (${homeTeam.slice(0, 12)})`, team: 'home' as const, probability: 31, note: 'Frappes mi-distance' },
          { player: `Attaquant #9 (${awayTeam.slice(0, 12)})`, team: 'away' as const, probability: 34, note: 'Contre-attaques rapides' },
        ];

  const assisters =
    Array.isArray(analysis.estimatedAssisters) && analysis.estimatedAssisters.length > 0
      ? analysis.estimatedAssisters.slice(0, 3)
      : [
          { player: `Meneur #10 (${homeTeam.slice(0, 12)})`, team: 'home' as const, probability: 38, note: 'Dernière passe axe & CPA' },
          { player: `Latéral / Ailier (${awayTeam.slice(0, 12)})`, team: 'away' as const, probability: 27, note: 'Centres en retrait' },
        ];

  const zonesHome = analysis.actionZones?.home ?? { leftWing: 34, center: 38, rightWing: 28 };
  const zonesAway = analysis.actionZones?.away ?? { leftWing: 29, center: 35, rightWing: 36 };

  const keyDuel = analysis.keyDuel ?? {
    title: 'Bataille du milieu & transitions rapides',
    summary: `L'issue dépendra de la capacité de ${homeTeam} à verrouiller l'axe face aux projections rapides de ${awayTeam}.`,
    xFactors: [
      'Efficacité dans les 20 dernières minutes',
      'Coups de pied arrêtés offensifs',
      'Gestion des cartons au milieu de terrain',
    ],
  };

  const absences = analysis.absencesImpact ?? {
    homeSummary: 'Rotation maîtrisée sur les postes offensifs clés.',
    awaySummary: 'Quelques ajustements défensifs sur les couloirs.',
    impactLevel: 'Modéré',
  };

  const styleTempo = analysis.styleAndTempo ?? {
    tempoLabel: 'Rythme soutenu',
    homeStyle: 'Contrôle du ballon & pressing coordonné',
    awayStyle: 'Bloc médian & transitions directes',
    pressingHome: clamp(54 + probs.p1 * 0.25, 35, 88),
    pressingAway: clamp(46 + probs.p2 * 0.25, 30, 84),
    directPlayHome: 48,
    directPlayAway: 62,
  };

  const weather = analysis.weatherAnalysis ?? {
    condition: 'Ciel dégagé · Pelouse rapide',
    temperatureC: 17,
    windKmh: 11,
    pitchImpact: 'Conditions stables favorisant les combinaisons courtes et les tirs de loin.',
  };

  // Build hexagonal SVG points
  const cx = 140;
  const cy = 125;
  const maxR = 78;
  const rings = [0.2, 0.4, 0.6, 0.8, 1];

  const makePolygonPoints = (values: number[]) =>
    values
      .map((val, idx) => {
        const ratio = Math.min(1, Math.max(0.1, val / 10));
        const p = polarToCartesian(cx, cy, maxR * ratio, idx * 60);
        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      })
      .join(' ');

  const homePoly = makePolygonPoints(radarAxes.map((a) => clampFloat(a.home, 1, 10)));
  const awayPoly = makePolygonPoints(radarAxes.map((a) => clampFloat(a.away, 1, 10)));

  return (
    <section className="rounded-2xl border border-amber-400/50 dark:border-amber-500/35 bg-amber-50/40 dark:bg-[#110E07] overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-amber-400/30 dark:border-amber-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Crown className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
            <h4 className="font-display text-sm sm:text-base font-bold text-slate-950 dark:text-amber-100">
              Prédiction Gold
            </h4>
            <span className="text-[11px] font-mono font-bold tracking-wider text-amber-700 dark:text-amber-300">
              GOLD
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-amber-100/75 leading-relaxed">
            Buteurs, passeurs, score à la mi-temps, Sigma radar, zones d&apos;action, absences, style &amp; météo IA.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="px-4 py-2 text-xs font-bold rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors whitespace-nowrap shrink-0"
        >
          {expanded ? 'Masquer la Prédiction Gold' : 'Voir la Prédiction Gold'}
        </button>
      </div>

      {expanded && (
        <div className="p-4 sm:p-5 space-y-5">
          {/* 1. Sigma Radar + Notes IA (like screenshot reference) */}
          <div className="rounded-2xl border border-blue-100 dark:border-blue-500/20 bg-white dark:bg-[#0B172E] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-900 dark:text-sky-300">
                Sigma Radar · Analyse Match
              </span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                Échelle 0 – 10
              </span>
            </div>

            <div className="flex justify-center">
              <svg viewBox="0 0 280 250" className="w-full max-w-[300px] h-auto" role="img" aria-label="Radar tactique à 6 axes">
                {rings.map((r) => {
                  const pts = [0, 1, 2, 3, 4, 5]
                    .map((idx) => {
                      const p = polarToCartesian(cx, cy, maxR * r, idx * 60);
                      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
                    })
                    .join(' ');
                  return (
                    <polygon
                      key={r}
                      points={pts}
                      fill="none"
                      stroke="currentColor"
                      className="text-blue-100 dark:text-blue-500/20"
                      strokeWidth="1"
                    />
                  );
                })}
                {[0, 1, 2, 3, 4, 5].map((idx) => {
                  const outer = polarToCartesian(cx, cy, maxR, idx * 60);
                  return (
                    <line
                      key={idx}
                      x1={cx}
                      y1={cy}
                      x2={outer.x}
                      y2={outer.y}
                      stroke="currentColor"
                      className="text-blue-100 dark:text-blue-500/20"
                      strokeWidth="1"
                    />
                  );
                })}
                <polygon
                  points={homePoly}
                  fill="rgba(37, 99, 235, 0.28)"
                  stroke="#2563EB"
                  strokeWidth="2.2"
                />
                <polygon
                  points={awayPoly}
                  fill="rgba(56, 189, 248, 0.24)"
                  stroke="#38BDF8"
                  strokeWidth="2.2"
                />
                {radarAxes.map((item, idx) => {
                  const lblPos = polarToCartesian(cx, cy, maxR + 22, idx * 60);
                  const anchor =
                    Math.abs(lblPos.x - cx) < 12 ? 'middle' : lblPos.x > cx ? 'start' : 'end';
                  return (
                    <text
                      key={`${item.axis}-${idx}`}
                      x={lblPos.x}
                      y={lblPos.y + 3}
                      textAnchor={anchor}
                      className="fill-slate-700 dark:fill-slate-300 text-[9px] font-semibold"
                    >
                      {item.axis}
                    </text>
                  );
                })}
              </svg>
            </div>

            <div className="space-y-1.5">
              <div className="text-center text-xs font-bold text-slate-800 dark:text-slate-200">
                Notes IA (AI Ratings)
              </div>
              <div className="grid grid-cols-2 rounded-xl overflow-hidden font-mono text-xs font-bold tabular-nums">
                <div className="bg-blue-600 dark:bg-blue-500 text-white px-3 py-2 text-center truncate">
                  {homeTeam.slice(0, 14)} {homeRating.toFixed(1)}
                </div>
                <div className="bg-sky-600 dark:bg-sky-500 text-white px-3 py-2 text-center truncate">
                  {awayTeam.slice(0, 14)} {awayRating.toFixed(1)}
                </div>
              </div>
            </div>
          </div>

          {/* 2. Buteurs & Passeurs estimés */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="rounded-xl border border-blue-100 dark:border-blue-500/15 bg-white dark:bg-[#0B172E] p-3.5 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                <Crosshair className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" aria-hidden="true" />
                <span>Buteurs estimés</span>
              </div>
              <div className="divide-y divide-blue-50 dark:divide-blue-500/10">
                {scorers.map((s, idx) => (
                  <div key={`${s.player}-${idx}`} className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {s.player}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {s.team === 'home' ? homeTeam.slice(0, 14) : awayTeam.slice(0, 14)} · {s.note}
                      </div>
                    </div>
                    <span className="font-mono font-bold tabular-nums text-blue-700 dark:text-sky-400 shrink-0">
                      {clamp(s.probability, 5, 85)}%
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-blue-100 dark:border-blue-500/15 bg-white dark:bg-[#0B172E] p-3.5 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                <UserCheck className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                <span>Passeurs estimés</span>
              </div>
              <div className="divide-y divide-blue-50 dark:divide-blue-500/10">
                {assisters.map((a, idx) => (
                  <div key={`${a.player}-${idx}`} className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {a.player}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {a.team === 'home' ? homeTeam.slice(0, 14) : awayTeam.slice(0, 14)} · {a.note}
                      </div>
                    </div>
                    <span className="font-mono font-bold tabular-nums text-sky-600 dark:text-sky-400 shrink-0">
                      {clamp(a.probability, 5, 75)}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 3. Score à la mi-temps (si dispo 1xBet), Tirs & tirs cadrés, But tête & coup franc */}
          {(() => {
            const hideFirstHalf =
              analysis.availableMarkets?.hasFirstHalf === false ||
              analysis.matchFormat === 'rush5x5' ||
              analysis.matchFormat === 'penalty' ||
              !analysis.firstHalfExactScore;
            return (
              <div className={`grid grid-cols-1 gap-3 ${hideFirstHalf ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>
                {!hideFirstHalf && (
                  <div className="rounded-xl border border-blue-100 dark:border-blue-500/15 bg-white dark:bg-[#0B172E] p-3.5 space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Score à la mi-temps
                    </div>
                    <div className="font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-white">
                      {analysis.firstHalfExactScore}
                    </div>
                    <div className="text-[11px] text-blue-700 dark:text-sky-400 font-medium">
                      {analysis.halfTimeLeader || analysis.firstHalfTotalGoals}
                    </div>
                  </div>
                )}

            <div className="rounded-xl border border-blue-100 dark:border-blue-500/15 bg-white dark:bg-[#0B172E] p-3.5 space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Tirs &amp; tirs cadrés estimés
              </div>
              <div className="font-mono text-xs tabular-nums space-y-1">
                <div className="flex justify-between text-slate-800 dark:text-slate-200">
                  <span className="truncate max-w-[110px]">{homeTeam}</span>
                  <span className="font-bold text-blue-700 dark:text-sky-400">
                    {homeShots} ({homeSot} cadrés)
                  </span>
                </div>
                <div className="flex justify-between text-slate-800 dark:text-slate-200">
                  <span className="truncate max-w-[110px]">{awayTeam}</span>
                  <span className="font-bold text-sky-600 dark:text-sky-300">
                    {awayShots} ({awaySot} cadrés)
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-blue-100 dark:border-blue-500/15 bg-white dark:bg-[#0B172E] p-3.5 space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                But tête &amp; coup franc
              </div>
              <div className="font-mono text-xs tabular-nums space-y-1">
                <div className="flex justify-between text-slate-800 dark:text-slate-200">
                  <span>But de la tête</span>
                  <span className="font-bold text-amber-600 dark:text-amber-300">{headerProb}%</span>
                </div>
                <div className="flex justify-between text-slate-800 dark:text-slate-200">
                  <span>Sur coup franc</span>
                  <span className="font-bold text-amber-600 dark:text-amber-300">{freeKickProb}%</span>
                </div>
              </div>
            </div>
              </div>
            );
          })()}

          {/* 4. Projection des buts (Over 0.5 -> 3.5 & BTTS) */}
          <div className="rounded-xl border border-blue-100 dark:border-blue-500/15 bg-white dark:bg-[#0B172E] p-3.5 space-y-2.5">
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Target className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" aria-hidden="true" />
              <span>Projection des buts (Over/Under · BTTS)</span>
            </div>
            <div className="grid grid-cols-5 gap-1.5 text-center font-mono tabular-nums">
              {[
                { label: '+0.5', val: goalProj.over05 },
                { label: '+1.5', val: goalProj.over15 },
                { label: '+2.5', val: goalProj.over25 },
                { label: '+3.5', val: goalProj.over35 },
                { label: 'BTTS', val: goalProj.bttsYes },
              ].map((item, itemIdx) => (
                <div
                  key={`${item.label}-${itemIdx}`}
                  className="rounded-lg bg-[#F4F8FF] dark:bg-[#0F203D] border border-blue-100 dark:border-blue-500/15 py-1.5 px-1"
                >
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">{item.label}</div>
                  <div className="text-xs font-bold text-blue-700 dark:text-sky-400">
                    {clamp(item.val, 5, 98)}%
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 5. Courbe de momentum (Point de bascule) + Zones d'action terrain */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="rounded-xl border border-blue-100 dark:border-blue-500/15 bg-white dark:bg-[#0B172E] p-3.5 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                <Activity className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" aria-hidden="true" />
                <span>Point de bascule &amp; Momentum</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {analysis.momentumTurningPoint ||
                  'Accélération attendue entre la 55’ et la 75’ avec la montée des latéraux et les changements tactiques.'}
              </p>
            </div>

            <div className="rounded-xl border border-blue-100 dark:border-blue-500/15 bg-white dark:bg-[#0B172E] p-3.5 space-y-2">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Zones d&apos;action (Ailes vs Axe)
              </div>
              <div className="space-y-1.5 text-[11px] font-mono tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="text-blue-700 dark:text-sky-400 font-semibold truncate max-w-[95px]">
                    {homeTeam}
                  </span>
                  <span className="text-slate-700 dark:text-slate-200">
                    G {clamp(zonesHome.leftWing)}% · Axe {clamp(zonesHome.center)}% · D {clamp(zonesHome.rightWing)}%
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sky-600 dark:text-sky-300 font-semibold truncate max-w-[95px]">
                    {awayTeam}
                  </span>
                  <span className="text-slate-700 dark:text-slate-200">
                    G {clamp(zonesAway.leftWing)}% · Axe {clamp(zonesAway.center)}% · D {clamp(zonesAway.rightWing)}%
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* 6. Duel clé & Facteurs X + Impact des absences */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="rounded-xl border border-blue-100 dark:border-blue-500/15 bg-white dark:bg-[#0B172E] p-3.5 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                <Swords className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" aria-hidden="true" />
                <span>Duel clé &amp; facteurs X</span>
              </div>
              <div className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                {keyDuel.title}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {keyDuel.summary}
              </p>
              {Array.isArray(keyDuel.xFactors) && keyDuel.xFactors.length > 0 && (
                <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                  {keyDuel.xFactors.slice(0, 3).join(' · ')}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-blue-100 dark:border-blue-500/15 bg-white dark:bg-[#0B172E] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400" aria-hidden="true" />
                  <span>Impact des absences</span>
                </span>
                <span className="font-mono text-[11px] font-semibold text-amber-600 dark:text-amber-300">
                  {absences.impactLevel}
                </span>
              </div>
              <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                <p>
                  <span className="font-semibold text-blue-700 dark:text-sky-400">
                    {homeTeam.slice(0, 14)} :{' '}
                  </span>
                  {absences.homeSummary}
                </p>
                <p>
                  <span className="font-semibold text-sky-600 dark:text-sky-300">
                    {awayTeam.slice(0, 14)} :{' '}
                  </span>
                  {absences.awaySummary}
                </p>
              </div>
            </div>
          </div>

          {/* 7. Style & tempo + Analyse IA météo */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="rounded-xl border border-blue-100 dark:border-blue-500/15 bg-white dark:bg-[#0B172E] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Gauge className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" aria-hidden="true" />
                  <span>Style &amp; tempo</span>
                </span>
                <span className="font-mono text-[11px] text-blue-700 dark:text-sky-400 font-semibold">
                  {styleTempo.tempoLabel}
                </span>
              </div>
              <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                <p>
                  <span className="font-semibold text-blue-700 dark:text-sky-400">
                    {homeTeam.slice(0, 14)} :{' '}
                  </span>
                  {styleTempo.homeStyle} · Pressing {clamp(styleTempo.pressingHome)}%
                </p>
                <p>
                  <span className="font-semibold text-sky-600 dark:text-sky-300">
                    {awayTeam.slice(0, 14)} :{' '}
                  </span>
                  {styleTempo.awayStyle} · Pressing {clamp(styleTempo.pressingAway)}%
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-blue-100 dark:border-blue-500/15 bg-white dark:bg-[#0B172E] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <CloudSun className="w-3.5 h-3.5 text-amber-500 dark:text-amber-300" aria-hidden="true" />
                  <span>Analyse IA Météo &amp; Conditions</span>
                </span>
                <span className="font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                  {Math.round(weather.temperatureC)}°C · Vent {Math.round(weather.windKmh)} km/h
                </span>
              </div>
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {weather.condition}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {weather.pitchImpact}
              </p>
            </div>
          </div>

          {/* 8. Angle parieur & confiance */}
          <div className="rounded-xl border border-amber-400/40 dark:border-amber-500/25 bg-white dark:bg-[#0B172E] p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-300">
                <Flame className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Angle parieur &amp; confiance IA</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {analysis.aiValueAnalysis?.valueComment ||
                  `Marché principal : ${analysis.oneXTwoPick} · Double Chance ${analysis.doubleChancePick} · Total ${analysis.totalGoalsPick}`}
              </p>
            </div>
            <div className="font-mono text-sm font-bold tabular-nums text-blue-700 dark:text-sky-400 shrink-0 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Confiance {clamp(analysis.confidence)}%</span>
            </div>
          </div>

          {!analysis.estimatedScorers && (
            <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Actualisez l&apos;analyse IA pour recalculer les données Gold en temps réel.</span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
