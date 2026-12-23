import { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Loader2,
  RefreshCw,
  ShieldAlert,
  UserCheck,
  Users,
} from 'lucide-react';
import type { AbsentPlayerEntry, LineupPlayerEntry, MatchIntelPayload } from '../types/radarMatch';

interface MatchLineupsViewProps {
  homeTeam: string;
  awayTeam: string;
  intel: MatchIntelPayload | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

function getRatingBadgeClass(rating: number, isBest?: boolean): string {
  if (isBest) return 'bg-[#00A846] text-white ring-1 ring-white/90';
  if (rating >= 7.0) return 'bg-[#10A84B] text-white';
  if (rating >= 6.0) return 'bg-[#E59E1B] text-white';
  if (rating >= 5.5) return 'bg-[#F06418] text-white';
  return 'bg-[#DC2626] text-white';
}

function CountryFlag({
  code,
  flagUrl,
  alt,
}: {
  code?: string;
  flagUrl?: string;
  alt?: string;
}) {
  const [primaryFailed, setPrimaryFailed] = useState(false);
  const [fallbackFailed, setFallbackFailed] = useState(false);

  useEffect(() => {
    setPrimaryFailed(false);
    setFallbackFailed(false);
  }, [flagUrl, code]);

  const clean = (code || '').trim().toUpperCase();
  const hasIso = /^[A-Z]{2}$/.test(clean);

  if (flagUrl && !primaryFailed) {
    return (
      <img
        src={flagUrl}
        alt={alt || clean || 'Pays'}
        referrerPolicy="no-referrer"
        loading="lazy"
        decoding="async"
        onError={() => setPrimaryFailed(true)}
        className="w-4 h-3 object-cover rounded-[2px] border border-slate-200 dark:border-white/15 shrink-0"
      />
    );
  }

  if (hasIso && !fallbackFailed) {
    return (
      <img
        src={`https://flagcdn.com/w40/${clean.toLowerCase()}.png`}
        alt={alt || clean}
        referrerPolicy="no-referrer"
        loading="lazy"
        decoding="async"
        onError={() => setFallbackFailed(true)}
        className="w-4 h-3 object-cover rounded-[2px] border border-slate-200 dark:border-white/15 shrink-0"
      />
    );
  }

  if (hasIso) {
    return (
      <span className="inline-block w-4 text-center font-mono text-[9px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
        {clean}
      </span>
    );
  }

  return null;
}

function PlayerPortrait({
  photoUrl,
  name,
  fallbackNumber,
  sizeClass,
  ringClass,
  fallbackBgClass,
}: {
  photoUrl?: string;
  name: string;
  fallbackNumber?: number | string;
  sizeClass: string;
  ringClass: string;
  fallbackBgClass: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [photoUrl]);

  if (photoUrl && !failed) {
    return (
      <img
        src={photoUrl}
        alt={name}
        referrerPolicy="no-referrer"
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className={`${sizeClass} rounded-full object-cover object-top bg-white dark:bg-[#0B172E] ${ringClass} shadow-sm shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full flex items-center justify-center font-mono text-[10px] font-bold tabular-nums shadow-sm ${ringClass} ${fallbackBgClass} shrink-0`}
    >
      {fallbackNumber ?? name.slice(0, 2).toUpperCase()}
    </div>
  );
}

function GoalIconBadge({ goals }: { goals: number }) {
  return (
    <span
      className="relative inline-flex items-center justify-center w-4 h-4 rounded-full bg-white dark:bg-[#0B172E] border border-blue-200 dark:border-white/25 text-[10px] leading-none shadow-xs"
      title={goals > 1 ? `${goals} buts` : 'But'}
    >
      <span aria-hidden="true">⚽</span>
      {goals > 1 ? (
        <span className="absolute -top-1.5 -right-1.5 min-w-[13px] h-[13px] px-0.5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-[8px] font-bold flex items-center justify-center">
          {goals}
        </span>
      ) : null}
    </span>
  );
}

function PlayerEventBadges({ player }: { player: LineupPlayerEntry }) {
  const hasAny =
    (player.goals && player.goals > 0) ||
    player.yellowCard ||
    player.redCard ||
    player.subbedIn ||
    player.subbedOut;
  if (!hasAny) return null;

  return (
    <span className="inline-flex items-center gap-1 shrink-0">
      {player.goals && player.goals > 0 ? <GoalIconBadge goals={player.goals} /> : null}
      {player.yellowCard ? (
        <span
          className="inline-block w-2.5 h-3.5 rounded-[2px] bg-amber-400 border border-amber-500/80 shadow-2xs"
          title="Carton jaune"
          aria-label="Carton jaune"
        />
      ) : null}
      {player.redCard ? (
        <span
          className="inline-block w-2.5 h-3.5 rounded-[2px] bg-rose-600 border border-rose-700 shadow-2xs"
          title="Carton rouge"
          aria-label="Carton rouge"
        />
      ) : null}
      {player.subbedIn || player.subbedOut ? (
        <span
          className={`inline-flex items-center justify-center w-4 h-4 rounded-full border ${
            player.subbedIn
              ? 'bg-blue-600/15 border-blue-500/40 text-blue-600 dark:text-sky-400'
              : 'bg-rose-500/15 border-rose-500/40 text-rose-600 dark:text-rose-400'
          }`}
          title={player.subbedIn ? 'Entré en jeu' : 'Remplacé'}
        >
          <ArrowLeftRight className="w-2.5 h-2.5" aria-hidden="true" />
        </span>
      ) : null}
    </span>
  );
}

interface PositionedPlayer {
  player: LineupPlayerEntry;
  xPct: number;
  yPct: number;
}

function parseFormationLines(
  formation: string,
  players: LineupPlayerEntry[],
  formationRows?: number[]
): LineupPlayerEntry[][] {
  if (Array.isArray(formationRows) && formationRows.length >= 2) {
    const sum = formationRows.reduce((acc, n) => acc + n, 0);
    if (sum === players.length) {
      const lines: LineupPlayerEntry[][] = [];
      let offset = 0;
      for (const count of formationRows) {
        lines.push(players.slice(offset, offset + count));
        offset += count;
      }
      return lines.filter((l) => l.length > 0);
    }
  }

  const digits = formation
    .split(/[^0-9]+/)
    .map((d) => Number.parseInt(d, 10))
    .filter((n) => Number.isFinite(n) && n > 0 && n <= 6);

  const gk = players.find((p) => p.position === 'GK' || p.isGoalkeeper) ?? players[0];
  const outfield = players.filter((p) => p !== gk);

  const sumOutfield = digits.reduce((acc, n) => acc + n, 0);
  if (digits.length >= 2 && sumOutfield === outfield.length) {
    const lines: LineupPlayerEntry[][] = [gk ? [gk] : []];
    let offset = 0;
    for (const count of digits) {
      lines.push(outfield.slice(offset, offset + count));
      offset += count;
    }
    return lines.filter((l) => l.length > 0);
  }

  const defs = outfield.filter((p) => p.position === 'DEF');
  const mids = outfield.filter((p) => p.position === 'MID');
  const fwds = outfield.filter((p) => p.position === 'FWD');
  return [
    gk ? [gk] : [],
    defs.length > 0 ? defs : outfield.slice(0, 4),
    mids.length > 0 ? mids : outfield.slice(4, 7),
    fwds.length > 0 ? fwds : outfield.slice(7),
  ].filter((l) => l.length > 0);
}

function layoutHalfPitch(
  formation: string,
  players: LineupPlayerEntry[],
  side: 'top' | 'bottom',
  formationRows?: number[]
): PositionedPlayer[] {
  const lines = parseFormationLines(formation, players.slice(0, 11), formationRows);
  const rowCount = lines.length;
  const result: PositionedPlayer[] = [];

  lines.forEach((line, rowIdx) => {
    const progress = rowCount <= 1 ? 0.5 : rowIdx / (rowCount - 1);
    const yPct =
      side === 'top'
        ? 7.5 + progress * 36 // 7.5% (GK) -> 43.5% (FWD)
        : 92.5 - progress * 36; // 92.5% (GK) -> 56.5% (FWD)

    const colCount = line.length;
    line.forEach((player, colIdx) => {
      const xPct =
        colCount === 1
          ? 50
          : colCount === 2
            ? colIdx === 0
              ? 33
              : 67
            : colCount === 3
              ? [20, 50, 80][colIdx]
              : colCount === 4
                ? [13.5, 38, 62, 86.5][colIdx]
                : 11 + (colIdx / (colCount - 1)) * 78;
      result.push({ player, xPct, yPct });
    });
  });

  return result;
}

function PitchNode({
  player,
  xPct,
  yPct,
  side,
}: {
  player: LineupPlayerEntry;
  xPct: number;
  yPct: number;
  side: 'home' | 'away';
}) {
  const ringClass = player.isGoalkeeper
    ? 'border border-amber-400/80'
    : side === 'home'
      ? 'border border-blue-200 dark:border-blue-400/50'
      : 'border border-sky-200 dark:border-sky-400/50';

  const fallbackBg = player.isGoalkeeper
    ? 'bg-amber-500 text-slate-950'
    : side === 'home'
      ? 'bg-blue-600 dark:bg-blue-500 text-white'
      : 'bg-sky-600 dark:bg-sky-500 text-white';

  const hasLeftEvents =
    (player.goals && player.goals > 0) ||
    player.yellowCard ||
    player.redCard ||
    player.subbedIn ||
    player.subbedOut ||
    player.isCaptain;

  return (
    <div
      style={{ left: `${xPct}%`, top: `${yPct}%` }}
      className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center max-w-[92px] z-10"
    >
      <div className="relative">
        <PlayerPortrait
          photoUrl={player.photoUrl}
          name={player.fullName || player.name}
          fallbackNumber={player.number}
          sizeClass="w-9 h-9 sm:w-10 sm:h-10"
          ringClass={ringClass}
          fallbackBgClass={fallbackBg}
        />

        {hasLeftEvents ? (
          <div className="absolute -left-2.5 top-0 flex flex-col items-center gap-0.5">
            {player.goals && player.goals > 0 ? <GoalIconBadge goals={player.goals} /> : null}
            {player.subbedOut || player.subbedIn ? (
              <span
                className={`inline-flex items-center justify-center w-3.5 h-3.5 rounded-full bg-white dark:bg-[#0B172E] border shadow-2xs ${
                  player.subbedIn
                    ? 'border-blue-500 text-blue-600 dark:text-sky-400'
                    : 'border-rose-500 text-rose-600 dark:text-rose-400'
                }`}
                title={player.subbedIn ? 'Entré' : 'Remplacé'}
              >
                <ArrowLeftRight className="w-2 h-2" aria-hidden="true" />
              </span>
            ) : null}
            {player.yellowCard || player.redCard ? (
              <span
                className={`w-2.5 h-3 rounded-[2px] border shadow-2xs ${
                  player.redCard
                    ? 'bg-rose-600 border-rose-800'
                    : 'bg-amber-400 border-amber-600'
                }`}
                title={player.redCard ? 'Carton rouge' : 'Carton jaune'}
              />
            ) : null}
            {player.isCaptain && !(player.goals && player.goals > 0) ? (
              <span
                className="px-1 h-3.5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-[8px] font-bold flex items-center justify-center shadow-2xs"
                title="Capitaine"
              >
                C
              </span>
            ) : null}
          </div>
        ) : null}

        {typeof player.rating === 'number' ? (
          <span
            className={`absolute -bottom-1 -right-2.5 px-1.5 py-[1px] rounded-[5px] text-[9px] font-bold font-mono tabular-nums leading-tight shadow-xs ${getRatingBadgeClass(
              player.rating,
              player.isBestRating
            )}`}
            title={`Note Flashscore ${player.rating.toFixed(1)}`}
          >
            {player.rating.toFixed(1)}
          </span>
        ) : null}
      </div>

      <span className="mt-1 px-1.5 py-[2px] rounded-md bg-white/95 dark:bg-[#071124]/95 border border-blue-200/80 dark:border-white/15 text-[10px] leading-none truncate max-w-[86px] shadow-xs flex items-center gap-1">
        <span className="font-mono tabular-nums text-[9px] text-slate-500 dark:text-slate-400">
          {player.number}
        </span>
        <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
          {player.shortName}
        </span>
      </span>
    </div>
  );
}

function DualTeamRosterRow({
  homePlayer,
  awayPlayer,
}: {
  homePlayer?: LineupPlayerEntry;
  awayPlayer?: LineupPlayerEntry;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:gap-4 px-2.5 sm:px-4 py-2.5 text-xs items-center">
      {/* Home Player */}
      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
        {homePlayer ? (
          <>
            <span className="font-mono tabular-nums text-[11px] font-semibold text-slate-400 dark:text-slate-500 w-5 shrink-0">
              {homePlayer.number}
            </span>
            <PlayerPortrait
              photoUrl={homePlayer.photoUrl}
              name={homePlayer.fullName || homePlayer.name}
              fallbackNumber={homePlayer.number}
              sizeClass="w-7 h-7"
              ringClass="border border-blue-100 dark:border-white/15"
              fallbackBgClass="bg-blue-600/15 text-blue-700 dark:text-sky-400"
            />
            <CountryFlag
              code={homePlayer.countryCode}
              flagUrl={homePlayer.flagUrl}
              alt={homePlayer.countryName}
            />
            <span className="font-medium text-slate-900 dark:text-slate-100 truncate min-w-0">
              {homePlayer.name}
              {homePlayer.isGoalkeeper ? ' (G)' : ''}
              {homePlayer.isCaptain ? ' (C)' : ''}
            </span>
            <PlayerEventBadges player={homePlayer} />
            {typeof homePlayer.rating === 'number' ? (
              <span
                className={`ml-auto px-1.5 py-[1px] rounded text-[10px] font-bold font-mono tabular-nums shrink-0 ${getRatingBadgeClass(
                  homePlayer.rating,
                  homePlayer.isBestRating
                )}`}
              >
                {homePlayer.rating.toFixed(1)}
              </span>
            ) : null}
          </>
        ) : null}
      </div>

      {/* Away Player */}
      <div className="flex items-center justify-end gap-1.5 sm:gap-2 min-w-0 text-right">
        {awayPlayer ? (
          <>
            {typeof awayPlayer.rating === 'number' ? (
              <span
                className={`mr-auto px-1.5 py-[1px] rounded text-[10px] font-bold font-mono tabular-nums shrink-0 ${getRatingBadgeClass(
                  awayPlayer.rating,
                  awayPlayer.isBestRating
                )}`}
              >
                {awayPlayer.rating.toFixed(1)}
              </span>
            ) : null}
            <PlayerEventBadges player={awayPlayer} />
            <span className="font-medium text-slate-900 dark:text-slate-100 truncate min-w-0">
              {awayPlayer.name}
              {awayPlayer.isGoalkeeper ? ' (G)' : ''}
              {awayPlayer.isCaptain ? ' (C)' : ''}
            </span>
            <CountryFlag
              code={awayPlayer.countryCode}
              flagUrl={awayPlayer.flagUrl}
              alt={awayPlayer.countryName}
            />
            <PlayerPortrait
              photoUrl={awayPlayer.photoUrl}
              name={awayPlayer.fullName || awayPlayer.name}
              fallbackNumber={awayPlayer.number}
              sizeClass="w-7 h-7"
              ringClass="border border-slate-200 dark:border-white/15"
              fallbackBgClass="bg-sky-600/15 text-sky-700 dark:text-sky-400"
            />
            <span className="font-mono tabular-nums text-[11px] font-semibold text-slate-400 dark:text-slate-500 w-5 shrink-0 text-right">
              {awayPlayer.number}
            </span>
          </>
        ) : null}
      </div>
    </div>
  );
}

function AbsentRowItem({
  absent,
  alignRight,
}: {
  absent: AbsentPlayerEntry;
  alignRight?: boolean;
}) {
  return (
    <div
      className={`flex items-start gap-2.5 text-xs ${
        alignRight ? 'flex-row-reverse text-right' : ''
      }`}
    >
      <PlayerPortrait
        photoUrl={absent.photoUrl}
        name={absent.name}
        sizeClass="w-8 h-8"
        ringClass="border border-slate-200 dark:border-white/15"
        fallbackBgClass="bg-rose-500/10 text-rose-700 dark:text-rose-300"
      />
      <div className={`min-w-0 flex-1 ${alignRight ? 'text-right' : ''}`}>
        <div
          className={`flex items-center gap-1.5 ${
            alignRight ? 'flex-row-reverse' : ''
          }`}
        >
          <CountryFlag
            code={absent.countryCode}
            flagUrl={absent.flagUrl}
            alt={absent.countryName}
          />
          <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
            {absent.name}
          </span>
        </div>
        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
          {absent.reason}
        </div>
      </div>
    </div>
  );
}

export function MatchLineupsView({
  homeTeam,
  awayTeam,
  intel,
  loading,
  error,
  onRetry,
}: MatchLineupsViewProps) {
  if (loading && !intel) {
    return (
      <div className="py-12 flex flex-col items-center justify-center gap-3 text-xs text-slate-600 dark:text-slate-300">
        <Loader2 className="w-5 h-5 animate-spin text-blue-600 dark:text-sky-400" aria-hidden="true" />
        <span>Chargement des compositions temps réel Flashscore…</span>
      </div>
    );
  }

  if (error && !intel) {
    return (
      <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300 space-y-2.5">
        <p>{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 dark:bg-blue-500 text-white"
        >
          Réessayer
        </button>
      </div>
    );
  }

  if (!intel) return null;

  const { lineups } = intel;
  if (
    intel.flashscore?.isFifaVirtual &&
    lineups.homeXI.length === 0 &&
    lineups.awayXI.length === 0
  ) {
    return (
      <div className="rounded-2xl border border-blue-100 dark:border-blue-500/15 bg-[#F4F8FF] dark:bg-[#0B172E] p-5 space-y-3 text-center">
        <div className="mx-auto w-10 h-10 rounded-xl bg-blue-600/10 dark:bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-700 dark:text-sky-400">
          <Users className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="space-y-1">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
            Simulation FIFA Virtuel · 1xBet &amp; MelBet
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto leading-relaxed">
            Ce match est une rencontre virtuelle FIFA ({intel.league}). Les statistiques des équipes, les 10 derniers matchs de forme FIFA, les 5 têtes-à-têtes et le classement complet avec matrice H2H sont disponibles dans Résumé · IA et Classements.
          </p>
        </div>
      </div>
    );
  }

  const homeNodes = layoutHalfPitch(
    lineups.homeFormation,
    lineups.homeXI,
    'top',
    lineups.homeFormationRows
  );
  const awayNodes = layoutHalfPitch(
    lineups.awayFormation,
    lineups.awayXI,
    'bottom',
    lineups.awayFormationRows
  );
  const homeSubs = Array.isArray(lineups.homeSubs) ? lineups.homeSubs : [];
  const awaySubs = Array.isArray(lineups.awaySubs) ? lineups.awaySubs : [];

  return (
    <div className="space-y-5">
      {/* Header + Provider + Formation Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-600 dark:text-sky-400" aria-hidden="true" />
            <span>
              {lineups.isProbable ? 'Compositions probables' : 'Compositions officielles'}
            </span>
            {lineups.provider === 'Flashscore' ? (
              <span className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-blue-600/10 dark:bg-blue-500/15 text-blue-700 dark:text-sky-400">
                Flashscore
              </span>
            ) : null}
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {homeTeam} ({lineups.homeFormation}) · {awayTeam} ({lineups.awayFormation})
          </p>
        </div>
        <button
          type="button"
          onClick={onRetry}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-blue-200 dark:border-blue-500/20 bg-white dark:bg-[#0B172E] text-slate-700 dark:text-slate-200 hover:border-blue-500/45 disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Actualiser</span>
        </button>
      </div>

      {/* Tactical 2-Half Flashscore Pitch Diagram with Photos, Live Ratings & Incidents */}
      <div className="rounded-2xl border border-blue-100 dark:border-blue-500/20 bg-[#EEF4FF] dark:bg-[#071124] overflow-hidden">
        <div className="px-4 py-2 border-b border-blue-100 dark:border-blue-500/15 bg-white/90 dark:bg-[#0B172E] flex items-center justify-between text-[11px] font-mono tabular-nums">
          <span className="font-bold text-blue-700 dark:text-sky-400 truncate">
            {homeTeam} · {lineups.homeFormation}
          </span>
          <span className="font-bold text-sky-700 dark:text-sky-300 truncate">
            {awayTeam} · {lineups.awayFormation}
          </span>
        </div>

        <div className="relative w-full h-[680px] sm:h-[760px] mx-auto select-none overflow-hidden">
          {/* Pitch SVG lines */}
          <svg
            viewBox="0 0 360 540"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full pointer-events-none"
            aria-hidden="true"
          >
            <rect
              x="12"
              y="10"
              width="336"
              height="520"
              fill="none"
              stroke="currentColor"
              className="text-blue-200 dark:text-blue-400/20"
              strokeWidth="1.5"
            />
            {/* Corner arcs */}
            <path d="M 12 20 A 10 10 0 0 0 22 10" fill="none" stroke="currentColor" className="text-blue-200 dark:text-blue-400/20" strokeWidth="1.5" />
            <path d="M 338 10 A 10 10 0 0 0 348 20" fill="none" stroke="currentColor" className="text-blue-200 dark:text-blue-400/20" strokeWidth="1.5" />
            <path d="M 12 520 A 10 10 0 0 1 22 530" fill="none" stroke="currentColor" className="text-blue-200 dark:text-blue-400/20" strokeWidth="1.5" />
            <path d="M 338 530 A 10 10 0 0 1 348 520" fill="none" stroke="currentColor" className="text-blue-200 dark:text-blue-400/20" strokeWidth="1.5" />
            {/* Halfway line & circle */}
            <line
              x1="12"
              y1="270"
              x2="348"
              y2="270"
              stroke="currentColor"
              className="text-blue-200 dark:text-blue-400/20"
              strokeWidth="1.5"
            />
            <circle
              cx="180"
              cy="270"
              r="42"
              fill="none"
              stroke="currentColor"
              className="text-blue-200 dark:text-blue-400/20"
              strokeWidth="1.5"
            />
            <circle
              cx="180"
              cy="270"
              r="3.5"
              fill="currentColor"
              className="text-blue-300 dark:text-blue-400/30"
            />
            {/* Top penalty area & 6-yard box */}
            <rect
              x="95"
              y="10"
              width="170"
              height="68"
              fill="none"
              stroke="currentColor"
              className="text-blue-200 dark:text-blue-400/20"
              strokeWidth="1.5"
            />
            <rect
              x="135"
              y="10"
              width="90"
              height="26"
              fill="none"
              stroke="currentColor"
              className="text-blue-200 dark:text-blue-400/20"
              strokeWidth="1.5"
            />
            {/* Bottom penalty area & 6-yard box */}
            <rect
              x="95"
              y="462"
              width="170"
              height="68"
              fill="none"
              stroke="currentColor"
              className="text-blue-200 dark:text-blue-400/20"
              strokeWidth="1.5"
            />
            <rect
              x="135"
              y="504"
              width="90"
              height="26"
              fill="none"
              stroke="currentColor"
              className="text-blue-200 dark:text-blue-400/20"
              strokeWidth="1.5"
            />
          </svg>

          {/* Home average rating badge (Top-Left) */}
          {typeof lineups.homeAverageRating === 'number' ? (
            <div
              className={`absolute top-4 left-5 z-10 px-2 py-0.5 rounded-md text-[11px] font-bold font-mono tabular-nums shadow-xs ${getRatingBadgeClass(
                lineups.homeAverageRating
              )}`}
            >
              Ø {lineups.homeAverageRating.toFixed(1)}
            </div>
          ) : null}

          {/* Away average rating badge (Bottom-Right) */}
          {typeof lineups.awayAverageRating === 'number' ? (
            <div
              className={`absolute bottom-4 right-5 z-10 px-2 py-0.5 rounded-md text-[11px] font-bold font-mono tabular-nums shadow-xs ${getRatingBadgeClass(
                lineups.awayAverageRating
              )}`}
            >
              Ø {lineups.awayAverageRating.toFixed(1)}
            </div>
          ) : null}

          {/* Subtle Flashscore Watermark on halfway right */}
          <div className="absolute right-5 top-[52%] -translate-y-1/2 pointer-events-none select-none text-[10px] font-display font-bold tracking-widest uppercase text-blue-400/50 dark:text-sky-300/25">
            FLASHSCORE
          </div>

          {homeNodes.map(({ player, xPct, yPct }, idx) => (
            <PitchNode
              key={`h-${player.number}-${player.name}-${idx}`}
              player={player}
              xPct={xPct}
              yPct={yPct}
              side="home"
            />
          ))}

          {awayNodes.map(({ player, xPct, yPct }, idx) => (
            <PitchNode
              key={`a-${player.number}-${player.name}-${idx}`}
              player={player}
              xPct={xPct}
              yPct={yPct}
              side="away"
            />
          ))}
        </div>
      </div>

      {/* Compositions de départ */}
      <section className="rounded-2xl border border-blue-100 dark:border-blue-500/15 bg-white dark:bg-[#0B172E] overflow-hidden">
        <div className="px-4 py-3 border-b border-blue-100 dark:border-blue-500/15 flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-blue-700 dark:text-sky-400 truncate">
            {homeTeam}
          </span>
          <h4 className="font-display text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 shrink-0">
            Compositions de départ
          </h4>
          <span className="text-xs font-bold text-sky-700 dark:text-sky-300 truncate text-right">
            {awayTeam}
          </span>
        </div>

        <div className="divide-y divide-blue-50 dark:divide-white/5">
          {Array.from({ length: Math.max(lineups.homeXI.length, lineups.awayXI.length) }).map((_, idx) => (
            <DualTeamRosterRow
              key={`xi-${idx}`}
              homePlayer={lineups.homeXI[idx]}
              awayPlayer={lineups.awayXI[idx]}
            />
          ))}
        </div>
      </section>

      {/* Remplaçants */}
      <section className="rounded-2xl border border-blue-100 dark:border-blue-500/15 bg-white dark:bg-[#0B172E] overflow-hidden">
        <div className="px-4 py-3 border-b border-blue-100 dark:border-blue-500/15 flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-blue-700 dark:text-sky-400 truncate">
            {homeTeam}
          </span>
          <h4 className="font-display text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 shrink-0">
            Remplaçants
          </h4>
          <span className="text-xs font-bold text-sky-700 dark:text-sky-300 truncate text-right">
            {awayTeam}
          </span>
        </div>

        {homeSubs.length === 0 && awaySubs.length === 0 ? (
          <p className="p-4 text-xs text-slate-500 dark:text-slate-400">
            Liste des remplaçants non encore communiquée.
          </p>
        ) : (
          <div className="divide-y divide-blue-50 dark:divide-white/5">
            {Array.from({ length: Math.max(homeSubs.length, awaySubs.length) }).map((_, idx) => (
              <DualTeamRosterRow
                key={`sub-${idx}`}
                homePlayer={homeSubs[idx]}
                awayPlayer={awaySubs[idx]}
              />
            ))}
          </div>
        )}
      </section>

      {/* Joueurs absents */}
      <section className="rounded-2xl border border-blue-100 dark:border-blue-500/15 bg-white dark:bg-[#0B172E] overflow-hidden">
        <div className="px-4 py-3 border-b border-blue-100 dark:border-blue-500/15 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-rose-500 dark:text-rose-400" aria-hidden="true" />
          <h4 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
            Joueurs absents
          </h4>
        </div>

        {lineups.homeAbsents.length === 0 && lineups.awayAbsents.length === 0 ? (
          <p className="p-4 text-xs text-slate-500 dark:text-slate-400">
            Aucun joueur absent ou blessé signalé pour cette rencontre.
          </p>
        ) : (
          <div className="grid grid-cols-2 divide-x divide-blue-100 dark:divide-white/10">
            <div className="p-3 sm:p-4 space-y-3 min-w-0">
              {lineups.homeAbsents.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">Effectif complet</p>
              ) : (
                lineups.homeAbsents.map((ab, idx) => (
                  <AbsentRowItem key={`ha-${ab.name}-${idx}`} absent={ab} />
                ))
              )}
            </div>

            <div className="p-3 sm:p-4 space-y-3 min-w-0">
              {lineups.awayAbsents.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 text-right">Effectif complet</p>
              ) : (
                lineups.awayAbsents.map((ab, idx) => (
                  <AbsentRowItem key={`aa-${ab.name}-${idx}`} absent={ab} alignRight />
                ))
              )}
            </div>
          </div>
        )}
      </section>

      {/* Entraîneurs */}
      <section className="rounded-2xl border border-blue-100 dark:border-blue-500/15 bg-white dark:bg-[#0B172E] overflow-hidden">
        <div className="px-4 py-3 border-b border-blue-100 dark:border-blue-500/15 flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-blue-600 dark:text-sky-400" aria-hidden="true" />
          <h4 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
            Entraîneurs
          </h4>
        </div>
        <div className="grid grid-cols-2 gap-3 p-4 text-xs items-center">
          <div className="flex items-center gap-2 min-w-0">
            <CountryFlag
              code={lineups.homeCoach.countryCode}
              flagUrl={lineups.homeCoach.flagUrl}
              alt={lineups.homeCoach.countryName}
            />
            <div className="min-w-0">
              <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {lineups.homeCoach.name}
              </div>
              <div className="text-[11px] text-blue-700 dark:text-sky-400 truncate">
                {homeTeam}
              </div>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 min-w-0 text-right">
            <div className="min-w-0">
              <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {lineups.awayCoach.name}
              </div>
              <div className="text-[11px] text-sky-700 dark:text-sky-300 truncate">
                {awayTeam}
              </div>
            </div>
            <CountryFlag
              code={lineups.awayCoach.countryCode}
              flagUrl={lineups.awayCoach.flagUrl}
              alt={lineups.awayCoach.countryName}
            />
          </div>
        </div>
      </section>

      <p className="text-[11px] text-slate-500 dark:text-slate-400">
        {intel.sourceNote}
      </p>
    </div>
  );
}
