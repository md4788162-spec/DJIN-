import type { AppLanguage } from '../i18n/translations';

export type PrimaryTab = 'home' | 'news' | 'vip' | 'coupons' | 'plans' | 'settings';
export type HomeSubTab = 'live' | 'today' | 'tomorrow' | 'calendar' | 'finished';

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

export interface SignalsApiPayload {
  fetchedAt: string;
  isVip: boolean;
  signalsAutoUpdateEnabled?: boolean;
  freeQuotaRemaining: number | null;
  freeCycleNextAtMs: number;
  vipCycleNextAtMs: number;
  totalSignals: number;
  signals: DetectedSignal[];
}

export interface StrengthAxisItem {
  label: string;
  home: number;
  away: number;
}

export interface GoalTimingBucket {
  interval: string;
  homeProb: number;
  awayProb: number;
}

export interface GoalTypeShare {
  label: string;
  pct: number;
}

export interface HeadToHeadGame {
  date: string;
  homeTeam: string;
  awayTeam: string;
  score: string;
  winner: string;
  note: string;
}

export interface AiValueDetails {
  valueRating: string;
  impliedProbability: number;
  bookmakerProbability: number;
  edgePercentage: number;
  recommendedStake: string;
  valueComment: string;
}

export interface PossibleScoreOption {
  score: string;
  confidence: number;
  note: string;
}

export interface MtFinPossible {
  pick: string;
  scorePair: string;
  confidence: number;
}

export interface PlayerImpactEstimate {
  player: string;
  team: 'home' | 'away';
  probability: number;
  note: string;
}

export interface GoalLineProjection {
  over05: number;
  over15: number;
  over25: number;
  over35: number;
  bttsYes: number;
}

export interface SigmaRadarAxis {
  axis: string;
  home: number;
  away: number;
}

export interface TeamActionZones {
  leftWing: number;
  center: number;
  rightWing: number;
}

export interface TeamStandingAiSnapshot {
  team: string;
  rank: number;
  matchesPlayed: number;
  points: number;
  goalsFor: number;
  goalsAgainst: number;
  form5: string;
  form10Pts: number;
  form15Pts: number;
  homeOrAwayNote: string;
}

export interface StandingsFormAiAnalysis {
  leagueName: string;
  home: TeamStandingAiSnapshot;
  away: TeamStandingAiSnapshot;
  verdict: string;
}

export interface StandingTableRow {
  rank: number;
  team: string;
  logoUrl?: string;
  mj: number;
  wins?: number;
  draws?: number;
  losses?: number;
  goalsFor: number;
  goalsAgainst: number;
  pts: number;
  form?: string;
  zoneLabel?: string;
  zoneColor?: string;
  isHomeTeam?: boolean;
  isAwayTeam?: boolean;
}

export interface LineupPlayerEntry {
  number: number;
  name: string;
  shortName: string;
  fullName?: string;
  position: 'GK' | 'DEF' | 'MID' | 'FWD';
  isGoalkeeper?: boolean;
  isCaptain?: boolean;
  countryCode?: string;
  countryName?: string;
  flagUrl?: string;
  photoUrl?: string;
  rating?: number;
  isBestRating?: boolean;
  goals?: number;
  assists?: number;
  yellowCard?: boolean;
  redCard?: boolean;
  subbedIn?: boolean;
  subbedOut?: boolean;
  eventMinute?: string;
}

export interface AbsentPlayerEntry {
  name: string;
  reason: string;
  countryCode?: string;
  countryName?: string;
  flagUrl?: string;
  photoUrl?: string;
}

export interface FlashscoreRecentMatchItem {
  date: string;
  shortDate: string;
  competition: string;
  homeTeam: string;
  awayTeam: string;
  homeGoals: number;
  awayGoals: number;
  score: string;
  outcome: 'V' | 'N' | 'D';
  isHome: boolean;
}

export interface FlashscoreH2HItem {
  date: string;
  shortDate: string;
  competition: string;
  homeTeam: string;
  awayTeam: string;
  homeGoals: number;
  awayGoals: number;
  score: string;
  winner: 'home' | 'away' | 'draw';
  badgeForHome: 'V' | 'N' | 'D';
  note: string;
}

