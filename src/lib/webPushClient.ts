export interface PushClientStatus {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  subscribed: boolean;
  notifyDailyPicks: boolean;
  notifyResults: boolean;
  endpoint: string | null;
  subscriberCount?: number;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

async function registerPushServiceWorker(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration('/sw.js');
  if (existing) return existing;
  const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  await navigator.serviceWorker.ready;
  return reg;
}

export async function getWebPushStatus(
  headers: Record<string, string> = {}
): Promise<PushClientStatus> {
  if (!isWebPushSupported()) {
    return {
      supported: false,
      permission: 'unsupported',
      subscribed: false,
      notifyDailyPicks: true,
      notifyResults: true,
      endpoint: null,
    };
  }

  let endpoint: string | null = null;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/sw.js');
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    endpoint = sub?.endpoint ?? null;
  } catch {
    endpoint = null;
  }

  try {
    const qs = endpoint ? `?endpoint=${encodeURIComponent(endpoint)}` : '';
    const res = await fetch(`/api/push/status${qs}`, { headers });
    if (res.ok) {
      const json = (await res.json()) as {
        subscribed?: boolean;
        notifyDailyPicks?: boolean;
        notifyResults?: boolean;
        subscriberCount?: number;
      };
      return {
        supported: true,
        permission: Notification.permission,
        subscribed: Boolean(endpoint && json.subscribed),
        notifyDailyPicks: typeof json.notifyDailyPicks === 'boolean' ? json.notifyDailyPicks : true,
        notifyResults: typeof json.notifyResults === 'boolean' ? json.notifyResults : true,
        endpoint,
        subscriberCount:
          typeof json.subscriberCount === 'number' ? json.subscriberCount : undefined,
      };
    }
  } catch {
    // fallback to browser state
  }

  return {
    supported: true,
    permission: Notification.permission,
    subscribed: Boolean(endpoint),
    notifyDailyPicks: true,
    notifyResults: true,
    endpoint,
  };
}

export async function subscribeToWebPush(params: {
  headers?: Record<string, string>;
  notifyDailyPicks?: boolean;
  notifyResults?: boolean;
}): Promise<PushClientStatus> {
  if (!isWebPushSupported()) {
    throw new Error('Notifications push non prises en charge sur ce navigateur.');
  }

  const perm =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();
  if (perm !== 'granted') {
    throw new Error('Autorisez les notifications dans le navigateur pour activer les alertes push.');
  }

  const keyRes = await fetch('/api/push/public-key', { headers: params.headers ?? {} });
  if (!keyRes.ok) {
    throw new Error('Impossible de récupérer la clé push du serveur.');
  }
  const { publicKey } = (await keyRes.json()) as { publicKey: string };
  if (!publicKey) {
    throw new Error('Clé VAPID indisponible.');
  }

  const reg = await registerPushServiceWorker();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
    });
  }

  const subJson = sub.toJSON();
  const res = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(params.headers ?? {}),
    },
    body: JSON.stringify({
      subscription: {
        endpoint: sub.endpoint,
        keys: subJson.keys,
      },
      notifyDailyPicks: params.notifyDailyPicks ?? true,
      notifyResults: params.notifyResults ?? true,
    }),
  });

  if (!res.ok) {
    const errJson = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errJson.error || 'Échec de l’enregistrement push.');
  }

  const saved = (await res.json()) as {
    notifyDailyPicks: boolean;
    notifyResults: boolean;
    subscriberCount?: number;
  };

  return {
    supported: true,
    permission: Notification.permission,
    subscribed: true,
    notifyDailyPicks: saved.notifyDailyPicks,
    notifyResults: saved.notifyResults,
    endpoint: sub.endpoint,
    subscriberCount:
      typeof saved.subscriberCount === 'number' ? saved.subscriberCount : undefined,
  };
}

export async function updateWebPushPrefs(params: {
  headers?: Record<string, string>;
  notifyDailyPicks: boolean;
  notifyResults: boolean;
}): Promise<PushClientStatus> {
  return subscribeToWebPush(params);
}

export async function unsubscribeFromWebPush(
  headers: Record<string, string> = {}
): Promise<PushClientStatus> {
  if (!isWebPushSupported()) {
    return {
      supported: false,
      permission: 'unsupported',
      subscribed: false,
      notifyDailyPicks: true,
      notifyResults: true,
      endpoint: null,
    };
  }

  let endpoint: string | null = null;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/sw.js');
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) {
      endpoint = sub.endpoint;
      await sub.unsubscribe().catch(() => false);
    }
  } catch {
    // continue cleanup server-side
  }

  if (endpoint) {
    await fetch('/api/push/unsubscribe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify({ endpoint }),
    }).catch(() => undefined);
  }

  return {
    supported: true,
    permission: Notification.permission,
    subscribed: false,
    notifyDailyPicks: true,
    notifyResults: true,
    endpoint: null,
  };
}
