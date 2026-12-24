import firebaseConfig from '../../firebase-applet-config.json';
import vipHistoryArchiveRaw from '../data/vipHistoryArchive.json';
import {
  isTransientFirestoreOfflineError,
} from '../firebase';
import type {
  VipHistoryApiResponse,
  VipHistoryCategory,
  VipHistoryEntry,
  VipHistoryStatus,
} from '../types/radarMatch';

const VALID_CATEGORIES = new Set<VipHistoryCategory>([
  'safe',
  'exact',
  'first_half',
  'top5',
  'fifa',
  'signal',
  'free',
  'elite',
  'yellow_cards',
  'fouls',
  'corners',
]);

const VALID_FINISHED_STATUSES = new Set<VipHistoryStatus>(['won', 'lost', 'cancelled']);

const PROJECT_ID = String((firebaseConfig as { projectId?: string }).projectId || '').trim();
const DATABASE_ID =
  String((firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId || '').trim() ||
  'ai-studio-livefeed1x-a0be2da8-850d-410f-899d-8c2b6f44fb53';

function getFirestoreRestBase(): string {
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(PROJECT_ID)}/databases/${encodeURIComponent(DATABASE_ID)}/documents`;
}

type FirestoreRestValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { timestampValue: string }
  | { nullValue: null };

interface FirestoreRestDoc {
  name?: string;
  fields?: Record<string, FirestoreRestValue>;
}

function fromRestValue(v: FirestoreRestValue | undefined): unknown {
  if (!v) return undefined;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  return undefined;
}

function fromRestDoc(doc: FirestoreRestDoc): { id: string; data: Record<string, unknown> } | null {
  if (!doc.name || !doc.fields) return null;
  const parts = doc.name.split('/');
  const id = parts[parts.length - 1] || '';
  if (!id) return null;
  const data: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc.fields)) {
    data[k] = fromRestValue(v);
  }
  return { id, data };
}

function toRestFields(obj: Record<string, unknown>): Record<string, FirestoreRestValue> {
  const out: Record<string, FirestoreRestValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    if (v === null) {
      out[k] = { nullValue: null };
    } else if (typeof v === 'string') {
      out[k] = { stringValue: v };
    } else if (typeof v === 'boolean') {
      out[k] = { booleanValue: v };
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      if (Number.isInteger(v)) {
        out[k] = { integerValue: String(v) };
      } else {
        out[k] = { doubleValue: v };
      }
    }
  }
  return out;
}

export function sanitizeVipHistoryDocId(rawId: string): string {
  const cleaned = String(rawId || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  return (cleaned || 'entry').slice(0, 128);
}

function clampStr(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function isSafeDateKey(raw: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(raw);
}

function toHistoryEntry(docId: string, x: Record<string, unknown>): VipHistoryEntry | null {
  const status = String(x.status ?? '') as VipHistoryStatus;
  if (!VALID_FINISHED_STATUSES.has(status)) return null;
  const dateKey = clampStr(x.dateKey, 10);
  if (!isSafeDateKey(dateKey)) return null;
  const rawCategory = String(x.category ?? 'elite') as VipHistoryCategory;
  const category: VipHistoryCategory = VALID_CATEGORIES.has(rawCategory) ? rawCategory : 'elite';
  const kickoff = Number(x.kickoffUnix);
  return {
    id: docId,
    dateKey,
    matchId: Number(x.matchId || 0),
    sportId: Number(x.sportId || 1),
    category,
    categoryLabel: clampStr(x.categoryLabel, 60) || 'VIP Élite',
    league: clampStr(x.league, 160),
    homeTeam: clampStr(x.homeTeam, 120),
    awayTeam: clampStr(x.awayTeam, 120),
    homeLogo: x.homeLogo ? clampStr(x.homeLogo, 300) : null,
    awayLogo: x.awayLogo ? clampStr(x.awayLogo, 300) : null,
    kickoffUnix: Number.isFinite(kickoff) && kickoff > 0 ? kickoff : null,
    marketCategory: clampStr(x.marketCategory, 100),
    selection: clampStr(x.selection, 160),
    ...(x.secondarySelection
      ? { secondarySelection: clampStr(x.secondarySelection, 80) }
      : {}),
    odds: Math.max(1, Math.min(1000, Number(x.odds || 1))),
    confidence: Math.max(0, Math.min(100, Number(x.confidence || 0))),
    status,
    finalScore: clampStr(x.finalScore, 60),
    ...(x.halfTimeScore ? { halfTimeScore: clampStr(x.halfTimeScore, 40) } : {}),
    publishedAt: clampStr(x.publishedAt, 60) || new Date().toISOString(),
    settledAt: x.settledAt ? clampStr(x.settledAt, 60) : null,
  };
}

export async function loadFirestorePublicSignals(): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  if (!PROJECT_ID || !DATABASE_ID) return [];
  try {
    const res = await fetch(`${getFirestoreRestBase()}:runQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'signals' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'isPublic' },
              op: 'EQUAL',
              value: { booleanValue: true },
            },
          },
          limit: 50,
        },
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{ document?: FirestoreRestDoc }>;
    const out: Array<{ id: string; data: Record<string, unknown> }> = [];
    for (const row of rows) {
      if (!row?.document) continue;
      const parsed = fromRestDoc(row.document);
      if (parsed) out.push(parsed);
    }
    return out;
  } catch {
    return [];
  }
}

