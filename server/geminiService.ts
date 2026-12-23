import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  fetchLiveLeagueBundle,
  fetchWikipediaPhotosBatch,
  type LiveTeamRosterContext,
} from './liveStandingsService.ts';
import type { FlashscoreMatchData } from './flashscoreService.ts';
import {
  callChatGptForJson,
  callClaudeForJson,
  getChatGptApiKey,
  getClaudeApiKey,
  getGeminiApiKey,
  isValidChatGptKeyFormat,
  isValidClaudeKeyFormat,
  normalizeAiEngineId,
  type AiEngineId,
} from './aiProviders.ts';
import { analyzeMatchWithServerEngine } from './serverEngineService.ts';
import {
  detectMatchFormat,
  formatDisplayName,
  isFifaVirtualFormat,
  isHighScoringFifaFormat,
  isNoDisciplineFormat,
  isNoFirstHalfFormat,
} from '../shared/matchFormat.ts';
import {
  buildFallbackAvailableMarkets,
  calibrateEachTeamGoalsRecommendation,
  fetchOneXBetAvailableMarkets,
  type OneXBetAvailableMarkets,
} from './oneXBetMarketsService.ts';

function getAiClient(): GoogleGenAI {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error('Clé GEMINI_API_KEY non configurée sur le serveur.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 45000,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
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

export interface MatchAnalysisResult {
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
  halfTimeLeader: string;
  finalExactScore: string;
  possibleScores: PossibleScoreOption[];
  mtFinPossible?: MtFinPossible;
  cornersPick: string;
  yellowCardsPick: string;
  foulsPick: string;
  marketConfidences?: MarketPickConfidences;
  liveAnalysis?: LiveMatchAnalysis;
  confidence: number;
  riskLevel: string;
  riskAssessment: FactualRiskAssessment;
  summary: string;
  keyFactors: string[];
  scenarioTitle: string;
  homeWinProb: number;
  drawProb: number;
  awayWinProb: number;
  homeExpectedGoals: number;
  awayExpectedGoals: number;
  homeSeasonAvgXg: number;
  awaySeasonAvgXg: number;
  homeFirstHalfGoalProb: number;
  awayFirstHalfGoalProb: number;
  homeSecondHalfGoalProb: number;
  awaySecondHalfGoalProb: number;
  homeTerritoryControl: number;
  homeShotsEst: number;
  awayShotsEst: number;
  homeShotsOnTargetEst: number;
  awayShotsOnTargetEst: number;
  homeBigChancesEst: number;
  awayBigChancesEst: number;
  headerGoalProb: number;
  freeKickGoalProb: number;
  goalProjection: {
    over05: number;
    over15: number;
    over25: number;
    over35: number;
    bttsYes: number;
  };
  estimatedScorers: Array<{ player: string; team: 'home' | 'away'; probability: number; note: string }>;
  estimatedAssisters: Array<{ player: string; team: 'home' | 'away'; probability: number; note: string }>;
  sigmaRadar: Array<{ axis: string; home: number; away: number }>;
  homeAiRating: number;
  awayAiRating: number;
  momentumTurningPoint: string;
  actionZones: {
    home: { leftWing: number; center: number; rightWing: number };
    away: { leftWing: number; center: number; rightWing: number };
  };
  keyDuel: { title: string; summary: string; xFactors: string[] };
  absencesImpact: { homeSummary: string; awaySummary: string; impactLevel: string };
  styleAndTempo: {
    tempoLabel: string;
    homeStyle: string;
    awayStyle: string;
    pressingHome: number;
    pressingAway: number;
    directPlayHome: number;
    directPlayAway: number;
  };
  weatherAnalysis: {
    condition: string;
    temperatureC: number;
    windKmh: number;
    pitchImpact: string;
  };
  standingsFormAnalysis: {
    leagueName: string;
    home: {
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
    };
    away: {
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
    };
    verdict: string;
  };
  strengthComparison: Array<{ label: string; home: number; away: number }>;
  goalTiming: Array<{ interval: string; homeProb: number; awayProb: number }>;
  goalTypes: Array<{ label: string; pct: number }>;
  h2hSummary: string;
  headToHeadLast5: HeadToHeadGame[];
  aiValueAnalysis: AiValueDetails;
  flashscore?: FlashscoreMatchData;
  aiEngineUsed?: string;
  aiEngineLabel?: string;
  aiLatencyMs?: number;
}

interface CompactMarketEvent {
  G?: number;
  T?: number;
  C?: number;
  P?: number;
}

function buildCompactMatchTelemetry(match: Record<string, unknown>) {
  const sc = (match.SC as Record<string, unknown> | undefined) ?? {};
  const fs = (sc.FS as Record<string, unknown> | undefined) ?? {};
  const ps = Array.isArray(sc.PS) ? sc.PS.slice(0, 6) : [];
  const st = Array.isArray(match.ST) ? match.ST : [];
  const rawEvents = Array.isArray(match.E) ? (match.E as CompactMarketEvent[]) : [];

  const relevantStats = st.flatMap((group) => {
    const grp = group as { Value?: Array<{ N?: string; S1?: string; S2?: string }> };
    if (!Array.isArray(grp.Value)) return [];
    return grp.Value.slice(0, 14).map((item) => ({
      name: item.N ?? '',
      home: item.S1 ?? '',
      away: item.S2 ?? '',
    }));
  });

  // Prioritize core betting markets (1X2, Handicap, Double Chance, Total, BTTS, 1st Half)
  const priorityGroups = new Set([1, 2, 8, 17, 19, 15, 62]);
  const keyOdds = [
    ...rawEvents.filter((e) => e.G !== undefined && priorityGroups.has(e.G)).slice(0, 24),
    ...rawEvents.filter((e) => e.G !== undefined && !priorityGroups.has(e.G)).slice(0, 6),
  ].map((e) => ({
    G: e.G,
    T: e.T,
    C: e.C,
    ...(e.P !== undefined ? { P: e.P } : {}),
  }));

  return {
    id: match.I,
    sport: match.SN,
    sportId: match.SI,
    league: match.L,
    homeTeam: match.O1,
    awayTeam: match.O2,
    kickoffUnix: match.S,
    score: {
      home: fs.S1 ?? 0,
      away: fs.S2 ?? 0,
    },
    clock: {
      seconds: sc.TS,
      period: sc.CPS,
      status: sc.SLS,
    },
    periods: ps,
    stats: relevantStats.slice(0, 14),
    // Keep only raw count internally for live cache bucketing; never expose 1xBet team odds to Gemini analysis
    oddsEvents: keyOdds,
  };
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
  }
  return trimmed;
}

function parseGeminiJsonSafe<T>(raw: string): T {
  let text = stripJsonFences(raw);
  const firstBrace = text.indexOf('{');
  const lastBrace = text.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    text = text.slice(firstBrace, lastBrace + 1);
  }
  text = text.replace(/,\s*([}\]])/g, '$1');
  return JSON.parse(text) as T;
}

function isRetryableGeminiError(err: unknown): boolean {
  if (err instanceof SyntaxError) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|timeout|aborted|abort|DEADLINE_EXCEEDED|ECONNRESET|fetch failed|SyntaxError|JSON|Unexpected token|Unexpected end|Expected/i.test(
    msg
  );
}

function formatGeminiErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.startsWith('CLAUDE_NOT_CONFIGURED:')) {
    return raw.replace(/^CLAUDE_NOT_CONFIGURED:\s*/, '');
  }
  if (raw.startsWith('CHATGPT_NOT_CONFIGURED:')) {
    return raw.replace(/^CHATGPT_NOT_CONFIGURED:\s*/, '');
  }
  if (raw.startsWith('CLAUDE_API_ERROR:')) {
    return raw.replace(/^CLAUDE_API_ERROR:\s*/, '');
  }
  if (raw.startsWith('CHATGPT_API_ERROR:')) {
    return raw.replace(/^CHATGPT_API_ERROR:\s*/, '');
  }
  if (/API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(raw)) {
    return 'Clé API Gemini invalide ou autorisation manquante dans les secrets du serveur.';
  }
  if (/429|RESOURCE_EXHAUSTED/i.test(raw)) {
    return 'Quota gratuit quotidien de l’API Gemini atteint. Activez une clé API facturable dans Paramètres > Secrets ou choisissez un autre moteur.';
  }
  if (/503|UNAVAILABLE|high demand/i.test(raw)) {
    return 'Les serveurs IA connaissent actuellement un pic de charge temporaire (503). Veuillez réessayer dans quelques secondes.';
  }
  if (/timeout|aborted|DEADLINE_EXCEEDED/i.test(raw)) {
    return 'Délai dépassé auprès des services IA. Veuillez relancer l’analyse.';
  }
  return raw;
}

const analysisCache = new Map<string, { expiresAt: number; result: MatchAnalysisResult }>();
const inFlightAnalysis = new Map<string, Promise<MatchAnalysisResult>>();
const ANALYSIS_CACHE_TTL_MS = 2 * 60 * 1000;
let hydrogenQuotaCooldownUntilMs = 0;
let heliumQuotaCooldownUntilMs = 0;
let geminiAuthCooldownUntilMs = 0;
let geminiQuotaCooldownUntilMs = 0;

async function generateWithFallback<T>(
  runner: (model: string, thinkingLevel: ThinkingLevel, attemptTimeoutMs: number) => Promise<T>,
  totalBudgetMs = 24000
): Promise<T> {
  const now = Date.now();
  const deadlineMs = now + totalBudgetMs;
  const attempts: Array<{ model: string; thinkingLevel: ThinkingLevel; delayMs: number }> =
    now < hydrogenQuotaCooldownUntilMs
      ? [
          { model: 'gemini-helium', thinkingLevel: ThinkingLevel.LOW, delayMs: 0 },
          { model: 'gemini-helium', thinkingLevel: ThinkingLevel.MINIMAL, delayMs: 120 },
          { model: 'gemini-3.5-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL, delayMs: 120 },
        ]
      : [
          { model: 'gemini-helium', thinkingLevel: ThinkingLevel.LOW, delayMs: 0 },
          { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, delayMs: 120 },
          { model: 'gemini-3.5-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL, delayMs: 120 },
        ];

  let lastErr: unknown = null;
  let sawQuota429 = false;
  for (const attempt of attempts) {
    const remainingBeforeDelay = deadlineMs - Date.now();
    if (remainingBeforeDelay < 2500) {
      break;
    }
    if (attempt.delayMs > 0) {
      await new Promise((r) => setTimeout(r, Math.min(attempt.delayMs, Math.max(0, remainingBeforeDelay - 2500))));
    }
    const remainingMs = deadlineMs - Date.now();
    if (remainingMs < 2500) {
      break;
    }
    const attemptTimeoutMs = Math.max(2500, Math.min(13000, remainingMs - 250));
    try {
      return await runner(attempt.model, attempt.thinkingLevel, attemptTimeoutMs);
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (
        attempt.model === 'gemini-4-hydrogen' &&
        /429|503|504|RESOURCE_EXHAUSTED|UNAVAILABLE|high demand|timeout|aborted|abort|DEADLINE_EXCEEDED/i.test(msg)
      ) {
        if (/429|RESOURCE_EXHAUSTED/i.test(msg)) {
          sawQuota429 = true;
        }
        hydrogenQuotaCooldownUntilMs = Date.now() + 10 * 60 * 1000;
      }
      if (!isRetryableGeminiError(err)) {
        throw err;
      }
    }
  }

  if (
    sawQuota429 &&
    lastErr instanceof Error &&
    /503|504|UNAVAILABLE|DEADLINE_EXCEEDED/i.test(lastErr.message)
  ) {
    throw new Error(
      '429 RESOURCE_EXHAUSTED: Quota gratuit quotidien atteint sur gemini-4-hydrogen et les modèles rapides sont temporairement surchargés.'
    );
  }
  throw lastErr;
}

interface HedgedBranch {
  id: string;
  engineUsed: string;
  engineLabel: string;
  startDelayMs: number;
  isHydrogen?: boolean;
  run: (signal: AbortSignal) => Promise<MatchAnalysisResult>;
}

function isValidMatchAnalysisPayload(data: unknown): data is MatchAnalysisResult {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  return Boolean(
    typeof obj.oneXTwoPick === 'string' ||
      typeof obj.finalExactScore === 'string' ||
      typeof obj.summary === 'string'
  );
}

function toJsonSchema(node: unknown): Record<string, unknown> | undefined {
  if (!node || typeof node !== 'object') return undefined;
  const convert = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(convert);
    if (!value || typeof value !== 'object') return value;
    const obj = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (k === 'type' && typeof v === 'string') {
        out[k] = v.toLowerCase();
      } else {
        out[k] = convert(v);
      }
    }
    return out;
  };
  return convert(node) as Record<string, unknown>;
}

async function runHedgedMatchAnalysis(params: {
  engine: AiEngineId;
  systemInstruction: string;
  prompt: string;
  responseSchema: Record<string, unknown>;
  totalBudgetMs?: number;
}): Promise<{ result: MatchAnalysisResult; engineUsed: string; engineLabel: string }> {
  const budgetMs = params.totalBudgetMs ?? 38000;
  const nowMs = Date.now();
  const hasGeminiKey = getGeminiApiKey().length > 0;
  const hasGemini =
    params.engine === 'gemini'
      ? hasGeminiKey
      : hasGeminiKey &&
        nowMs >= geminiAuthCooldownUntilMs &&
        nowMs >= geminiQuotaCooldownUntilMs;
  const hasClaude = isValidClaudeKeyFormat(getClaudeApiKey());
  const hasChatGpt = isValidChatGptKeyFormat(getChatGptApiKey());

  if (params.engine === 'claude') {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('timeout')), budgetMs);
    try {
      const out = await callClaudeForJson({
        systemInstruction: params.systemInstruction,
        prompt: params.prompt,
        signal: controller.signal,
        responseSchema: params.responseSchema,
      });
      const parsed = parseGeminiJsonSafe<MatchAnalysisResult>(out.text);
      if (!isValidMatchAnalysisPayload(parsed)) {
        throw new Error('Réponse JSON incomplète reçue depuis Claude.');
      }
      return { result: parsed, engineUsed: 'claude', engineLabel: out.engineLabel };
    } finally {
      clearTimeout(timer);
    }
  }

  if (params.engine === 'chatgpt') {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('timeout')), budgetMs);
    try {
      const out = await callChatGptForJson({
        systemInstruction: params.systemInstruction,
        prompt: params.prompt,
        signal: controller.signal,
        responseSchema: params.responseSchema,
      });
      const parsed = parseGeminiJsonSafe<MatchAnalysisResult>(out.text);
      if (!isValidMatchAnalysisPayload(parsed)) {
        throw new Error('Réponse JSON incomplète reçue depuis ChatGPT.');
      }
      return { result: parsed, engineUsed: 'chatgpt', engineLabel: out.engineLabel };
    } finally {
      clearTimeout(timer);
    }
  }

  const branches: HedgedBranch[] = [];
  const ai = hasGemini ? getAiClient() : null;

  const jsonSchema = toJsonSchema(params.responseSchema);

  const makeGeminiBranch = (
    id: string,
    model: string,
    thinkingLevel: 'minimal' | 'low' | 'medium' | 'high',
    engineLabel: string,
    startDelayMs: number,
    isHydrogen = false
  ): HedgedBranch => ({
    id,
    engineUsed: 'gemini',
    engineLabel,
    startDelayMs,
    isHydrogen,
    run: async (signal: AbortSignal) => {
      if (!ai) {
        throw new Error('Clé GEMINI_API_KEY non configurée sur le serveur.');
      }
      if (signal.aborted) {
        throw new Error('aborted');
      }
      const interactionPromise = ai.interactions.create({
        model,
        input: params.prompt,
        system_instruction: params.systemInstruction,
        generation_config: { thinking_level: thinkingLevel },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          ...(jsonSchema ? { schema: jsonSchema } : {}),
        },
        store: false,
      });
      // Prevent unhandled rejection if abortPromise wins the race or SDK rejects after cancel
      interactionPromise.catch(() => undefined);

      let onAbort: (() => void) | null = null;
      const abortPromise = new Promise<never>((_, reject) => {
        onAbort = () => reject(new Error('aborted'));
        signal.addEventListener('abort', onAbort, { once: true });
      });

      let interaction: Awaited<typeof interactionPromise>;
      try {
        interaction = await Promise.race([interactionPromise, abortPromise]);
      } finally {
        if (onAbort) {
          signal.removeEventListener('abort', onAbort);
        }
      }
      const text = stripJsonFences(interaction.output_text ?? '');
      if (!text) {
        throw new Error(`Réponse vide du modèle ${model}.`);
      }
      const parsed = parseGeminiJsonSafe<MatchAnalysisResult>(text);
      if (!isValidMatchAnalysisPayload(parsed)) {
        throw new Error(`Réponse JSON incomplète du modèle ${model}.`);
      }
      return parsed;
    },
  });

  if (hasGemini) {
    // Primary fast model (gemini-helium) runs first unless recently rate-limited;
    // gemini-3.5-flash-lite serves as backup immediately on error or 12s stall.
    if (Date.now() >= heliumQuotaCooldownUntilMs) {
      branches.push(
        makeGeminiBranch(
          'gemini-helium-low',
          'gemini-helium',
          'low',
          'Intelligence Artificielle Gemini',
          0
        )
      );
      branches.push(
        makeGeminiBranch(
          'gemini-flash-lite',
          'gemini-3.5-flash-lite',
          'minimal',
          'Intelligence Artificielle Gemini (Flash Lite)',
          12000
        )
      );
    } else {
      branches.push(
        makeGeminiBranch(
          'gemini-flash-lite',
          'gemini-3.5-flash-lite',
          'minimal',
          'Intelligence Artificielle Gemini (Flash Lite)',
          0
        )
      );
      branches.push(
        makeGeminiBranch(
          'gemini-helium-low',
          'gemini-helium',
          'low',
          'Intelligence Artificielle Gemini',
          15000
        )
      );
    }
  }

  if (params.engine === 'auto' && hasClaude) {
    branches.push({
      id: 'claude-auto',
      engineUsed: 'claude',
      engineLabel: 'Claude',
      startDelayMs: 0,
      run: async (signal: AbortSignal) => {
        const out = await callClaudeForJson({
          systemInstruction: params.systemInstruction,
          prompt: params.prompt,
          signal,
          responseSchema: params.responseSchema,
        });
        const parsed = parseGeminiJsonSafe<MatchAnalysisResult>(out.text);
        if (!isValidMatchAnalysisPayload(parsed)) {
          throw new Error('Réponse JSON incomplète reçue depuis Claude.');
        }
        return parsed;
      },
    });
  }

  if (params.engine === 'auto' && hasChatGpt) {
    branches.push({
      id: 'chatgpt-auto',
      engineUsed: 'chatgpt',
      engineLabel: 'ChatGPT',
      startDelayMs: 0,
      run: async (signal: AbortSignal) => {
        const out = await callChatGptForJson({
          systemInstruction: params.systemInstruction,
          prompt: params.prompt,
          signal,
          responseSchema: params.responseSchema,
        });
        const parsed = parseGeminiJsonSafe<MatchAnalysisResult>(out.text);
        if (!isValidMatchAnalysisPayload(parsed)) {
          throw new Error('Réponse JSON incomplète reçue depuis ChatGPT.');
        }
        return parsed;
      },
    });
  }

  if (branches.length === 0) {
    throw new Error('Aucun moteur IA n’est configuré sur le serveur.');
  }

  return await new Promise<{ result: MatchAnalysisResult; engineUsed: string; engineLabel: string }>(
    (resolve, reject) => {
      let settled = false;
      let nextPendingIndex = 0;
      let startedCount = 0;
      let failedCount = 0;
      let lastErr: unknown = null;
      let sawQuota429 = false;
      let sawDailyQuota = false;
      const controllers: AbortController[] = [];
      const timers: Array<ReturnType<typeof setTimeout>> = [];
      const started = new Set<number>();

      const cleanup = () => {
        for (const t of timers) clearTimeout(t);
        timers.length = 0;
        for (const c of controllers) {
          try {
            c.abort();
          } catch {
            // ignore abort error
          }
        }
      };

      const finishReject = () => {
        if (settled) return;
        settled = true;
        cleanup();
        if (sawQuota429) {
          geminiQuotaCooldownUntilMs =
            Date.now() + (sawDailyQuota ? 30 * 60 * 1000 : 5 * 60 * 1000);
        }
        if (sawQuota429 && !(lastErr instanceof Error && /429|RESOURCE_EXHAUSTED/i.test(lastErr.message))) {
          reject(
            new Error(
              '429 RESOURCE_EXHAUSTED: Quota gratuit quotidien atteint et les moteurs rapides sont surchargés.'
            )
          );
          return;
        }
        reject(lastErr ?? new Error('Délai dépassé auprès des services IA.'));
      };

      const deadlineTimer = setTimeout(() => {
        if (!lastErr) {
          lastErr = new Error('DEADLINE_EXCEEDED: Délai dépassé.');
        }
        finishReject();
      }, budgetMs);
      timers.push(deadlineTimer);

      const startBranch = (idx: number) => {
        if (settled || started.has(idx) || idx >= branches.length) return;
        started.add(idx);
        startedCount += 1;
        const branch = branches[idx];
        const controller = new AbortController();
        controllers.push(controller);

        branch
          .run(controller.signal)
          .then((result) => {
            if (settled) return;
            settled = true;
            cleanup();
            resolve({
              result,
              engineUsed: branch.engineUsed,
              engineLabel: branch.engineLabel,
            });
          })
          .catch((err) => {
            if (settled) return;
            failedCount += 1;
            lastErr = err;
            const msg = err instanceof Error ? err.message : String(err);
            if (/429|RESOURCE_EXHAUSTED|rate\s*limit/i.test(msg)) {
              sawQuota429 = true;
              const isDaily = /per\s*day|daily|quotas?\s+gratuit|GenerateRequestsPerDay/i.test(msg);
              if (isDaily) {
                sawDailyQuota = true;
              }
              if (branch.id.startsWith('gemini-helium')) {
                heliumQuotaCooldownUntilMs = Date.now() + (isDaily ? 30 * 60 * 1000 : 2 * 60 * 1000);
              }
            }
            if (
              branch.isHydrogen &&
              /429|500|503|504|RESOURCE_EXHAUSTED|UNAVAILABLE|high demand|timeout|aborted|abort|DEADLINE_EXCEEDED/i.test(msg)
            ) {
              hydrogenQuotaCooldownUntilMs = Date.now() + 10 * 60 * 1000;
            }
            // Launch the next queued hedge immediately when any branch fails fast
            while (nextPendingIndex < branches.length && started.has(nextPendingIndex)) {
              nextPendingIndex += 1;
            }
            if (nextPendingIndex < branches.length) {
              startBranch(nextPendingIndex);
              nextPendingIndex += 1;
            } else if (failedCount >= branches.length || (startedCount === branches.length && failedCount >= startedCount)) {
              finishReject();
            }
          });
      };

      branches.forEach((branch, idx) => {
        if (branch.startDelayMs <= 0) {
          startBranch(idx);
        } else {
          const t = setTimeout(() => startBranch(idx), branch.startDelayMs);
          timers.push(t);
        }
      });
    }
  );
}

