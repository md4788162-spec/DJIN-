export const OFFLINE_ERROR_MESSAGE = 'Aucune connexion internet';

export function isOfflineOrNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return isOfflineErrorText(msg);
}

export function isOfflineErrorText(msg: string | null | undefined): boolean {
  const text = String(msg ?? '').trim();
  if (!text) return false;
  return /failed to fetch|network\s*error|load failed|network request failed|internet disconnected|offline|err_internet|err_network|fetch failed|unable to connect|aucune connexion internet/i.test(
    text
  );
}

export function formatFriendlyError(err: unknown, fallback = OFFLINE_ERROR_MESSAGE): string {
  if (isOfflineOrNetworkError(err)) {
    return OFFLINE_ERROR_MESSAGE;
  }
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return fallback;
}
