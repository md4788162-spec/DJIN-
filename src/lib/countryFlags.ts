const COUNTRY_TO_ISO: Record<string, string> = {
  // Africa
  algeria: 'dz',
  algerie: 'dz',
  angola: 'ao',
  benin: 'bj',
  botswana: 'bw',
  'burkina faso': 'bf',
  burundi: 'bi',
  cameroon: 'cm',
  cameroun: 'cm',
  'cape verde': 'cv',
  'cap vert': 'cv',
  chad: 'td',
  tchad: 'td',
  congo: 'cg',
  'dr congo': 'cd',
  'rd congo': 'cd',
  'ivory coast': 'ci',
  "cote d ivoire": 'ci',
  'cote divoire': 'ci',
  djibouti: 'dj',
  egypt: 'eg',
  egypte: 'eg',
  ethiopia: 'et',
  ethiopie: 'et',
  gabon: 'ga',
  gambia: 'gm',
  gambie: 'gm',
  ghana: 'gh',
  guinea: 'gn',
  guinee: 'gn',
  kenya: 'ke',
  liberia: 'lr',
  libya: 'ly',
  libye: 'ly',
  madagascar: 'mg',
  malawi: 'mw',
  mali: 'ml',
  mauritania: 'mr',
  mauritanie: 'mr',
  mauritius: 'mu',
  maurice: 'mu',
  morocco: 'ma',
  maroc: 'ma',
  mozambique: 'mz',
  namibia: 'na',
  namibie: 'na',
  niger: 'ne',
  nigeria: 'ng',
  rwanda: 'rw',
  senegal: 'sn',
  'sierra leone': 'sl',
  somalia: 'so',
  'south africa': 'za',
  'afrique du sud': 'za',
  sudan: 'sd',
  soudan: 'sd',
  tanzania: 'tz',
  tanzanie: 'tz',
  togo: 'tg',
  tunisia: 'tn',
  tunisie: 'tn',
  uganda: 'ug',
  ouganda: 'ug',
  zambia: 'zm',
  zambie: 'zm',
  zimbabwe: 'zw',

  // Europe
  albania: 'al',
  albanie: 'al',
  andorra: 'ad',
  andorre: 'ad',
  armenia: 'am',
  armenie: 'am',
  austria: 'at',
  autriche: 'at',
  azerbaijan: 'az',
  azerbaidjan: 'az',
  belarus: 'by',
  bielorussie: 'by',
  belgium: 'be',
  belgique: 'be',
  bosnia: 'ba',
  bosnie: 'ba',
  bulgaria: 'bg',
  bulgarie: 'bg',
  croatia: 'hr',
  croatie: 'hr',
  cyprus: 'cy',
  chypre: 'cy',
  'czech republic': 'cz',
  czechia: 'cz',
  tchequie: 'cz',
  denmark: 'dk',
  danemark: 'dk',
  england: 'gb-eng',
  angleterre: 'gb-eng',
  estonia: 'ee',
  estonie: 'ee',
  'faroe islands': 'fo',
  'iles feroe': 'fo',
  finland: 'fi',
  finlande: 'fi',
  france: 'fr',
  georgia: 'ge',
  georgie: 'ge',
  germany: 'de',
  allemagne: 'de',
  gibraltar: 'gi',
  greece: 'gr',
  grece: 'gr',
  hungary: 'hu',
  hongrie: 'hu',
  iceland: 'is',
  islande: 'is',
  ireland: 'ie',
  irlande: 'ie',
  'northern ireland': 'gb-nir',
  'irlande du nord': 'gb-nir',
  israel: 'il',
  italy: 'it',
  italie: 'it',
  kazakhstan: 'kz',
  kosovo: 'xk',
  latvia: 'lv',
  lettonie: 'lv',
  lithuania: 'lt',
  lituanie: 'lt',
  luxembourg: 'lu',
  malta: 'mt',
  malte: 'mt',
  moldova: 'md',
  moldavie: 'md',
  montenegro: 'me',
  netherlands: 'nl',
  holland: 'nl',
  'pays bas': 'nl',
  'north macedonia': 'mk',
  macedoine: 'mk',
  norway: 'no',
  norvege: 'no',
  poland: 'pl',
  pologne: 'pl',
  portugal: 'pt',
  romania: 'ro',
  roumanie: 'ro',
  russia: 'ru',
  russie: 'ru',
  'san marino': 'sm',
  scotland: 'gb-sct',
  ecosse: 'gb-sct',
  serbia: 'rs',
  serbie: 'rs',
  slovakia: 'sk',
  slovaquie: 'sk',
  slovenia: 'si',
  slovenie: 'si',
  spain: 'es',
  espagne: 'es',
  sweden: 'se',
  suede: 'se',
  switzerland: 'ch',
  suisse: 'ch',
  turkey: 'tr',
  turkiye: 'tr',
  turquie: 'tr',
  ukraine: 'ua',
  'united kingdom': 'gb',
  'royaume uni': 'gb',
  wales: 'gb-wls',
  'pays de galles': 'gb-wls',

  // Americas
  argentina: 'ar',
  argentine: 'ar',
  bolivia: 'bo',
  bolivie: 'bo',
  brazil: 'br',
  bresil: 'br',
  canada: 'ca',
  chile: 'cl',
  chili: 'cl',
  colombia: 'co',
  colombie: 'co',
  'costa rica': 'cr',
  cuba: 'cu',
  ecuador: 'ec',
  equateur: 'ec',
  'el salvador': 'sv',
  guatemala: 'gt',
  honduras: 'hn',
  jamaica: 'jm',
  jamaique: 'jm',
  mexico: 'mx',
  mexique: 'mx',
  nicaragua: 'ni',
  panama: 'pa',
  paraguay: 'py',
  peru: 'pe',
  perou: 'pe',
  uruguay: 'uy',
  usa: 'us',
  'united states': 'us',
  'etats unis': 'us',
  venezuela: 've',

  // Asia & Oceania
  australia: 'au',
  australie: 'au',
  bahrain: 'bh',
  bahrein: 'bh',
  bangladesh: 'bd',
  cambodia: 'kh',
  cambodge: 'kh',
  china: 'cn',
  chine: 'cn',
  india: 'in',
  inde: 'in',
  indonesia: 'id',
  indonesie: 'id',
  iran: 'ir',
  iraq: 'iq',
  irak: 'iq',
  japan: 'jp',
  japon: 'jp',
  jordan: 'jo',
  jordanie: 'jo',
  kuwait: 'kw',
  koweit: 'kw',
  kyrgyzstan: 'kg',
  lebanon: 'lb',
  liban: 'lb',
  malaysia: 'my',
  malaisie: 'my',
  myanmar: 'mm',
  burma: 'mm',
  birmanie: 'mm',
  nepal: 'np',
  'new zealand': 'nz',
  'nouvelle zelande': 'nz',
  oman: 'om',
  pakistan: 'pk',
  palestine: 'ps',
  philippines: 'ph',
  qatar: 'qa',
  'saudi arabia': 'sa',
  'arabie saoudite': 'sa',
  singapore: 'sg',
  singapour: 'sg',
  'south korea': 'kr',
  'coree du sud': 'kr',
  syria: 'sy',
  syrie: 'sy',
  taiwan: 'tw',
  tajikistan: 'tj',
  thailand: 'th',
  thailande: 'th',
  turkmenistan: 'tm',
  uae: 'ae',
  'united arab emirates': 'ae',
  'emirats arabes unis': 'ae',
  uzbekistan: 'uz',
  ouzbekistan: 'uz',
  vietnam: 'vn',
  yemen: 'ye',
};

