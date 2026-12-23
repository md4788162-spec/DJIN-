import { GoogleGenAI } from '@google/genai';
import type {
  FavoriteMatchAiDigest,
  FavoritesConsolidatedSummary,
  FavoriteSummaryMatchInput,
} from '../src/types/radarMatch.ts';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('Clé GEMINI_API_KEY non configurée sur le serveur.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 20000,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const LANG_LABEL_MAP: Record<string, string> = {
  fr: 'French',
  en: 'English',
  es: 'Spanish',
  ar: 'Arabic',
};

const summaryCache = new Map<string, { expiresAt: number; summary: FavoritesConsolidatedSummary }>();
const SUMMARY_CACHE_TTL_MS = 90 * 1000;
let hydrogenCooldownUntilMs = 0;

function stripJsonFences(raw: string): string {
  return raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

function isRetryableGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /429|500|502|503|504|RESOURCE_EXHAUSTED|UNAVAILABLE|high demand|timeout|aborted|abort|DEADLINE_EXCEEDED/i.test(
    msg
  );
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function normalizeRiskTier(raw: unknown): 'faible' | 'modéré' | 'élevé' {
  const s = String(raw ?? '').toLowerCase();
  if (s.includes('élev') || s.includes('elev') || s.includes('high')) return 'élevé';
  if (s.includes('faible') || s.includes('low')) return 'faible';
  return 'modéré';
}

function formatMatchContextLine(m: FavoriteSummaryMatchInput, idx: number): string {
  const oddsParts: string[] = [];
  if (m.odds?.o1) oddsParts.push(`1=${m.odds.o1}`);
  if (m.odds?.ox) oddsParts.push(`X=${m.odds.ox}`);
  if (m.odds?.o2) oddsParts.push(`2=${m.odds.o2}`);
  if (m.odds?.o1x) oddsParts.push(`1X=${m.odds.o1x}`);
  if (m.odds?.ox2) oddsParts.push(`2X=${m.odds.ox2}`);
  if (m.odds?.o12) oddsParts.push(`12=${m.odds.o12}`);
  if (m.odds?.overOdd && m.odds?.overLine != null) {
    oddsParts.push(`Over(${m.odds.overLine})=${m.odds.overOdd}`);
  }
  if (m.odds?.underOdd && m.odds?.overLine != null) {
    oddsParts.push(`Under(${m.odds.overLine})=${m.odds.underOdd}`);
  }
  if (m.odds?.bttsYes) oddsParts.push(`BTTS+=${m.odds.bttsYes}`);

  const wpStr = m.winProb
    ? `WP(${m.winProb.p1}%/${m.winProb.px}%/${m.winProb.p2}%)`
    : 'WP=N/A';

  const statsStr =
    Array.isArray(m.statsPreview) && m.statsPreview.length > 0
      ? `Stats=[${m.statsPreview
          .slice(0, 5)
          .map((s) => `${s.label}:${s.home}-${s.away}`)
          .join(', ')}]`
      : 'Stats=N/A';

  return `${idx + 1}. matchId=${m.matchId} | status=${m.status} | ${m.sport} | ${m.league} | "${m.homeTeam}" vs "${m.awayTeam}" | time="${m.clockOrTime}" | score="${m.scoreText}" | ${wpStr} | odds=[${oddsParts.join(', ') || 'N/A'}] | ${statsStr}`;
}

async function runWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`timeout (${timeoutMs}ms)`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function generateFavoritesConsolidatedSummary(params: {
  matches: FavoriteSummaryMatchInput[];
  lang: string;
  isVip: boolean;
  fresh?: boolean;
}): Promise<FavoritesConsolidatedSummary> {
  const cleanMatches = params.matches.slice(0, 12);
  if (cleanMatches.length === 0) {
    throw new Error('Aucun match favori fourni pour le résumé consolidé.');
  }

  const cacheKey = `favsum:v1:${params.lang}:${params.isVip ? 'vip' : 'free'}:${cleanMatches
    .map((m) => `${m.matchId}:${m.status}:${m.scoreText}:${m.clockOrTime}`)
    .sort()
    .join('|')}`;

  if (!params.fresh) {
    const cached = summaryCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.summary;
    }
  }

  const ai = getAiClient();
  const langLabel = LANG_LABEL_MAP[params.lang] ?? 'French';
  const matchContextBlock = cleanMatches.map((m, idx) => formatMatchContextLine(m, idx)).join('\n');

  const schema = {
    type: 'object',
    properties: {
      headline: { type: 'string' },
      globalVerdict: { type: 'string' },
      dominantTrend: { type: 'string' },
      overallConfidence: { type: 'integer' },
      bestOpportunity: {
        type: 'object',
        properties: {
          matchId: { type: 'integer' },
          matchLabel: { type: 'string' },
          pick: { type: 'string' },
          oddsLabel: { type: 'string' },
          confidence: { type: 'integer' },
          reason: { type: 'string' },
        },
        required: ['matchId', 'matchLabel', 'pick', 'oddsLabel', 'confidence', 'reason'],
      },
      matchSummaries: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            matchId: { type: 'integer' },
            matchLabel: { type: 'string' },
            statusLabel: { type: 'string' },
            recommendedPick: { type: 'string' },
            exactScore: { type: 'string' },
            confidence: { type: 'integer' },
            riskTier: { type: 'string' },
            keyInsight: { type: 'string' },
          },
          required: [
            'matchId',
            'matchLabel',
            'statusLabel',
            'recommendedPick',
            'exactScore',
            'confidence',
            'riskTier',
            'keyInsight',
          ],
        },
      },
      suggestedCombo: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          combinedOddsEstimate: { type: 'string' },
          safetyNote: { type: 'string' },
          legs: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                matchId: { type: 'integer' },
                matchLabel: { type: 'string' },
                pick: { type: 'string' },
              },
              required: ['matchId', 'matchLabel', 'pick'],
            },
          },
        },
        required: ['title', 'combinedOddsEstimate', 'safetyNote', 'legs'],
      },
      crossRisks: {
        type: 'array',
        items: { type: 'string' },
      },
      disclaimer: { type: 'string' },
    },
    required: [
      'headline',
      'globalVerdict',
      'dominantTrend',
      'overallConfidence',
      'bestOpportunity',
      'matchSummaries',
      'suggestedCombo',
      'crossRisks',
      'disclaimer',
    ],
  };

  const prompt = `Language: ${langLabel}. Mode: ${params.isVip ? 'VIP Precision' : 'Standard'}.
Analyze ALL ${cleanMatches.length} favorited matches SIMULTANEOUSLY and produce a consolidated multi-match portfolio synthesis strictly grounded in the real odds, live scores, win probabilities, and stats below.

FAVORITED MATCHES (${cleanMatches.length}):
${matchContextBlock}

REQUIREMENTS:
1. Cover EVERY single matchId in matchSummaries (exact same matchId values, never invent IDs or matches).
2. For finished matches (status=finished), analyze the actual outcome vs expectations (recommendedPick="Résultat final: ..." and exactScore matching scoreText). For live matches, respect current score and clock.
3. bestOpportunity must spotlight the single strongest value/safety pick among the non-finished matches (or highest-signal match if all are finished).
4. suggestedCombo: build a coherent 2-to-4 leg selection from the best non-finished favorite matches (or summarize the finished matches cleanly if all are finished), with realistic combinedOddsEstimate (e.g. "3.45").
5. Keep every text field crisp, analytical, and factual in ${langLabel} (bullets <= 14 words).
6. riskTier must be strictly one of "faible", "modéré", or "élevé".`;

  const systemInstruction =
    'You are Radar Match multi-match portfolio AI analyst. Synthesize all favorited matches simultaneously into clear, calibrated, factual JSON matching the response schema. Never invent odds, scores, or match IDs not provided in input.';

  const now = Date.now();
  const deadlineMs = now + 22000;
  const attempts: Array<{ model: string; thinkingLevel: 'minimal' | 'low'; delayMs: number }> =
    now < hydrogenCooldownUntilMs
      ? [
          { model: 'gemini-helium', thinkingLevel: 'low', delayMs: 0 },
          { model: 'gemini-helium', thinkingLevel: 'minimal', delayMs: 120 },
          { model: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal', delayMs: 120 },
        ]
      : [
          { model: 'gemini-helium', thinkingLevel: 'low', delayMs: 0 },
          { model: 'gemini-4-hydrogen', thinkingLevel: 'low', delayMs: 120 },
          { model: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal', delayMs: 120 },
        ];

  let parsedRaw: Partial<FavoritesConsolidatedSummary> | null = null;
  let lastError: unknown = null;

  for (const attempt of attempts) {
    const remainingBeforeDelay = deadlineMs - Date.now();
    if (remainingBeforeDelay < 2500) break;
    if (attempt.delayMs > 0) {
      await new Promise((r) =>
        setTimeout(r, Math.min(attempt.delayMs, Math.max(0, remainingBeforeDelay - 2500)))
      );
    }
    const remainingMs = deadlineMs - Date.now();
    if (remainingMs < 2500) break;
    const attemptTimeoutMs = Math.max(2500, Math.min(13000, remainingMs - 200));

    try {
      const interaction = await runWithTimeout(
        ai.interactions.create({
          model: attempt.model,
          input: prompt,
          system_instruction: systemInstruction,
          generation_config: {
            thinking_level: attempt.thinkingLevel,
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema,
          },
          store: false,
        }),
        attemptTimeoutMs
      );

      const text = stripJsonFences(interaction.output_text ?? '');
      if (!text) {
        throw new Error('Réponse vide du modèle Gemini.');
      }
      parsedRaw = JSON.parse(text) as Partial<FavoritesConsolidatedSummary>;
      break;
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (attempt.model === 'gemini-4-hydrogen' && isRetryableGeminiError(err)) {
        hydrogenCooldownUntilMs = Date.now() + 10 * 60 * 1000;
      }
      if (!isRetryableGeminiError(err) && !/json/i.test(msg)) {
        throw err;
      }
    }
  }

  if (!parsedRaw) {
    throw lastError instanceof Error
      ? lastError
      : new Error('Impossible de générer le résumé consolidé des favoris.');
  }

  const inputById = new Map(cleanMatches.map((m) => [m.matchId, m]));
  const rawDigestById = new Map<number, Partial<FavoriteMatchAiDigest>>();
  for (const item of parsedRaw.matchSummaries ?? []) {
    const id = Number(item?.matchId);
    if (inputById.has(id) && !rawDigestById.has(id)) {
      rawDigestById.set(id, item);
    }
  }

  const matchSummaries: FavoriteMatchAiDigest[] = cleanMatches.map((m) => {
    const aiItem = rawDigestById.get(m.matchId);
    const defaultLabel = `${m.homeTeam} vs ${m.awayTeam}`;
    const defaultStatus =
      m.status === 'live'
        ? `En direct · ${m.clockOrTime} (${m.scoreText})`
        : m.status === 'finished'
          ? `Terminé · ${m.scoreText}`
          : `À venir · ${m.clockOrTime}`;

    return {
      matchId: m.matchId,
      matchLabel: String(aiItem?.matchLabel || defaultLabel).trim(),
      statusLabel: String(aiItem?.statusLabel || defaultStatus).trim(),
      recommendedPick: String(aiItem?.recommendedPick || 'Analyse cotes équilibrée').trim(),
      exactScore: String(aiItem?.exactScore || (m.status === 'finished' ? m.scoreText : '1 - 1')).trim(),
      confidence: clampInt(aiItem?.confidence, 42, 96, 68),
      riskTier: normalizeRiskTier(aiItem?.riskTier),
      keyInsight: String(
        aiItem?.keyInsight || 'Lecture fondée sur les cotes et la dynamique de rencontre.'
      ).trim(),
    };
  });

  const firstSummary = matchSummaries[0];
  const rawBest = parsedRaw.bestOpportunity;
  const bestMatchId = inputById.has(Number(rawBest?.matchId))
    ? Number(rawBest?.matchId)
    : firstSummary.matchId;
  const bestFallback = matchSummaries.find((s) => s.matchId === bestMatchId) ?? firstSummary;

  const validLegs = (parsedRaw.suggestedCombo?.legs ?? [])
    .filter((leg) => inputById.has(Number(leg?.matchId)))
    .slice(0, 5)
    .map((leg) => ({
      matchId: Number(leg.matchId),
      matchLabel: String(
        leg.matchLabel ||
          `${inputById.get(Number(leg.matchId))?.homeTeam} vs ${inputById.get(Number(leg.matchId))?.awayTeam}`
      ).trim(),
      pick: String(leg.pick || '').trim(),
    }))
    .filter((leg) => leg.pick.length > 0);

  const summary: FavoritesConsolidatedSummary = {
    headline: String(
      parsedRaw.headline || `Synthèse IA de vos ${cleanMatches.length} matchs favoris`
    ).trim(),
    globalVerdict: String(
      parsedRaw.globalVerdict ||
        `Analyse croisée de ${cleanMatches.length} rencontres sélectionnées avec hiérarchisation des risques et opportunités.`
    ).trim(),
    dominantTrend: String(parsedRaw.dominantTrend || 'Sélection multi-matchs calibrée').trim(),
    overallConfidence: clampInt(parsedRaw.overallConfidence, 45, 95, 70),
    bestOpportunity: {
      matchId: bestMatchId,
      matchLabel: String(rawBest?.matchLabel || bestFallback.matchLabel).trim(),
      pick: String(rawBest?.pick || bestFallback.recommendedPick).trim(),
      oddsLabel: String(rawBest?.oddsLabel || 'Cote marché').trim(),
      confidence: clampInt(rawBest?.confidence, 45, 96, bestFallback.confidence),
      reason: String(rawBest?.reason || bestFallback.keyInsight).trim(),
    },
    matchSummaries,
    suggestedCombo: {
      title: String(parsedRaw.suggestedCombo?.title || 'Combiné suggéré sur vos favoris').trim(),
      combinedOddsEstimate: String(parsedRaw.suggestedCombo?.combinedOddsEstimate || '—').trim(),
      safetyNote: String(
        parsedRaw.suggestedCombo?.safetyNote || 'Privilégiez des mises proportionnées au niveau de risque.'
      ).trim(),
      legs:
        validLegs.length > 0
          ? validLegs
          : matchSummaries.slice(0, Math.min(3, matchSummaries.length)).map((ms) => ({
              matchId: ms.matchId,
              matchLabel: ms.matchLabel,
              pick: ms.recommendedPick,
            })),
    },
    crossRisks:
      Array.isArray(parsedRaw.crossRisks) && parsedRaw.crossRisks.length > 0
        ? parsedRaw.crossRisks.map((r) => String(r || '').trim()).filter(Boolean).slice(0, 4)
        : ['Volatilité liée aux matchs en cours et absence de compositions officielles complètes.'],
    disclaimer: String(
      parsedRaw.disclaimer ||
        'Synthèse analytique à titre informatif uniquement ; aucun résultat sportif n’est garanti.'
    ).trim(),
  };

  summaryCache.set(cacheKey, {
    expiresAt: Date.now() + SUMMARY_CACHE_TTL_MS,
    summary,
  });

  if (summaryCache.size > 60) {
    const firstKey = summaryCache.keys().next().value;
    if (firstKey) summaryCache.delete(firstKey);
  }

  return summary;
}