export interface FlashscoreStreakItem {
  value: number;
  tone: 'home' | 'away' | 'h2h';
  title: string;
  subtitle: string;
}

export interface CornersCardsStreakLine {
  market: 'corners' | 'yellowCards';
  scope: 'home' | 'away' | 'h2h';
  teamLabel: string;
  label: string;
  hits: number;
  total: number;
  pct: number;
  line: number;
  direction: 'over' | 'under';
}

export interface CornersCardsTeamAverage {
  sampleSize: number;
  avgTotalCorners: number;
  avgTeamCorners: number;
  avgTotalYellowCards: number;
  avgTeamYellowCards: number;
  avgTotalFouls: number;
  avgTeamFouls: number;
}

export interface CornersCardsStreaksSummary {
  source: string;
  homeTeam: string;
  awayTeam: string;
  homeSample: number;
  awaySample: number;
  h2hSample: number;
  homeAvg: CornersCardsTeamAverage;
  awayAvg: CornersCardsTeamAverage;
  h2hAvg: {
    sampleSize: number;
    avgTotalCorners: number;
    avgTotalYellowCards: number;
    avgTotalFouls: number;
  };
  homeStreaks: CornersCardsStreakLine[];
  awayStreaks: CornersCardsStreakLine[];
  h2hStreaks: CornersCardsStreakLine[];
  recommendedCornersLine: string;
  recommendedYellowCardsLine: string;
  recommendedFoulsLine: string;
}

export interface FifaTeamStatSnapshot {
  team: string;
  logoUrl?: string;
  rank: number;
  mj: number;
  wins: number;
  draws: number;
  losses: number;
  pts: number;
  goalsFor: number;
  goalsAgainst: number;
  form5: string;
  form10: string;
  form10Pts: number;
  form15Pts: number;
  winRatePct: number;
  avgGoalsFor: number;
  avgGoalsAgainst: number;
}

export interface FifaTournamentCrossTableTeam {
  code: string;
  name: string;
  logoUrl?: string;
  isHomeTeam?: boolean;
  isAwayTeam?: boolean;
}

export interface FifaTournamentCrossTable {
  leagueName: string;
  teams: FifaTournamentCrossTableTeam[];
  cells: Record<string, string | null>;
}

export interface FlashscoreMatchIntel {
  provider: 'Flashscore';
  providerLabel?: string;
  isFifaVirtual?: boolean;
  fsMatchId: string;
  fsSportId: number;
  leagueName: string;
  homeTeam: string;
  awayTeam: string;
  fetchedAtIso: string;
  homeRecentMatches: FlashscoreRecentMatchItem[];
  awayRecentMatches: FlashscoreRecentMatchItem[];
  homeForm5: string;
  awayForm5: string;
  homeForm10?: string;
  awayForm10?: string;
  homeForm10Pts: number;
  awayForm10Pts: number;
  homeForm15Pts: number;
  awayForm15Pts: number;
  headToHead: FlashscoreH2HItem[];
  h2hTotals: {
    total: number;
    homeWins: number;
    draws: number;
    awayWins: number;
    bttsCount: number;
    over25Count: number;
  };
  activeStreaks: FlashscoreStreakItem[];
  cornersCardsAnalysis?: CornersCardsStreaksSummary;
  zonesLegend: Array<{ label: string; color: string }>;
  standings: {
    overall: StandingTableRow[];
    home: StandingTableRow[];
    away: StandingTableRow[];
    form5: StandingTableRow[];
    form10: StandingTableRow[];
    form15: StandingTableRow[];
  };
  homeSnapshot?: StandingTableRow;
  awaySnapshot?: StandingTableRow;
  fifaTeamStats?: {
    home?: FifaTeamStatSnapshot;
    away?: FifaTeamStatSnapshot;
  };
  crossTable?: FifaTournamentCrossTable;
  lineups?: {
    provider: 'Flashscore';
    isProbable: boolean;
    homeAverageRating?: number;
    awayAverageRating?: number;
    homeFormation: string;
    awayFormation: string;
    homeFormationRows?: number[];
    awayFormationRows?: number[];
    homeCoach: { name: string; countryCode?: string; countryName?: string; flagUrl?: string };
    awayCoach: { name: string; countryCode?: string; countryName?: string; flagUrl?: string };
    homeXI: LineupPlayerEntry[];
    awayXI: LineupPlayerEntry[];
    homeSubs: LineupPlayerEntry[];
    awaySubs: LineupPlayerEntry[];
    homeAbsents: AbsentPlayerEntry[];
    awayAbsents: AbsentPlayerEntry[];
  };
}

