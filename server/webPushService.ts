import * as webpush from 'web-push';
import {
  getPushMeta,
  getStoredVapidKeys,
  listPushSubscriptions,
  listVipHistoryEntries,
  removePushSubscriptionsByIds,
  saveStoredVapidKeys,
  setPushMeta,
  type VapidKeysRecord,
  type VipEliteDailyPackRecord,
} from './radarStore.ts';

let configured = false;

function resolveVapidKeys(): VapidKeysRecord {
  const envPublic = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPrivate = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const envSubject = (process.env.VAPID_SUBJECT || 'mailto:contact@radarmatch.app').trim();

  if (envPublic && envPrivate) {
    return {
      publicKey: envPublic,
      privateKey: envPrivate,
      subject: envSubject,
    };
  }

  const stored = getStoredVapidKeys();
  if (stored?.publicKey && stored?.privateKey) {
    return stored;
  }

  const generated = webpush.generateVAPIDKeys();
  return saveStoredVapidKeys({
    publicKey: generated.publicKey,
    privateKey: generated.privateKey,
    subject: envSubject,
  });
}

function ensureConfigured(): VapidKeysRecord {
  const keys = resolveVapidKeys();
  if (!configured) {
    webpush.setVapidDetails(keys.subject, keys.publicKey, keys.privateKey);
    configured = true;
  }
  return keys;
}

export function getPublicVapidKey(): string {
  return ensureConfigured().publicKey;
}

export function isValidPushEndpoint(endpoint: string): boolean {
  try {
    const parsed = new URL(endpoint);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      host.endsWith('.local')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export interface PushBroadcastResult {
  sent: number;
  failed: number;
  pruned: number;
  totalTargets: number;
  skipped?: string;
}

export async function sendWebPushBroadcast(params: {
  kind: 'daily' | 'results' | 'test';
  title: string;
  body: string;
  url: string;
  tag: string;
  onlySubscriptionId?: string;
}): Promise<PushBroadcastResult> {
  ensureConfigured();
  const all = listPushSubscriptions();
  const targets = all.filter((sub) => {
    if (!isValidPushEndpoint(sub.endpoint)) return false;
    if (params.onlySubscriptionId) return sub.id === params.onlySubscriptionId;
    if (params.kind === 'daily') return sub.notifyDailyPicks;
    if (params.kind === 'results') return sub.notifyResults;
    return true;
  });

  if (targets.length === 0) {
    return { sent: 0, failed: 0, pruned: 0, totalTargets: 0 };
  }

  const payload = JSON.stringify({
    title: params.title,
    body: params.body,
    icon: '/assets/aistudio/IMG_20261202_041656_415_02936184.jpg',
    badge: '/assets/aistudio/IMG_20261202_041656_415_02936184.jpg',
    tag: params.tag,
    renotify: true,
    url: params.url,
  });

  let sent = 0;
  let failed = 0;
  const deadIds: string[] = [];

  await Promise.allSettled(
    targets.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.keys.p256dh,
              auth: sub.keys.auth,
            },
          },
          payload,
          { TTL: 3600 }
        );
        sent += 1;
      } catch (err) {
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          deadIds.push(sub.id);
        } else {
          failed += 1;
        }
      }
    })
  );

  const pruned = removePushSubscriptionsByIds(deadIds);
  return { sent, failed, pruned, totalTargets: targets.length };
}