export async function analyzeMatchWithGemini(params: {
  match: Record<string, unknown>;
  mode: 'live' | 'upcoming';
  lang: string;
  isVip: boolean;
  fresh?: boolean;
  engine?: AiEngineId;
}): Promise<MatchAnalysisResult> {
  const engine = normalizeAiEngineId(params.engine);
  const startedAt = Date.now();
  const compact = buildCompactMatchTelemetry(params.match);
  const liveClockBucket =
    params.mode === 'live'
      ? Math.floor((typeof compact.clock.seconds === 'number' ? compact.clock.seconds : 0) / 180)
      : 0;
  const cacheKey = `v16:${engine}:${String(compact.id ?? '')}:${params.mode}:${params.lang}:${params.isVip ? 'vip' : 'free'}:${compact.score.home}-${compact.score.away}:${liveClockBucket}:${compact.stats.length}`;
  if (!params.fresh) {
    const cached = analysisCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.result;
    }
  }

  const existingInflight = inFlightAnalysis.get(cacheKey);
  if (existingInflight) {
    return existingInflight;
  }

  const matchFormat = detectMatchFormat(
    typeof compact.sportId === 'number' ? compact.sportId : undefined,
    typeof compact.sport === 'string' ? compact.sport : undefined,
    typeof compact.league === 'string' ? compact.league : undefined
  );

  const runAnalysisTask = async (): Promise<MatchAnalysisResult> => {
    const liveBundlePromise = fetchLiveLeagueBundle({
      league: String(compact.league || ''),
      leagueId: typeof params.match.LI === 'number' ? params.match.LI : undefined,
      country: typeof params.match.CN === 'string' ? params.match.CN : undefined,
      sport: String(compact.sport || 'Football'),
      sportId: typeof compact.sportId === 'number' ? compact.sportId : undefined,
      homeTeam: String(compact.homeTeam || ''),
      awayTeam: String(compact.awayTeam || ''),
      homeTeamEn: typeof params.match.O1E === 'string' ? params.match.O1E : undefined,
      awayTeamEn: typeof params.match.O2E === 'string' ? params.match.O2E : undefined,
      kickoffUnix: typeof compact.kickoffUnix === 'number' ? compact.kickoffUnix : undefined,
      standingsOnly: true,
    }).catch(() => null);

    const oneXBetMarketsPromise = fetchOneXBetAvailableMarkets(
      params.match,
      params.mode
    ).catch(() => buildFallbackAvailableMarkets(params.match, matchFormat));

    const geminiUsable =
      getGeminiApiKey().length > 0 &&
      Date.now() >= geminiAuthCooldownUntilMs &&
      Date.now() >= geminiQuotaCooldownUntilMs;
    const hasAnyExternalLlmKey =
      geminiUsable ||
      isValidClaudeKeyFormat(getClaudeApiKey()) ||
      isValidChatGptKeyFormat(getChatGptApiKey());

    const waitBundleMs = engine === 'server' || (engine === 'auto' && !hasAnyExternalLlmKey) ? 3800 : 2800;

    let [liveBundle, oneXBetMarkets] = await Promise.all([
      Promise.race([
        liveBundlePromise,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), waitBundleMs)),
      ]),
      Promise.race([
        oneXBetMarketsPromise,
        new Promise<OneXBetAvailableMarkets>((resolve) =>
          setTimeout(
            () => resolve(buildFallbackAvailableMarkets(params.match, matchFormat)),
            2600
          )
        ),
      ]),
    ]);

    if (engine === 'server' || (engine === 'auto' && !hasAnyExternalLlmKey)) {
      const serverResult = await analyzeMatchWithServerEngine({
        match: params.match,
        mode: params.mode,
        lang: params.lang,
        isVip: params.isVip,
        liveBundle,
        oneXBetMarkets,
        startedAt,
      });
      const ttl = params.mode === 'live' ? 25 * 1000 : ANALYSIS_CACHE_TTL_MS;
      analysisCache.set(cacheKey, { expiresAt: Date.now() + ttl, result: serverResult });
      return serverResult;
    }

  const fsData = liveBundle?.flashscore;
  const liveHome = liveBundle?.homeSnapshot ?? fsData?.homeSnapshot;
  const liveAway = liveBundle?.awaySnapshot ?? fsData?.awaySnapshot;
  const liveHomeF10 = liveBundle?.standings.form10.find((r) => r.isHomeTeam);
  const liveAwayF10 = liveBundle?.standings.form10.find((r) => r.isAwayTeam);
  const liveHomeF15 = liveBundle?.standings.form15.find((r) => r.isHomeTeam);
  const liveAwayF15 = liveBundle?.standings.form15.find((r) => r.isAwayTeam);

  const liveStandingsHint =
    liveBundle && (liveHome || liveAway)
      ? `\nREAL-TIME OFFICIAL STANDINGS CONTEXT (${liveBundle.leagueName}${fsData?.isFifaVirtual ? ' · FIFA Virtuel 1xBet/MelBet' : ''}):
${liveHome ? `- Home (${liveHome.team}): Rank #${liveHome.rank}, MJ=${liveHome.mj}${liveHome.wins !== undefined ? `, W/D/L=${liveHome.wins}/${liveHome.draws ?? 0}/${liveHome.losses ?? 0}` : ''}, Goals=${liveHome.goalsFor}:${liveHome.goalsAgainst}, PTS=${liveHome.pts}, Form5=${fsData?.homeForm5 || liveHome.form || 'N/A'}, Form10=${fsData?.homeForm10 || fsData?.homeForm5 || 'N/A'}, Form10Pts=${fsData?.homeForm10Pts ?? liveHomeF10?.pts ?? liveHome.pts}, Form15Pts=${fsData?.homeForm15Pts ?? liveHomeF15?.pts ?? liveHome.pts}` : ''}
${liveAway ? `- Away (${liveAway.team}): Rank #${liveAway.rank}, MJ=${liveAway.mj}${liveAway.wins !== undefined ? `, W/D/L=${liveAway.wins}/${liveAway.draws ?? 0}/${liveAway.losses ?? 0}` : ''}, Goals=${liveAway.goalsFor}:${liveAway.goalsAgainst}, PTS=${liveAway.pts}, Form5=${fsData?.awayForm5 || liveAway.form || 'N/A'}, Form10=${fsData?.awayForm10 || fsData?.awayForm5 || 'N/A'}, Form10Pts=${fsData?.awayForm10Pts ?? liveAwayF10?.pts ?? liveAway.pts}, Form15Pts=${fsData?.awayForm15Pts ?? liveAwayF15?.pts ?? liveAway.pts}` : ''}
Use these EXACT live rank, MJ, goals, PTS, and form values in standingsFormAnalysis and your tactical reasoning.\n`
      : '';

  const flashscoreHint = fsData
    ? `\nREAL-TIME ${fsData.isFifaVirtual ? '1xBet & MelBet FIFA VIRTUAL' : 'FLASHSCORE'} FORM (10 MATCHES), STREAKS & 5 H2H DATA (${fsData.fetchedAtIso.slice(0, 10)}):
- Home last ${Math.min(10, fsData.homeRecentMatches.length)} (${fsData.homeTeam}, Form5=${fsData.homeForm5 || 'N/A'}, Form10=${fsData.homeForm10 || fsData.homeForm5 || 'N/A'}): ${
        fsData.homeRecentMatches
          .slice(0, 10)
          .map((m) => `${m.date} ${m.homeTeam} ${m.score} ${m.awayTeam} [${m.outcome}]`)
          .join(' | ') || 'N/A'
      }
- Away last ${Math.min(10, fsData.awayRecentMatches.length)} (${fsData.awayTeam}, Form5=${fsData.awayForm5 || 'N/A'}, Form10=${fsData.awayForm10 || fsData.awayForm5 || 'N/A'}): ${
        fsData.awayRecentMatches
          .slice(0, 10)
          .map((m) => `${m.date} ${m.homeTeam} ${m.score} ${m.awayTeam} [${m.outcome}]`)
          .join(' | ') || 'N/A'
      }
- Active Streaks: ${fsData.activeStreaks.map((s) => s.title).join(' ; ') || 'None'}
- Real H2H Totals (last ${fsData.h2hTotals.total}): ${fsData.homeTeam} wins=${fsData.h2hTotals.homeWins}, Draws=${fsData.h2hTotals.draws}, ${fsData.awayTeam} wins=${fsData.h2hTotals.awayWins}, BTTS=${fsData.h2hTotals.bttsCount}/${fsData.h2hTotals.total}
- Real H2H Last 5 Matches: ${
        fsData.headToHead
          .slice(0, 5)
          .map((h) => `${h.date} ${h.homeTeam} ${h.score} ${h.awayTeam} (${h.competition})`)
          .join(' | ') || 'None'
      }
${fsData.isFifaVirtual ? `FIFA VIRTUAL MODE: This is a live/upcoming 1xBet & MelBet FIFA Virtual match (${fsData.leagueName}). Base every metric on the real FIFA Virtual stats, 10-match FIFA form, tournament table, and 5 H2H matches above. For weatherAnalysis, set condition="Arène FIFA Virtuelle", temperatureC=20, windKmh=0, pitchImpact="Simulation FIFA temps réel sans impact météo".` : ''}
CRITICAL: NEVER invent old 2023/2024 H2H dates when real-time H2H data is provided above; ground h2hSummary and headToHeadLast5 strictly in these real results.\n`
    : '';

  const ccData = fsData?.cornersCardsAnalysis;
  const cornersCardsHint = ccData
    ? `\nREAL-TIME CORNERS, YELLOW CARDS & FOULS STREAKS (${ccData.source} — match-by-match official stats):
- ${ccData.homeTeam} (last ${ccData.homeSample} matches): Total Corners avg=${ccData.homeAvg.avgTotalCorners} (team=${ccData.homeAvg.avgTeamCorners}), Total Yellow Cards avg=${ccData.homeAvg.avgTotalYellowCards} (team=${ccData.homeAvg.avgTeamYellowCards}), Total Fouls avg=${ccData.homeAvg.avgTotalFouls}
- ${ccData.awayTeam} (last ${ccData.awaySample} matches): Total Corners avg=${ccData.awayAvg.avgTotalCorners} (team=${ccData.awayAvg.avgTeamCorners}), Total Yellow Cards avg=${ccData.awayAvg.avgTotalYellowCards} (team=${ccData.awayAvg.avgTeamYellowCards}), Total Fouls avg=${ccData.awayAvg.avgTotalFouls}
${ccData.h2hSample > 0 ? `- Head-to-Head (last ${ccData.h2hSample} matches): Total Corners avg=${ccData.h2hAvg.avgTotalCorners}, Total Yellow Cards avg=${ccData.h2hAvg.avgTotalYellowCards}, Total Fouls avg=${ccData.h2hAvg.avgTotalFouls}` : ''}
- Team Streaks: ${[...ccData.homeStreaks, ...ccData.awayStreaks].map((s) => `${s.teamLabel}: ${s.label} (${s.hits}/${s.total})`).join(' | ') || 'None'}
- H2H Streaks: ${ccData.h2hStreaks.map((s) => `${s.label} (${s.hits}/${s.total})`).join(' | ') || 'None'}
- Data-backed reference picks: Corners="${ccData.recommendedCornersLine}", YellowCards="${ccData.recommendedYellowCardsLine}", Fouls="${ccData.recommendedFoulsLine}"
CRITICAL: Ground cornersPick, yellowCardsPick, foulsPick, and their marketConfidences strictly in these real averages and X/Y streaks above. Mention the exact hit-rate (e.g. "${ccData.recommendedCornersLine} (X/Y)") when relevant. Never claim the provider is Sofascore — cite Flashscore.\n`
    : '';

  const langLabel =
    params.lang === 'en'
      ? 'English'
      : params.lang === 'es'
        ? 'Spanish'
        : params.lang === 'ar'
          ? 'Arabic'
          : 'French';

  const realSources: string[] = [
    params.mode === 'live'
      ? 'Score & horloge temps réel du match'
      : 'Calendrier officiel du match',
  ];
  const providedFactsList: string[] = [];
  if (params.mode === 'live') {
    const mins = typeof compact.clock.seconds === 'number' && compact.clock.seconds > 0
      ? `${Math.floor(compact.clock.seconds / 60)}e min`
      : 'en cours';
    providedFactsList.push(`Score en direct (${compact.score.home}-${compact.score.away}, ${mins})`);
  } else {
    providedFactsList.push('Calendrier / horaire du match à venir');
  }
  if (compact.stats.length > 0) {
    realSources.push(`Statistiques du match en direct ST (${compact.stats.length} indicateurs)`);
    providedFactsList.push(`Statistiques de jeu en direct (${compact.stats.length} indicateurs)`);
  }
  if (liveBundle && (liveHome || liveAway)) {
    realSources.push(`Classement officiel (${liveBundle.leagueName})`);
    providedFactsList.push(`Classement officiel (${liveHome ? `${liveHome.team} #${liveHome.rank}` : ''}${liveHome && liveAway ? ' vs ' : ''}${liveAway ? `${liveAway.team} #${liveAway.rank}` : ''})`);
  }
  if (fsData) {
    realSources.push(
      fsData.isFifaVirtual
        ? '1xBet & MelBet FIFA Virtuel (forme 10M & H2H 5M)'
        : 'Flashscore Temps Réel (forme récente & H2H)'
    );
    if (fsData.homeRecentMatches.length > 0 || fsData.awayRecentMatches.length > 0) {
      providedFactsList.push(
        `Forme récente (${fsData.homeRecentMatches.length} matchs dom. / ${fsData.awayRecentMatches.length} matchs ext.)`
      );
    }
    if (fsData.headToHead.length > 0) {
      providedFactsList.push(`Confrontations directes H2H (${fsData.headToHead.length} matchs)`);
    }
    if (ccData) {
      realSources.push(
        `Flashscore Temps Réel (séries Corners, Cartons jaunes & Fautes sur ${ccData.homeSample}/${ccData.awaySample} matchs + ${ccData.h2hSample} H2H)`
      );
      providedFactsList.push(
        `Statistiques réelles Corners & Cartons jaunes (${ccData.homeSample}M dom. / ${ccData.awaySample}M ext. / ${ccData.h2hSample} H2H)`
      );
    }
  }

  const missingLimitsList: string[] = [];
  if (compact.stats.length === 0) {
    missingLimitsList.push(
      params.mode === 'live'
        ? 'Statistiques de jeu en direct (tirs, attaques, corners) absentes du flux.'
        : 'Statistiques de jeu en direct non encore disponibles (match à venir).'
    );
  }
  if (!fsData || (fsData.homeRecentMatches.length === 0 && fsData.awayRecentMatches.length === 0)) {
    missingLimitsList.push('Historique récent complet des derniers matchs non disponible.');
  }
  if (!fsData || fsData.headToHead.length === 0) {
    missingLimitsList.push('Historique détaillé des confrontations directes (H2H) non remonté.');
  }
  if (!liveHome && !liveAway) {
    missingLimitsList.push('Classement officiel actualisé non disponible pour cette compétition.');
  }
  if (!fsData?.isFifaVirtual) {
    missingLimitsList.push(
      'Compositions officielles confirmées, liste des blessés/absents et conditions météo réelles du stade non fournies dans cette télémétrie.'
    );
  }

  const noFirstHalf = isNoFirstHalfFormat(matchFormat) || !oneXBetMarkets.hasFirstHalf;
  const isFifaVirtual = isFifaVirtualFormat(matchFormat);
  const isHighScoringFifa = isHighScoringFifaFormat(matchFormat);
  const isNoDiscipline = isNoDisciplineFormat(matchFormat);
  const isSmallSided = matchFormat === 'fifa4x4' || matchFormat === 'fifa3x3';
  const oneXBetOptionsHint = `\nREAL-TIME 1xBET AVAILABLE OPTIONS (${formatDisplayName(matchFormat)}):
