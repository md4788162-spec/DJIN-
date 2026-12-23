import { useState } from 'react';
import { ExternalLink, Loader2, RefreshCw, Trophy } from 'lucide-react';
import type { MatchIntelPayload, StandingTableRow } from '../types/radarMatch';

type StandingFilter = 'overall' | 'home' | 'away' | 'form' | 'cross';
type FormWindow = 5 | 10 | 15;

interface LeagueStandingsViewProps {
  intel: MatchIntelPayload | null;
  loading: boolean;
  error: string | null;
  onRetry: (fresh?: boolean) => void;
  onSelectTeam?: (teamName: string) => void;
}

function TeamCrest({ logoUrl, name }: { logoUrl?: string; name: string }) {
  const [failed, setFailed] = useState(false);
  if (!logoUrl || failed) return null;
  return (
    <img
      src={logoUrl}
      alt={name}
      referrerPolicy="no-referrer"
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className="w-4 h-4 object-contain shrink-0"
    />
  );
}

function FormSquares({ form }: { form?: string }) {
  if (!form) return null;
  const tokens = form
    .toUpperCase()
    .replace(/[^VNDWDL]/g, '')
    .slice(0, 5)
    .split('');
  if (tokens.length === 0) return null;

  return (
    <div className="flex items-center gap-1">
      {tokens.map((ch, idx) => {
        const mapped = ch === 'W' ? 'V' : ch === 'L' ? 'D' : ch === 'V' || ch === 'N' || ch === 'D' ? ch : 'N';
        const tone =
          mapped === 'V'
            ? 'bg-blue-600 text-white'
            : mapped === 'D'
              ? 'bg-rose-600 text-white'
              : 'bg-amber-500 text-slate-950';
        return (
          <span
            key={idx}
            className={`w-4 h-4 rounded-[4px] inline-flex items-center justify-center font-mono text-[9px] font-bold leading-none ${tone}`}
          >
            {mapped}
          </span>
        );
      })}
    </div>
  );
}

function getRankBadgeStyle(row: StandingTableRow, filter: StandingFilter): {
  className: string;
  style?: { backgroundColor: string; color: string };
} {
  if (filter === 'overall' && row.zoneColor) {
    return {
      className: 'text-white',
      style: { backgroundColor: row.zoneColor, color: '#FFFFFF' },
    };
  }
  if (filter === 'overall') {
    if (row.rank <= 4) {
      return { className: 'bg-blue-600 text-white' };
    }
    if (row.rank <= 6) {
      return { className: 'bg-amber-600 dark:bg-amber-500 text-white dark:text-slate-950' };
    }
  }
  return { className: 'text-slate-600 dark:text-slate-400' };
}

