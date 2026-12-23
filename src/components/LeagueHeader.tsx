import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Gamepad2, Globe, Trophy } from 'lucide-react';
import { resolveLeagueLogo, type LeagueBadgeKind } from '../lib/countryFlags';

export interface ParsedLeagueMeta {
  key: string;
  title: string;
  country: string;
  flagUrl: string | null;
  badgeKind: LeagueBadgeKind;
}

export function parseLeagueMeta(params: {
  rawLeague?: string;
  countryName?: string;
  countryEnglish?: string;
  sportName?: string;
  sportId?: number;
}): ParsedLeagueMeta {
  const cleanLeague = (params.rawLeague || '').trim() || 'Compétition';
  const cleanCountry = (params.countryName || '').trim();
  const dotIdx = cleanLeague.indexOf('. ');

  let country = cleanCountry;
  let title = cleanLeague;

  if (dotIdx > 0 && dotIdx < 36) {
    const prefix = cleanLeague.slice(0, dotIdx).trim();
    const rest = cleanLeague.slice(dotIdx + 2).trim();
    if (rest) {
      if (!country) {
        country = prefix.replace(/^Championnat (?:de la |du |des |d['’])?/i, '').trim();
      }
      title = rest;
    }
  }

  if (!country && params.sportName) {
    country = params.sportName.trim();
  }

  const resolved = resolveLeagueLogo({
    rawLeague: cleanLeague,
    countryName: cleanCountry,
    countryEnglish: params.countryEnglish,
    sportId: params.sportId,
  });

  return {
    key: cleanLeague.toLowerCase(),
    title,
    country,
    flagUrl: resolved.flagUrl,
    badgeKind: resolved.kind,
  };
}

interface LeagueHeaderProps {
  title: string;
  country: string;
  matchCount: number;
  flagUrl: string | null;
  badgeKind: LeagueBadgeKind;
  collapsed?: boolean;
  onToggle?: () => void;
  onOpenStandings?: () => void;
}

export function LeagueBadge({
  flagUrl,
  badgeKind,
  label,
}: {
  flagUrl: string | null;
  badgeKind: LeagueBadgeKind;
  label: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [flagUrl]);

  if (flagUrl && !imgFailed) {
    return (
      <span className="w-7 h-7 rounded-full overflow-hidden border border-blue-200 dark:border-blue-500/25 bg-blue-50 dark:bg-[#0B172E] shrink-0 inline-flex items-center justify-center shadow-xs">
        <img
          src={flagUrl}
          alt={label}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      </span>
    );
  }

  if (badgeKind === 'virtual') {
    return (
      <span
        aria-hidden="true"
        className="w-7 h-7 rounded-full inline-flex items-center justify-center bg-blue-600/10 dark:bg-blue-500/15 border border-blue-500/30 text-blue-600 dark:text-sky-400 shrink-0"
      >
        <Gamepad2 className="w-3.5 h-3.5" />
      </span>
    );
  }

  if (badgeKind === 'uefa') {
    return (
      <span
        aria-hidden="true"
        className="w-7 h-7 rounded-full inline-flex items-center justify-center bg-amber-500/15 border border-amber-500/35 text-amber-600 dark:text-amber-400 shrink-0"
      >
        <Trophy className="w-3.5 h-3.5" />
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      className="w-7 h-7 rounded-full inline-flex items-center justify-center bg-blue-50 dark:bg-[#0F203D] border border-blue-200 dark:border-blue-500/25 text-blue-700 dark:text-slate-300 shrink-0"
    >
      <Globe className="w-3.5 h-3.5" />
    </span>
  );
}

export function LeagueHeader({
  title,
  country,
  matchCount,
  flagUrl,
  badgeKind,
  collapsed = false,
  onToggle,
  onOpenStandings,
}: LeagueHeaderProps) {
  const countLabel = `${matchCount} match${matchCount > 1 ? 's' : ''}`;
  const subtitle = country ? `${country} · ${countLabel}` : countLabel;

  const headerInfo = (
    <div className="flex items-center gap-3 min-w-0">
      <LeagueBadge flagUrl={flagUrl} badgeKind={badgeKind} label={country || title} />
      <div className="min-w-0">
        <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate leading-snug">
          {title}
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
          {subtitle}
        </div>
      </div>
    </div>
  );

  return (
    <div className="w-full px-4 py-3 flex items-center justify-between gap-3 bg-[#EFF5FF] dark:bg-[#0F203D]">
      {onToggle ? (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={!collapsed}
          className="flex-1 min-w-0 flex items-center justify-between gap-3 text-left hover:opacity-90 transition-opacity"
        >
          {headerInfo}
          {collapsed ? (
            <ChevronDown className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronUp className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
          )}
        </button>
      ) : (
        <div className="flex-1 min-w-0">{headerInfo}</div>
      )}

      {onOpenStandings && (
        <button
          type="button"
          onClick={onOpenStandings}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-bold rounded-lg border border-blue-200 dark:border-blue-500/25 bg-white dark:bg-[#0B172E] text-blue-700 dark:text-sky-300 hover:border-blue-500/50 transition-colors whitespace-nowrap shrink-0"
        >
          <Trophy className="w-3 h-3 text-amber-500 dark:text-amber-400" aria-hidden="true" />
          <span>Classement</span>
        </button>
      )}
    </div>
  );
}