- Available markets on 1xBet: ${oneXBetMarkets.availableOptions.join(', ') || '1X2, Total Buts, Handicap'}
- UNAVAILABLE on 1xBet (DO NOT recommend these): ${oneXBetMarkets.unavailableOptions.join(', ') || 'None'}
${
  isFifaVirtual && oneXBetMarkets.eachTeamGoalsOptions.length > 0
    ? `- REAL 1xBet Temps réglementaire "Deux équipes vont marquer (X) Ou Plus" lines (G=19, T=11273 Oui / T=11274 Non): ${oneXBetMarkets.eachTeamGoalsOptions
        .map((o) => `${o.line}+ goals [Oui @ ${o.yesOdd ?? 'N/A'} | Non @ ${o.noOdd ?? 'N/A'}]`)
        .join(' ; ')}
  CRITICAL: For bttsPick, DO NOT write simple "Les deux équipes marquent Oui/Non". You MUST choose one of the real 1xBet threshold lines above (${
    isSmallSided ? 'focus on 5+, 6+, 7+ or 8+ Oui/Non!' : 'focus on 2+, 3+, 4+ or 5+ Oui/Non!'
  }).`
    : !isFifaVirtual && matchFormat !== 'basketball'
      ? `CRITICAL FOOTBALL RULE: For bttsPick, use ONLY simple "Les deux marquent : Oui @ odds" or "Les deux marquent : Non @ odds". NEVER use "Chaque équipe marque 2+/3+/4+/5+" on real Football — those thresholds are strictly for FIFA Virtuels.`
      : ''
}
${
  isFifaVirtual && !noFirstHalf && oneXBetMarkets.firstHalfEachTeamGoalsOptions.length > 0
    ? `- REAL 1xBet 1ère mi-temps "Deux équipes vont marquer (X) Ou Plus" lines: ${oneXBetMarkets.firstHalfEachTeamGoalsOptions
        .map((o) => `${o.line}+ goals [Oui @ ${o.yesOdd ?? 'N/A'} | Non @ ${o.noOdd ?? 'N/A'}]`)
        .join(' ; ')}
  CRITICAL: Mention this real 1ère mi-temps threshold market in summary/firstHalf analysis (focus on 2+, 3+, 4+ or 5+ Oui/Non!).`
    : ''
}
${
  isNoDiscipline
    ? `CRITICAL DISCIPLINE RULE (${formatDisplayName(matchFormat)}): Corners, Cartons jaunes, and Fautes are NOT offered on 1xBet for ${formatDisplayName(matchFormat)}. Set cornersPick="", yellowCardsPick="", foulsPick="" and DO NOT mention corners, cards, or fouls.`
    : ''
}
${
  noFirstHalf
    ? `CRITICAL FORMAT RULE (${formatDisplayName(matchFormat)}): 1xBet does NOT offer 1st half (1ère mi-temps) or MT-FIN markets for ${formatDisplayName(matchFormat)}. Set firstHalfExactScore="", firstHalfTotalGoals="", halfTimeLeader="", and focus strictly on FULL MATCH final score and real available 1xBet options.`
    : ''
}\n`;

  // Build odds-free telemetry JSON for Gemini so ALL sports (Football, FIFA Virtuals, Basketball, etc.) are analyzed strictly from sporting performance
  const sportingTelemetry = {
    id: compact.id,
    sport: compact.sport,
    sportId: compact.sportId,
    league: compact.league,
    homeTeam: compact.homeTeam,
    awayTeam: compact.awayTeam,
    kickoffUnix: compact.kickoffUnix,
    score: compact.score,
    clock: compact.clock,
    periods: compact.periods,
    stats: compact.stats,
  };

  const prompt = `Analyze this real sports match strictly using SPORTING PERFORMANCE DATA and produce the complete Prédiction Gold breakdown in ${langLabel}.
CRITICAL RULE (ALL SPORTS — Football, FIFA Virtuels, Basketball, Tennis, Hockey, etc.):
DO NOT analyze, rely on, or infer winners, probabilities, scores, totals, or BTTS from 1xBet team odds or bookmaker favorites.
Base EVERY prediction, probability, score, and confidence STRICTLY on:
- Head-to-Head (H2H) history and score patterns
- Team stats & performance (goals/points scored and conceded, attack/defense averages, win/draw/loss rates, active streaks)
- Competition standings, rank, total points (PTS), points-per-game, goal/point difference, and home/away splits
- Recent matches results (last 5 / 10 / 15 matches)
- Live match score, clock, and in-game stats when Mode is LIVE

Mode: ${params.mode}
Tier: ${params.isVip ? 'VIP Gold' : 'Standard Gold preview'}
Match Sporting Telemetry JSON (no bookmaker odds included):
${JSON.stringify(sportingTelemetry)}
${liveStandingsHint}${flashscoreHint}${cornersCardsHint}${oneXBetOptionsHint}
VERIFIED DATA INVENTORY (STRICTLY GROUNDED — NEVER CLAIM EXTERNAL SOURCES NOT LISTED HERE):
- Real sources actually provided: ${realSources.join(' | ')}
- Data actually provided: ${providedFactsList.join(' | ')}
- Missing data / limits: ${missingLimitsList.join(' | ')}

Provide concise, high-signal JSON fields (keep notes short, max 10 words per item):
1. Picks & Clear Labels (pure sporting choices — NO bookmaker odds bias):
   - oneXTwoPick: write "Victoire [Team Name]" or "Match Nul" (do NOT invent odds).
   - doubleChancePick: explicitly support 1X, 12, or 2X ("12 ([Home] ou [Away])", "1X ([Home] ou Nul)", or "2X (Nul ou [Away])").
   - ${noFirstHalf ? 'finalExactScore and possibleScores (2 alternative full-match scores). Leave firstHalfExactScore, firstHalfTotalGoals, halfTimeLeader empty because 1xBet has NO 1st half market for this format.' : 'exact scores, halfTimeLeader, possibleScores (2 alternative scores), mtFinPossible.'}
   - marketConfidences: provide calibrated individual confidence percentages (42-96) for EVERY detailed market: oneXTwoConfidence, doubleChanceConfidence, firstHalfConfidence, totalGoalsConfidence, bttsConfidence, handicapConfidence, cornersConfidence, yellowCardsConfidence, foulsConfidence.
2. estimatedScorers (3 likely scorers with team 'home'|'away', probability 15-65, short role/form note; use known squad stars/positions when match team is recognizable, or key positional attackers e.g. 'Attaquant #9').
3. estimatedAssisters (2-3 likely assist providers with team 'home'|'away', probability 12-50, short note).
4. Shots & shotsOnTarget, headerGoalProb (10-45), freeKickGoalProb (5-30), xG vs seasonAvgXg, goalProjection (coherent decreasing probabilities over05 >= over15 >= over25 >= over35, plus bttsYes).
5. sigmaRadar: exactly 6 axes on 0-10 scale ('Enjeux', 'Force', 'Absences', 'Style', 'H2H', 'Forme') + homeAiRating & awayAiRating (4.5-9.2 out of 10).
6. momentumTurningPoint, actionZones (leftWing + center + rightWing = 100 for each team), keyDuel (with 2-3 xFactors), absencesImpact, styleAndTempo, weatherAnalysis (realistic stadium climate & pitch impact), standingsFormAnalysis (analyze current league rank, recent form V/N/D over last 5, points over 10 & 15, total points PTS, and goals/points scored/conceded for both teams, explaining how standings & form drive this prediction), h2hSummary (last 10 matches), headToHeadLast5 (5 H2H matches), aiValueAnalysis.
7. riskAssessment (FACTUAL & NUANCED RISK EVALUATION — keep every bullet max 12 words for speed):
   - confidenceTier: strictly one of "faible", "modéré", "élevé". Calibrate honestly from SPORTING data only: "faible" if recent matches/H2H/standings are missing; "modéré" if partial sporting context; "élevé" only when H2H, standings, recent form, and stats strongly align.
   - confidenceJustification: 1-2 crisp factual sentences explaining WHY confidence is faible/modéré/élevé, referencing H2H, standings, points/goals, recent form, and missing data limits (never bookmaker odds).
   - numericEstimate: realistic final score or numeric estimate adapted to the sport (e.g. "1-1", "2-0", "104-98") coherent with current live score (never lower than current score!), OR "null" if data is genuinely too insufficient to estimate reliably.
   - providedData: 2-3 short factual items listing ONLY sporting data actually provided (H2H, classement, points/buts, forme, stats, score/minute).
   - missingDataLimits: 2-3 short items listing missing information (compositions, blessures, météo, stats de tirs/attaques absentes — never mention xG or possession).
   - favorableFactors: 2-3 short concrete sporting factors supporting the primary reading.
   - unfavorableFactors: 2-3 short concrete sporting risk factors / counter-arguments.
   - plausibleAlternativeScenario: 1 concise sentence describing a plausible alternative outcome.
   - sourcesUsed: list ONLY the real sources from VERIFIED DATA INVENTORY above. Never claim you browsed the web or used external databases not listed.
   - disclaimer: 1 concise responsibility sentence in ${langLabel} stating sports results are uncertain and this analysis is informational, not a guarantee.
${params.mode === 'live' ? `8. liveAnalysis (REQUIRED because Mode is LIVE — never mention xG or possession):
   - matchMinute, currentScore, momentumLeader (team currently pushing), liveVerdict (1-2 sharp sentences on the current live dynamic), nextGoalTiming (e.g. "But avant la 75'" or "Fin de match fermée"), nextGoalConfidence (35-92), liveActionAdvice (concrete live sporting advice coherent with current score/minute), liveStatsHighlights (2-4 factual highlights from live ST stats/clock).` : ''}
9. summary (COMPLETE REAL-TIME WRITTEN DOSSIER in ${langLabel}, 6–7 paragraphs separated by \\n\\n):
   - Paragraph 1: Home team's home record & scoring/conceded averages vs Away team's away record & defensive/offensive averages, plus expected goals/points projection.
   - Paragraph 2: Comparative strength, league ranking/points gap, and AI rating difference.
   - Paragraph 3: Dated recent 5-match results naming real opponents and scores from Flashscore / FIFA Virtual data above (or explicitly stating if match-by-match logs are unavailable).
   - Paragraph 4: Direct Head-to-Head (H2H) summary naming exact scores/dates and sample reliability.
   - Paragraph 5: Pure sporting recommendations (+2.5 / total points, BTTS / threshold for FIFA Virtuals, Double Chance, plus real Corners/Cards/Fouls averages for Football or noting unavailability).
   - Paragraph 6: Real-time live situation (minute, score, shots/attacks/possession) OR for pre-match explicitly note "Situation temps réel : Non disponible (avant-match)" plus lineup/injury status.
   - Paragraph 7: Uncertainty assessment and clear final synthesis ending with "Score exact final prédit : X - Y.".