export function LeagueStandingsView({
  intel,
  loading,
  error,
  onRetry,
  onSelectTeam,
}: LeagueStandingsViewProps) {
  const [filter, setFilter] = useState<StandingFilter>('overall');
  const [formWindow, setFormWindow] = useState<FormWindow>(5);

  if (loading && !intel) {
    return (
      <div className="py-12 flex flex-col items-center justify-center gap-3 text-xs text-slate-600 dark:text-slate-300">
        <Loader2 className="w-5 h-5 animate-spin text-blue-600 dark:text-sky-400" aria-hidden="true" />
        <span>Chargement du classement temps réel et des séries de forme (5 / 10 / 15)…</span>
      </div>
    );
  }

  if (error && !intel) {
    return (
      <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300 space-y-2.5">
        <p>{error}</p>
        <button
          type="button"
          onClick={() => onRetry(true)}
          className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 dark:bg-blue-500 text-white"
        >
          Réessayer
        </button>
      </div>
    );
  }

  if (!intel) return null;

  const crossTable = intel.flashscore?.crossTable;
  const hasCrossTable = Boolean(crossTable && Array.isArray(crossTable.teams) && crossTable.teams.length >= 3);

  let rows: StandingTableRow[] = intel.standings.overall;
  if (filter === 'home') {
    rows = intel.standings.home;
  } else if (filter === 'away') {
    rows = intel.standings.away;
  } else if (filter === 'form') {
    rows =
      formWindow === 5
        ? intel.standings.form5
        : formWindow === 10
          ? intel.standings.form10
          : intel.standings.form15;
  }

  const homeRow = intel.standings.overall.find((r) => r.isHomeTeam);
  const awayRow = intel.standings.overall.find((r) => r.isAwayTeam);

  const fetchedLabel = intel.fetchedAtIso
    ? new Date(intel.fetchedAtIso).toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <div className="space-y-4">
      {/* League Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" aria-hidden="true" />
            <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              {intel.league}
            </h3>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {intel.country ? `${intel.country} · ` : ''}
            {intel.sport}
            {fetchedLabel ? ` · Temps réel (${fetchedLabel})` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onRetry(true)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-blue-200 dark:border-blue-500/20 bg-white dark:bg-[#0B172E] text-slate-700 dark:text-slate-200 hover:border-blue-500/45 disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Actualiser</span>
        </button>
      </div>

      {/* Head-to-Head Form Summary Cards (Flashscore model) */}
      {(homeRow || awayRow) && (homeRow?.form || awayRow?.form) && (
        <div className="grid grid-cols-2 gap-2.5">
          {[
            { row: homeRow, side: 'home' as const },
            { row: awayRow, side: 'away' as const },
          ].map(({ row, side }) =>
            row ? (
              <div
                key={side}
                className="p-3 rounded-xl border border-blue-100 dark:border-blue-500/15 bg-[#F4F8FF] dark:bg-[#0B172E] flex flex-col items-center text-center gap-2 relative"
              >
                <span className="absolute top-2.5 left-3 font-mono text-[11px] font-bold tabular-nums text-slate-500 dark:text-slate-400">
                  {row.rank}.
                </span>
                <div className="h-7 flex items-center justify-center">
                  <TeamCrest logoUrl={row.logoUrl} name={row.team} />
                </div>
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate max-w-full px-1">
                  {row.team}
                </div>
                <FormSquares form={row.form} />
              </div>
            ) : (
              <div key={side} />
            )
          )}
        </div>
      )}

      {/* Main Segmented Filter Bar: Général / Domicile / Extérieur / Forme / Matrice H2H */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            { id: 'overall', label: 'Général' },
            { id: 'home', label: 'Domicile' },
            { id: 'away', label: 'Extérieur' },
            { id: 'form', label: 'Forme' },
            ...(hasCrossTable ? [{ id: 'cross' as const, label: 'Matrice H2H' }] : []),
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3.5 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              filter === tab.id
                ? 'bg-blue-600 dark:bg-blue-500 text-white'
                : 'bg-[#EFF5FF] dark:bg-[#0F203D] text-slate-700 dark:text-slate-300 hover:text-blue-700 dark:hover:text-sky-400'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Form Window Sub-Selector (5 / 10 / 15) */}
      {filter === 'form' && (
        <div className="flex items-center gap-1.5">
          {([5, 10, 15] as const).map((win) => (
            <button
              key={win}
              type="button"
              onClick={() => setFormWindow(win)}
              className={`min-w-[44px] h-9 px-3 text-xs font-mono font-bold tabular-nums rounded-lg transition-colors ${
                formWindow === win
                  ? 'bg-blue-600 dark:bg-[#0F203D] text-white dark:text-sky-400 border border-blue-600 dark:border-blue-500/40'
                  : 'bg-white dark:bg-[#0B172E] text-slate-600 dark:text-slate-400 border border-blue-200 dark:border-blue-500/15'
              }`}
            >
              {win}
            </button>
          ))}
          <span className="text-[11px] text-slate-500 dark:text-slate-400 ml-1">
            derniers matchs
          </span>
        </div>
      )}

      {/* MelBet-style Tournament H2H Cross-Table Matrix (FIFA Virtuals) */}
      {filter === 'cross' && crossTable ? (
        <div className="rounded-2xl border border-blue-100 dark:border-blue-500/15 bg-white dark:bg-[#0B172E] overflow-x-auto">
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="bg-[#F4F8FF] dark:bg-[#071124] border-b border-blue-100 dark:border-blue-500/15 text-slate-600 dark:text-slate-300">
                <th className="px-2.5 py-2 text-left font-bold sticky left-0 bg-[#F4F8FF] dark:bg-[#071124] z-10 min-w-[140px]">
                  ÉQUIPE
                </th>
                {crossTable.teams.map((col, cIdx) => (
                  <th
                    key={`${col.code}-${cIdx}`}
                    title={col.name}
                    className={`px-1.5 py-2 text-center font-mono font-bold whitespace-nowrap ${
                      col.isHomeTeam
                        ? 'text-blue-700 dark:text-sky-400'
                        : col.isAwayTeam
                          ? 'text-sky-700 dark:text-sky-300'
                          : ''
                    }`}
                  >
                    {col.code}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-blue-50 dark:divide-white/5">
              {crossTable.teams.map((rowTeam, rIdx) => {
                const rowBg = rowTeam.isHomeTeam
                  ? 'bg-blue-50/70 dark:bg-blue-950/30'
                  : rowTeam.isAwayTeam
                    ? 'bg-sky-50/70 dark:bg-sky-950/30'
                    : '';
                return (
                  <tr key={`${rowTeam.code}-${rIdx}`} className={rowBg}>
                    <td
                      className={`px-2.5 py-2 font-semibold sticky left-0 z-10 border-r border-blue-100 dark:border-white/5 ${
                        rowTeam.isHomeTeam
                          ? 'bg-blue-50 dark:bg-[#0E2042] text-blue-800 dark:text-sky-400'
                          : rowTeam.isAwayTeam
                            ? 'bg-sky-50 dark:bg-[#0A1833] text-sky-800 dark:text-sky-300'
                            : 'bg-white dark:bg-[#0B172E] text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono text-[10px] text-slate-400 w-4 shrink-0">
                          {rIdx + 1}.
                        </span>
                        <TeamCrest logoUrl={rowTeam.logoUrl} name={rowTeam.name} />
                        <span className="truncate max-w-[105px]">{rowTeam.name}</span>
                      </div>
                    </td>
                    {crossTable.teams.map((colTeam, cIdx) => {
                      if (rIdx === cIdx) {
                        return (
                          <td
                            key={`${rIdx}-${cIdx}`}
                            className="px-1.5 py-2 text-center bg-blue-50 dark:bg-[#0F203D] text-slate-400 font-mono"
                          >
                            ×
                          </td>
                        );
                      }
                      const rawCell = crossTable.cells[`${rIdx}:${cIdx}`] ?? null;
                      let cellTone = 'text-slate-500 dark:text-slate-400';
                      if (rawCell) {
                        const parts = rawCell.split(':').map((n) => Number.parseInt(n, 10));
                        if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
                          cellTone =
                            parts[0] > parts[1]
                              ? 'font-bold text-blue-700 dark:text-sky-400'
                              : parts[0] < parts[1]
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-600 dark:text-amber-300';
                        }
                      }
                      return (
                        <td
                          key={`${rIdx}-${cIdx}`}
                          title={`${rowTeam.name} vs ${colTeam.name}`}
                          className={`px-1.5 py-2 text-center font-mono tabular-nums whitespace-nowrap border-l border-blue-50 dark:border-white/5 ${cellTone}`}
                        >
                          {rawCell || '—'}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
      /* Standings Table (# | EQUIPE | MJ | B | PTS) */
      <div className="rounded-2xl border border-blue-100 dark:border-blue-500/15 bg-white dark:bg-[#0B172E] overflow-hidden">
        <div className="grid grid-cols-[36px_1fr_40px_60px_44px] items-center px-3 py-2.5 border-b border-blue-100 dark:border-blue-500/15 bg-[#F4F8FF] dark:bg-[#071124] text-[11px] font-bold text-slate-500 dark:text-slate-400 tracking-wide">
          <span className="text-center">#</span>
          <span>ÉQUIPE</span>
          <span className="text-center">MJ</span>
          <span className="text-center">B</span>
          <span className="text-right">PTS</span>
        </div>

        <div className="divide-y divide-blue-50 dark:divide-white/5">
          {rows.map((row, rowIdx) => {
            const highlighted = row.isHomeTeam || row.isAwayTeam;
            const rowBg = row.isHomeTeam
              ? 'bg-blue-50/80 dark:bg-blue-950/35'
              : row.isAwayTeam
                ? 'bg-sky-50/80 dark:bg-sky-950/35'
                : '';
            const badgeTone = getRankBadgeStyle(row, filter);

            return (
              <div
                key={`${row.rank}-${row.team}-${rowIdx}`}
                onClick={onSelectTeam ? () => onSelectTeam(row.team) : undefined}
                className={`grid grid-cols-[36px_1fr_40px_60px_44px] items-center px-3 py-2.5 text-xs ${rowBg} ${
                  onSelectTeam ? 'cursor-pointer hover:bg-blue-50/50 dark:hover:bg-[#0F203D]' : ''
                }`}
              >
                <div className="flex justify-center">
                  <span
                    style={badgeTone.style}
                    className={`w-6 h-6 rounded-md flex items-center justify-center font-mono text-[11px] font-bold tabular-nums ${badgeTone.className}`}
                  >
                    {row.rank}.
                  </span>
                </div>

                <div className="min-w-0 pr-2 flex items-center gap-2">
                  <TeamCrest logoUrl={row.logoUrl} name={row.team} />
                  <div className="min-w-0">
                    <div
                      className={`truncate ${
                        highlighted
                          ? 'font-bold text-slate-950 dark:text-white'
                          : 'font-medium text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {row.team}
                    </div>
                    {filter === 'form' && row.form && (
                      <div className="mt-0.5">
                        <FormSquares form={row.form} />
                      </div>
                    )}
                  </div>
                </div>

                <span className="text-center font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {row.mj}
                </span>

                <span className="text-center font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {row.goalsFor}:{row.goalsAgainst}
                </span>

                <span
                  className={`text-right font-mono font-bold tabular-nums ${
                    row.isHomeTeam
                      ? 'text-blue-700 dark:text-sky-400'
                      : row.isAwayTeam
                        ? 'text-sky-700 dark:text-sky-300'
                        : 'text-slate-950 dark:text-slate-100'
                  }`}
                >
                  {row.pts}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      )}

      {/* Qualification & Relegation Legend (Flashscore model) */}
      {filter === 'overall' && Array.isArray(intel.zonesLegend) && intel.zonesLegend.length > 0 && (
        <div className="rounded-xl border border-blue-100 dark:border-blue-500/15 bg-[#F4F8FF] dark:bg-[#0B172E] p-3 space-y-1.5">
          {intel.zonesLegend.map((item, itemIdx) => (
            <div key={`${item.label}-${itemIdx}`} className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300">
              <span
                className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                style={{ backgroundColor: item.color }}
                aria-hidden="true"
              />
              <span>{item.label}</span>
            </div>
          ))}
        </div>
      )}

      {/* Grounding Attribution & Note */}
      <div className="space-y-1.5 text-[11px] text-slate-500 dark:text-slate-400">
        <p>{intel.sourceNote}</p>
        {Array.isArray(intel.groundingSources) && intel.groundingSources.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            {intel.groundingSources.map((src, idx) => (
              <a
                key={`${src.uri}-${idx}`}
                href={src.uri}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-blue-700 dark:text-sky-400 hover:underline"
              >
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
                <span className="truncate max-w-[180px]">{src.title}</span>
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
