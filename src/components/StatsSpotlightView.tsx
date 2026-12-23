import {
  getMatchClock,
  getMatchScore,
  getMatchStats,
  type LiveMatchRaw,
  type MatchStatItem,
} from '../types/liveFeed';
import { TeamLogo } from './TeamLogo';

interface StatsSpotlightViewProps {
  matches: LiveMatchRaw[];
  onSelectMatch: (match: LiveMatchRaw) => void;
}

const PRIORITY_STAT_IDS = [59, 58, 70, 26];

function parseStatNum(val: string): number {
  const num = Number.parseFloat(val.replace('%', '').trim());
  return Number.isFinite(num) ? num : 0;
}

function selectHighlightStats(stats: MatchStatItem[]): MatchStatItem[] {
  const filtered = stats.filter(
    (s) => !/xg|expected\s*goals|possession/i.test(s.N || '')
  );
  const ordered: MatchStatItem[] = [];
  for (const id of PRIORITY_STAT_IDS) {
    const found = filtered.find((s) => s.ID === id);
    if (found) ordered.push(found);
  }
  for (const s of filtered) {
    if (!ordered.some((o) => o.ID === s.ID) && ordered.length < 5) {
      ordered.push(s);
    }
  }
  return ordered.slice(0, 5);
}

export function StatsSpotlightView({
  matches,
  onSelectMatch,
}: StatsSpotlightViewProps) {
  const matchesWithStats = matches.filter((m) => getMatchStats(m).length > 0);

  if (matchesWithStats.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <p className="text-sm font-semibold text-slate-900">
          Aucune télémétrie ST disponible sur la sélection actuelle
        </p>
        <p className="text-xs text-slate-500 mt-1">
          Les statistiques en direct (tirs cadrés, attaques, corners) apparaissent principalement sur les matchs de football majeurs.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      {matchesWithStats.map((match, matchIdx) => {
        const { s1, s2 } = getMatchScore(match);
        const clock = getMatchClock(match);
        const stats = selectHighlightStats(getMatchStats(match));

        return (
          <button
            key={`${match.I}-${matchIdx}`}
            type="button"
            onClick={() => onSelectMatch(match)}
            className="text-left bg-white dark:bg-[#0B172E] border border-blue-100 dark:border-blue-500/20 rounded-xl p-4 hover:border-blue-300 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <div className="flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
              <span className="truncate">{match.L || 'Compétition'}</span>
              <span className="font-mono tabular-nums text-blue-700 dark:text-sky-400 font-semibold shrink-0">
                {clock.minuteText}
                {clock.periodLabel ? ` · ${clock.periodLabel}` : ''}
              </span>
            </div>

            <div className="mt-2 pb-3 border-b border-slate-200 flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2 min-w-0 flex-1">
                <TeamLogo name={match.O1 || 'Équipe 1'} images={match.O1IMG} size="md" />
                <span className="text-sm font-semibold text-slate-900 truncate">
                  {match.O1 || 'Équipe 1'}
                </span>
              </span>
              <span className="font-mono text-base font-bold tabular-nums text-slate-900 px-2 shrink-0">
                {s1} – {s2}
              </span>
              <span className="inline-flex items-center justify-end gap-2 min-w-0 flex-1">
                <span className="text-sm font-semibold text-slate-900 truncate text-right">
                  {match.O2 || 'Équipe 2'}
                </span>
                <TeamLogo name={match.O2 || 'Équipe 2'} images={match.O2IMG} size="md" />
              </span>
            </div>

            <div className="mt-3 space-y-2.5">
              {stats.map((stat, statIdx) => {
                const v1 = parseStatNum(stat.S1);
                const v2 = parseStatNum(stat.S2);
                const total = v1 + v2;
                const p1 = total > 0 ? Math.round((v1 / total) * 100) : 50;

                return (
                  <div key={`${stat.ID}-${statIdx}`}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-mono tabular-nums font-medium text-slate-900 w-12">
                        {stat.S1}
                      </span>
                      <span className="text-slate-500 text-[11px] text-center truncate px-2">
                        {stat.N}
                      </span>
                      <span className="font-mono tabular-nums font-medium text-slate-900 w-12 text-right">
                        {stat.S2}
                      </span>
                    </div>
                    <div className="h-1.5 bg-blue-100 dark:bg-[#0F203D] rounded-full overflow-hidden flex">
                      <div
                        className="bg-blue-600 h-full"
                        style={{ width: `${p1}%` }}
                      />
                      <div
                        className="bg-sky-400 h-full"
                        style={{ width: `${100 - p1}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </button>
        );
      })}
    </div>
  );
}
