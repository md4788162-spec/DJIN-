export type MatchFormat =
  | 'penalty'
  | 'rush5x5'
  | 'fifa4x4'
  | 'fifa3x3'
  | 'virtualFootball'
  | 'basketball'
  | 'standard';

export function detectMatchFormat(
  sportId?: number,
  sportName?: string,
  league?: string
): MatchFormat {
  const sn = String(sportName || '').toLowerCase();
  const lg = String(league || '').toLowerCase();
  const combined = `${sn} ${lg}`;

  if (sportId === 3 || sportId === 91 || /\bbasket/i.test(sn)) {
    return 'basketball';
  }
  if (/\bpenalty\b/i.test(combined)) {
    return 'penalty';
  }
  if (/\b5\s*[x×]\s*5\b|\brush\b/i.test(combined)) {
    return 'rush5x5';
  }
  if (/\b4\s*[x×]\s*4\b/i.test(combined)) {
    return 'fifa4x4';
  }
  if (/\b3\s*[x×]\s*3\b/i.test(combined)) {
    return 'fifa3x3';
  }
  if (
    sportId === 85 ||
    sportId === 276 ||
    /\bfifa\b|\bfc\s*2[3456]\b|\bsega\s*football\b|\be-?football\b|\besoccer\b|\besports?\s*battle\b|\bvolta\b/i.test(
      combined
    )
  ) {
    return 'virtualFootball';
  }
  return 'standard';
}

export function isNoFirstHalfFormat(format: MatchFormat): boolean {
  return format === 'penalty' || format === 'rush5x5';
}

export function isNoDisciplineFormat(format: MatchFormat): boolean {
  return (
    format === 'penalty' ||
    format === 'rush5x5' ||
    format === 'fifa4x4' ||
    format === 'fifa3x3'
  );
}

export function isHighScoringFifaFormat(format: MatchFormat): boolean {
  return (
    format === 'penalty' ||
    format === 'rush5x5' ||
    format === 'fifa4x4' ||
    format === 'fifa3x3'
  );
}

export function isFifaVirtualFormat(format: MatchFormat): boolean {
  return (
    format === 'penalty' ||
    format === 'rush5x5' ||
    format === 'fifa4x4' ||
    format === 'fifa3x3' ||
    format === 'virtualFootball'
  );
}

export function hasHalfTimeEachTeamMarket(format: MatchFormat): boolean {
  return format === 'fifa4x4' || format === 'fifa3x3';
}

export function formatDisplayName(format: MatchFormat): string {
  switch (format) {
    case 'penalty':
      return 'FIFA Penalty';
    case 'rush5x5':
      return 'FIFA 5×5 Rush';
    case 'fifa4x4':
      return 'FIFA 4×4';
    case 'fifa3x3':
      return 'FIFA 3×3';
    case 'virtualFootball':
      return 'FIFA Virtuel';
    case 'basketball':
      return 'Basketball';
    default:
      return 'Football';
  }
}