Ground every number strictly in the real H2H, standings, points/goals, recent matches, current score, clock, and live stats provided. Never contradict the current score and never base predictions on 1xBet team odds.`;

  try {
    const systemInstruction =
      'You are Radar Match factual sports telemetry analyst. Never claim external sources, lineups, injuries, or weather not present in the provided context. Output valid JSON strictly matching the responseSchema in the requested language.';
    const hedged = await runHedgedMatchAnalysis({
      engine,
      systemInstruction,
      prompt,
      totalBudgetMs: 38000,
      responseSchema: {
            type: Type.OBJECT,
            properties: {
              oneXTwoPick: { type: Type.STRING, description: '1X2 recommendation with odds if available' },
              doubleChancePick: { type: Type.STRING, description: '1X, 12 or 2X recommendation' },
              totalGoalsPick: { type: Type.STRING, description: 'Over/Under total goals recommendation' },
              bttsPick: { type: Type.STRING, description: 'Both teams to score Yes/No' },
              handicapPick: { type: Type.STRING, description: 'Handicap line recommendation' },
              firstHalfTotalGoals: { type: Type.STRING, description: '1st Half total goals Over/Under estimation' },
              firstHalfExactScore: { type: Type.STRING, description: '1st Half estimated exact score e.g. 1 - 0' },
              halfTimeLeader: { type: Type.STRING, description: 'Team leading or draw at half-time' },
              finalExactScore: { type: Type.STRING, description: 'Final estimated exact score e.g. 2 - 1' },
              possibleScores: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    score: { type: Type.STRING, description: 'Possible exact final score e.g. 2 - 1' },
                    confidence: { type: Type.NUMBER, description: 'Confidence percentage 25-92' },
                    note: { type: Type.STRING, description: 'Brief 4-8 word rationale' },
                  },
                  required: ['score', 'confidence', 'note'],
                },
                description: 'Exactly 2 most likely alternative exact scores with probability',
              },
              mtFinPossible: {
                type: Type.OBJECT,
                properties: {
                  pick: { type: Type.STRING, description: 'Half-time / Full-time pick e.g. 1 / 1 or X / 1' },
                  scorePair: { type: Type.STRING, description: 'MT and FIN score pair e.g. MT 1-0 · FIN 2-1' },
                  confidence: { type: Type.NUMBER, description: 'Confidence percentage 25-92' },
                },
                required: ['pick', 'scorePair', 'confidence'],
                description: 'Most likely MT-FIN outcome with confidence',
              },
              cornersPick: { type: Type.STRING, description: 'Corners Over/Under projection' },
              yellowCardsPick: { type: Type.STRING, description: 'Yellow cards Over/Under projection' },
              foulsPick: { type: Type.STRING, description: 'Fouls Over/Under projection' },
              confidence: { type: Type.NUMBER, description: 'Estimated confidence percentage from 40 to 95' },
              riskLevel: { type: Type.STRING, description: 'Low, Medium, or High risk label in target language' },
              scenarioTitle: { type: Type.STRING, description: 'Short scenario headline' },
              summary: {
                type: Type.STRING,
                description:
                  'Comprehensive 6-7 paragraph real-time match analysis separated by double newlines (\\n\\n): (1) Home/away performance & scoring/conceded rates, (2) Team strength, league rank & AI rating comparison, (3) Dated recent 5-match results naming real opponents/scores, (4) Head-to-head results & goal patterns, (5) Model probabilities vs real market odds (+2.5, BTTS, corners/cards), (6) Live telemetry or "Non disponible (avant-match)", (7) Uncertainties & tactical synthesis ending with "Score exact final prédit : X - Y."',
              },
              keyFactors: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '4-5 concise factual bullet points summarizing odds, standings, recent form, H2H, and predicted score',
              },
              homeWinProb: { type: Type.NUMBER, description: 'Home win probability 0-100' },
              drawProb: { type: Type.NUMBER, description: 'Draw probability 0-100' },
              awayWinProb: { type: Type.NUMBER, description: 'Away win probability 0-100' },
              homeExpectedGoals: { type: Type.NUMBER, description: 'Expected goals xG home e.g. 1.8' },
              awayExpectedGoals: { type: Type.NUMBER, description: 'Expected goals xG away e.g. 0.9' },
              homeSeasonAvgXg: { type: Type.NUMBER, description: 'Home season average xG per match' },
              awaySeasonAvgXg: { type: Type.NUMBER, description: 'Away season average xG per match' },
              homeFirstHalfGoalProb: { type: Type.NUMBER, description: 'Probability 0-100 home scores in 1st half' },
              awayFirstHalfGoalProb: { type: Type.NUMBER, description: 'Probability 0-100 away scores in 1st half' },
              homeSecondHalfGoalProb: { type: Type.NUMBER, description: 'Probability 0-100 home scores in 2nd half' },
              awaySecondHalfGoalProb: { type: Type.NUMBER, description: 'Probability 0-100 away scores in 2nd half' },
              homeTerritoryControl: { type: Type.NUMBER, description: 'Territorial dominance % 20-80 for home team' },
              homeShotsEst: { type: Type.INTEGER, description: 'Projected total shots home team' },
              awayShotsEst: { type: Type.INTEGER, description: 'Projected total shots away team' },
              homeShotsOnTargetEst: { type: Type.INTEGER, description: 'Projected shots on target home team' },
              awayShotsOnTargetEst: { type: Type.INTEGER, description: 'Projected shots on target away team' },
              homeBigChancesEst: { type: Type.INTEGER, description: 'Projected big chances home team' },
              awayBigChancesEst: { type: Type.INTEGER, description: 'Projected big chances away team' },
              headerGoalProb: { type: Type.NUMBER, description: 'Probability 0-100 of a headed goal' },
              freeKickGoalProb: { type: Type.NUMBER, description: 'Probability 0-100 of a free-kick goal' },
              goalProjection: {
                type: Type.OBJECT,
                properties: {
                  over05: { type: Type.NUMBER },
                  over15: { type: Type.NUMBER },
                  over25: { type: Type.NUMBER },
                  over35: { type: Type.NUMBER },
                  bttsYes: { type: Type.NUMBER },
                },
                required: ['over05', 'over15', 'over25', 'over35', 'bttsYes'],
              },
              estimatedScorers: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    player: { type: Type.STRING },
                    team: { type: Type.STRING },
                    probability: { type: Type.NUMBER },
                    note: { type: Type.STRING },
                  },
                  required: ['player', 'team', 'probability', 'note'],
                },
              },
              estimatedAssisters: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    player: { type: Type.STRING },
                    team: { type: Type.STRING },
                    probability: { type: Type.NUMBER },
                    note: { type: Type.STRING },
                  },
                  required: ['player', 'team', 'probability', 'note'],
                },
              },
              sigmaRadar: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    axis: { type: Type.STRING },
                    home: { type: Type.NUMBER },
                    away: { type: Type.NUMBER },
                  },
                  required: ['axis', 'home', 'away'],
                },
              },
              homeAiRating: { type: Type.NUMBER, description: 'Overall AI rating out of 10 for home team e.g. 6.8' },
              awayAiRating: { type: Type.NUMBER, description: 'Overall AI rating out of 10 for away team e.g. 6.1' },
              momentumTurningPoint: { type: Type.STRING, description: 'Key turning point minute and tactical trigger' },
              actionZones: {
                type: Type.OBJECT,
                properties: {
                  home: {
                    type: Type.OBJECT,
                    properties: {
                      leftWing: { type: Type.NUMBER },
                      center: { type: Type.NUMBER },
                      rightWing: { type: Type.NUMBER },
                    },
                    required: ['leftWing', 'center', 'rightWing'],
                  },
                  away: {
                    type: Type.OBJECT,
                    properties: {
                      leftWing: { type: Type.NUMBER },
                      center: { type: Type.NUMBER },
                      rightWing: { type: Type.NUMBER },
                    },
                    required: ['leftWing', 'center', 'rightWing'],
                  },
                },
                required: ['home', 'away'],
              },
              keyDuel: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  summary: { type: Type.STRING },
                  xFactors: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['title', 'summary', 'xFactors'],
              },
              absencesImpact: {
                type: Type.OBJECT,
                properties: {
                  homeSummary: { type: Type.STRING },
                  awaySummary: { type: Type.STRING },
                  impactLevel: { type: Type.STRING },
                },
                required: ['homeSummary', 'awaySummary', 'impactLevel'],
              },
              styleAndTempo: {
                type: Type.OBJECT,
                properties: {
                  tempoLabel: { type: Type.STRING },
                  homeStyle: { type: Type.STRING },
                  awayStyle: { type: Type.STRING },
                  pressingHome: { type: Type.NUMBER },
                  pressingAway: { type: Type.NUMBER },
                  directPlayHome: { type: Type.NUMBER },
                  directPlayAway: { type: Type.NUMBER },
                },
                required: ['tempoLabel', 'homeStyle', 'awayStyle', 'pressingHome', 'pressingAway', 'directPlayHome', 'directPlayAway'],
              },
              weatherAnalysis: {
                type: Type.OBJECT,
                properties: {
                  condition: { type: Type.STRING },
                  temperatureC: { type: Type.NUMBER },
                  windKmh: { type: Type.NUMBER },
                  pitchImpact: { type: Type.STRING },
                },
                required: ['condition', 'temperatureC', 'windKmh', 'pitchImpact'],
              },
              standingsFormAnalysis: {
                type: Type.OBJECT,
                properties: {
                  leagueName: { type: Type.STRING },
                  home: {
                    type: Type.OBJECT,
                    properties: {
                      team: { type: Type.STRING },
                      rank: { type: Type.INTEGER },
                      matchesPlayed: { type: Type.INTEGER },
                      points: { type: Type.INTEGER },
                      goalsFor: { type: Type.INTEGER },
                      goalsAgainst: { type: Type.INTEGER },
                      form5: { type: Type.STRING, description: 'Last 5 form e.g. V-N-V-D-V' },
                      form10Pts: { type: Type.INTEGER },
                      form15Pts: { type: Type.INTEGER },
                      homeOrAwayNote: { type: Type.STRING },
                    },
                    required: ['team', 'rank', 'matchesPlayed', 'points', 'goalsFor', 'goalsAgainst', 'form5', 'form10Pts', 'form15Pts', 'homeOrAwayNote'],
                  },
                  away: {
                    type: Type.OBJECT,
                    properties: {
                      team: { type: Type.STRING },
                      rank: { type: Type.INTEGER },
                      matchesPlayed: { type: Type.INTEGER },
                      points: { type: Type.INTEGER },
                      goalsFor: { type: Type.INTEGER },
                      goalsAgainst: { type: Type.INTEGER },
                      form5: { type: Type.STRING, description: 'Last 5 form e.g. D-V-N-V-D' },
                      form10Pts: { type: Type.INTEGER },
                      form15Pts: { type: Type.INTEGER },
                      homeOrAwayNote: { type: Type.STRING },
                    },
                    required: ['team', 'rank', 'matchesPlayed', 'points', 'goalsFor', 'goalsAgainst', 'form5', 'form10Pts', 'form15Pts', 'homeOrAwayNote'],
                  },
                  verdict: { type: Type.STRING, description: 'AI tactical synthesis of rank, form, points and goals' },
                },
                required: ['leagueName', 'home', 'away', 'verdict'],
              },
              strengthComparison: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    home: { type: Type.NUMBER },
                    away: { type: Type.NUMBER },
                  },
                  required: ['label', 'home', 'away'],
                },
                description: '5 tactical axes comparing home and away from 0 to 100',
              },
              goalTiming: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    interval: { type: Type.STRING },
                    homeProb: { type: Type.NUMBER },
                    awayProb: { type: Type.NUMBER },
                  },
                  required: ['interval', 'homeProb', 'awayProb'],
                },
                description: '6 intervals (0-15\', 15-30\', 30-45\', 45-60\', 60-75\', 75-90\') with goal threat % 5-95',
              },
              goalTypes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    pct: { type: Type.NUMBER },
                  },
                  required: ['label', 'pct'],
                },
                description: '3 goal origin breakdown shares summing to 100',
              },
              h2hSummary: {
                type: Type.STRING,
                description: 'Statistical analysis of the last 10 matches and recent form for both teams',
              },
              headToHeadLast5: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    date: { type: Type.STRING },
                    homeTeam: { type: Type.STRING },
                    awayTeam: { type: Type.STRING },
                    score: { type: Type.STRING },
                    winner: { type: Type.STRING },
                    note: { type: Type.STRING },
                  },
                  required: ['date', 'homeTeam', 'awayTeam', 'score', 'winner', 'note'],
                },
                description: 'Exactly 5 recent head-to-head matches between these teams',
              },
              aiValueAnalysis: {
                type: Type.OBJECT,
                properties: {
                  valueRating: { type: Type.STRING, description: 'Value rating e.g. Value Forte, Value Modérée, Neutre' },
                  impliedProbability: { type: Type.NUMBER, description: 'True model probability percentage 0-100' },
                  bookmakerProbability: { type: Type.NUMBER, description: 'Bookmaker implied probability percentage 0-100' },
                  edgePercentage: { type: Type.NUMBER, description: 'Edge percentage e.g. +8.5' },
                  recommendedStake: { type: Type.STRING, description: 'Recommended stake e.g. 2% / 5% Bankroll' },
                  valueComment: { type: Type.STRING, description: 'Explanation of value opportunity in target language' },
                },
                required: ['valueRating', 'impliedProbability', 'bookmakerProbability', 'edgePercentage', 'recommendedStake', 'valueComment'],
                description: 'AI Value analysis comparing bookmaker odds to true model probability',
              },
              riskAssessment: {
                type: Type.OBJECT,
                properties: {
                  confidenceTier: {
                    type: Type.STRING,
                    description: 'Strictly one of: faible, modéré, élevé',
                  },
                  confidenceJustification: {
                    type: Type.STRING,
                    description: '1-2 factual sentences justifying the confidence tier based on available and missing data',
                  },
                  numericEstimate: {
                    type: Type.STRING,
                    description: 'Realistic numeric score estimation adapted to the sport e.g. 1-1 or 2-0, or "null" if insufficient',
                  },
                  providedData: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: 'Explicit list of factual data actually provided in context',
                  },
                  missingDataLimits: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: 'Explicit list of missing data (lineups, injuries, weather, or absent live stats)',
                  },
                  favorableFactors: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: 'Factual factors supporting the main scenario',
                  },
                  unfavorableFactors: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: 'Risk factors and opposing arguments',
                  },
                  plausibleAlternativeScenario: {
                    type: Type.STRING,
                    description: 'Plausible alternative scenario in 1-2 sentences',
                  },
                  sourcesUsed: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: 'Only actual data sources provided in the context',
                  },
                  disclaimer: {
                    type: Type.STRING,
                    description: 'Clear responsibility disclaimer stating outcomes are never guaranteed',
                  },
                },
                required: [
                  'confidenceTier',
                  'confidenceJustification',
                  'numericEstimate',
                  'providedData',
                  'missingDataLimits',
                  'favorableFactors',
                  'unfavorableFactors',
                  'plausibleAlternativeScenario',
                  'sourcesUsed',
                  'disclaimer',
                ],
                description: 'Factual nuanced data inventory and comprehensive risk evaluation',
              },
              marketConfidences: {
                type: Type.OBJECT,
                properties: {
                  oneXTwoConfidence: { type: Type.NUMBER, description: '1X2 pick confidence 42-96' },
                  doubleChanceConfidence: { type: Type.NUMBER, description: 'Double Chance 1X/12/2X confidence 45-96' },
                  firstHalfConfidence: { type: Type.NUMBER, description: '1st Half market confidence 42-95' },
                  totalGoalsConfidence: { type: Type.NUMBER, description: 'Total Goals (+/-) confidence 42-95' },
                  bttsConfidence: { type: Type.NUMBER, description: 'BTTS Yes/No confidence 42-95' },
                  handicapConfidence: { type: Type.NUMBER, description: 'Handicap confidence 42-95' },
                  cornersConfidence: { type: Type.NUMBER, description: 'Corners (+/-) confidence 42-94' },
                  yellowCardsConfidence: { type: Type.NUMBER, description: 'Yellow cards (+/-) confidence 42-94' },
                  foulsConfidence: { type: Type.NUMBER, description: 'Fouls (+/-) confidence 42-94' },
                },
                required: [
                  'oneXTwoConfidence',
                  'doubleChanceConfidence',
                  'firstHalfConfidence',
                  'totalGoalsConfidence',
                  'bttsConfidence',
                  'handicapConfidence',
                  'cornersConfidence',
                  'yellowCardsConfidence',
                  'foulsConfidence',
                ],
                description: 'Individual confidence percentage per detailed market',
              },
              liveAnalysis: {
                type: Type.OBJECT,
                properties: {
                  matchMinute: { type: Type.STRING },
                  currentScore: { type: Type.STRING },
                  momentumLeader: { type: Type.STRING },
                  liveVerdict: { type: Type.STRING },
                  nextGoalTiming: { type: Type.STRING },
                  nextGoalConfidence: { type: Type.NUMBER },
                  liveActionAdvice: { type: Type.STRING },
                  liveStatsHighlights: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                description: 'Real-time live match analysis when mode is live',
              },
            },
            required: [
              'oneXTwoPick',
              'doubleChancePick',
              'totalGoalsPick',
              'bttsPick',
              'handicapPick',
              'firstHalfTotalGoals',
              'firstHalfExactScore',
              'halfTimeLeader',
              'finalExactScore',
              'possibleScores',
              'mtFinPossible',
              'cornersPick',
              'yellowCardsPick',
              'foulsPick',
              'marketConfidences',
              'confidence',
              'riskLevel',
              'riskAssessment',
              'scenarioTitle',
              'summary',
              'keyFactors',
              'homeWinProb',
              'drawProb',
              'awayWinProb',
              'homeExpectedGoals',
              'awayExpectedGoals',
              'homeSeasonAvgXg',
              'awaySeasonAvgXg',
              'homeFirstHalfGoalProb',
              'awayFirstHalfGoalProb',
              'homeSecondHalfGoalProb',
              'awaySecondHalfGoalProb',
              'homeTerritoryControl',
              'homeShotsEst',
              'awayShotsEst',
              'homeShotsOnTargetEst',
              'awayShotsOnTargetEst',
              'homeBigChancesEst',
              'awayBigChancesEst',
              'headerGoalProb',
              'freeKickGoalProb',
              'goalProjection',
              'estimatedScorers',
              'estimatedAssisters',
              'sigmaRadar',
              'homeAiRating',
              'awayAiRating',
              'momentumTurningPoint',
              'actionZones',
              'keyDuel',
              'absencesImpact',
              'styleAndTempo',
              'weatherAnalysis',
              'standingsFormAnalysis',
              'strengthComparison',
              'goalTiming',
              'goalTypes',
              'h2hSummary',
              'headToHeadLast5',
              'aiValueAnalysis',
            ],
          },
    });
    const result = hedged.result;
    const aiEngineUsed = hedged.engineUsed;
    const aiEngineLabel = hedged.engineLabel;

    if (!liveBundle) {
      liveBundle = await Promise.race([
        liveBundlePromise,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 150)),
      ]);
    }
    const resolvedFsData = liveBundle?.flashscore ?? fsData;
    const resolvedLiveHome = liveBundle?.homeSnapshot ?? resolvedFsData?.homeSnapshot ?? liveHome;
    const resolvedLiveAway = liveBundle?.awaySnapshot ?? resolvedFsData?.awaySnapshot ?? liveAway;
    const resolvedLiveHomeF10 = liveBundle?.standings.form10.find((r) => r.isHomeTeam) ?? liveHomeF10;
    const resolvedLiveAwayF10 = liveBundle?.standings.form10.find((r) => r.isAwayTeam) ?? liveAwayF10;
    const resolvedLiveHomeF15 = liveBundle?.standings.form15.find((r) => r.isHomeTeam) ?? liveHomeF15;
    const resolvedLiveAwayF15 = liveBundle?.standings.form15.find((r) => r.isAwayTeam) ?? liveAwayF15;

    // Deterministically enforce live real-time standings & Flashscore / FIFA Virtual form/H2H values when matched
    if (result.standingsFormAnalysis) {
      if (liveBundle?.leagueName) {
        result.standingsFormAnalysis.leagueName = liveBundle.leagueName;
      }
      if (resolvedLiveHome) {
        result.standingsFormAnalysis.home = {
          ...result.standingsFormAnalysis.home,
          team: String(compact.homeTeam || resolvedLiveHome.team),
          rank: resolvedLiveHome.rank > 0 ? resolvedLiveHome.rank : result.standingsFormAnalysis.home.rank,
          matchesPlayed: resolvedLiveHome.mj > 0 ? resolvedLiveHome.mj : result.standingsFormAnalysis.home.matchesPlayed,
          points: resolvedLiveHome.pts,
          goalsFor: resolvedLiveHome.goalsFor,
          goalsAgainst: resolvedLiveHome.goalsAgainst,
          form5:
            resolvedFsData?.homeForm5 ||
            (resolvedLiveHome.form ? resolvedLiveHome.form.split('').join('-') : result.standingsFormAnalysis.home.form5),
          form10Pts: resolvedFsData?.homeForm10Pts ?? resolvedLiveHomeF10?.pts ?? result.standingsFormAnalysis.home.form10Pts,
          form15Pts: resolvedFsData?.homeForm15Pts ?? resolvedLiveHomeF15?.pts ?? result.standingsFormAnalysis.home.form15Pts,
        };
      }
      if (resolvedLiveAway) {
        result.standingsFormAnalysis.away = {
          ...result.standingsFormAnalysis.away,
          team: String(compact.awayTeam || resolvedLiveAway.team),
          rank: resolvedLiveAway.rank > 0 ? resolvedLiveAway.rank : result.standingsFormAnalysis.away.rank,
          matchesPlayed: resolvedLiveAway.mj > 0 ? resolvedLiveAway.mj : result.standingsFormAnalysis.away.matchesPlayed,
          points: resolvedLiveAway.pts,
          goalsFor: resolvedLiveAway.goalsFor,
          goalsAgainst: resolvedLiveAway.goalsAgainst,
          form5:
            resolvedFsData?.awayForm5 ||
            (resolvedLiveAway.form ? resolvedLiveAway.form.split('').join('-') : result.standingsFormAnalysis.away.form5),
          form10Pts: resolvedFsData?.awayForm10Pts ?? resolvedLiveAwayF10?.pts ?? result.standingsFormAnalysis.away.form10Pts,
          form15Pts: resolvedFsData?.awayForm15Pts ?? resolvedLiveAwayF15?.pts ?? result.standingsFormAnalysis.away.form15Pts,
        };
      }
    }

    if (resolvedFsData) {
      if (resolvedFsData.headToHead.length > 0) {
        result.headToHeadLast5 = resolvedFsData.headToHead.slice(0, 5).map((h) => ({
          date: h.date,
          homeTeam: h.homeTeam,
          awayTeam: h.awayTeam,
          score: h.score,
          winner: h.winner,
          note: h.competition || h.note || (resolvedFsData.isFifaVirtual ? 'Face-à-face FIFA temps réel' : 'Confrontation directe Flashscore'),
        }));

        const hName = String(compact.homeTeam || resolvedFsData.homeTeam);
        const aName = String(compact.awayTeam || resolvedFsData.awayTeam);
        const providerTag = resolvedFsData.isFifaVirtual ? '1xBet & MelBet FIFA' : 'Flashscore';
        const form10H = resolvedFsData.homeForm10 || resolvedFsData.homeForm5 || 'N/A';
        const form10A = resolvedFsData.awayForm10 || resolvedFsData.awayForm5 || 'N/A';
        const staleDateRe = /\b202[0-4]-\d{2}-\d{2}\b/;
        if (!result.h2hSummary || staleDateRe.test(result.h2hSummary)) {
          result.h2hSummary = `Données temps réel (${providerTag}) : sur les ${resolvedFsData.h2hTotals.total} derniers face-à-face directs, ${hName} compte ${resolvedFsData.h2hTotals.homeWins} victoire(s), ${resolvedFsData.h2hTotals.draws} nul(s) et ${aName} ${resolvedFsData.h2hTotals.awayWins} victoire(s) (${resolvedFsData.h2hTotals.bttsCount}/${resolvedFsData.h2hTotals.total} BTTS, ${resolvedFsData.h2hTotals.over25Count}/${resolvedFsData.h2hTotals.total} à +2.5 buts). Forme récente (${Math.min(10, resolvedFsData.homeRecentMatches.length)}/${Math.min(10, resolvedFsData.awayRecentMatches.length)} matchs) : ${hName} [${form10H}] (${resolvedFsData.homeForm10Pts} pts/10J) face à ${aName} [${form10A}] (${resolvedFsData.awayForm10Pts} pts/10J).`;
        }
      }
      result.flashscore = resolvedFsData;
    }

    // Deterministically ground riskAssessment in real telemetry sources & missing data limits
    const rawRisk = result.riskAssessment as Partial<FactualRiskAssessment> | undefined;
    const rawTier = String(rawRisk?.confidenceTier || '').toLowerCase();
    const normalizedTier: FactualRiskAssessment['confidenceTier'] =
      rawTier.includes('élev') || rawTier.includes('elev') || rawTier.includes('high')
        ? 'élevé'
        : rawTier.includes('faible') || rawTier.includes('low')
          ? 'faible'
          : rawTier.includes('mod') || rawTier.includes('med')
            ? 'modéré'
            : (result.confidence ?? 0) >= 75 && compact.stats.length > 0
              ? 'élevé'
              : (result.confidence ?? 0) < 55 || compact.stats.length === 0
                ? 'faible'
                : 'modéré';

    const rawEst = rawRisk?.numericEstimate !== undefined && rawRisk?.numericEstimate !== null
      ? String(rawRisk.numericEstimate).trim()
      : '';
    const normalizedEstimate =
      !rawEst || /^(null|none|n\/a|aucune?|indisponible|-)$/i.test(rawEst)
        ? null
        : rawEst.replace(/\s*-\s*/g, '-');

    const dedupeList = (items: unknown, fallback: string[]) => {
      const cleaned = Array.isArray(items)
        ? items.map((x) => String(x || '').trim()).filter(Boolean)
        : [];
      return Array.from(new Set(cleaned.length > 0 ? cleaned : fallback)).slice(0, 6);
    };

    const sanitizedAiLimits = Array.isArray(rawRisk?.missingDataLimits)
      ? rawRisk.missingDataLimits
          .map((x) => String(x || '').trim())
          .filter((x) => x.length > 0 && !/possession|expected\s*goals|\bxg\b/i.test(x))
      : [];

    const mergedLimits = Array.from(
      new Set([...missingLimitsList, ...sanitizedAiLimits])
    ).slice(0, 4);

    result.riskAssessment = {
      confidenceTier: normalizedTier,
      confidenceJustification:
        String(rawRisk?.confidenceJustification || '').trim() ||
        `Évaluation basée sur les cotes et le contexte temps réel disponibles${compact.stats.length === 0 ? ', malgré l’absence de statistiques de jeu en direct' : ''}.`,
      numericEstimate: normalizedEstimate,
      providedData: dedupeList(rawRisk?.providedData, providedFactsList),
      missingDataLimits: mergedLimits.length > 0 ? mergedLimits : missingLimitsList,
      favorableFactors: dedupeList(
        rawRisk?.favorableFactors,
        Array.isArray(result.keyFactors) && result.keyFactors.length > 0
          ? result.keyFactors.slice(0, 3)
          : ['Cohérence des cotes et du scénario principal observé.']
      ),
      unfavorableFactors: dedupeList(rawRisk?.unfavorableFactors, [
        'Incertitude liée aux éléments non transmis dans le flux (compositions, absences réelles, dynamique instantanée).',
      ]),
      plausibleAlternativeScenario:
        String(rawRisk?.plausibleAlternativeScenario || '').trim() ||
        'Un scénario plus fermé ou une réaction de l’équipe outsider pourrait inverser la dynamique attendue si l’efficacité offensive baisse.',
      sourcesUsed: realSources,
      disclaimer:
        String(rawRisk?.disclaimer || '').trim() ||
        'Avertissement : cette analyse est fournie à titre purement informatif à partir des données disponibles au moment du calcul. Aucun résultat sportif ne peut être garanti ; pariez de manière responsable.',
    };

    // Ensure clear "Victoire [Team]" label on 1X2 pick when a team side is picked
    const raw1x2 = String(result.oneXTwoPick || '').trim();
    if (
      raw1x2 &&
      !/\b(victoire|nul|draw|empate|vence|gana|match nul|x)\b/i.test(raw1x2)
    ) {
      result.oneXTwoPick = `Victoire ${raw1x2}`;
    }

    // Calibrate & guarantee per-market confidences
    const clampConf = (val: unknown, fallback: number): number => {
      const n = Number(val);
      if (Number.isFinite(n) && n > 0) {
        return Math.min(96, Math.max(40, Math.round(n)));
      }
      return Math.min(96, Math.max(40, Math.round(fallback)));
    };
    const baseConf = clampConf(result.confidence, 68);
    const max1x2Prob = Math.max(
      Number(result.homeWinProb ?? 0),
      Number(result.drawProb ?? 0),
      Number(result.awayWinProb ?? 0),
      baseConf
    );
    const rawMc = (result.marketConfidences ?? {}) as Partial<MarketPickConfidences>;
    const has12Pick = /(^|\b)12(\b|\s|$)/i.test(String(result.doubleChancePick || ''));
    const dcDefault = has12Pick
      ? Math.max(62, 100 - Number(result.drawProb ?? 24))
      : Math.min(92, Math.max(62, max1x2Prob + 14));

    result.marketConfidences = {
      oneXTwoConfidence: clampConf(rawMc.oneXTwoConfidence, max1x2Prob),
      doubleChanceConfidence: clampConf(rawMc.doubleChanceConfidence, dcDefault),
      firstHalfConfidence: clampConf(
        rawMc.firstHalfConfidence,
        Math.max(54, Math.round((baseConf + Number(result.homeFirstHalfGoalProb ?? 56)) / 2))
      ),
      totalGoalsConfidence: clampConf(
        rawMc.totalGoalsConfidence,
        Math.max(58, Number(result.goalProjection?.over15 ?? baseConf))
      ),
      bttsConfidence: clampConf(
        rawMc.bttsConfidence,
        Math.max(54, Number(result.goalProjection?.bttsYes ?? baseConf - 4))
      ),
      handicapConfidence: clampConf(rawMc.handicapConfidence, baseConf - 3),
      cornersConfidence: clampConf(rawMc.cornersConfidence, baseConf - 5),
      yellowCardsConfidence: clampConf(rawMc.yellowCardsConfidence, baseConf - 6),
      foulsConfidence: clampConf(rawMc.foulsConfidence, baseConf - 7),
    };

    // Enforce real 1xBet market availability (FIFA 4x4, 3x3, 5x5 Rush & Penalty)
    const defaultExpGoals =
      matchFormat === 'fifa4x4' || matchFormat === 'fifa3x3'
        ? 7.2
        : matchFormat === 'penalty'
          ? 4.2
          : matchFormat === 'rush5x5'
            ? 3.3
            : 1.5;
    const calibratedMarkets = calibrateEachTeamGoalsRecommendation(
      oneXBetMarkets,
      Number(result.homeExpectedGoals ?? defaultExpGoals),
      Number(result.awayExpectedGoals ?? (isHighScoringFifa ? defaultExpGoals : 1.2))
    );
    result.matchFormat = matchFormat;
    result.availableMarkets = calibratedMarkets;

    if (noFirstHalf || !isFifaVirtual) {
      if (noFirstHalf) {
        result.firstHalfExactScore = '';
        result.firstHalfTotalGoals = '';
        result.halfTimeLeader = '';
        delete result.mtFinPossible;
      }
      result.firstHalfBttsPick = '';
    } else if (calibratedMarkets.recommendedFirstHalfEachTeamPick) {
      result.firstHalfBttsPick = calibratedMarkets.recommendedFirstHalfEachTeamPick.label;
      result.marketConfidences.firstHalfBttsConfidence =
        calibratedMarkets.recommendedFirstHalfEachTeamPick.confidence;
    } else if (isSmallSided) {
      const htTarget = 3;
      const htHomeEst = Number(result.homeExpectedGoals ?? defaultExpGoals) * 0.48;
      const htAwayEst = Number(result.awayExpectedGoals ?? defaultExpGoals) * 0.48;
      result.firstHalfBttsPick = `1ère MT · Chaque équipe ${htTarget}+ buts : ${
        htHomeEst >= htTarget && htAwayEst >= htTarget ? 'Oui' : 'Non'
      }`;
      result.marketConfidences.firstHalfBttsConfidence = result.marketConfidences.firstHalfConfidence;
    }
    if (calibratedMarkets.hasDoubleChance === false || matchFormat === 'penalty') {
      result.doubleChancePick = '';
    }
    if (calibratedMarkets.hasCorners === false || isNoDiscipline) {
      result.cornersPick = '';
    }
    if (calibratedMarkets.hasYellowCards === false || isNoDiscipline) {
      result.yellowCardsPick = '';
    }
    if (calibratedMarkets.hasFouls === false || isNoDiscipline) {
      result.foulsPick = '';
    }
    if (!isFifaVirtual) {
      if (/\b[2-9]\s*\+|\b\([2-9]\)|chaque\s+[eé]quipe\s+marque\s+[2-9]/i.test(String(result.bttsPick || ''))) {
        const isYes = Number(result.goalProjection?.bttsYes ?? 50) >= 52;
        result.bttsPick = `Les deux marquent : ${isYes ? 'Oui' : 'Non'}`;
      }
    } else if (calibratedMarkets.recommendedEachTeamPick) {
      result.bttsPick = calibratedMarkets.recommendedEachTeamPick.label;
      result.marketConfidences.bttsConfidence = calibratedMarkets.recommendedEachTeamPick.confidence;
    } else if (isHighScoringFifa && !/\b[2-9]\s*\+|\b\([2-9]\)|marquer\s+[2-9]/i.test(String(result.bttsPick || ''))) {
      const targetLine = isSmallSided ? 6 : matchFormat === 'penalty' ? 4 : 3;
      result.bttsPick = `Chaque équipe marque ${targetLine}+ buts : ${
        Number(result.homeExpectedGoals ?? 0) >= targetLine && Number(result.awayExpectedGoals ?? 0) >= targetLine
          ? 'Oui'
          : 'Non'
      }`;
    }

    // Guarantee real-time Live Analyse payload when mode === 'live'
    if (params.mode === 'live') {
      const minsText =
        typeof compact.clock.seconds === 'number' && compact.clock.seconds > 0
          ? `${Math.floor(compact.clock.seconds / 60)}'`
          : String(compact.clock.status || compact.clock.period || 'En direct');
      const liveScoreStr = `${compact.score.home} - ${compact.score.away}`;
      const hName = String(compact.homeTeam || 'Domicile');
      const aName = String(compact.awayTeam || 'Extérieur');
      const rawLive = (result.liveAnalysis ?? {}) as Partial<LiveMatchAnalysis>;
      const filteredHighlights = Array.isArray(rawLive.liveStatsHighlights)
        ? rawLive.liveStatsHighlights
            .map((item) => String(item || '').trim())
            .filter((item) => item.length > 0 && !/xg|expected\s*goals|possession/i.test(item))
            .slice(0, 4)
        : [];
      const fallbackHighlights = compact.stats
        .filter((s) => !/xg|expected\s*goals|possession/i.test(s.name))
        .slice(0, 4)
        .map((s) => `${s.name} : ${s.home} – ${s.away}`);

      result.liveAnalysis = {
        matchMinute: String(rawLive.matchMinute || minsText).trim() || minsText,
        currentScore: String(rawLive.currentScore || liveScoreStr).trim() || liveScoreStr,
        momentumLeader:
          String(rawLive.momentumLeader || '').trim() ||
          ((result.homeWinProb ?? 50) >= (result.awayWinProb ?? 50) ? hName : aName),
        liveVerdict:
          String(rawLive.liveVerdict || '').trim() ||
          `${result.summary || `Rythme en direct à la ${minsText} (${liveScoreStr}).`}`,
        nextGoalTiming:
          String(rawLive.nextGoalTiming || '').trim() ||
          (Number(compact.clock.seconds || 0) >= 3600
            ? 'Fin de match décisive (75’–90’+)'
            : 'Fenêtre active avant la 70’'),
        nextGoalConfidence: clampConf(rawLive.nextGoalConfidence, Math.max(55, baseConf)),
        liveActionAdvice:
          String(rawLive.liveActionAdvice || '').trim() ||
          `${result.oneXTwoPick} · ${result.totalGoalsPick}`,
        liveStatsHighlights:
          filteredHighlights.length > 0
            ? filteredHighlights
            : fallbackHighlights.length > 0
              ? fallbackHighlights
              : [`Score actuel : ${liveScoreStr} (${minsText})`, `1X2 Live : ${result.oneXTwoPick}`],
      };
    }

    result.aiEngineUsed = aiEngineUsed;
    result.aiEngineLabel = aiEngineLabel;
    result.aiLatencyMs = Date.now() - startedAt;

    analysisCache.set(cacheKey, {
      expiresAt: Date.now() + ANALYSIS_CACHE_TTL_MS,
      result,
    });
    return result;
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    if (/API_KEY_INVALID|API key not valid|PERMISSION_DENIED|GEMINI_API_KEY/i.test(rawMsg)) {
      geminiAuthCooldownUntilMs = Date.now() + 2 * 60 * 1000;
    } else if (/429|RESOURCE_EXHAUSTED/i.test(rawMsg)) {
      const isDaily = /PerDay|daily|quotas?\s+gratuit|GenerateRequestsPerDay/i.test(rawMsg);
      geminiQuotaCooldownUntilMs = Date.now() + (isDaily ? 5 * 60 * 1000 : 60 * 1000);
    }
    if (engine === 'gemini') {
      if (/API_KEY_INVALID|API key not valid|PERMISSION_DENIED|GEMINI_API_KEY/i.test(rawMsg)) {
        throw new Error(
          'Clé API Gemini invalide ou manquante sur le serveur. Vérifiez-la dans Paramètres > Secrets.'
        );
      }
      if (/429|RESOURCE_EXHAUSTED|rate\s*limit/i.test(rawMsg)) {
        throw new Error(
          'Quota gratuit Gemini temporairement atteint (429). Réessayez dans quelques instants ou configurez une clé facturée dans Paramètres > Secrets.'
        );
      }
      if (/500|503|INTERNAL|InternalServerError|UNAVAILABLE/i.test(rawMsg)) {
        throw new Error(
          'Le service Gemini rencontre une surcharge temporaire (500/503). Veuillez réessayer dans quelques secondes.'
        );
      }
      throw new Error(
        `Analyse Gemini temporairement indisponible : ${rawMsg.slice(0, 180)}`
      );
    }
    if (engine === 'auto') {
      if (/429|RESOURCE_EXHAUSTED/i.test(rawMsg)) {
        console.info(
          `[geminiService] Gemini quota reached (${engine}), serving instant Moteur Serveur analysis.`
        );
      } else {
        console.warn(
          `[geminiService] External AI failed (${engine}), falling back to Moteur Serveur:`,
          rawMsg.slice(0, 180)
        );
      }
      if (!liveBundle) {
        liveBundle = await Promise.race([
          liveBundlePromise,
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
        ]);
      }
      const fallbackResult = await analyzeMatchWithServerEngine({
        match: params.match,
        mode: params.mode,
        lang: params.lang,
        isVip: params.isVip,
        liveBundle,
        oneXBetMarkets,
        startedAt,
      });
      const ttl = params.mode === 'live' ? 25 * 1000 : ANALYSIS_CACHE_TTL_MS;
      analysisCache.set(cacheKey, { expiresAt: Date.now() + ttl, result: fallbackResult });
      return fallbackResult;
    }
    throw new Error(formatGeminiErrorMessage(err));
  }
  };

  const promise = runAnalysisTask();
  inFlightAnalysis.set(cacheKey, promise);
  try {
    return await promise;
  } finally {
    if (inFlightAnalysis.get(cacheKey) === promise) {
      inFlightAnalysis.delete(cacheKey);
    }
  }
}