export interface MatchIntelPayload {
  matchId?: number;
  league: string;
  country?: string;
  sport: string;
  homeTeam: string;
  awayTeam: string;
  sourceNote: string;
  isLiveRealTime?: boolean;
  fetchedAtIso?: string;
  zonesLegend?: Array<{ label: string; color: string }>;
  groundingSources?: Array<{ title: string; uri: string }>;
  standings: {
    overall: StandingTableRow[];
    home: StandingTableRow[];
    away: StandingTableRow[];
    form5: StandingTableRow[];
    form10: StandingTableRow[];
    form15: StandingTableRow[];
  };
  lineups: {
    provider?: 'Flashscore' | 'ESPN' | 'AI';
    isProbable: boolean;
    homeAverageRating?: number;
    awayAverageRating?: number;
    homeFormation: string;
    awayFormation: string;
    homeFormationRows?: number[];
    awayFormationRows?: number[];
    homeCoach: { name: string; countryCode?: string; countryName?: string; flagUrl?: string };
    awayCoach: { name: string; countryCode?: string; countryName?: string; flagUrl?: string };
    homeXI: LineupPlayerEntry[];
    awayXI: LineupPlayerEntry[];
    homeSubs: LineupPlayerEntry[];
    awaySubs: LineupPlayerEntry[];
    homeAbsents: AbsentPlayerEntry[];
    awayAbsents: AbsentPlayerEntry[];
  };
  flashscore?: FlashscoreMatchIntel;
}

export interface FactualRiskAssessment {
  confidenceTier: 'faible' | 'modéré' | 'élevé';
  confidenceJustification: string;
  numericEstimate: string | null;
  providedData: string[];
  missingDataLimits: string[];
  favorableFactors: string[];
  unfavorableFactors: string[];
  plausibleAlternativeScenario: string;
  sourcesUsed: string[];
  disclaimer: string;
}

export interface MarketPickConfidences {
  oneXTwoConfidence: number;
  doubleChanceConfidence: number;
  firstHalfConfidence: number;
  firstHalfBttsConfidence?: number;
  totalGoalsConfidence: number;
  bttsConfidence: number;
  handicapConfidence: number;
  cornersConfidence: number;
  yellowCardsConfidence: number;
  foulsConfidence: number;
}

export interface LiveMatchAnalysis {
  matchMinute: string;
  currentScore: string;
  momentumLeader: string;
  liveVerdict: string;
  nextGoalTiming: string;
  nextGoalConfidence: number;
  liveActionAdvice: string;
  liveStatsHighlights: string[];
}

export interface EachTeamGoalsOption {
  line: number;
  yesOdd: number | null;
  noOdd: number | null;
  yesProbPct: number;
  noProbPct: number;
  blocked?: boolean;
  recommended?: 'yes' | 'no';
}

export interface RecommendedEachTeamPick {
  line: number;
  choice: 'yes' | 'no';
  odd: number | null;
  confidence: number;
  label: string;
}