export async function loadFirestoreVipHistory(): Promise<{
  entries: VipHistoryEntry[];
  docIds: Set<string>;
}> {
  if (!PROJECT_ID || !DATABASE_ID) {
    return { entries: [], docIds: new Set<string>() };
  }
  try {
    // Use Firestore HTTPS REST API so iframes/proxies never stall on WebChannel streaming
    const res = await fetch(`${getFirestoreRestBase()}:runQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'vipHistory' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'status' },
              op: 'IN',
              value: {
                arrayValue: {
                  values: [
                    { stringValue: 'won' },
                    { stringValue: 'lost' },
                    { stringValue: 'cancelled' },
                  ],
                },
              },
            },
          },
          limit: 250,
        },
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      return { entries: [], docIds: new Set<string>() };
    }
    const rows = (await res.json()) as Array<{ document?: FirestoreRestDoc }>;
    const entries: VipHistoryEntry[] = [];
    const docIds = new Set<string>();
    for (const row of rows) {
      if (!row?.document) continue;
      const docObj = fromRestDoc(row.document);
      if (!docObj) continue;
      docIds.add(docObj.id);
      const parsed = toHistoryEntry(docObj.id, docObj.data);
      if (parsed) entries.push(parsed);
    }
    return { entries, docIds };
  } catch (err) {
    if (isTransientFirestoreOfflineError(err)) {
      return { entries: [], docIds: new Set<string>() };
    }
    return { entries: [], docIds: new Set<string>() };
  }
}

export async function syncFinishedVipHistoryToFirestore(params: {
  entries: VipHistoryEntry[];
  existingDocIds: Set<string>;
  adminUid: string;
  idToken: string;
}): Promise<number> {
  const { entries, existingDocIds, adminUid, idToken } = params;
  if (!PROJECT_ID || !DATABASE_ID) return 0;
  if (!adminUid || !/^[a-zA-Z0-9_-]{1,128}$/.test(adminUid)) return 0;
  if (!idToken || idToken.startsWith('admphone.')) return 0;

  const allMissing = entries
    .filter((entry) => VALID_FINISHED_STATUSES.has(entry.status))
    .map((entry) => ({ entry, docId: sanitizeVipHistoryDocId(entry.id) }))
    .filter(({ docId, entry }) => {
      if (existingDocIds.has(docId)) return false;
      return isSafeDateKey(entry.dateKey);
    });

  if (allMissing.length === 0) return 0;

  const docRoot = `projects/${encodeURIComponent(PROJECT_ID)}/databases/${encodeURIComponent(DATABASE_ID)}/documents`;
  const commitUrl = `${getFirestoreRestBase()}:commit`;

  let syncedTotal = 0;
  for (let i = 0; i < allMissing.length; i += 40) {
    const batch = allMissing.slice(i, i + 40);
    const writes = batch.map(({ entry, docId }) => {
      const category: VipHistoryCategory = VALID_CATEGORIES.has(entry.category)
        ? entry.category
        : 'elite';
      const odds = Number.isFinite(entry.odds) ? Math.max(1, Math.min(1000, entry.odds)) : 1;
      const confidence = Number.isFinite(entry.confidence)
        ? Math.max(0, Math.min(100, entry.confidence))
        : 0;
      const payload: Record<string, unknown> = {
        id: docId,
        dateKey: entry.dateKey,
        matchId: Number(entry.matchId || 0),
        sportId: Number(entry.sportId || 1),
        category,
        categoryLabel: clampStr(entry.categoryLabel, 60) || 'VIP Élite',
        league: clampStr(entry.league, 160) || 'Compétition',
        homeTeam: clampStr(entry.homeTeam, 120) || 'Équipe 1',
        awayTeam: clampStr(entry.awayTeam, 120) || 'Équipe 2',
        marketCategory: clampStr(entry.marketCategory, 100) || 'Marché',
        selection: clampStr(entry.selection, 160) || '—',
        odds,
        confidence,
        status: entry.status,
        finalScore: clampStr(entry.finalScore, 60),
        publishedAt: clampStr(entry.publishedAt, 60) || new Date().toISOString(),
        settledAt: clampStr(entry.settledAt, 60) || new Date().toISOString(),
        createdBy: adminUid,
      };
      if (entry.homeLogo) payload.homeLogo = clampStr(entry.homeLogo, 300);
      if (entry.awayLogo) payload.awayLogo = clampStr(entry.awayLogo, 300);
      if (typeof entry.kickoffUnix === 'number' && Number.isFinite(entry.kickoffUnix)) {
        payload.kickoffUnix = entry.kickoffUnix;
      }
      if (entry.secondarySelection) {
        payload.secondarySelection = clampStr(entry.secondarySelection, 80);
      }
      if (entry.halfTimeScore) {
        payload.halfTimeScore = clampStr(entry.halfTimeScore, 40);
      }

      const docName = `${docRoot}/vipHistory/${encodeURIComponent(docId)}`;
      return {
        update: {
          name: docName,
          fields: toRestFields(payload),
        },
        updateTransforms: [
          { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
        currentDocument: { exists: false },
      };
    });

    try {
      const res = await fetch(commitUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ writes }),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) break;
      for (const { docId } of batch) {
        existingDocIds.add(docId);
      }
      syncedTotal += batch.length;
    } catch {
      break;
    }
  }
  return syncedTotal;
}

const ARCHIVE_FINISHED_ENTRIES: VipHistoryEntry[] = Array.isArray(vipHistoryArchiveRaw)
  ? (vipHistoryArchiveRaw as VipHistoryEntry[]).filter((item) =>
      VALID_FINISHED_STATUSES.has(item.status)
    )
  : [];

export function mergeVipHistoryResponses(
  serverItems: VipHistoryEntry[],
  firestoreItems: VipHistoryEntry[],
  isVip: boolean
): VipHistoryApiResponse {
  const byKey = new Map<string, VipHistoryEntry>();
  for (const item of [...serverItems, ...firestoreItems, ...ARCHIVE_FINISHED_ENTRIES]) {
    if (!VALID_FINISHED_STATUSES.has(item.status)) continue;
    const key = `${item.dateKey}:${item.category}:${item.matchId}`;
    if (!byKey.has(key)) {
      byKey.set(key, item);
    }
  }

  const items = Array.from(byKey.values()).sort(
    (a, b) =>
      b.dateKey.localeCompare(a.dateKey) ||
      (b.kickoffUnix ?? 0) - (a.kickoffUnix ?? 0) ||
      b.publishedAt.localeCompare(a.publishedAt)
  );

  let won = 0;
  let lost = 0;
  let cancelled = 0;
  const dateSet = new Set<string>();
  for (const item of items) {
    dateSet.add(item.dateKey);
    if (item.status === 'won') won += 1;
    else if (item.status === 'lost') lost += 1;
    else if (item.status === 'cancelled') cancelled += 1;
  }
  const settled = won + lost;
  const winRate = settled > 0 ? Math.round((won / settled) * 100) : 0;

  return {
    fetchedAt: new Date().toISOString(),
    isVip,
    stats: {
      total: items.length,
      settled,
      won,
      lost,
      cancelled,
      pending: 0,
      winRate,
    },
    dates: Array.from(dateSet).sort((a, b) => b.localeCompare(a)),
    items,
  };
}
