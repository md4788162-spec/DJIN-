export type AiEngineId = 'auto' | 'server' | 'gemini' | 'claude' | 'chatgpt';

export interface AiEngineDescriptor {
  id: AiEngineId;
  label: string;
  shortLabel: string;
  configured: boolean;
  isFreeTier: boolean;
  modelLabel: string;
  description: string;
}

export function normalizeAiEngineId(raw: unknown): AiEngineId {
  const s = String(raw ?? 'auto').toLowerCase().trim();
  if (s === 'server' || s === 'serveur' || s === 'vercel' || s === 'stats' || s === 'math') return 'server';
  if (s === 'gemini') return 'gemini';
  if (s === 'claude' || s === 'anthropic') return 'claude';
  if (s === 'chatgpt' || s === 'openai' || s === 'gpt') return 'chatgpt';
  return 'auto';
}

export function getGeminiApiKey(): string {
  return (
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_GENAI_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim() ||
    ''
  );
}

export function getClaudeApiKey(): string {
  return (
    process.env.ANTHROPIC_API_KEY?.trim() ||
    process.env.CLAUDE_API_KEY?.trim() ||
    ''
  );
}

export function getChatGptApiKey(): string {
  return (
    process.env.OPENAI_API_KEY?.trim() ||
    process.env.CHATGPT_API_KEY?.trim() ||
    ''
  );
}

export function isValidClaudeKeyFormat(key: string): boolean {
  return key.startsWith('sk-ant-') && key.length >= 25;
}

export function isValidChatGptKeyFormat(key: string): boolean {
  return key.startsWith('sk-') && !key.startsWith('sk-ant-') && key.length >= 25;
}

const DEFAULT_CLAUDE_MODELS = [
  'claude-sonnet-4-20250514',
  'claude-3-7-sonnet-20250219',
  'claude-3-5-sonnet-20241022',
  'claude-3-5-haiku-20241022',
];

const DEFAULT_OPENAI_MODELS = ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4o'];

function extractSafeProviderError(rawBody: string): { code: string; message: string } {
  try {
    const parsed = JSON.parse(rawBody) as {
      error?: { type?: string; code?: string; message?: string };
      message?: string;
    };
    const code = String(parsed.error?.code || parsed.error?.type || '').trim();
    const message = String(parsed.error?.message || parsed.message || '').trim();
    return {
      code: code.slice(0, 80),
      message: message.replace(/sk-[a-zA-Z0-9_-]+/g, '[redacted]').slice(0, 220),
    };
  } catch {
    return {
      code: '',
      message: rawBody.replace(/sk-[a-zA-Z0-9_-]+/g, '[redacted]').trim().slice(0, 220),
    };
  }
}