const KEYWORD_ISO_PATTERNS: Array<[RegExp, string]> = [
  [/\b(myanmar|burma|birmanie)\b/, 'mm'],
  [/\b(england|premier league|championship|league one|league two|fa cup|carabao|angleterre)\b/, 'gb-eng'],
  [/\b(spain|espagne|la liga|laliga|copa del rey|segunda)\b/, 'es'],
  [/\b(france|ligue 1|ligue 2|coupe de france)\b/, 'fr'],
  [/\b(germany|allemagne|bundesliga|dfb)\b/, 'de'],
  [/\b(italy|italie|serie a|serie b|coppa italia)\b/, 'it'],
  [/\b(portugal|primeira liga|liga portugal)\b/, 'pt'],
  [/\b(netherlands|eredivisie|pays bas|holland)\b/, 'nl'],
  [/\b(turkey|turkiye|turquie|super lig)\b/, 'tr'],
  [/\b(russia|russie)\b/, 'ru'],
  [/\b(indonesia|indonesie|liga 1|liga 2)\b/, 'id'],
  [/\b(india|inde)\b/, 'in'],
  [/\b(thailand|thailande)\b/, 'th'],
  [/\b(japan|japon|j1|j2)\b/, 'jp'],
  [/\b(south korea|coree|k league)\b/, 'kr'],
  [/\b(china|chine)\b/, 'cn'],
  [/\b(saudi|arabie saoudite|roshn)\b/, 'sa'],
  [/\b(morocco|maroc|botola)\b/, 'ma'],
  [/\b(algeria|algerie)\b/, 'dz'],
  [/\b(tunisia|tunisie)\b/, 'tn'],
  [/\b(egypt|egypte)\b/, 'eg'],
  [/\b(ivory coast|cote d ivoire|cote divoire)\b/, 'ci'],
  [/\b(senegal)\b/, 'sn'],
  [/\b(mali)\b/, 'ml'],
  [/\b(ghana)\b/, 'gh'],
  [/\b(nigeria)\b/, 'ng'],
  [/\b(cameroon|cameroun)\b/, 'cm'],
  [/\b(kenya)\b/, 'ke'],
  [/\b(angola)\b/, 'ao'],
  [/\b(south africa|afrique du sud)\b/, 'za'],
  [/\b(brazil|bresil|brasileirao|paulista|carioca)\b/, 'br'],
  [/\b(argentina|argentine|liga profesional)\b/, 'ar'],
  [/\b(usa|united states|etats unis|mls|nba|nhl|nfl|mlb)\b/, 'us'],
  [/\b(mexico|mexique|liga mx)\b/, 'mx'],
  [/\b(australia|australie|a league)\b/, 'au'],
  [/\b(nepal)\b/, 'np'],
  [/\b(philippines|uaap)\b/, 'ph'],
  [/\b(europe|uefa|champions league|ligue des champions|europa league|conference league|euroleague)\b/, 'eu'],
];

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’\-_.()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export type LeagueBadgeKind = 'flag' | 'virtual' | 'uefa' | 'world';

