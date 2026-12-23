export class SessionProxyBlockedError extends Error {
  readonly status = 403;
  readonly isProxyBlock = true;

  constructor(message?: string) {
    super(
      message ||
        'Session expirée temporairement (HTTP 403). Appuyez sur « Réessayer » ou actualisez la page.'
    );
    this.name = 'SessionProxyBlockedError';
  }
}

export async function parseJsonSafe<T = Record<string, unknown>>(res: Response): Promise<T> {
  const rawText = await res.text();
  const trimmed = rawText.trim();

  if (!trimmed) {
    if (!res.ok) {
      throw new Error(`Erreur serveur (HTTP ${res.status}). Veuillez réessayer.`);
    }
    return {} as T;
  }

  if (trimmed.startsWith('<')) {
    if (res.status === 403) {
      throw new SessionProxyBlockedError();
    }
    throw new Error(
      `Le serveur met trop de temps à répondre ou redémarre (HTTP ${res.status}). Veuillez réessayer dans quelques secondes.`
    );
  }

  try {
    return JSON.parse(trimmed) as T;
  } catch {
    if (res.status === 404) {
      throw new Error(
        'Serveur API introuvable sur ce domaine (HTTP 404). Redéployez avec les routes /api configurées.'
      );
    }
    throw new Error(`Réponse serveur invalide (HTTP ${res.status}).`);
  }
}

export async function fetchWithProxyRecovery(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<{ res: Response; rawText: string }> {
  const runOnce = async () => {
    const res = await fetch(input, init);
    const rawText = await res.text();
    return { res, rawText };
  };

  let attempt = await runOnce();
  if (attempt.res.status === 403 && attempt.rawText.trim().startsWith('<')) {
    // Warm up the preview proxy session with a lightweight GET before retrying once
    await fetch('/api/health', { cache: 'no-store', credentials: 'same-origin' }).catch(() => null);
    await new Promise((r) => setTimeout(r, 350));
    attempt = await runOnce();
  }
  return attempt;
}

export async function parseResponseTextSafe<T = Record<string, unknown>>(
  res: Response,
  rawText: string
): Promise<T> {
  const trimmed = rawText.trim();

  if (!trimmed) {
    if (!res.ok) {
      throw new Error(`Erreur serveur (HTTP ${res.status}). Veuillez réessayer.`);
    }
    return {} as T;
  }

  if (trimmed.startsWith('<')) {
    if (res.status === 403) {
      throw new SessionProxyBlockedError();
    }
    throw new Error(
      `Le serveur met trop de temps à répondre ou redémarre (HTTP ${res.status}). Veuillez réessayer dans quelques secondes.`
    );
  }

  try {
    return JSON.parse(trimmed) as T;
  } catch {
    if (res.status === 404) {
      throw new Error(
        'Serveur API introuvable sur ce domaine (HTTP 404). Redéployez avec les routes /api configurées.'
      );
    }
    throw new Error(`Réponse serveur invalide (HTTP ${res.status}).`);
  }
}