export function formatProviderHttpError(
  provider: 'Claude' | 'ChatGPT',
  status: number,
  code: string,
  message: string
): string {
  const combined = `${code} ${message}`.toLowerCase();
  const envName = provider === 'Claude' ? 'ANTHROPIC_API_KEY' : 'OPENAI_API_KEY';

  if (
    /credit balance is too low|insufficient_quota|billing|exceeded your current quota|out of credits/i.test(
      combined
    )
  ) {
    return provider === 'Claude'
      ? 'Votre compte Anthropic Claude n’a plus de crédits API (crédit insuffisant). Rechargez la facturation sur console.anthropic.com ou utilisez IA Gratuit / Gemini.'
      : 'Votre compte OpenAI ChatGPT n’a plus de crédits API (quota insuffisant). Activez la facturation sur platform.openai.com ou utilisez IA Gratuit / Gemini.';
  }

  if (status === 401 || /invalid_api_key|authentication_error|invalid x-api-key|incorrect api key/i.test(combined)) {
    return provider === 'Claude'
      ? `La clé ${envName} est invalide (elle doit commencer par « sk-ant- »). Vérifiez-la dans Paramètres > Secrets ou utilisez IA Gratuit / Gemini.`
      : `La clé ${envName} est invalide (elle doit commencer par « sk- »). Vérifiez-la dans Paramètres > Secrets ou utilisez IA Gratuit / Gemini.`;
  }

  if (status === 403 || /permission_error|permission denied|not supported in your country|unsupported_country/i.test(combined)) {
    return `${provider} a refusé l’accès (HTTP 403 : autorisation de clé ou restriction régionale). Vérifiez votre compte ${provider} ou utilisez IA Gratuit / Gemini.`;
  }

  if (status === 429 || /rate_limit/i.test(combined)) {
    return `Limite de requêtes ${provider} atteinte temporairement (429). Réessayez dans quelques secondes ou utilisez IA Gratuit / Gemini.`;
  }

  if (status === 404 || /model_not_found|not_found_error/i.test(combined)) {
    return `Modèle ${provider} indisponible pour cette clé API. Vérifiez votre compte ${provider} ou utilisez IA Gratuit / Gemini.`;
  }

  if (status >= 500) {
    return `Les serveurs ${provider} connaissent un pic temporaire (HTTP ${status}). Réessayez dans quelques secondes ou utilisez IA Gratuit / Gemini.`;
  }

  return `${provider} indisponible (HTTP ${status}${message ? ` : ${message}` : ''}).`;
}

export function getAvailableAiEngines(): AiEngineDescriptor[] {
  const geminiKey = getGeminiApiKey();
  const claudeKey = getClaudeApiKey();
  const openaiKey = getChatGptApiKey();

  const hasGemini = geminiKey.length > 0;
  const hasClaude = isValidClaudeKeyFormat(claudeKey);
  const hasChatGpt = isValidChatGptKeyFormat(openaiKey);

  const claudeInvalid = claudeKey.length > 0 && !hasClaude;
  const chatgptInvalid = openaiKey.length > 0 && !hasChatGpt;

  const claudeModel = process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_CLAUDE_MODELS[0];
  const openaiModel = process.env.OPENAI_MODEL?.trim() || DEFAULT_OPENAI_MODELS[0];

  const activeNames = [
    hasGemini ? 'Gemini' : null,
    hasClaude ? 'Claude' : null,
    hasChatGpt ? 'ChatGPT' : null,
  ].filter((x): x is string => Boolean(x));

  return [
    {
      id: 'server',
      label: 'Moteur Serveur (Stats & Cotes)',
      shortLabel: 'Moteur Serveur',
      configured: true,
      isFreeTier: true,
      modelLabel: 'Serveur · Poisson & Cotes',
      description: 'Moteur Serveur intégré (Cotes 1xBet, Poisson, Flashscore) — actif sans clé API sur Vercel et serveur.',
    },
    {
      id: 'auto',
      label: 'IA Gratuit (Multi-moteur)',
      shortLabel: 'IA Gratuit',
      configured: true,
      isFreeTier: true,
      modelLabel:
        activeNames.length > 0
          ? `${activeNames.join(' + ')} + Moteur Serveur`
          : 'Moteur Serveur',
      description:
        activeNames.length > 0
          ? 'Sélection automatique du moteur le plus rapide disponible (avec secours Moteur Serveur)'
          : 'Moteur Serveur actif automatiquement sans clé API (Cotes 1xBet, Poisson, Flashscore).',
    },
    {
      id: 'gemini',
      label: 'Intelligence Artificielle Gemini',
      shortLabel: 'Gemini IA',
      configured: hasGemini,
      isFreeTier: true,
      modelLabel: 'Gemini Helium (Interactions API)',
      description: hasGemini
        ? 'Analyse complète par Intelligence Artificielle Google Gemini (H2H, Stats, Classement & Forme).'
        : 'Clé GEMINI_API_KEY manquante sur ce serveur (Paramètres > Secrets).',
    },
    {
      id: 'claude',
      label: 'Claude',
      shortLabel: 'Claude',
      configured: hasClaude,
      isFreeTier: false,
      modelLabel: claudeModel,
      description: hasClaude
        ? 'Analyse Anthropic Claude active'
        : claudeInvalid
          ? 'Clé ANTHROPIC_API_KEY invalide : remplacez-la par une vraie clé « sk-ant-... » (console.anthropic.com) dans Paramètres > Secrets.'
          : 'Ajoutez ANTHROPIC_API_KEY (« sk-ant-... ») dans Paramètres > Secrets.',
    },
    {
      id: 'chatgpt',
      label: 'ChatGPT',
      shortLabel: 'ChatGPT',
      configured: hasChatGpt,
      isFreeTier: false,
      modelLabel: openaiModel,
      description: hasChatGpt
        ? 'Analyse OpenAI ChatGPT active'
        : chatgptInvalid
          ? 'Clé OPENAI_API_KEY invalide : remplacez-la par une vraie clé « sk-... » (platform.openai.com) dans Paramètres > Secrets.'
          : 'Ajoutez OPENAI_API_KEY (« sk-... ») dans Paramètres > Secrets.',
    },
  ];
}