export interface LeagueLogoResolution {
  flagUrl: string | null;
  countryIso: string | null;
  kind: LeagueBadgeKind;
}

export function resolveLeagueLogo(params: {
  rawLeague?: string;
  countryName?: string;
  countryEnglish?: string;
  sportId?: number;
}): LeagueLogoResolution {
  const leagueNorm = normalizeText(params.rawLeague || '');
  const cnNorm = normalizeText(params.countryName || '');
  const ceNorm = normalizeText(params.countryEnglish || '');

  // Check explicit virtual / esports leagues first unless country-specific FC simulation
  const isVirtualLeague =
    params.sportId === 85 ||
    params.sportId === 40 ||
    params.sportId === 276 ||
    params.sportId === 91 ||
    params.sportId === 89 ||
    params.sportId === 94 ||
    /\b(fifa|fc 24|fc 25|fc 26|fc 27|volta|sega|penalty|short football|student league)\b/.test(leagueNorm);

  // Lookup ISO code from CE, then CN, then league name
  const candidates = [ceNorm, cnNorm, leagueNorm].filter(Boolean);
  for (const cand of candidates) {
    if (COUNTRY_TO_ISO[cand]) {
      const iso = COUNTRY_TO_ISO[cand];
      return {
        flagUrl: `https://flagcdn.com/w80/${iso}.png`,
        countryIso: iso,
        kind: 'flag',
      };
    }
    // Handle e.g. "myanmar birmanie" or "myanmar burma"
    const words = cand.split(' ');
    if (words[0] && COUNTRY_TO_ISO[words[0]]) {
      const iso = COUNTRY_TO_ISO[words[0]];
      return {
        flagUrl: `https://flagcdn.com/w80/${iso}.png`,
        countryIso: iso,
        kind: 'flag',
      };
    }
  }

  for (const [pattern, iso] of KEYWORD_ISO_PATTERNS) {
    if (pattern.test(`${ceNorm} ${cnNorm} ${leagueNorm}`)) {
      return {
        flagUrl: `https://flagcdn.com/w80/${iso}.png`,
        countryIso: iso,
        kind: iso === 'eu' ? 'uefa' : 'flag',
      };
    }
  }

  if (isVirtualLeague) {
    return { flagUrl: null, countryIso: null, kind: 'virtual' };
  }

  return { flagUrl: null, countryIso: null, kind: 'world' };
}