export interface PaymentScreenshotVerdict {
  aiVerdict: 'verified' | 'pending_review' | 'rejected';
  aiConfidence: number;
  detectedAmountFcfa: number | null;
  detectedRecipient: string | null;
  detectedReference: string | null;
  detectedDate: string | null;
  fakeDateSuspected: boolean;
  tamperingSuspected: boolean;
  aiSummary: string;
}

export async function verifyPaymentScreenshotWithGemini(params: {
  provider: 'wave' | 'moov';
  reference: string;
  amountFcfa: number;
  imageBase64: string;
  mimeType: string;
  lang: string;
}): Promise<PaymentScreenshotVerdict> {
  const ai = getAiClient();

  const todayIso = new Date().toISOString().slice(0, 10);
  const cleanBase64 = params.imageBase64.replace(/^data:[^;]+;base64,/, '');
  const prompt = `Inspect this mobile money payment screenshot carefully for fraud, tampering, fake date, and receipt matching.
Today date (UTC): ${todayIso}
Expected provider: ${params.provider === 'wave' ? 'Wave' : 'Moov Money'}
Expected recipient phone: 96158059 (Mali +223 96158059)
Expected amount: ${params.amountFcfa} FCFA
Expected transaction reference: ${params.reference}

Rules:
- Check if the screenshot clearly shows the provider UI, recipient 96158059, amount 15000 FCFA, matching reference, and transaction date/time.
- Extract the exact transaction date/time visible on the receipt into detectedDate (or null if missing/unreadable).
- Set fakeDateSuspected=true if the date is missing, digitally edited, inconsistent with the UI font, or visibly old/future/faked relative to ${todayIso}.
- Look closely for signs of digital editing, pasted fonts, mismatched pixel artifacts, cropping, or unclear text.
- If ANY element is missing, blurred, mismatched, old/fake date, or doubtful, set tamperingSuspected=true or aiVerdict="pending_review" and lower aiConfidence below 80.
- Reply aiSummary in French (clear 1-2 sentence explanation mentioning date & amount check).`;

  try {
    const parsed = await generateWithFallback(async (model, thinkingLevel, attemptTimeoutMs) => {
      const response = await ai.models.generateContent({
        model,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: params.mimeType || 'image/jpeg',
                data: cleanBase64,
              },
            },
            { text: prompt },
          ],
        },
        config: {
          abortSignal: AbortSignal.timeout(attemptTimeoutMs),
          thinkingConfig: { thinkingLevel },
          systemInstruction:
            'You are a strict mobile-money fraud & receipt verification auditor. Always return JSON matching the schema.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              aiVerdict: {
                type: Type.STRING,
                description: 'One of verified, pending_review, rejected',
              },
              aiConfidence: {
                type: Type.NUMBER,
                description: 'Confidence 0 to 100',
              },
              detectedAmountFcfa: {
                type: Type.NUMBER,
                description: 'Numeric amount detected on receipt, or 0 if unreadable',
              },
              detectedRecipient: {
                type: Type.STRING,
                description: 'Recipient phone or label seen on receipt',
              },
              detectedReference: {
                type: Type.STRING,
                description: 'Transaction ID / reference seen on receipt',
              },
              detectedDate: {
                type: Type.STRING,
                description: 'Transaction date and time visible on the receipt',
              },
              fakeDateSuspected: {
                type: Type.BOOLEAN,
                description: 'True if receipt date is fake, edited, missing, or inconsistent',
              },
              tamperingSuspected: {
                type: Type.BOOLEAN,
                description: 'True if image shows any editing or discrepancy',
              },
              aiSummary: {
                type: Type.STRING,
                description: 'Concise verification summary in French',
              },
            },
            required: [
              'aiVerdict',
              'aiConfidence',
              'fakeDateSuspected',
              'tamperingSuspected',
              'aiSummary',
            ],
          },
        },
      });

      const text = stripJsonFences(response.text ?? '{}');
      return parseGeminiJsonSafe<Partial<PaymentScreenshotVerdict>>(text);
    });

    const fakeDate = Boolean(parsed.fakeDateSuspected);
    const tampering = Boolean(parsed.tamperingSuspected);
    const safeVerdict: PaymentScreenshotVerdict['aiVerdict'] =
      fakeDate && tampering
        ? 'rejected'
        : fakeDate || tampering || (parsed.aiConfidence ?? 0) < 85
          ? 'pending_review'
          : parsed.aiVerdict === 'rejected'
            ? 'rejected'
            : parsed.aiVerdict === 'verified'
              ? 'verified'
              : 'pending_review';

    return {
      aiVerdict: safeVerdict,
      aiConfidence:
        typeof parsed.aiConfidence === 'number'
          ? Math.min(100, Math.max(0, Math.round(parsed.aiConfidence)))
          : 50,
      detectedAmountFcfa: typeof parsed.detectedAmountFcfa === 'number' ? parsed.detectedAmountFcfa : null,
      detectedRecipient: parsed.detectedRecipient ?? null,
      detectedReference: parsed.detectedReference ?? null,
      detectedDate: parsed.detectedDate ?? null,
      fakeDateSuspected: fakeDate,
      tamperingSuspected: tampering,
      aiSummary: parsed.aiSummary || 'Capture analysée et mise en attente de validation administrateur.',
    };
  } catch (err) {
    throw new Error(formatGeminiErrorMessage(err));
  }
}