export function stripMarkdownJsonFences(raw: string): string {
  return raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

function buildCompactJsonContractHint(schema?: Record<string, unknown>): string {
  if (!schema) return '';
  try {
    const props = (schema as { properties?: Record<string, unknown> }).properties;
    if (!props || typeof props !== 'object') return '';
    const keys = Object.keys(props);
    return `\n\nREQUIRED TOP-LEVEL JSON KEYS (output every key strictly matching types): ${keys.join(', ')}. Ensure possibleScores has 2 items {score, confidence, note}; mtFinPossible has {pick, scorePair, confidence}; marketConfidences has {oneXTwoConfidence, doubleChanceConfidence, firstHalfConfidence, totalGoalsConfidence, bttsConfidence, handicapConfidence, cornersConfidence, yellowCardsConfidence, foulsConfidence}; goalProjection has {over05, over15, over25, over35, bttsYes}; actionZones has {home:{leftWing,center,rightWing}, away:{leftWing,center,rightWing}}; standingsFormAnalysis has {leagueName, home:{team,rank,matchesPlayed,points,goalsFor,goalsAgainst,form5,form10Pts,form15Pts,homeOrAwayNote}, away:{...}, verdict}; riskAssessment has {confidenceTier, confidenceJustification, numericEstimate, providedData, missingDataLimits, favorableFactors, unfavorableFactors, plausibleAlternativeScenario, sourcesUsed, disclaimer}; aiValueAnalysis has {valueRating, impliedProbability, bookmakerProbability, edgePercentage, recommendedStake, valueComment}; keyDuel has {title, summary, xFactors}; absencesImpact has {homeSummary, awaySummary, impactLevel}; styleAndTempo has {tempoLabel, homeStyle, awayStyle, pressingHome, pressingAway, directPlayHome, directPlayAway}; weatherAnalysis has {condition, temperatureC, windKmh, pitchImpact}; sigmaRadar has 6 items {axis, home, away}; strengthComparison has 5 items {label, home, away}; goalTiming has 6 items {interval, homeProb, awayProb}; goalTypes has 3 items {label, pct}; headToHeadLast5 has 5 items {date, homeTeam, awayTeam, score, winner, note}.`;
  } catch {
    return '';
  }
}

export async function callClaudeForJson(params: {
  systemInstruction: string;
  prompt: string;
  signal: AbortSignal;
  responseSchema?: Record<string, unknown>;
}): Promise<{ text: string; engineLabel: string }> {
  const apiKey = getClaudeApiKey();
  if (!apiKey) {
    throw new Error(
      'CLAUDE_NOT_CONFIGURED: Claude n’est pas encore activé sur le serveur. Ajoutez ANTHROPIC_API_KEY dans Paramètres > Secrets ou utilisez IA Gratuit / Gemini.'
    );
  }
  const preferred = process.env.ANTHROPIC_MODEL?.trim();
  const candidates = preferred
    ? [preferred, ...DEFAULT_CLAUDE_MODELS.filter((m) => m !== preferred)]
    : DEFAULT_CLAUDE_MODELS;
  const schemaHint = buildCompactJsonContractHint(params.responseSchema);

  let lastErrorMsg = '';
  for (const model of candidates) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: params.signal,
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: 4096,
        system: `${params.systemInstruction} Respond strictly with a single valid JSON object matching every requested field. Do not include markdown fences or commentary.`,
        messages: [{ role: 'user', content: `${params.prompt}${schemaHint}` }],
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const { code, message } = extractSafeProviderError(errText);
      const friendly = formatProviderHttpError('Claude', res.status, code, message);
      console.warn(`[aiProviders] Claude HTTP ${res.status} (${model}):`, code, message);
      lastErrorMsg = `CLAUDE_API_ERROR: ${friendly}`;
      if (res.status === 404 || /not_found_error|model/i.test(code)) {
        continue;
      }
      throw new Error(lastErrorMsg);
    }

    const data = (await res.json()) as {
      content?: Array<{ type?: string; text?: string }>;
    };
    const text = (data.content ?? [])
      .filter((block) => block.type === 'text' && typeof block.text === 'string')
      .map((block) => block.text ?? '')
      .join('')
      .trim();

    if (!text) {
      throw new Error('CLAUDE_API_ERROR: Réponse vide reçue depuis Claude.');
    }

    return { text: stripMarkdownJsonFences(text), engineLabel: 'Claude' };
  }

  throw new Error(lastErrorMsg || 'CLAUDE_API_ERROR: Aucun modèle Claude accessible pour cette clé.');
}