export interface OneXBetAvailableMarkets {
  matchId: number;
  sourceFeed: 'live' | 'upcoming' | 'fallback';
  matchFormat: 'penalty' | 'rush5x5' | 'fifa4x4' | 'fifa3x3' | 'virtualFootball' | 'basketball' | 'standard';
  hasOneXTwo: boolean;
  hasDoubleChance: boolean;
  hasTotalGoals: boolean;
  hasHandicap: boolean;
  hasStandardBtts: boolean;
  hasEachTeamGoals: boolean;
  hasFirstHalf: boolean;
  hasFirstHalfEachTeamGoals?: boolean;
  hasCorners: boolean;
  hasYellowCards: boolean;
  hasFouls: boolean;
  availableOptions: string[];
  unavailableOptions: string[];
  eachTeamGoalsOptions: EachTeamGoalsOption[];
  firstHalfEachTeamGoalsOptions?: EachTeamGoalsOption[];
  recommendedEachTeamPick?: RecommendedEachTeamPick;
  recommendedFirstHalfEachTeamPick?: RecommendedEachTeamPick;
  oneXTwo?: { w1: number | null; draw: number | null; w2: number | null };
  doubleChance?: { dc1X: number | null; dc12: number | null; dc2X: number | null };
  mainTotal?: { line: number; over: number | null; under: number | null };
  firstHalfMainTotal?: { line: number; over: number | null; under: number | null };
  mainHandicap?: { team: 'home' | 'away'; line: number; odd: number };
}

export interface MatchAiAnalysis {
  matchFormat?: 'penalty' | 'rush5x5' | 'fifa4x4' | 'fifa3x3' | 'virtualFootball' | 'basketball' | 'standard';
  availableMarkets?: OneXBetAvailableMarkets;
  oneXTwoPick: string;
  doubleChancePick: string;
  totalGoalsPick: string;
  bttsPick: string;
  firstHalfBttsPick?: string;
  handicapPick: string;
  firstHalfTotalGoals: string;
  firstHalfExactScore: string;
  halfTimeLeader?: string;
  finalExactScore: string;
  possibleScores?: PossibleScoreOption[];
  mtFinPossible?: MtFinPossible;
  cornersPick: string;
  yellowCardsPick: string;
  foulsPick: string;
  marketConfidences?: MarketPickConfidences;
  liveAnalysis?: LiveMatchAnalysis;
  confidence: number;
  riskLevel: string;
  riskAssessment?: FactualRiskAssessment;
  summary: string;
  keyFactors: string[];
  scenarioTitle?: string;
  homeWinProb?: number;
  drawProb?: number;
  awayWinProb?: number;
  homeExpectedGoals?: number;
  awayExpectedGoals?: number;
  homeSeasonAvgXg?: number;
  awaySeasonAvgXg?: number;
  homeFirstHalfGoalProb?: number;
  awayFirstHalfGoalProb?: number;
  homeSecondHalfGoalProb?: number;
  awaySecondHalfGoalProb?: number;
  homeTerritoryControl?: number;
  homeShotsEst?: number;
  awayShotsEst?: number;
  homeShotsOnTargetEst?: number;
  awayShotsOnTargetEst?: number;
  homeBigChancesEst?: number;
  awayBigChancesEst?: number;
  headerGoalProb?: number;
  freeKickGoalProb?: number;
  goalProjection?: GoalLineProjection;
  estimatedScorers?: PlayerImpactEstimate[];
  estimatedAssisters?: PlayerImpactEstimate[];
  sigmaRadar?: SigmaRadarAxis[];
  homeAiRating?: number;
  awayAiRating?: number;
  momentumTurningPoint?: string;
  actionZones?: {
    home: TeamActionZones;
    away: TeamActionZones;
  };
  keyDuel?: {
    title: string;
    summary: string;
    xFactors: string[];
  };
  absencesImpact?: {
    homeSummary: string;
    awaySummary: string;
    impactLevel: string;
  };
  styleAndTempo?: {
    tempoLabel: string;
    homeStyle: string;
    awayStyle: string;
    pressingHome: number;
    pressingAway: number;
    directPlayHome: number;
    directPlayAway: number;
  };
  weatherAnalysis?: {
    condition: string;
    temperatureC: number;
    windKmh: number;
    pitchImpact: string;
  };
  standingsFormAnalysis?: StandingsFormAiAnalysis;
  strengthComparison?: StrengthAxisItem[];
  goalTiming?: GoalTimingBucket[];
  goalTypes?: GoalTypeShare[];
  h2hSummary?: string;
  headToHeadLast5?: HeadToHeadGame[];
  aiValueAnalysis?: AiValueDetails;
  flashscore?: FlashscoreMatchIntel;
  aiEngineUsed?: string;
  aiEngineLabel?: string;
  aiLatencyMs?: number;
}