export interface StandingRowOutput {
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

export interface LineupPlayerOutput {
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

export interface AbsentPlayerOutput {
  name: string;
  reason: string;
  countryCode?: string;
  countryName?: string;
  flagUrl?: string;
  photoUrl?: string;
}

export interface MatchIntelOutput {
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
    overall: StandingRowOutput[];
    home: StandingRowOutput[];
    away: StandingRowOutput[];
    form5: StandingRowOutput[];
    form10: StandingRowOutput[];
    form15: StandingRowOutput[];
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
    homeXI: LineupPlayerOutput[];
    awayXI: LineupPlayerOutput[];
    homeSubs: LineupPlayerOutput[];
    awaySubs: LineupPlayerOutput[];
    homeAbsents: AbsentPlayerOutput[];
    awayAbsents: AbsentPlayerOutput[];
  };
  flashscore?: FlashscoreMatchData;
}

interface RawCompactStandingTeam {
  team: string;
  mj: number;
  gf: number;
  ga: number;
  pts: number;
  homeMj?: number;
  homeGf?: number;
  homeGa?: number;
  homePts?: number;
  awayMj?: number;
  awayGf?: number;
  awayGa?: number;
  awayPts?: number;
  f5Mj?: number;
  f5Gf?: number;
  f5Ga?: number;
  f5Pts?: number;
  f10Mj?: number;
  f10Gf?: number;
  f10Ga?: number;
  f10Pts?: number;
  f15Mj?: number;
  f15Gf?: number;
  f15Ga?: number;
  f15Pts?: number;
  form?: string;
}

interface RawMatchIntelResponse {
  league?: string;
  country?: string;
  sourceNote?: string;
  teams?: RawCompactStandingTeam[];
  homeFormation?: string;
  awayFormation?: string;
  homeCoach?: { name?: string; countryCode?: string };
  awayCoach?: { name?: string; countryCode?: string };
  homeXI?: Array<{
    number?: number;
    name?: string;
    shortName?: string;
    position?: string;
    countryCode?: string;
    isCaptain?: boolean;
  }>;
  awayXI?: Array<{
    number?: number;
    name?: string;
    shortName?: string;
    position?: string;
    countryCode?: string;
    isCaptain?: boolean;
  }>;
  homeSubs?: Array<{
    number?: number;
    name?: string;
    shortName?: string;
    position?: string;
    countryCode?: string;
  }>;
  awaySubs?: Array<{
    number?: number;
    name?: string;
    shortName?: string;
    position?: string;
    countryCode?: string;
  }>;
  homeAbsents?: Array<{ name?: string; reason?: string; countryCode?: string }>;
  awayAbsents?: Array<{ name?: string; reason?: string; countryCode?: string }>;
}

const intelCache = new Map<string, { expiresAt: number; result: MatchIntelOutput }>();
const INTEL_CACHE_TTL_MS = 2 * 60 * 1000;

function normalizeTeamMatchName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(fc|sc|sv|ac|cf|afc|fk|sk|bk|as|us|rc|cd|ud|sd|rb|vfb|vfl|1\.)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function isSameTeam(candidate: string, target: string): boolean {
  if (!candidate || !target) return false;
  const a = normalizeTeamMatchName(candidate);
  const b = normalizeTeamMatchName(target);
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a);
}

function sortAndRankRows(
  rows: Array<{
    team: string;
    mj: number;
    goalsFor: number;
    goalsAgainst: number;
    pts: number;
    form?: string;
  }>,
  homeTeam: string,
  awayTeam: string
): StandingRowOutput[] {
  return [...rows]
    .sort((a, b) => {
      if (b.pts !== a.pts) return b.pts - a.pts;
      const gdA = a.goalsFor - a.goalsAgainst;
      const gdB = b.goalsFor - b.goalsAgainst;
      if (gdB !== gdA) return gdB - gdA;
      if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
      return a.team.localeCompare(b.team, 'fr');
    })
    .map((r, idx) => ({
      rank: idx + 1,
      team: r.team,
      mj: Math.max(0, Math.round(r.mj)),
      goalsFor: Math.max(0, Math.round(r.goalsFor)),
      goalsAgainst: Math.max(0, Math.round(r.goalsAgainst)),
      pts: Math.max(0, Math.round(r.pts)),
      form: r.form,
      isHomeTeam: isSameTeam(r.team, homeTeam),
      isAwayTeam: isSameTeam(r.team, awayTeam),
    }));
}

function normalizePosition(pos?: string, idx = 0): 'GK' | 'DEF' | 'MID' | 'FWD' {
  const up = (pos || '').toUpperCase().trim();
  if (up === 'GK' || up === 'G') return 'GK';
  if (up === 'DEF' || up === 'D') return 'DEF';
  if (up === 'MID' || up === 'M') return 'MID';
  if (up === 'FWD' || up === 'F' || up === 'ATT' || up === 'FW') return 'FWD';
  if (idx === 0) return 'GK';
  if (idx <= 4) return 'DEF';
  if (idx <= 8) return 'MID';
  return 'FWD';
}

function buildLineupXI(
  rawList: RawMatchIntelResponse['homeXI'],
  teamFallbackLabel: string
): LineupPlayerOutput[] {
  const cleaned: LineupPlayerOutput[] = Array.isArray(rawList)
    ? rawList
        .filter((p) => p && typeof p.name === 'string' && p.name.trim())
        .slice(0, 11)
        .map((p, idx) => {
          const name = String(p.name).trim();
          const shortName =
            (p.shortName && p.shortName.trim()) ||
            name.split(/\s+/).slice(-1)[0] ||
            name.slice(0, 12);
          const pos = normalizePosition(p.position, idx);
          return {
            number: Number.isFinite(Number(p.number)) && Number(p.number) > 0 ? Math.round(Number(p.number)) : idx + 1,
            name,
            shortName,
            position: pos,
            isGoalkeeper: pos === 'GK' || idx === 0,
            countryCode: typeof p.countryCode === 'string' ? p.countryCode.trim().toUpperCase().slice(0, 2) : undefined,
          };
        })
    : [];

  const defaultNumbers = [1, 2, 4, 5, 3, 6, 8, 10, 7, 11, 9];
  const defaultPositions: Array<'GK' | 'DEF' | 'MID' | 'FWD'> = [
    'GK', 'DEF', 'DEF', 'DEF', 'DEF', 'MID', 'MID', 'MID', 'FWD', 'FWD', 'FWD',
  ];
  const defaultLabels = [
    'Gardien #1', 'Latéral D #2', 'Défenseur #4', 'Défenseur #5', 'Latéral G #3',
    'Milieu #6', 'Milieu #8', 'Meneur #10', 'Ailier D #7', 'Ailier G #11', 'Avant-centre #9',
  ];
  while (cleaned.length < 11) {
    const idx = cleaned.length;
    cleaned.push({
      number: defaultNumbers[idx] ?? idx + 1,
      name: `${defaultLabels[idx]} (${teamFallbackLabel.slice(0, 10)})`,
      shortName: defaultLabels[idx].split(' ')[0],
      position: defaultPositions[idx] ?? 'MID',
      isGoalkeeper: idx === 0,
      countryCode: undefined,
    });
  }
  return cleaned;
}

function buildSquadFallbackXI(
  ctx: LiveTeamRosterContext | undefined,
  fallbackTeamName: string
): LineupPlayerOutput[] {
  if (!ctx || ctx.squad.length === 0) {
    return buildLineupXI([], fallbackTeamName);
  }
  const gks = ctx.squad.filter((p) => p.position === 'GK').slice(0, 1);
  const defs = ctx.squad.filter((p) => p.position === 'DEF').slice(0, 4);
  const mids = ctx.squad.filter((p) => p.position === 'MID').slice(0, 3);
  const fwds = ctx.squad.filter((p) => p.position === 'FWD').slice(0, 3);
  const picked = [...gks, ...defs, ...mids, ...fwds];
  for (const p of ctx.squad) {
    if (picked.length >= 11) break;
    if (!picked.includes(p)) picked.push(p);
  }
  return buildLineupXI(
    picked.slice(0, 11).map((p) => ({
      number: p.number,
      name: p.name,
      shortName: p.shortName,
      position: p.position,
      countryCode: p.countryCode,
    })),
    fallbackTeamName
  );
}