export function buildDailyPackPushCopy(pack: VipEliteDailyPackRecord | null): {
  title: string;
  body: string;
  url: string;
  tag: string;
} {
  const totalMatches = pack?.picks?.length ?? 0;
  const extras: string[] = [];
  if ((pack?.firstHalfZeroZeroPicks?.length ?? 0) > 0) extras.push('1ère MT');
  if ((pack?.highExactScorePicks?.length ?? 0) > 0) extras.push('Scores Exacts');
  if ((pack?.yellowCardsSpecialPicks?.length ?? 0) > 0) extras.push('Cartons');
  if ((pack?.foulsSpecialPicks?.length ?? 0) > 0) extras.push('Fautes');
  if ((pack?.cornersSpecialPicks?.length ?? 0) > 0) extras.push('Corners');

  const body =
    totalMatches > 0
      ? `${totalMatches} matchs prêts${extras.length > 0 ? ` · ${extras.join(', ')}` : ''}. Ouvrez VIP Élite.`
      : 'Les nouveaux pronostics VIP Élite du jour sont disponibles.';

  return {
    title: 'VIP Élite · Pronostics du jour',
    body,
    url: '/?tab=vip',
    tag: `vip-elite-daily-${pack?.dateKey ?? new Date().toISOString().slice(0, 10)}`,
  };
}

export function buildResultsPushCopy(dateKey: string): {
  title: string;
  body: string;
  url: string;
  tag: string;
  won: number;
  lost: number;
  cancelled: number;
  totalFinished: number;
} {
  const finished = listVipHistoryEntries(350).filter(
    (e) => e.dateKey === dateKey && e.status !== 'pending'
  );
  let won = 0;
  let lost = 0;
  let cancelled = 0;
  for (const e of finished) {
    if (e.status === 'won') won += 1;
    else if (e.status === 'lost') lost += 1;
    else if (e.status === 'cancelled') cancelled += 1;
  }
  const settled = won + lost;
  const winRate = settled > 0 ? Math.round((won / settled) * 100) : 0;

  const body =
    finished.length > 0
      ? `${won} gagné${won > 1 ? 's' : ''} · ${lost} perdu${lost > 1 ? 's' : ''}${
          settled > 0 ? ` (${winRate}%)` : ''
        } sur les matchs terminés du jour.`
      : 'Consultez les derniers résultats enregistrés dans l’historique VIP Élite.';

  return {
    title: 'VIP Élite · Résultats du jour',
    body,
    url: '/?tab=vip&view=history',
    tag: `vip-elite-results-${dateKey}`,
    won,
    lost,
    cancelled,
    totalFinished: finished.length,
  };
}

export async function notifyVipEliteDailyPublished(
  pack: VipEliteDailyPackRecord,
  force = false
): Promise<PushBroadcastResult> {
  if (!pack || pack.status !== 'ready' || pack.picks.length === 0) {
    return { sent: 0, failed: 0, pruned: 0, totalTargets: 0, skipped: 'empty_pack' };
  }
  const meta = getPushMeta();
  if (!force && meta.lastDailyDateKey === pack.dateKey) {
    return { sent: 0, failed: 0, pruned: 0, totalTargets: 0, skipped: 'already_sent_today' };
  }
  const copy = buildDailyPackPushCopy(pack);
  const result = await sendWebPushBroadcast({ kind: 'daily', ...copy });
  if (result.sent > 0 || result.totalTargets === 0) {
    setPushMeta({ lastDailyDateKey: pack.dateKey });
  }
  return result;
}

export async function notifyDailyResultsSettled(
  dateKey: string,
  force = false
): Promise<PushBroadcastResult> {
  const copy = buildResultsPushCopy(dateKey);
  if (!force && copy.totalFinished === 0) {
    return { sent: 0, failed: 0, pruned: 0, totalTargets: 0, skipped: 'no_finished' };
  }
  const resultsKey = `${dateKey}:${copy.won}:${copy.lost}:${copy.cancelled}`;
  const meta = getPushMeta();
  if (!force && meta.lastResultsKey === resultsKey) {
    return { sent: 0, failed: 0, pruned: 0, totalTargets: 0, skipped: 'already_sent_same_counts' };
  }
  const result = await sendWebPushBroadcast({
    kind: 'results',
    title: copy.title,
    body: copy.body,
    url: copy.url,
    tag: copy.tag,
  });
  if (result.sent > 0 || result.totalTargets === 0) {
    setPushMeta({ lastResultsKey: resultsKey });
  }
  return result;
}