export type AiEngineId = 'auto' | 'server' | 'gemini' | 'claude' | 'chatgpt';

export interface AiEngineInfo {
  id: AiEngineId;
  label: string;
  shortLabel: string;
  configured: boolean;
  isFreeTier: boolean;
  modelLabel: string;
  description: string;
}

export interface NewsArticle {
  id: string;
  title: string;
  summary: string;
  source: string;
  category: string;
  publishedAt: string;
  link: string;
  imageUrl: string | null;
}

export interface VipStatusInfo {
  isVip: boolean;
  plan: string | null;
  expiresAtMs: number | null;
  source: string | null;
  isAdmin: boolean;
  email: string | null;
  freeQuotaRemaining: number;
  freeFootballRemaining?: number;
  freeFootballLimit?: number;
  freeBasketballRemaining?: number;
  freeBasketballLimit?: number;
  freeWindowResetAtMs: number;
}

export interface UserPreferences {
  language: AppLanguage;
  theme: 'dark' | 'light';
  statUnits: 'european' | 'decimal';
  notifLive: boolean;
  notifAi: boolean;
  notifNews: boolean;
  notifOffers: boolean;
}

export interface PaymentRecord {
  id?: string;
  refKey: string;
  uid?: string;
  email?: string;
  accountPhone?: string;
  subjectId?: string;
  provider: 'wave' | 'moov';
  recipientPhone?: string;
  amountFcfa: number;
  reference: string;
  screenshotDataUrl?: string;
  aiVerdict: 'verified' | 'pending_review' | 'rejected';
  aiConfidence: number;
  aiSummary: string;
  detectedDate?: string | null;
  fakeDateSuspected?: boolean;
  detectedAmountFcfa?: number | null;
  detectedRecipient?: string | null;
  detectedReference?: string | null;
  status: 'en attente' | 'validé' | 'refusé' | 'désactivé';
  reviewedBy?: string;
  reviewNote?: string;
  vipExpiresAtMs?: number | null;
  createdAt: string;
}

