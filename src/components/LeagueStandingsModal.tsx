import { useCallback, useEffect, useRef, useState } from 'react';
import { Trophy, X } from 'lucide-react';
import type { MatchIntelPayload } from '../types/radarMatch';
import { parseJsonSafe } from '../lib/safeFetchJson';
import { LeagueStandingsView } from './LeagueStandingsView';

export interface LeagueStandingsTarget {
  leagueName: string;
  country: string;
  sport: string;
  teams: string[];
}

interface LeagueStandingsModalProps {
  target: LeagueStandingsTarget | null;
  lang: string;
  onClose: () => void;
  onSelectTeam?: (teamName: string) => void;
}

export function LeagueStandingsModal({
  target,
  lang,
  onClose,
  onSelectTeam,
}: LeagueStandingsModalProps) {
  const [intel, setIntel] = useState<MatchIntelPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const targetRef = useRef<LeagueStandingsTarget | null>(target);
  targetRef.current = target;

  const loadStandings = useCallback(async (fresh = false) => {
    const current = targetRef.current;
    if (!current) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/match/intel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          league: current.leagueName,
          country: current.country,
          sport: current.sport,
          teamsInLeague: current.teams,
          lang,
          fresh,
          standingsOnly: true,
        }),
      });
      const json = await parseJsonSafe<{ ok?: boolean; intel?: MatchIntelPayload; error?: string }>(res);
      if (!res.ok || !json.intel) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }
      if (targetRef.current?.leagueName === current.leagueName) {
        setIntel(json.intel);
      }
    } catch (err) {
      if (targetRef.current?.leagueName === current.leagueName) {
        setError(
          err instanceof Error ? err.message : 'Erreur lors du chargement du classement.'
        );
      }
    } finally {
      setLoading(false);
    }
  }, [lang]);

  const loadStandingsRef = useRef(loadStandings);
  loadStandingsRef.current = loadStandings;

  const targetLeague = target?.leagueName ?? null;
  const targetSport = target?.sport ?? null;

  useEffect(() => {
    setIntel(null);
    setError(null);
    if (targetLeague) {
      void loadStandingsRef.current(false);
    }
  }, [targetLeague, targetSport, lang]);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, onClose]);

  if (!target) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/75 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Classement ${target.leagueName}`}
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-[#060E1E] h-full border-l border-blue-100 dark:border-blue-500/15 flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-blue-100 dark:border-blue-500/15 bg-white dark:bg-[#0B172E] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Trophy className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-blue-600 dark:text-sky-400 truncate">
                Championnat · Classement temps réel &amp; Forme
              </p>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                {target.leagueName}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le classement"
            className="p-2 text-slate-500 dark:text-slate-400 hover:text-blue-700 dark:hover:text-sky-400 hover:bg-blue-50 dark:hover:bg-blue-500/15 rounded-lg transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          <LeagueStandingsView
            intel={intel}
            loading={loading}
            error={error}
            onRetry={(fresh) => void loadStandings(fresh)}
            onSelectTeam={
              onSelectTeam
                ? (teamName) => {
                    onSelectTeam(teamName);
                    onClose();
                  }
                : undefined
            }
          />
        </div>
      </div>
    </div>
  );
}