export async function callChatGptForJson(params: {
  systemInstruction: string;
  prompt: string;
  signal: AbortSignal;
  responseSchema?: Record<string, unknown>;
}): Promise<{ text: string; engineLabel: string }> {
  const apiKey = getChatGptApiKey();
  if (!apiKey) {
    throw new Error(
      'CHATGPT_NOT_CONFIGURED: ChatGPT n’est pas encore activé sur le serveur. Ajoutez OPENAI_API_KEY dans Paramètres > Secrets ou utilisez IA Gratuit / Gemini.'
    );
  }
  const preferred = process.env.OPENAI_MODEL?.trim();
  const candidates = preferred
    ? [preferred, ...DEFAULT_OPENAI_MODELS.filter((m) => m !== preferred)]
    : DEFAULT_OPENAI_MODELS;
  const schemaHint = buildCompactJsonContractHint(params.responseSchema);

  let lastErrorMsg = '';
  for (const model of candidates) {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      signal: params.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: `${params.systemInstruction} Output strictly valid JSON matching every requested field.`,
          },
          { role: 'user', content: `${params.prompt}${schemaHint}` },
        ],
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const { code, message } = extractSafeProviderError(errText);
      const friendly = formatProviderHttpError('ChatGPT', res.status, code, message);
      console.warn(`[aiProviders] ChatGPT HTTP ${res.status} (${model}):`, code, message);
      lastErrorMsg = `CHATGPT_API_ERROR: ${friendly}`;
      if (res.status === 404 || /model_not_found/i.test(code)) {
        continue;
      }
      throw new Error(lastErrorMsg);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = (data.choices?.[0]?.message?.content ?? '').trim();
    if (!text) {
      throw new Error('CHATGPT_API_ERROR: Réponse vide reçue depuis ChatGPT.');
    }

    return { text: stripMarkdownJsonFences(text), engineLabel: 'ChatGPT' };
  }

  throw new Error(lastErrorMsg || 'CHATGPT_API_ERROR: Aucun modèle ChatGPT accessible pour cette clé.');
}