export async function fetchMatchIntelWithGemini(params: {
  matchId?: number;
  league: string;
  leagueId?: number;
  country?: string;
  sport: string;
  sportId?: number;
  homeTeam?: string;
  awayTeam?: string;
  homeTeamEn?: string;
  awayTeamEn?: string;
  kickoffUnix?: number;
  teamsInLeague?: string[];
  lang: string;
  fresh?: boolean;
  standingsOnly?: boolean;
}): Promise<MatchIntelOutput> {
  const cleanLeague = (params.league || 'Championnat').trim();
  const homeTeam = (params.homeTeam || '').trim();
  const awayTeam = (params.awayTeam || '').trim();
  const cacheKey = `intel:v6:${cleanLeague.toLowerCase()}:${params.leagueId ?? ''}:${homeTeam.toLowerCase()}:${awayTeam.toLowerCase()}:${(params.homeTeamEn || '').toLowerCase()}:${params.sportId ?? ''}:${params.lang}:${params.standingsOnly ? 'st' : 'full'}`;
  if (!params.fresh) {
    const cached = intelCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.result;
    }
  }

  // 1. Primary Real-Time Standings, Form & Roster Source (Flashscore + ESPN live API + 1xBet/MelBet FIFA Virtuals)
  const liveBundle = await fetchLiveLeagueBundle({
    league: cleanLeague,
    leagueId: params.leagueId,
    country: params.country,
    sport: params.sport,
    sportId: params.sportId,
    homeTeam,
    awayTeam,
    homeTeamEn: params.homeTeamEn,
    awayTeamEn: params.awayTeamEn,
    kickoffUnix: params.kickoffUnix,
    teamsInLeague: params.teamsInLeague,
    fresh: params.fresh,
    standingsOnly: params.standingsOnly,
  }).catch(() => null);

  if (liveBundle) {
    const normPlayer = (s: string) =>
      s
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();

    const findContextMatch = (
      ctx: NonNullable<typeof liveBundle>['homeTeamContext'],
      name: string,
      number?: number
    ) => {
      if (!ctx) return undefined;
      const pool = [
        ...(ctx.officialXI || []),
        ...(ctx.officialSubs || []),
        ...(ctx.squad || []),
      ];
      const n = normPlayer(name);
      if (n) {
        const exact = pool.find(
          (p) =>
            normPlayer(p.fullName || '') === n ||
            normPlayer(p.name) === n ||
            normPlayer(p.shortName) === n
        );
        if (exact) return exact;
        const lastTok = n.split(' ').slice(-1)[0];
        if (lastTok && lastTok.length >= 3) {
          const byLast = pool.filter((p) => {
            const fullToks = normPlayer(p.fullName || p.name).split(' ');
            return fullToks.includes(lastTok) || normPlayer(p.shortName) === lastTok;
          });
          if (byLast.length === 1) return byLast[0];
          if (byLast.length > 1 && number) {
            const byNum = byLast.find((p) => p.number === number);
            if (byNum) return byNum;
          }
        }
      }
      if (number && number > 0) {
        return pool.find((p) => p.number === number);
      }
      return undefined;
    };

    const mapRosterListToOutput = (
      list: NonNullable<NonNullable<typeof liveBundle>['homeTeamContext']>['officialXI']
    ): LineupPlayerOutput[] =>
      (list || []).map((p) => ({
        number: p.number,
        name: p.name,
        shortName: p.shortName,
        fullName: p.fullName,
        position: p.position,
        isGoalkeeper: p.isGoalkeeper,
        isCaptain: p.isCaptain,
        countryCode: p.countryCode,
        photoUrl: p.photoUrl,
        goals: p.goals,
        yellowCard: p.yellowCard,
        redCard: p.redCard,
        subbedIn: p.subbedIn,
        subbedOut: p.subbedOut,
        eventMinute: p.eventMinute,
      }));

    const enrichOutputPlayers = (
      players: LineupPlayerOutput[],
      ctx: NonNullable<typeof liveBundle>['homeTeamContext']
    ): LineupPlayerOutput[] =>
      players.map((p) => {
        const hit = findContextMatch(ctx, p.name, p.number);
        if (!hit) return p;
        return {
          ...p,
          fullName: p.fullName || hit.fullName,
          shortName: hit.shortName || p.shortName,
          isCaptain: p.isCaptain || hit.isCaptain,
          countryCode: p.countryCode || hit.countryCode,
          photoUrl: p.photoUrl || hit.photoUrl,
          goals: p.goals ?? hit.goals,
          yellowCard: p.yellowCard ?? hit.yellowCard,
          redCard: p.redCard ?? hit.redCard,
          subbedIn: p.subbedIn ?? hit.subbedIn,
          subbedOut: p.subbedOut ?? hit.subbedOut,
          eventMinute: p.eventMinute ?? hit.eventMinute,
        };
      });

    const buildSubsList = (
      rawSubs: RawMatchIntelResponse['homeSubs'],
      xi: LineupPlayerOutput[],
      ctx: NonNullable<typeof liveBundle>['homeTeamContext']
    ): LineupPlayerOutput[] => {
      if (ctx?.isOfficialLineup && ctx.officialSubs && ctx.officialSubs.length > 0) {
        return mapRosterListToOutput(ctx.officialSubs);
      }
      const xiNames = new Set(xi.map((p) => normPlayer(p.fullName || p.name)));
      const xiNumbers = new Set(xi.map((p) => p.number));

      let picked: LineupPlayerOutput[] = Array.isArray(rawSubs)
        ? rawSubs
            .filter((p) => p && typeof p.name === 'string' && p.name.trim())
            .slice(0, 12)
            .map((p, idx) => {
              const name = String(p.name).trim();
              const pos = normalizePosition(p.position, idx + 1);
              return {
                number: Number.isFinite(Number(p.number)) && Number(p.number) > 0 ? Math.round(Number(p.number)) : 12 + idx,
                name,
                shortName: (p.shortName && p.shortName.trim()) || name.split(/\s+/).slice(-1)[0] || name.slice(0, 12),
                position: pos,
                isGoalkeeper: pos === 'GK',
                countryCode: typeof p.countryCode === 'string' ? p.countryCode.trim().toUpperCase().slice(0, 2) : undefined,
              };
            })
        : [];

      if (picked.length < 4 && ctx?.officialSubs && ctx.officialSubs.length > 0) {
        const officialBench = mapRosterListToOutput(ctx.officialSubs).filter(
          (p) => !xiNames.has(normPlayer(p.fullName || p.name))
        );
        picked = officialBench.slice(0, 10);
      }

      if (picked.length < 4 && ctx?.squad && ctx.squad.length > 0) {
        const absentNames = new Set((ctx.injuries || []).map((ab) => normPlayer(ab.name)));
        const benchFromSquad = ctx.squad.filter(
          (p) =>
            !xiNames.has(normPlayer(p.fullName || p.name)) &&
            !xiNumbers.has(p.number) &&
            !absentNames.has(normPlayer(p.name))
        );
        const gkSub = benchFromSquad.find((p) => p.isGoalkeeper);
        const others = benchFromSquad.filter((p) => p !== gkSub).slice(0, 8);
        const combined = [...(gkSub ? [gkSub] : []), ...others];
        picked = mapRosterListToOutput(combined).slice(0, 9);
      }

      return enrichOutputPlayers(picked, ctx);
    };

    const normalizeAbsentsList = (
      list: RawMatchIntelResponse['homeAbsents'],
      ctx: NonNullable<typeof liveBundle>['homeTeamContext']
    ): AbsentPlayerOutput[] =>
      Array.isArray(list)
        ? list
            .filter((a) => a && typeof a.name === 'string' && a.name.trim())
            .slice(0, 8)
            .map((a) => {
              const name = String(a.name).trim();
              const injHit = ctx?.injuries?.find((i) => normPlayer(i.name) === normPlayer(name));
              const ctxHit = findContextMatch(ctx, name);
              return {
                name,
                reason: (a.reason && String(a.reason).trim()) || 'Blessure / Indisponible',
                countryCode:
                  (typeof a.countryCode === 'string' ? a.countryCode.trim().toUpperCase().slice(0, 2) : undefined) ||
                  injHit?.countryCode ||
                  ctxHit?.countryCode,
                photoUrl: injHit?.photoUrl || ctxHit?.photoUrl,
              };
            })
        : [];

    // Fast path for League Standings Modal, FIFA Virtuals, or when no lineups requested
    if (params.standingsOnly || (!homeTeam && !awayTeam) || liveBundle.flashscore?.isFifaVirtual) {
      const isFifa = Boolean(liveBundle.flashscore?.isFifaVirtual);
      const fastOut: MatchIntelOutput = {
        matchId: params.matchId,
        league: liveBundle.leagueName || cleanLeague,
        country: params.country,
        sport: params.sport,
        homeTeam: homeTeam || liveBundle.standings.overall[0]?.team || 'Équipe 1',
        awayTeam: awayTeam || liveBundle.standings.overall[1]?.team || 'Équipe 2',
        sourceNote: isFifa
          ? 'Classement tournoi FIFA, Stats V/N/D, Forme 10 matchs & 5 H2H en temps réel (1xBet · MelBet)'
          : liveBundle.flashscore
            ? 'Classement & Forme temps réel Flashscore (MJ, Buts, PTS, Domicile, Extérieur & Forme 5/10/15)'
            : 'Classement temps réel officiel (MJ, Buts, PTS, Domicile, Extérieur & Forme 5/10/15)',
        isLiveRealTime: true,
        fetchedAtIso: liveBundle.fetchedAtIso,
        zonesLegend: liveBundle.zonesLegend,
        groundingSources: [],
        standings: liveBundle.standings,
        flashscore: liveBundle.flashscore,
        lineups: {
          isProbable: true,
          homeFormation: '4-2-3-1',
          awayFormation: '4-2-3-1',
          homeCoach: { name: isFifa ? `Contrôleur FIFA · ${homeTeam || 'Domicile'}` : `Entraîneur ${homeTeam || 'Domicile'}` },
          awayCoach: { name: isFifa ? `Contrôleur FIFA · ${awayTeam || 'Extérieur'}` : `Entraîneur ${awayTeam || 'Extérieur'}` },
          homeXI: buildLineupXI([], homeTeam || 'Domicile'),
          awayXI: buildLineupXI([], awayTeam || 'Extérieur'),
          homeSubs: [],
          awaySubs: [],
          homeAbsents: [],
          awayAbsents: [],
        },
      };
      intelCache.set(cacheKey, {
        expiresAt: Date.now() + (isFifa ? 25 * 1000 : INTEL_CACHE_TTL_MS),
        result: fastOut,
      });
      return fastOut;
    }

    // Fast authoritative path when Flashscore real-time lineups (official or predicted) are available
    const fsLineups = liveBundle.flashscore?.lineups;
    if (fsLineups && fsLineups.homeXI.length >= 11 && fsLineups.awayXI.length >= 11) {
      const fsOut: MatchIntelOutput = {
        matchId: params.matchId,
        league: liveBundle.leagueName || cleanLeague,
        country: params.country,
        sport: params.sport,
        homeTeam:
          homeTeam ||
          liveBundle.flashscore?.homeTeam ||
          liveBundle.homeSnapshot?.team ||
          'Équipe 1',
        awayTeam:
          awayTeam ||
          liveBundle.flashscore?.awayTeam ||
          liveBundle.awaySnapshot?.team ||
          'Équipe 2',
        sourceNote: fsLineups.isProbable
          ? 'Compositions probables & Absents en temps réel Flashscore'
          : 'Compositions officielles, Notes & Absents en temps réel Flashscore',
        isLiveRealTime: true,
        fetchedAtIso: liveBundle.flashscore?.fetchedAtIso || liveBundle.fetchedAtIso,
        zonesLegend: liveBundle.zonesLegend,
        groundingSources: [],
        standings: liveBundle.standings,
        flashscore: liveBundle.flashscore,
        lineups: {
          provider: 'Flashscore',
          isProbable: fsLineups.isProbable,
          homeAverageRating: fsLineups.homeAverageRating,
          awayAverageRating: fsLineups.awayAverageRating,
          homeFormation: fsLineups.homeFormation,
          awayFormation: fsLineups.awayFormation,
          homeFormationRows: fsLineups.homeFormationRows,
          awayFormationRows: fsLineups.awayFormationRows,
          homeCoach: fsLineups.homeCoach,
          awayCoach: fsLineups.awayCoach,
          homeXI: fsLineups.homeXI,
          awayXI: fsLineups.awayXI,
          homeSubs: fsLineups.homeSubs,
          awaySubs: fsLineups.awaySubs,
          homeAbsents: fsLineups.homeAbsents,
          awayAbsents: fsLineups.awayAbsents,
        },
      };
      const ttl = fsLineups.isProbable ? INTEL_CACHE_TTL_MS : 25 * 1000;
      intelCache.set(cacheKey, { expiresAt: Date.now() + ttl, result: fsOut });
      return fsOut;
    }

    const bothOfficial = Boolean(
      liveBundle.homeTeamContext?.isOfficialLineup &&
        liveBundle.awayTeamContext?.isOfficialLineup &&
        liveBundle.homeTeamContext?.officialXI?.length === 11 &&
        liveBundle.awayTeamContext?.officialXI?.length === 11
    );

    // Match detail path: combine real ESPN official/recent XI + bench + injuries with Gemini tactical & French injury check
    const langLabelLineup =
      params.lang === 'en' ? 'English' : params.lang === 'es' ? 'Spanish' : params.lang === 'ar' ? 'Arabic' : 'French';

    const formatRecentLineupText = (label: string, ctx: NonNullable<typeof liveBundle>['homeTeamContext']) => {
      if (!ctx) return '';
      const xi = ctx.officialXI?.length
        ? `${label} latest ${ctx.isOfficialLineup ? 'OFFICIAL' : 'recent'} XI (${ctx.officialFormation || '4-2-3-1'}): ${ctx.officialXI.map((p) => `#${p.number} ${p.fullName || p.name} (${p.position}${p.isCaptain ? ', C' : ''}${p.countryCode ? `, ${p.countryCode}` : ''})`).join('; ')}`
        : '';
      const subs = ctx.officialSubs?.length
        ? `${label} bench: ${ctx.officialSubs.slice(0, 9).map((p) => `#${p.number} ${p.fullName || p.name} (${p.position}${p.countryCode ? `, ${p.countryCode}` : ''})`).join('; ')}`
        : '';
      const sq = !xi && ctx.squad?.length
        ? `${label} active squad: ${ctx.squad.map((p) => `#${p.number} ${p.fullName || p.name} (${p.position}${p.countryCode ? `, ${p.countryCode}` : ''})`).join('; ')}`
        : '';
      const inj = ctx.injuries?.length
        ? `${label} reported injuries: ${ctx.injuries.map((i) => `${i.name} (${i.reason})`).join('; ')}`
        : '';
      return [xi, subs, sq, inj].filter(Boolean).join('\n');
    };

    const homeRosterText = formatRecentLineupText('Home', liveBundle.homeTeamContext);
    const awayRosterText = formatRecentLineupText('Away', liveBundle.awayTeamContext);

    let lineupParsed: RawMatchIntelResponse | null = null;
    try {
      const lineupPrompt = `Today date: ${new Date().toISOString().slice(0, 10)}. Language: ${langLabelLineup}.
Match: "${homeTeam}" vs "${awayTeam}" in "${liveBundle.leagueName}" (${params.sport}).
${homeRosterText}
${awayRosterText}
Return JSON with:
- homeFormation, awayFormation (e.g. "4-2-3-1", "3-4-2-1")
- homeCoach, awayCoach (current real head coach with 2-letter countryCode)
- homeXI, awayXI (11 probable/official starters from the real squad/recent XI above; mark isCaptain=true on each team's captain)
- homeSubs, awaySubs (7 to 9 realistic bench substitutes from the squad/bench above who are NOT in the XI, including 1 GK)
- homeAbsents, awayAbsents (2 to 5 currently injured/suspended/unavailable players per team with concise reasons in ${langLabelLineup} like "Blessure au mollet", "Lésion musculaire", "Blessure au genou", "Suspendu"; use reported injuries above if present, otherwise include known current absents or return [] only if fully healthy).`;

      lineupParsed = await generateWithFallback(async (model, thinkingLevel, attemptTimeoutMs) => {
        const ai = getAiClient();
        const resp = await ai.models.generateContent({
          model,
          contents: lineupPrompt,
          config: {
            abortSignal: AbortSignal.timeout(attemptTimeoutMs),
            thinkingConfig: { thinkingLevel },
            systemInstruction:
              'You are a Flashscore official & probable lineups specialist. Output valid JSON strictly matching responseSchema. Use real players from the provided squad/recent XI.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                homeFormation: { type: Type.STRING },
                awayFormation: { type: Type.STRING },
                homeCoach: {
                  type: Type.OBJECT,
                  properties: { name: { type: Type.STRING }, countryCode: { type: Type.STRING } },
                  required: ['name'],
                },
                awayCoach: {
                  type: Type.OBJECT,
                  properties: { name: { type: Type.STRING }, countryCode: { type: Type.STRING } },
                  required: ['name'],
                },
                homeXI: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      number: { type: Type.INTEGER },
                      name: { type: Type.STRING },
                      shortName: { type: Type.STRING },
                      position: { type: Type.STRING },
                      countryCode: { type: Type.STRING },
                      isCaptain: { type: Type.BOOLEAN },
                    },
                    required: ['number', 'name', 'position'],
                  },
                },
                awayXI: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      number: { type: Type.INTEGER },
                      name: { type: Type.STRING },
                      shortName: { type: Type.STRING },
                      position: { type: Type.STRING },
                      countryCode: { type: Type.STRING },
                      isCaptain: { type: Type.BOOLEAN },
                    },
                    required: ['number', 'name', 'position'],
                  },
                },
                homeSubs: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      number: { type: Type.INTEGER },
                      name: { type: Type.STRING },
                      shortName: { type: Type.STRING },
                      position: { type: Type.STRING },
                      countryCode: { type: Type.STRING },
                    },
                    required: ['number', 'name', 'position'],
                  },
                },
                awaySubs: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      number: { type: Type.INTEGER },
                      name: { type: Type.STRING },
                      shortName: { type: Type.STRING },
                      position: { type: Type.STRING },
                      countryCode: { type: Type.STRING },
                    },
                    required: ['number', 'name', 'position'],
                  },
                },
                homeAbsents: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      reason: { type: Type.STRING },
                      countryCode: { type: Type.STRING },
                    },
                    required: ['name', 'reason'],
                  },
                },
                awayAbsents: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      reason: { type: Type.STRING },
                      countryCode: { type: Type.STRING },
                    },
                    required: ['name', 'reason'],
                  },
                },
              },
              required: ['homeFormation', 'awayFormation', 'homeCoach', 'awayCoach', 'homeXI', 'awayXI', 'homeSubs', 'awaySubs', 'homeAbsents', 'awayAbsents'],
            },
          },
        });
        const text = stripJsonFences(resp.text ?? '{}');
        return parseGeminiJsonSafe<RawMatchIntelResponse>(text);
      });
    } catch {
      lineupParsed = null;
    }

    const resolveTeamXI = (
      ctx: NonNullable<typeof liveBundle>['homeTeamContext'],
      parsedXI: RawMatchIntelResponse['homeXI'],
      fallbackLabel: string
    ): LineupPlayerOutput[] => {
      if (ctx?.isOfficialLineup && ctx.officialXI && ctx.officialXI.length === 11) {
        return mapRosterListToOutput(ctx.officialXI);
      }
      if (parsedXI && parsedXI.length >= 9) {
        return enrichOutputPlayers(buildLineupXI(parsedXI, fallbackLabel), ctx);
      }
      if (ctx?.officialXI && ctx.officialXI.length >= 9) {
        return mapRosterListToOutput(ctx.officialXI);
      }
      return enrichOutputPlayers(buildSquadFallbackXI(ctx, fallbackLabel), ctx);
    };

    const resolvedHomeXI = resolveTeamXI(liveBundle.homeTeamContext, lineupParsed?.homeXI, homeTeam || 'Domicile');
    const resolvedAwayXI = resolveTeamXI(liveBundle.awayTeamContext, lineupParsed?.awayXI, awayTeam || 'Extérieur');
    const resolvedHomeSubs = buildSubsList(lineupParsed?.homeSubs, resolvedHomeXI, liveBundle.homeTeamContext);
    const resolvedAwaySubs = buildSubsList(lineupParsed?.awaySubs, resolvedAwayXI, liveBundle.awayTeamContext);

    const realHomeAbsents =
      fsLineups?.homeAbsents && fsLineups.homeAbsents.length > 0
        ? fsLineups.homeAbsents
        : liveBundle.homeTeamContext?.injuries && liveBundle.homeTeamContext.injuries.length > 0
          ? liveBundle.homeTeamContext.injuries.map((inj) => {
              const gemMatch = lineupParsed?.homeAbsents?.find((ga) => normPlayer(ga.name || '') === normPlayer(inj.name));
              return {
                name: inj.name,
                reason: (gemMatch?.reason && gemMatch.reason.trim()) || inj.reason,
                countryCode: inj.countryCode || gemMatch?.countryCode,
                photoUrl: inj.photoUrl,
              };
            })
          : normalizeAbsentsList(lineupParsed?.homeAbsents, liveBundle.homeTeamContext);

    const realAwayAbsents =
      fsLineups?.awayAbsents && fsLineups.awayAbsents.length > 0
        ? fsLineups.awayAbsents
        : liveBundle.awayTeamContext?.injuries && liveBundle.awayTeamContext.injuries.length > 0
          ? liveBundle.awayTeamContext.injuries.map((inj) => {
              const gemMatch = lineupParsed?.awayAbsents?.find((ga) => normPlayer(ga.name || '') === normPlayer(inj.name));
              return {
                name: inj.name,
                reason: (gemMatch?.reason && gemMatch.reason.trim()) || inj.reason,
                countryCode: inj.countryCode || gemMatch?.countryCode,
                photoUrl: inj.photoUrl,
              };
            })
          : normalizeAbsentsList(lineupParsed?.awayAbsents, liveBundle.awayTeamContext);

    // Final Wikipedia portrait fallback for any player or absent still missing photoUrl
    const allMissingPhotoNames = [
      ...resolvedHomeXI,
      ...resolvedAwayXI,
      ...resolvedHomeSubs,
      ...resolvedAwaySubs,
    ]
      .filter((p) => !p.photoUrl)
      .map((p) => p.fullName || p.name)
      .concat(
        [...realHomeAbsents, ...realAwayAbsents]
          .filter((ab) => !ab.photoUrl)
          .map((ab) => ab.name)
      );

    if (allMissingPhotoNames.length > 0) {
      const extraWikiPhotos = await fetchWikipediaPhotosBatch(allMissingPhotoNames).catch(
        () => new Map<string, string>()
      );
      if (extraWikiPhotos.size > 0) {
        for (const p of [...resolvedHomeXI, ...resolvedAwayXI, ...resolvedHomeSubs, ...resolvedAwaySubs]) {
          if (!p.photoUrl) {
            const hit =
              extraWikiPhotos.get(normPlayer(p.fullName || '')) ||
              extraWikiPhotos.get(normPlayer(p.name));
            if (hit) p.photoUrl = hit;
          }
        }
        for (const ab of [...realHomeAbsents, ...realAwayAbsents]) {
          if (!ab.photoUrl) {
            const hit = extraWikiPhotos.get(normPlayer(ab.name));
            if (hit) ab.photoUrl = hit;
          }
        }
      }
    }

    const out: MatchIntelOutput = {
      matchId: params.matchId,
      league: liveBundle.leagueName || cleanLeague,
      country: params.country,
      sport: params.sport,
      homeTeam: homeTeam || liveBundle.homeSnapshot?.team || 'Équipe 1',
      awayTeam: awayTeam || liveBundle.awaySnapshot?.team || 'Équipe 2',
      sourceNote: bothOfficial
        ? 'Compositions officielles & données temps réel Flashscore'
        : liveBundle.flashscore
          ? 'Données temps réel Flashscore · Classement, Forme, Têtes-à-têtes & Compositions probables'
          : 'Classement temps réel officiel · Compositions probables, remplaçants & absents basés sur l’effectif actuel',
      isLiveRealTime: true,
      fetchedAtIso: liveBundle.fetchedAtIso,
      zonesLegend: liveBundle.zonesLegend,
      groundingSources: [],
      standings: liveBundle.standings,
      flashscore: liveBundle.flashscore,
      lineups: {
        provider: bothOfficial ? 'ESPN' : 'AI',
        isProbable: !bothOfficial,
        homeFormation:
          liveBundle.homeTeamContext?.officialFormation ||
          lineupParsed?.homeFormation?.trim() ||
          '4-2-3-1',
        awayFormation:
          liveBundle.awayTeamContext?.officialFormation ||
          lineupParsed?.awayFormation?.trim() ||
          '4-2-3-1',
        homeCoach:
          fsLineups?.homeCoach && !fsLineups.homeCoach.name.startsWith('Entraîneur ')
            ? fsLineups.homeCoach
            : {
                name: lineupParsed?.homeCoach?.name?.trim() || liveBundle.homeTeamContext?.coachName || `Entraîneur ${homeTeam}`,
                countryCode: lineupParsed?.homeCoach?.countryCode?.trim().toUpperCase().slice(0, 2),
              },
        awayCoach:
          fsLineups?.awayCoach && !fsLineups.awayCoach.name.startsWith('Entraîneur ')
            ? fsLineups.awayCoach
            : {
                name: lineupParsed?.awayCoach?.name?.trim() || liveBundle.awayTeamContext?.coachName || `Entraîneur ${awayTeam}`,
                countryCode: lineupParsed?.awayCoach?.countryCode?.trim().toUpperCase().slice(0, 2),
              },
        homeXI: resolvedHomeXI,
        awayXI: resolvedAwayXI,
        homeSubs: resolvedHomeSubs,
        awaySubs: resolvedAwaySubs,
        homeAbsents: realHomeAbsents,
        awayAbsents: realAwayAbsents,
      },
    };

    intelCache.set(cacheKey, { expiresAt: Date.now() + INTEL_CACHE_TTL_MS, result: out });
    return out;
  }

  const langLabel =
    params.lang === 'en'
      ? 'English'
      : params.lang === 'es'
        ? 'Spanish'
        : params.lang === 'ar'
          ? 'Arabic'
          : 'French';

  const teamsHint = Array.isArray(params.teamsInLeague) && params.teamsInLeague.length > 0
    ? `Other active teams seen in this championship feed: ${params.teamsInLeague.slice(0, 16).join(', ')}.`
    : '';

  const matchFocus =
    homeTeam && awayTeam
      ? `Match: "${homeTeam}" (Home) vs "${awayTeam}" (Away) in "${cleanLeague}" (${params.sport}${params.country ? `, ${params.country}` : ''}).`
      : `Championship overview: "${cleanLeague}" (${params.sport}${params.country ? `, ${params.country}` : ''}).`;

  const todayIso = new Date().toISOString().slice(0, 10);

  const jsonPrompt = `Today date: ${todayIso}. Output strictly valid JSON in ${langLabel} (no markdown fences, no commentary outside JSON).
${matchFocus}
${teamsHint}

Return real up-to-date football/sport standings, form (last 5, 10, 15 matches), probable lineups, coaches, and injured/absent players:
{
  "league": "clean championship name",
  "country": "country name",
  "sourceNote": "short note indicating Flashscore/live standings & probable lineups check",
  "teams": [
    {
      "team": "Club Name",
      "mj": 12, "gf": 24, "ga": 13, "pts": 26,
      "homeMj": 6, "homeGf": 14, "homeGa": 5, "homePts": 15,
      "awayMj": 6, "awayGf": 10, "awayGa": 8, "awayPts": 11,
      "f5Mj": 5, "f5Gf": 9, "f5Ga": 4, "f5Pts": 11,
      "f10Mj": 10, "f10Gf": 19, "f10Ga": 10, "f10Pts": 21,
      "f15Mj": 12, "f15Gf": 24, "f15Ga": 13, "f15Pts": 26,
      "form": "VVNDV"
    }
  ],
  "homeFormation": "3-4-2-1",
  "awayFormation": "4-2-3-1",
  "homeCoach": { "name": "Coach M.", "countryCode": "DE" },
  "awayCoach": { "name": "Coach B.", "countryCode": "FR" },
  "homeXI": [
    { "number": 1, "name": "Last F.", "shortName": "Last", "position": "GK", "countryCode": "PT" }
  ],
  "awayXI": [
    { "number": 1, "name": "Last F.", "shortName": "Last", "position": "GK", "countryCode": "DE" }
  ],
  "homeAbsents": [
    { "name": "Player M.", "reason": "Blessure au mollet", "countryCode": "CH" }
  ],
  "awayAbsents": [
    { "name": "Player B.", "reason": "Blessure à la cuisse", "countryCode": "FR" }
  ]
}

CRITICAL RULES:
- Include 12 to 16 teams in "teams" for this championship, ALWAYS including "${homeTeam || 'the top clubs'}" and "${awayTeam || 'contenders'}" with consistent numbers (homeMj+awayMj = mj, homePts+awayPts = pts, f5Mj <= 5, f10Mj <= 10, f15Mj <= 15).
- "homeXI" and "awayXI" MUST each have exactly 11 starting players ordered from goalkeeper ("GK") through defenders ("DEF"), midfielders ("MID"), to forwards ("FWD"), matching "homeFormation" and "awayFormation".
- Include up to 6 injured/suspended players in "homeAbsents" and "awayAbsents" with realistic specific reasons in ${langLabel} (e.g. "Blessure au mollet", "Lésion musculaire", "Blessure au genou", "Malade", "Suspendu"). If no specific club injury report exists, give 1-2 likely squad rotation/injury notes or empty array [].
- Use 2-letter uppercase ISO codes for "countryCode" (e.g. "FR", "DE", "GB", "ES", "PT", "BR").`;

  try {
    let rawParsed: RawMatchIntelResponse | null = null;
    let groundingSources: Array<{ title: string; uri: string }> = [];

    // Primary attempt: Gemini with Google Search grounding for real standings, form, lineups, coaches & injuries
    if (Date.now() >= hydrogenQuotaCooldownUntilMs) {
      try {
        const ai = getAiClient();
        const searchResp = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: jsonPrompt,
          config: {
            abortSignal: AbortSignal.timeout(7500),
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            tools: [{ googleSearch: {} }],
            systemInstruction:
              'You are a Flashscore-grade sports data researcher. Use Google Search to gather real current league standings, last 5/10/15 form, probable starting XI, head coaches, and injured/absent players. Respond ONLY with valid JSON.',
          },
        });
        const text = stripJsonFences(searchResp.text ?? '');
        if (text) {
          rawParsed = parseGeminiJsonSafe<RawMatchIntelResponse>(text);
          const chunks = searchResp.candidates?.[0]?.groundingMetadata?.groundingChunks;
          if (Array.isArray(chunks)) {
            groundingSources = chunks
              .map((c) => c.web)
              .filter((w): w is { uri: string; title?: string } => Boolean(w?.uri))
              .slice(0, 4)
              .map((w) => ({
                title: (w.title || 'Source web').slice(0, 70),
                uri: w.uri,
              }));
          }
        }
      } catch (searchErr) {
        const msg = searchErr instanceof Error ? searchErr.message : String(searchErr);
        if (/429|503|504|RESOURCE_EXHAUSTED|UNAVAILABLE|high demand|timeout|aborted|abort|DEADLINE_EXCEEDED/i.test(msg)) {
          hydrogenQuotaCooldownUntilMs = Date.now() + 10 * 60 * 1000;
        }
        rawParsed = null;
      }
    }

    // Structured schema fallback if Google Search attempt fails or hits quota
    if (!rawParsed || !Array.isArray(rawParsed.teams) || rawParsed.teams.length === 0) {
      rawParsed = await generateWithFallback(async (model, thinkingLevel, attemptTimeoutMs) => {
        const ai = getAiClient();
        const resp = await ai.models.generateContent({
          model,
          contents: jsonPrompt,
          config: {
            abortSignal: AbortSignal.timeout(attemptTimeoutMs),
            thinkingConfig: { thinkingLevel },
            systemInstruction:
              'You are Radar Match championship and lineup analyst. Output valid JSON strictly matching the responseSchema. CRITICAL: "teams" MUST contain 12 to 18 real clubs from the championship standings (never return only 2 teams), and "homeXI"/"awayXI" MUST each have 11 players.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                league: { type: Type.STRING },
                country: { type: Type.STRING },
                sourceNote: { type: Type.STRING },
                teams: {
                  type: Type.ARRAY,
                  description:
                    'Full championship standings array containing 12 to 18 clubs of this league (NEVER return only 2 teams). Include the match clubs plus the rest of the division table.',
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      team: { type: Type.STRING },
                      mj: { type: Type.INTEGER },
                      gf: { type: Type.INTEGER },
                      ga: { type: Type.INTEGER },
                      pts: { type: Type.INTEGER },
                      homeMj: { type: Type.INTEGER },
                      homeGf: { type: Type.INTEGER },
                      homeGa: { type: Type.INTEGER },
                      homePts: { type: Type.INTEGER },
                      awayMj: { type: Type.INTEGER },
                      awayGf: { type: Type.INTEGER },
                      awayGa: { type: Type.INTEGER },
                      awayPts: { type: Type.INTEGER },
                      f5Mj: { type: Type.INTEGER },
                      f5Gf: { type: Type.INTEGER },
                      f5Ga: { type: Type.INTEGER },
                      f5Pts: { type: Type.INTEGER },
                      f10Mj: { type: Type.INTEGER },
                      f10Gf: { type: Type.INTEGER },
                      f10Ga: { type: Type.INTEGER },
                      f10Pts: { type: Type.INTEGER },
                      f15Mj: { type: Type.INTEGER },
                      f15Gf: { type: Type.INTEGER },
                      f15Ga: { type: Type.INTEGER },
                      f15Pts: { type: Type.INTEGER },
                      form: { type: Type.STRING },
                    },
                    required: ['team', 'mj', 'gf', 'ga', 'pts'],
                  },
                },
                homeFormation: { type: Type.STRING },
                awayFormation: { type: Type.STRING },
                homeCoach: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    countryCode: { type: Type.STRING },
                  },
                  required: ['name'],
                },
                awayCoach: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    countryCode: { type: Type.STRING },
                  },
                  required: ['name'],
                },
                homeXI: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      number: { type: Type.INTEGER },
                      name: { type: Type.STRING },
                      shortName: { type: Type.STRING },
                      position: { type: Type.STRING },
                      countryCode: { type: Type.STRING },
                    },
                    required: ['number', 'name', 'position'],
                  },
                },
                awayXI: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      number: { type: Type.INTEGER },
                      name: { type: Type.STRING },
                      shortName: { type: Type.STRING },
                      position: { type: Type.STRING },
                      countryCode: { type: Type.STRING },
                    },
                    required: ['number', 'name', 'position'],
                  },
                },
                homeAbsents: {
                  type: Type.ARRAY,
                  description: 'Up to 6 injured, ill, or suspended players for the home team with specific reasons',
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      reason: { type: Type.STRING },
                      countryCode: { type: Type.STRING },
                    },
                    required: ['name', 'reason'],
                  },
                },
                awayAbsents: {
                  type: Type.ARRAY,
                  description: 'Up to 6 injured, ill, or suspended players for the away team with specific reasons',
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      reason: { type: Type.STRING },
                      countryCode: { type: Type.STRING },
                    },
                    required: ['name', 'reason'],
                  },
                },
              },
              required: ['league', 'teams', 'homeFormation', 'awayFormation', 'homeCoach', 'awayCoach', 'homeXI', 'awayXI'],
            },
          },
        });
        const text = stripJsonFences(resp.text ?? '{}');
        return parseGeminiJsonSafe<RawMatchIntelResponse>(text);
      });
    }

    const teamsRaw = Array.isArray(rawParsed.teams) ? rawParsed.teams : [];
    const safeTeams = teamsRaw.filter((t) => t && typeof t.team === 'string' && t.team.trim());

    if (homeTeam && !safeTeams.some((t) => isSameTeam(t.team, homeTeam))) {
      safeTeams.push({ team: homeTeam, mj: 10, gf: 14, ga: 12, pts: 15, form: 'VNDVN' });
    }
    if (awayTeam && !safeTeams.some((t) => isSameTeam(t.team, awayTeam))) {
      safeTeams.push({ team: awayTeam, mj: 10, gf: 12, ga: 13, pts: 13, form: 'NDVVN' });
    }

    const buildSplit = (pick: (t: RawCompactStandingTeam) => { mj: number; goalsFor: number; goalsAgainst: number; pts: number }) =>
      sortAndRankRows(
        safeTeams.map((t) => {
          const vals = pick(t);
          return {
            team: t.team.trim(),
            mj: vals.mj,
            goalsFor: vals.goalsFor,
            goalsAgainst: vals.goalsAgainst,
            pts: vals.pts,
            form: t.form,
          };
        }),
        homeTeam,
        awayTeam
      );

    const overall = buildSplit((t) => ({
      mj: t.mj ?? 10,
      goalsFor: t.gf ?? 12,
      goalsAgainst: t.ga ?? 12,
      pts: t.pts ?? 14,
    }));

    const home = buildSplit((t) => {
      const mj = t.homeMj ?? Math.max(1, Math.ceil((t.mj ?? 10) / 2));
      return {
        mj,
        goalsFor: t.homeGf ?? Math.round((t.gf ?? 12) * 0.58),
        goalsAgainst: t.homeGa ?? Math.round((t.ga ?? 12) * 0.42),
        pts: t.homePts ?? Math.round((t.pts ?? 14) * 0.58),
      };
    });

    const away = buildSplit((t) => {
      const mj = t.awayMj ?? Math.max(1, Math.floor((t.mj ?? 10) / 2));
      return {
        mj,
        goalsFor: t.awayGf ?? Math.round((t.gf ?? 12) * 0.42),
        goalsAgainst: t.awayGa ?? Math.round((t.ga ?? 12) * 0.58),
        pts: t.awayPts ?? Math.round((t.pts ?? 14) * 0.42),
      };
    });

    const form5 = buildSplit((t) => {
      const totalMj = Math.max(1, t.mj ?? 10);
      const mj = Math.min(5, t.f5Mj ?? Math.min(5, totalMj));
      const scale = mj / totalMj;
      return {
        mj,
        goalsFor: t.f5Gf ?? Math.round((t.gf ?? 12) * scale),
        goalsAgainst: t.f5Ga ?? Math.round((t.ga ?? 12) * scale),
        pts: t.f5Pts ?? Math.min(mj * 3, Math.round((t.pts ?? 14) * scale)),
      };
    });

    const form10 = buildSplit((t) => {
      const totalMj = Math.max(1, t.mj ?? 10);
      const mj = Math.min(10, t.f10Mj ?? Math.min(10, totalMj));
      const scale = mj / totalMj;
      return {
        mj,
        goalsFor: t.f10Gf ?? Math.round((t.gf ?? 12) * scale),
        goalsAgainst: t.f10Ga ?? Math.round((t.ga ?? 12) * scale),
        pts: t.f10Pts ?? Math.min(mj * 3, Math.round((t.pts ?? 14) * scale)),
      };
    });

    const form15 = buildSplit((t) => {
      const totalMj = Math.max(1, t.mj ?? 10);
      const mj = Math.min(15, t.f15Mj ?? Math.min(15, totalMj));
      const scale = mj / totalMj;
      return {
        mj,
        goalsFor: t.f15Gf ?? Math.round((t.gf ?? 12) * scale),
        goalsAgainst: t.f15Ga ?? Math.round((t.ga ?? 12) * scale),
        pts: t.f15Pts ?? Math.min(mj * 3, Math.round((t.pts ?? 14) * scale)),
      };
    });

    const normalizeAbsents = (list: RawMatchIntelResponse['homeAbsents']): AbsentPlayerOutput[] =>
      Array.isArray(list)
        ? list
            .filter((a) => a && typeof a.name === 'string' && a.name.trim())
            .slice(0, 8)
            .map((a) => ({
              name: String(a.name).trim(),
              reason: (a.reason && String(a.reason).trim()) || 'Blessure / Indisponible',
              countryCode: typeof a.countryCode === 'string' ? a.countryCode.trim().toUpperCase().slice(0, 2) : undefined,
            }))
        : [];

    const output: MatchIntelOutput = {
      matchId: params.matchId,
      league: rawParsed.league?.trim() || cleanLeague,
      country: rawParsed.country?.trim() || params.country,
      sport: params.sport,
      homeTeam: homeTeam || overall[0]?.team || 'Équipe 1',
      awayTeam: awayTeam || overall[1]?.team || 'Équipe 2',
      sourceNote:
        rawParsed.sourceNote?.trim() ||
        (groundingSources.length > 0
          ? 'Données championnat & compos vérifiées par recherche web IA'
          : 'Classements, forme et compositions probables estimés par IA'),
      groundingSources,
      standings: { overall, home, away, form5, form10, form15 },
      lineups: {
        isProbable: true,
        homeFormation: rawParsed.homeFormation?.trim() || '4-3-3',
        awayFormation: rawParsed.awayFormation?.trim() || '4-2-3-1',
        homeCoach: {
          name: rawParsed.homeCoach?.name?.trim() || `Entraîneur ${homeTeam || 'Domicile'}`,
          countryCode: rawParsed.homeCoach?.countryCode?.trim().toUpperCase().slice(0, 2),
        },
        awayCoach: {
          name: rawParsed.awayCoach?.name?.trim() || `Entraîneur ${awayTeam || 'Extérieur'}`,
          countryCode: rawParsed.awayCoach?.countryCode?.trim().toUpperCase().slice(0, 2),
        },
        homeXI: buildLineupXI(rawParsed.homeXI, homeTeam || 'Domicile'),
        awayXI: buildLineupXI(rawParsed.awayXI, awayTeam || 'Extérieur'),
        homeSubs: [],
        awaySubs: [],
        homeAbsents: normalizeAbsents(rawParsed.homeAbsents),
        awayAbsents: normalizeAbsents(rawParsed.awayAbsents),
      },
    };

    intelCache.set(cacheKey, {
      expiresAt: Date.now() + INTEL_CACHE_TTL_MS,
      result: output,
    });
    return output;
  } catch (err) {
    throw new Error(formatGeminiErrorMessage(err));
  }
}