export interface AdminAccountSummary {
  phoneKey: string;
  accountPhone: string;
  countryCode: string;
  phone: string;
  isAdmin: boolean;
  isVip: boolean;
  vipDisabled: boolean;
  vipExpiresAtMs: number | null;
  vipSource: string | null;
  paymentsCount: number;
  lastPaymentStatus: string | null;
  lastPaymentRef: string | null;
  lastPaymentDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GlobalSignalHistoryItem {
  id: string;
  matchId: number;
  sportId: number;
  league: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo?: string;
  awayLogo?: string;
  marketType: string;
  prediction: string;
  exactScorePrediction?: string;
  halfTimePrediction?: string;
  odds: number;
  confidence: number;
  tier: 'free' | 'vip';
  status: 'active' | 'won' | 'lost' | 'cancelled';
  finalScore?: string;
  createdAtText: string;
}

export interface AdminCodeSummary {
  id: string;
  displayCode?: string;
  plan?: string;
  label: string;
  note?: string;
  durationDays: number;
  active: boolean;
  maxUses: number;
  usedCount: number;
  redeemedBy?: string;
  createdBy: string;
  createdAt: string;
}

export type CouponMarketKey =
  | 'ALL'
  | '1X2'
  | 'DOUBLE_CHANCE'
  | 'TOTAL_GOALS'
  | 'BTTS'
  | 'FIRST_HALF'
  | 'HOME_GOALS'
  | 'AWAY_GOALS'
  | 'BTTS_TOTAL'
  | 'CORNERS'
  | 'YELLOW_CARDS';

export interface CouponLeg {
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
  marketCategory: string;
  selection: string;
  odds: number;
  confidence: number;
  reason: string;
}

export type CouponOddsLevel = 'low' | 'medium' | 'high';
export type CouponMatchTiming = 'both' | 'live' | 'upcoming';

export interface GeneratedCoupon {
  id: string;
  tier: 'vip' | 'free';
  sportId: number;
  sportLabel: string;
  matchTiming?: CouponMatchTiming;
  oddsLevel?: CouponOddsLevel;
  selectedDays?: string[];
  selectedLeagues?: string[];
  analysisScore: number;
  analysisLabel: string;
  totalOdds: number;
  combinedConfidence: number;
  marketsSelected: string[];
  bookmakerCodes?: {
    xbet?: string;
    melbet?: string;
    megapari?: string;
  };
  legs: CouponLeg[];
  createdAt: string;
}

export interface FreeCouponQuota {
  remaining: number;
  used: number;
  limit: number;
  dateKey: string;
}

export interface VipDailyExactScoreMatch {
  matchId: number;
  league: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo: string | null;
  awayLogo: string | null;
  kickoffUnix: number | null;
  primaryScore: string;
  primaryOdds: number;
  primaryConfidence: number;
  secondaryScore: string;
  secondaryOdds: number;
  secondaryConfidence: number;
  overallConfidence: number;
  rationale: string;
}

export interface VipDailyFirstHalfMatch {
  matchId: number;
  league: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo: string | null;
  awayLogo: string | null;
  kickoffUnix: number | null;
  exactScore: string;
  altScore: string;
  odds: number;
  confidence: number;
  rationale: string;
}

export interface VipDailyMarketPick {
  pick: string;
  confidence: number;
  odds?: number;
}

export interface VipDailyTopFiveMatch {
  matchId: number;
  league: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo: string | null;
  awayLogo: string | null;
  kickoffUnix: number | null;
  marketCategory: string;
  selection: string;
  odds: number;
  confidence: number;
  rationale: string;
}

export interface VipDailySafeMatch {
  matchId: number;
  league: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo: string | null;
  awayLogo: string | null;
  kickoffUnix: number | null;
  marketCategory: string;
  selection: string;
  odds: number;
  confidence: number;
  rationale: string;
}

export interface VipDailyFifaMatch {
  matchId: number;
  league: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo: string | null;
  awayLogo: string | null;
  kickoffUnix: number | null;
  marketCategory: string;
  selection: string;
  exactScore: string;
  odds: number;
  confidence: number;
  rationale: string;
}

export interface VipDailyPackRecord {
  packVersion: number;
  dateKey: string;
  releaseHourLabel: string;
  publishedAt: string;
  sourceCount: number;
  fifaSourceCount?: number;
  exactScoreMatches: VipDailyExactScoreMatch[];
  firstHalfExactMatches: VipDailyFirstHalfMatch[];
  topFiveMatches: VipDailyTopFiveMatch[];
  safePick: VipDailySafeMatch | null;
  fifaUpcomingMatches: VipDailyFifaMatch[];
}

export interface VipLockedMatchPreview {
  key: string;
  category: 'safe' | 'exact' | 'first_half' | 'top5' | 'fifa';
  categoryLabel: string;
  matchId: number;
  league: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo: string | null;
  awayLogo: string | null;
  kickoffUnix: number | null;
}

export interface VipDailyPackApiResponse {
  isVip: boolean;
  isAdmin: boolean;
  isLocked: boolean;
  dateKey: string;
  releaseHourLabel: string;
  isReleasedToday: boolean;
  isAfterReleaseTime: boolean;
  nextReleaseAtMs: number;
  generating: boolean;
  error?: string | null;
  preview?: {
    dateKey: string;
    publishedAt: string;
    exactScoreCount: number;
    firstHalfCount: number;
    topFiveCount: number;
    fifaUpcomingCount: number;
    safeMinOdds: number;
    leaguesPreview: string[];
    safeLeaguePreview: string;
  } | null;
  lockedMatches?: VipLockedMatchPreview[];
  pack: VipDailyPackRecord | null;
}

export type VipHistoryCategory =
  | 'safe'
  | 'exact'
  | 'first_half'
  | 'top5'
  | 'fifa'
  | 'signal'
  | 'free'
  | 'elite'
  | 'yellow_cards'
  | 'fouls'
  | 'corners';
export type VipHistoryStatus = 'pending' | 'won' | 'lost' | 'cancelled';

export interface VipHistoryEntry {
  id: string;
  dateKey: string;
  matchId: number;
  sportId: number;
  category: VipHistoryCategory;
  categoryLabel: string;
  league: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo: string | null;
  awayLogo: string | null;
  kickoffUnix: number | null;
  marketCategory: string;
  selection: string;
  secondarySelection?: string;
  odds: number;
  confidence: number;
  status: VipHistoryStatus;
  finalScore: string;
  halfTimeScore?: string;
  publishedAt: string;
  settledAt?: string | null;
}

export interface VipHistoryApiResponse {
  fetchedAt: string;
  isVip: boolean;
  stats: {
    total: number;
    settled: number;
    won: number;
    lost: number;
    cancelled: number;
    pending: number;
    winRate: number;
  };
  dates: string[];
  items: VipHistoryEntry[];
}

export interface FreeDailyPickItem {
  matchId: number;
  sportId: 1 | 3;
  sportLabel: 'Football' | 'Basketball';
  league: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo: string | null;
  awayLogo: string | null;
  homeImages?: string[];
  awayImages?: string[];
  kickoffUnix: number | null;
  isLive: boolean;
  minuteText?: string;
  currentScore?: string;
  marketCategory: string;
  selection: string;
  odds: number;
  confidence: number;
  rationale: string;
  rawMatch?: Record<string, unknown>;
}

export interface FreeDailyPicksApiResponse {
  dateKey: string;
  generatedAt: string;
  footballPicks: FreeDailyPickItem[];
  basketballPick: FreeDailyPickItem | null;
  totalSelected: number;
}

export interface VipElitePickItem {
  matchId: number;
  fixtureKey: string;
  league: string;
  countryLabel: string;
  countryCode: string;
  divisionLabel: string;
  isPriorityLeague: boolean;
  homeTeam: string;
  awayTeam: string;
  homeLogo: string | null;
  awayLogo: string | null;
  kickoffUnix: number;
  marketCategory: string | null;
  selection: string | null;
  optionKey: string | null;
  odds: number | null;
  probability: number | null;
  impliedProbability: number | null;
  riskLevel: 'faible' | 'modéré' | 'élevé' | null;
  analysis: string | null;
  availableMarkets: string[];
  availableOptionsCount: number;
  statsMarkets?: {
    corners?: {
      direction: 'over' | 'under';
      line: number;
      odds: number;
      probability: number;
      avgExpected?: number | null;
    };
    fouls?: {
      direction: 'over' | 'under';
      line: number;
      odds: number;
      probability: number;
      avgExpected?: number | null;
    };
    yellowCards?: {
      direction: 'over' | 'under';
      line: number;
      odds: number;
      probability: number;
      avgExpected?: number | null;
    };
  };
  flashscore?: {
    homeForm5: string;
    awayForm5: string;
    homeRank?: number | null;
    homePts?: number | null;
    awayRank?: number | null;
    awayPts?: number | null;
    h2hTotal: number;
    h2hHomeWins: number;
    h2hDraws: number;
    h2hAwayWins: number;
    h2hOver25: number;
    h2hBtts: number;
    avgCorners?: number | null;
    avgFouls?: number | null;
    avgYellowCards?: number | null;
  };
}

export interface VipEliteFirstHalfZeroItem {
  matchId: number;
  fixtureKey: string;
  league: string;
  countryLabel: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo: string | null;
  awayLogo: string | null;
  kickoffUnix: number;
  isTurkey: boolean;
  score: string | null;
  odds: number | null;
  probability: number | null;
}

export interface VipEliteHighExactScoreItem {
  matchId: number;
  fixtureKey: string;
  league: string;
  countryLabel: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo: string | null;
  awayLogo: string | null;
  kickoffUnix: number;
  isTurkey: boolean;
  scores: Array<{
    score: string;
    odds: number;
    probability: number;
  }>;
}

export interface VipEliteSpecialStatItem {
  statType: 'yellowCards' | 'fouls' | 'corners';
  matchId: number;
  fixtureKey: string;
  league: string;
  countryLabel: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo: string | null;
  awayLogo: string | null;
  kickoffUnix: number;
  isTurkey: boolean;
  direction: 'over' | 'under' | null;
  line: number | null;
  odds: number | null;
  probability: number | null;
  avgExpected?: number | null;
  flashscore?: VipElitePickItem['flashscore'];
}

export interface VipEliteMultiSportPickItem {
  sportId: 1 | 2 | 3 | 4;
  sportLabel: 'Football' | 'Hockey sur glace' | 'Basketball' | 'Tennis';
  matchId: number;
  fixtureKey: string;
  league: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo: string | null;
  awayLogo: string | null;
  kickoffUnix: number;
  marketCategory: string | null;
  selection: string | null;
  optionKey: string | null;
  odds: number | null;
  probability: number | null;
  impliedProbability: number | null;
  riskLevel: 'faible' | 'modéré' | 'élevé' | null;
  analysis: string | null;
  availableMarkets: string[];
  availableOptionsCount: number;
}

export interface VipEliteSafePickItem extends VipEliteMultiSportPickItem {
  minOddsTarget: number;
}

export interface VipEliteDailyApiResponse {
  dateKey: string;
  publishedAt: string | null;
  status: 'ready' | 'no_matches_today' | 'generating';
  isLocked: boolean;
  isVip: boolean;
  isAdmin: boolean;
  generating: boolean;
  error: string | null;
  sourceCount: number;
  priorityCount: number;
  fallbackCount: number;
  totalPicks: number;
  maxPicks: number;
  aiLabel: string;
  priorityCountries: string[];
  picks: VipElitePickItem[];
  firstHalfZeroZeroPicks: VipEliteFirstHalfZeroItem[];
  highExactScorePicks: VipEliteHighExactScoreItem[];
  yellowCardsSpecialPicks?: VipEliteSpecialStatItem[];
  foulsSpecialPicks?: VipEliteSpecialStatItem[];
  cornersSpecialPicks?: VipEliteSpecialStatItem[];
  basketballPicks?: VipEliteMultiSportPickItem[];
  tennisPicks?: VipEliteMultiSportPickItem[];
  hockeyPicks?: VipEliteMultiSportPickItem[];
  safePick?: VipEliteSafePickItem | null;
}

export interface FavoriteSummaryMatchInput {
  matchId: number;
  status: 'live' | 'upcoming' | 'finished';
  sport: string;
  league: string;
  homeTeam: string;
  awayTeam: string;
  scoreText: string;
  clockOrTime: string;
  odds?: {
    o1?: number | null;
    ox?: number | null;
    o2?: number | null;
    o1x?: number | null;
    ox2?: number | null;
    o12?: number | null;
    overLine?: number | null;
    overOdd?: number | null;
    underOdd?: number | null;
    bttsYes?: number | null;
    bttsNo?: number | null;
  };
  winProb?: { p1: number; px: number; p2: number } | null;
  statsPreview?: Array<{ label: string; home: string; away: string }>;
}

export interface FavoriteMatchAiDigest {
  matchId: number;
  matchLabel: string;
  statusLabel: string;
  recommendedPick: string;
  exactScore: string;
  confidence: number;
  riskTier: 'faible' | 'modéré' | 'élevé';
  keyInsight: string;
}

export interface FavoritesConsolidatedSummary {
  headline: string;
  globalVerdict: string;
  dominantTrend: string;
  overallConfidence: number;
  bestOpportunity: {
    matchId: number;
    matchLabel: string;
    pick: string;
    oddsLabel: string;
    confidence: number;
    reason: string;
  };
  matchSummaries: FavoriteMatchAiDigest[];
  suggestedCombo: {
    title: string;
    combinedOddsEstimate: string;
    safetyNote: string;
    legs: Array<{
      matchId: number;
      matchLabel: string;
      pick: string;
    }>;
  };
  crossRisks: string[];
  disclaimer: string;
}

export interface FavoritesSummaryApiResponse {
  generatedAt: string;
  matchCount: number;
  isVip: boolean;
  summary: FavoritesConsolidatedSummary;
}
