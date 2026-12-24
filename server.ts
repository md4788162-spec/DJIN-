import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validatePhoneLabel } from './shared/phoneValidation.ts';
import {
  activateVipWithCode,
  applyAutoSignalUpdates,
  applyVipHistorySettlements,
  addAdminVipCode,
  authenticateOrRegisterEmailUser,
  authenticateOrRegisterPhoneUser,
  checkFirestoreVipEntitlement,
  checkVipStatus,
  clearAllVipEliteData,
  clearVipHistoryData,
  clearVipPackData,
  consumeFreeCouponQuota,
  consumeFreeMatchQuota,
  deleteSingleAutoSignal,
  extractRawAuthToken,
  FREE_SIGNAL_WINDOW_MS,
  FREE_WINDOW_MS,
  getAdminEmailAuthStatus,
  getFreeCouponQuota,
  getFreeDailyPicks,
  deleteGeneratedCoupon,
  deleteLastGeneratedCoupon,
  getFreeQuotaInfo,
  getLatestVipDailyPack,
  getPushSubscriptionByEndpoint,
  getSignalsAutoUpdateEnabled,
  getVipDailyPack,
  getVipEliteDailyPack,
  getVipPackAutoPaused,
  isPaymentRefUsed,
  listAdminExtraCodes,
  listAdminPhoneAccounts,
  listAllPaymentRefs,
  listAutoSignals,
  listGeneratedCoupons,
  listPaymentsForViewer,
  listPushSubscriptions,
  listVipHistoryEntries,
  purgeAutoSignals,
  recordDetectedSignals,
  registerPaymentRef,
  removePushSubscription,
  resolveCuratedSignalsForSlot,
  resolveSubjectId,
  reviewServerPaymentRef,
  backfillVipEliteMultiSportSections,
  saveFreeDailyPicks,
  saveGeneratedCoupon,
  saveVipDailyPack,
  saveVipEliteDailyPack,
  setAdminPhoneAccountVip,
  setSignalsAutoUpdateEnabled,
  setVipPackAutoPaused,
  toggleAdminVipCode,
  upsertPushSubscription,
  verifyAdminPhoneToken,
  verifyEmailToken,
  verifyFirebaseIdToken,
  verifyPhoneToken,
  VIP_SIGNAL_WINDOW_MS,
  type FreeDailyPicksRecord,
  type VerifiedFirebaseUser,
  type VipDailyPackRecord,
  type VipEliteDailyPackRecord,
  type VipHistoryStatus,
} from './server/radarStore.ts';
import {
  buildDailyPackPushCopy,
  buildResultsPushCopy,
  getPublicVapidKey,
  isValidPushEndpoint,
  notifyDailyResultsSettled,
  notifyVipEliteDailyPublished,
  sendWebPushBroadcast,
} from './server/webPushService.ts';
import {
  buildVipElitePayload,
  generateVipEliteDailyPack,
  generateVipEliteMultiSportSections,
  VIP_ELITE_PACK_VERSION,
} from './server/vipEliteService.ts';
import {
  enrichFreeDailyPicksWithLiveState,
  generateFreeDailyPicks,
  type RawSportFixture,
} from './server/freeDailyPicksService.ts';
import {
  buildVipDailyPackPayload,
  buildVipHistoryPayload,
  generateVipDailyPackWithGemini,
  getVipScheduleInfo,
  normalizeFixtureKey,
  sanitizeVipDailyPack,
  type RawFootballFixture,
} from './server/vipDailyPackService.ts';
import { detectSignalsFromMatches, maskSignalsForViewer } from './server/signalEngine.ts';
import {
  evaluateSignalOutcome,
  evaluateVipHistoryEntry,
  type FinishedGameSettlementItem,
} from './server/signalSettlement.ts';
import { fetchSportsNews } from './server/newsFeed.ts';
import {
  analyzeMatchWithGemini,
  fetchMatchIntelWithGemini,
  verifyPaymentScreenshotWithGemini,
} from './server/geminiService.ts';
import { getAvailableAiEngines, normalizeAiEngineId } from './server/aiProviders.ts';
import { generateFavoritesConsolidatedSummary } from './server/favoritesSummaryService.ts';
import type { FavoriteSummaryMatchInput } from './src/types/radarMatch.ts';
import {
  generateCouponWithGemini,
  type CandidateMatchInput,
  type CouponMarketKey,
  type CouponMatchTiming,
} from './server/couponService.ts';
import { fetchFlashscoreMatchData } from './server/flashscoreService.ts';
import {
  generateSupportChatReply,
  type SupportChatHistoryItem,
} from './server/supportChatService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const LIVE_URL = 'https://1xbit.com/service-api/LiveFeed/Get1x2_VZip';
const UPCOMING_URL = 'https://1xbit.com/service-api/LineFeed/Get1x2_VZip';
const RESULT_CHAMPS_URL = 'https://1xbit.com/service-api/result/web/api/v2/champs';
const RESULT_GAMES_URL = 'https://1xbit.com/service-api/result/mobile/api/v2/games';
const ALLOWED_LANGS = new Set(['fr', 'en', 'es', 'de', 'pt', 'it', 'ar', 'ru']);

const SPORT_LABEL_MAP: Record<number, string> = {
  1: 'Football',
  85: 'FIFA Virtuel',
  40: 'Jeux Virtuels',
  3: 'Basketball',
  4: 'Tennis',
  2: 'Hockey sur glace',
  6: 'Volleyball',
  8: 'Handball',
  10: 'Tennis de table',
  276: 'SEGA Football',
  91: 'Basketball Virtuel',
  89: 'Hockey Virtuel',
  94: 'Tennis Virtuel',
};

interface CacheEntry {
  timestamp: number;
  payload: unknown;
}

const feedCache = new Map<string, CacheEntry>();
const inFlightFeedRequests = new Map<string, Promise<{ fetchedAt: string; cached: boolean; data: unknown }>>();
const signalCache = new Map<string, { timestamp: number; fetchedAt: string; unmaskedSignals: ReturnType<typeof detectSignalsFromMatches> }>();

const CACHE_TTL_MS = 15000;
const SWR_TTL_MS = 90000;
const STALE_FALLBACK_TTL_MS = 30 * 60 * 1000;
const FINISHED_CACHE_TTL_MS = 20000;
const FINISHED_SWR_TTL_MS = 120000;
const SIGNAL_CACHE_TTL_MS = 5000;

const XBET_HOSTS = [
  'https://1xbit.com',
  'https://melbet.org',
  'https://1xbet.ci',
  'https://melbet.com',
] as const;

const VIRTUAL_SPORT_IDS = new Set([85, 40, 276, 91, 89, 94]);

const NON_GAMER_PAREN_RE = /^(femmes?|women|jeunesse|youth|amateur|reserves?|u\d+|19|20|21|23|b|ii|iii|esp|eng|bra|arg|ita|ger|fra|por|ned|bel|mex|usa|ksa|uae|qat|egy|mar|tun|alg|rsa|col|chi|uru|per|par|ecu|bol|ven|rj|sp|mg|rs|pr|ba|pe|ce|go|sc|df)$/i;

function hasGamerTag(teamName: string): boolean {
  const matches = teamName.match(/\(([^)]+)\)/g);
  if (!matches) return false;
  return matches.some((raw) => {
    const inner = raw.slice(1, -1).trim();
    if (!inner || NON_GAMER_PAREN_RE.test(inner)) return false;
    if (/virtual|esport|cyber/i.test(inner)) return true;
    return /^[a-z][a-z0-9_.-]{1,}$/.test(inner) || /\d{2,}$/.test(inner);
  });
}

const SYNTHETIC_LEAGUE_RE =
  /statistiques?|paris\s*sp[ée]ciaux|specials?\b|special\s*(?:bets?|matches?)|cartons|corners|tirs|fautes|hors-jeu|[ée]quipes?\s*vs|teams?\s*vs|vs\s*joueur|joueur\s*vs|alternatifs?|alternative\s*matches?|duels?\s*(?:de\s*joueurs|du\s*jour)|total\s*(?:goals?|corners?|cards?)/i;

const SYNTHETIC_PLACEHOLDER_TEAM_RE =
  /^(?:a\s*domicile|a\s*l['’]?exterieur|domicile|exterieur|home|away|local|visita(?:nte)?|equipe\s*(?:1|2|a\s*domicile|a\s*l['’]?exterieur)|teams?\s*(?:1|2|home|away)|specials?)$/i;

const SYNTHETIC_TEAM_CONTENT_RE =
  /paris\s*sp[ée]ciaux|special\s*bets?|\(paris\s*sp[ée]ciaux\)|\(specials?\)|alternatifs?/i;

const FOOTBALL_ESOCCER_LEAK_RE =
  /esports?\s*battle|esoccer|virtual\s*ecomp|\bfifa\s*\d+|\bfc\s*2[4-9]\b|volta\s*daily|amateur\s*daily|cyber/i;

function normalizePlaceholderToken(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isSyntheticLeagueName(league: string, sports?: number): boolean {
  if (SYNTHETIC_LEAGUE_RE.test(league)) return true;
  if (sports === 1 && FOOTBALL_ESOCCER_LEAK_RE.test(league)) return true;
  return false;
}

function isSyntheticSpecialMatch(
  league: string,
  o1: string,
  o2: string,
  sports?: number
): boolean {
  if (isSyntheticLeagueName(league, sports)) return true;

  const hNorm = normalizePlaceholderToken(o1);
  const aNorm = normalizePlaceholderToken(o2);
  if (!hNorm || !aNorm) return true;

  if (SYNTHETIC_PLACEHOLDER_TEAM_RE.test(hNorm) || SYNTHETIC_PLACEHOLDER_TEAM_RE.test(aNorm)) {
    return true;
  }
  if (SYNTHETIC_TEAM_CONTENT_RE.test(o1) || SYNTHETIC_TEAM_CONTENT_RE.test(o2)) {
    return true;
  }
  return false;
}

function isExcludedStandardMatch(m: Record<string, unknown>, sports: number): boolean {
  const league = typeof m.L === 'string' ? m.L : '';
  const o1 = typeof m.O1 === 'string' ? m.O1 : '';
  const o2 = typeof m.O2 === 'string' ? m.O2 : '';

  if (isSyntheticSpecialMatch(league, o1, o2, sports)) {
    return true;
  }

  if (VIRTUAL_SPORT_IDS.has(sports)) return false;

  if (sports === 1) {
    if (/\(\s*virtual[^)]*\)/i.test(`${o1} ${o2}`)) {
      return true;
    }
    if (hasGamerTag(o1) && hasGamerTag(o2)) {
      return true;
    }
  }
  return false;
}

function normTeamForDedup(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(femmes?|fem|women|wom|ladies|feminina|femenino|frauen|damen|w)\b/g, ' women ')
    .replace(/\b(fc|sc|cf|afc|fk|sk|as|ac|rc|ud|cd|sd)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function deduplicateFinishedItems(
  items: Array<Record<string, unknown>>,
  sports: number
): Array<Record<string, unknown>> {
  const byId = new Map<number, Record<string, unknown>>();
  for (const item of items) {
    const champName = typeof item?.champName === 'string' ? item.champName : '';
    const opp1 = typeof item?.opp1 === 'string' ? item.opp1 : '';
    const opp2 = typeof item?.opp2 === 'string' ? item.opp2 : '';
    const itemSportId = typeof item?.sportId === 'number' ? item.sportId : sports;
    if (isSyntheticSpecialMatch(champName, opp1, opp2, itemSportId)) continue;
    const id = typeof item?.id === 'number' ? item.id : null;
    if (id !== null && !byId.has(id)) {
      byId.set(id, item);
    }
  }

  const isVirtual = VIRTUAL_SPORT_IDS.has(sports);
  if (isVirtual) {
    return Array.from(byId.values());
  }

  const byFixture = new Map<string, Array<Record<string, unknown>>>();
  for (const item of byId.values()) {
    const itemSportId = typeof item?.sportId === 'number' ? item.sportId : sports;
    if (VIRTUAL_SPORT_IDS.has(itemSportId)) {
      const k = `virt:${String(item.id)}`;
      byFixture.set(k, [item]);
      continue;
    }
    const h = normTeamForDedup(typeof item.opp1 === 'string' ? item.opp1 : '');
    const a = normTeamForDedup(typeof item.opp2 === 'string' ? item.opp2 : '');
    const key = h && a ? `${itemSportId}::${h}::${a}` : `id:${String(item.id)}`;
    const group = byFixture.get(key) ?? [];
    const startSec = typeof item.dateStart === 'number' ? item.dateStart : 0;
    const matchIdx = group.findIndex((prev) => {
      const prevStart = typeof prev.dateStart === 'number' ? prev.dateStart : 0;
      if (startSec === 0 || prevStart === 0) return true;
      return Math.abs(startSec - prevStart) <= 6 * 3600;
    });
    if (matchIdx === -1) {
      group.push(item);
      byFixture.set(key, group);
      continue;
    }
    const prev = group[matchIdx];
    const prevHasScore = typeof prev.scoreBase === 'string' && prev.scoreBase.trim().length > 0;
    const currHasScore = typeof item.scoreBase === 'string' && item.scoreBase.trim().length > 0;
    if (!prevHasScore && currHasScore) {
      group[matchIdx] = item;
    }
  }

  return Array.from(byFixture.values()).flat();
}

function deduplicateFeedMatches(
  list: Array<Record<string, unknown>>,
  sports: number
): Array<Record<string, unknown>> {
  const isVirtual = VIRTUAL_SPORT_IDS.has(sports);
  const byId = new Map<number, Record<string, unknown>>();
  for (const m of list) {
    if (isExcludedStandardMatch(m, sports)) continue;
    const id = typeof m?.I === 'number' ? m.I : null;
    if (id !== null && !byId.has(id)) {
      byId.set(id, m);
    }
  }

  if (isVirtual) {
    return Array.from(byId.values());
  }

  const byFixture = new Map<string, Array<Record<string, unknown>>>();
  for (const m of byId.values()) {
    const h = normTeamForDedup(typeof m.O1 === 'string' ? m.O1 : '');
    const a = normTeamForDedup(typeof m.O2 === 'string' ? m.O2 : '');
    const key = h && a ? `${h}::${a}` : `id:${String(m.I)}`;
    const group = byFixture.get(key) ?? [];
    const startSec = typeof m.S === 'number' ? m.S : 0;
    const matchIdx = group.findIndex((prev) => {
      const prevStart = typeof prev.S === 'number' ? prev.S : 0;
      if (startSec === 0 || prevStart === 0) return true;
      return Math.abs(startSec - prevStart) <= 6 * 3600;
    });
    if (matchIdx === -1) {
      group.push(m);
      byFixture.set(key, group);
      continue;
    }
    const prev = group[matchIdx];
    const prevTs = Number((prev.SC as { TS?: number } | undefined)?.TS ?? 0);
    const currTs = Number((m.SC as { TS?: number } | undefined)?.TS ?? 0);
    const prevOdds = Array.isArray(prev.E) ? prev.E.length : 0;
    const currOdds = Array.isArray(m.E) ? m.E.length : 0;
    if (currTs > prevTs || (currTs === prevTs && currOdds > prevOdds)) {
      group[matchIdx] = m;
    }
  }
  return Array.from(byFixture.values()).flat();
}

function isPreStartLiveFeedMatch(
  m: Record<string, unknown>,
  nowSec = Math.floor(Date.now() / 1000)
): boolean {
  const sc = m.SC as
    | { TS?: number; TD?: number; SLS?: string; CPS?: string; FS?: { S1?: number; S2?: number } }
    | undefined;
  const startSec = typeof m.S === 'number' && Number.isFinite(m.S) ? m.S : 0;
  const label = `${sc?.SLS ?? ''} ${sc?.CPS ?? ''}`;
  const hasActiveClockLabel = /mi-temps|half|termine|fin|en cours|1ère|2ème|1st|2nd/i.test(label);
  const s1 = typeof sc?.FS?.S1 === 'number' ? sc.FS.S1 : 0;
  const s2 = typeof sc?.FS?.S2 === 'number' ? sc.FS.S2 : 0;

  if (!sc) return true;
  if (sc.TD === -1) return true;
  if (/début|avant|start|in \d|dans \d|antes|non commencé|attente/i.test(label)) return true;

  if (startSec > nowSec + 15 && s1 === 0 && s2 === 0 && !hasActiveClockLabel) {
    return true;
  }

  if ((typeof sc.TS !== 'number' || sc.TS <= 0) && !hasActiveClockLabel) {
    return true;
  }
  return false;
}

async function fetchFromHost(host: string, url: URL, timeoutMs = 4200): Promise<Response> {
  const target = `${host}${url.pathname}${url.search}`;
  return fetch(target, {
    method: 'GET',
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      Accept: 'application/json',
      Referer: `${host}/`,
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
}

async function fetchValidJsonFromHost(host: string, url: URL, timeoutMs = 4200): Promise<Record<string, unknown>> {
  const res = await fetchFromHost(host, url, timeoutMs);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} (${host})`);
  }
  const data = (await res.json()) as Record<string, unknown>;
  if (data && typeof data === 'object' && 'Success' in data && data.Success === false) {
    const errMsg = typeof data.Error === 'string' && data.Error ? data.Error : 'Réponse invalide du flux';
    throw new Error(errMsg);
  }
  if (!data || (!Array.isArray(data.Value) && !Array.isArray(data.items))) {
    const detail = typeof data?.detail === 'string' ? data.detail : 'Structure absente';
    throw new Error(detail);
  }
  return data;
}

async function fetchRaceJson(url: URL, hosts: readonly string[], timeoutMs = 4200): Promise<Record<string, unknown>> {
  return Promise.any(hosts.map((host) => fetchValidJsonFromHost(host, url, timeoutMs)));
}

async function fetch1xBetWithMirror(url: URL): Promise<Response> {
  try {
    return await Promise.any(
      XBET_HOSTS.slice(0, 2).map(async (host) => {
        const res = await fetchFromHost(host, url, 2800);
        if (!res.ok) throw new Error(`HTTP ${res.status} (${host})`);
        return res;
      })
    );
  } catch {
    try {
      return await Promise.any(
        XBET_HOSTS.slice(2).map(async (host) => {
          const res = await fetchFromHost(host, url, 3500);
          if (!res.ok) throw new Error(`HTTP ${res.status} (${host})`);
          return res;
        })
      );
    } catch (err) {
      throw err instanceof Error ? err : new Error('Impossible de joindre le flux 1xBet / MelBet');
    }
  }
}

function parseCommonParams(query: express.Request['query']) {
  const rawSports = Number.parseInt(String(query.sports ?? '1'), 10);
  const sports = Number.isFinite(rawSports) && rawSports >= 1 && rawSports <= 300 ? rawSports : 1;

  const rawCount = Number.parseInt(String(query.count ?? '30'), 10);
  const count = Number.isFinite(rawCount) ? Math.min(1500, Math.max(5, rawCount)) : 30;

  const rawLang = String(query.lng ?? 'fr').toLowerCase().trim();
  const lng = ALLOWED_LANGS.has(rawLang) ? rawLang : 'fr';

  const forceFresh = query.fresh === '1' || query.fresh === 'true';

  return { sports, count, lng, forceFresh };
}

const SPORTS_SHORT_URL = 'https://1xbit.com/service-api/LineFeed/GetSportsShortZip';

const VIRTUAL_FIFA_LEAGUE_RE =
  /eSports?\s*Battle|Esoccer|Virtual\s*eComp|\bFIFA\b|\bFC\s*2[4-9]\b|Volta\s*daily|Amateur\s*daily|Cyber|Penalty/i;

async function fetchVirtualFifaFromFootballChamps(
  lng: string,
  tfMinutes: number,
  maxMatches: number
): Promise<Array<Record<string, unknown>>> {
  const shortUrl = new URL(SPORTS_SHORT_URL);
  shortUrl.searchParams.set('sports', '1');
  shortUrl.searchParams.set('lng', lng);
  shortUrl.searchParams.set('tf', String(tfMinutes));
  shortUrl.searchParams.set('country', '96');
  shortUrl.searchParams.set('partner', '286');

  const shortJson = await fetchRaceJson(shortUrl, XBET_HOSTS.slice(0, 2), 2800).catch(() =>
    fetchRaceJson(shortUrl, XBET_HOSTS.slice(2), 3500)
  );
  const valueArr = Array.isArray(shortJson.Value) ? (shortJson.Value as Array<Record<string, unknown>>) : [];
  const sportObj = valueArr.find((v) => v.I === 1) ?? valueArr[0];
  const rawChamps = Array.isArray(sportObj?.L) ? (sportObj.L as Array<Record<string, unknown>>) : [];

  const fifaChamps = rawChamps
    .filter((c) => {
      const li = typeof c.LI === 'number' ? c.LI : 0;
      const gc = typeof c.GC === 'number' ? c.GC : 0;
      const name = typeof c.L === 'string' ? c.L : '';
      if (!li || gc <= 0) return false;
      if (/Statistiques|Special|Cartons|Corners|Tirs|Fautes|Hors-jeu|Équipe\s*vs|Équipes\s*vs|Team\s*vs|Teams\s*vs|Joueur|Alternatif/i.test(name)) {
        return false;
      }
      return VIRTUAL_FIFA_LEAGUE_RE.test(name);
    })
    .sort((a, b) => (Number(b.GC) || 0) - (Number(a.GC) || 0))
    .slice(0, 18);

  if (fifaChamps.length === 0) return [];

  const batches = await Promise.all(
    fifaChamps.map(async (c) => {
      const champUrl = new URL(UPCOMING_URL);
      champUrl.searchParams.set('sports', '1');
      champUrl.searchParams.set('champs', String(c.LI));
      champUrl.searchParams.set('count', '50');
      champUrl.searchParams.set('lng', lng);
      champUrl.searchParams.set('tf', String(tfMinutes));
      champUrl.searchParams.set('mode', '4');
      champUrl.searchParams.set('country', '96');
      champUrl.searchParams.set('partner', '286');
      champUrl.searchParams.set('getEmpty', 'true');
      try {
        const res = await fetchRaceJson(champUrl, XBET_HOSTS.slice(0, 2), 2600);
        const items = Array.isArray(res.Value) ? (res.Value as Array<Record<string, unknown>>) : [];
        return items.map((item) => ({
          ...item,
          SI: 85,
          SN: 'FIFA Virtuel',
        }));
      } catch {
        return [] as Array<Record<string, unknown>>;
      }
    })
  );

  const nowSec = Math.floor(Date.now() / 1000);
  const flat = batches
    .flat()
    .filter((m) => isPreStartLiveFeedMatch(m, nowSec));

  return deduplicateFeedMatches(flat, 85)
    .sort((a, b) => (Number(a.S) || Number.MAX_SAFE_INTEGER) - (Number(b.S) || Number.MAX_SAFE_INTEGER))
    .slice(0, maxMatches);
}

async function fetchMultiChampUpcoming(
  sports: number,
  lng: string,
  tfMinutes: number,
  maxMatches: number
): Promise<Array<Record<string, unknown>>> {
  const shortUrl = new URL(SPORTS_SHORT_URL);
  shortUrl.searchParams.set('sports', String(sports));
  shortUrl.searchParams.set('lng', lng);
  shortUrl.searchParams.set('tf', String(tfMinutes));
  shortUrl.searchParams.set('country', '96');
  shortUrl.searchParams.set('partner', '286');
  if (VIRTUAL_SPORT_IDS.has(sports)) {
    shortUrl.searchParams.set('virtualSports', 'true');
  }

  const shortJson = await fetchRaceJson(shortUrl, XBET_HOSTS.slice(0, 2), 2800).catch(() =>
    fetchRaceJson(shortUrl, XBET_HOSTS.slice(2), 3500)
  );
  const valueArr = Array.isArray(shortJson.Value) ? (shortJson.Value as Array<Record<string, unknown>>) : [];
  const sportObj = valueArr.find((v) => v.I === sports) ?? valueArr[0];
  const rawChamps = Array.isArray(sportObj?.L) ? (sportObj.L as Array<Record<string, unknown>>) : [];

  const filteredChamps = rawChamps
    .filter((c) => {
      const li = typeof c.LI === 'number' ? c.LI : 0;
      const gc = typeof c.GC === 'number' ? c.GC : 0;
      const name = typeof c.L === 'string' ? c.L : '';
      if (!li || gc <= 0) return false;
      if (/Statistiques|Special|Cartons|Corners|Tirs|Fautes|Hors-jeu|Équipe\s*vs|Équipes\s*vs|Team\s*vs|Teams\s*vs|Joueur|Alternatif/i.test(name)) {
        return false;
      }
      if (
        sports === 1 &&
        /eSports?\s*Battle|Esoccer|Virtual\s*eComp|\bFIFA\s*\d+|\bFC\s*2[4-9]\b|Volta\s*daily|Amateur\s*daily|Cyber/i.test(name)
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => (Number(b.GC) || 0) - (Number(a.GC) || 0))
    .slice(0, 220);

  if (filteredChamps.length === 0) return [];

  const concurrency = Math.min(24, filteredChamps.length);
  let cursor = 0;
  const batches: Array<Array<Record<string, unknown>>> = new Array(filteredChamps.length).fill([]);

  const worker = async () => {
    while (cursor < filteredChamps.length) {
      const idx = cursor++;
      const c = filteredChamps[idx];
      const champUrl = new URL(UPCOMING_URL);
      champUrl.searchParams.set('sports', String(sports));
      champUrl.searchParams.set('champs', String(c.LI));
      champUrl.searchParams.set('count', '50');
      champUrl.searchParams.set('lng', lng);
      champUrl.searchParams.set('tf', String(tfMinutes));
      champUrl.searchParams.set('mode', '4');
      champUrl.searchParams.set('country', '96');
      champUrl.searchParams.set('partner', '286');
      champUrl.searchParams.set('getEmpty', 'true');
      if (VIRTUAL_SPORT_IDS.has(sports)) {
        champUrl.searchParams.set('virtualSports', 'true');
      }
      try {
        const res = await fetchRaceJson(champUrl, XBET_HOSTS.slice(0, 2), 2600);
        batches[idx] = Array.isArray(res.Value) ? (res.Value as Array<Record<string, unknown>>) : [];
      } catch {
        batches[idx] = [];
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  return deduplicateFeedMatches(batches.flat(), sports)
    .sort((a, b) => (Number(a.S) || Number.MAX_SAFE_INTEGER) - (Number(b.S) || Number.MAX_SAFE_INTEGER))
    .slice(0, maxMatches);
}

async function execute1xBetFeedFetch(
  cacheKey: string,
  kind: 'live' | 'upcoming',
  sports: number,
  effectiveCount: number,
  lng: string,
  tfMinutes: number
): Promise<{ fetchedAt: string; cached: boolean; data: unknown }> {
  const now = Date.now();
  const url = new URL(kind === 'live' ? LIVE_URL : UPCOMING_URL);
  if (kind === 'live') {
    url.searchParams.set('sports', String(sports));
    url.searchParams.set('count', String(effectiveCount));
    url.searchParams.set('lng', lng);
    url.searchParams.set('gr', '673');
    url.searchParams.set('mode', '4');
    url.searchParams.set('country', '96');
    url.searchParams.set('partner', '286');
    if (VIRTUAL_SPORT_IDS.has(sports)) {
      url.searchParams.set('virtualSports', 'true');
    } else {
      url.searchParams.set('getEmpty', 'true');
    }
    url.searchParams.set('noFilterBlockEvent', 'true');
  } else {
    url.searchParams.set('sports', String(sports));
    url.searchParams.set('count', String(effectiveCount));
    url.searchParams.set('lng', lng);
    url.searchParams.set('tf', String(tfMinutes));
    url.searchParams.set('tz', '0');
    url.searchParams.set('mode', '4');
    url.searchParams.set('country', '96');
    url.searchParams.set('partner', '286');
    if (VIRTUAL_SPORT_IDS.has(sports)) {
      url.searchParams.set('virtualSports', 'true');
    }
    url.searchParams.set('getEmpty', 'true');
  }

  try {
    if (VIRTUAL_SPORT_IDS.has(sports) && kind === 'live') {
      const [res1x, resMel] = await Promise.all([
        fetchValidJsonFromHost(XBET_HOSTS[0], url, 2600).catch(() => null),
        fetchValidJsonFromHost(XBET_HOSTS[1], url, 2600).catch(() => null),
      ]);

      const primary = res1x ?? resMel;
      if (primary && Array.isArray(primary.Value)) {
        const mergedMap = new Map<number, Record<string, unknown>>();
        for (const list of [
          (res1x?.Value as Array<Record<string, unknown>> | undefined) ?? [],
          (resMel?.Value as Array<Record<string, unknown>> | undefined) ?? [],
        ]) {
          for (const item of list) {
            const id = typeof item?.I === 'number' ? item.I : null;
            if (id !== null && !mergedMap.has(id)) {
              mergedMap.set(id, item);
            }
          }
        }
        const mergedList = deduplicateFeedMatches(Array.from(mergedMap.values()), sports);
        if (mergedList.length > 0) {
          const mergedPayload = {
            ...primary,
            Value: mergedList,
          };
          feedCache.set(cacheKey, { timestamp: now, payload: mergedPayload });
          return {
            fetchedAt: new Date(now).toISOString(),
            cached: false,
            data: mergedPayload,
          };
        }
      }
    }

    let data: Record<string, unknown>;
    if (kind === 'upcoming' && !VIRTUAL_SPORT_IDS.has(sports) && (effectiveCount > 50 || tfMinutes >= 1440)) {
      const mergeLimit = Math.max(effectiveCount, 1500);
      const [baseData, multiMatches] = await Promise.all([
        fetchRaceJson(url, XBET_HOSTS.slice(0, 2), 2600).catch(() =>
          fetchRaceJson(url, XBET_HOSTS.slice(2), 3500).catch(() => null)
        ),
        fetchMultiChampUpcoming(sports, lng, tfMinutes, mergeLimit).catch(
          () => [] as Array<Record<string, unknown>>
        ),
      ]);

      const baseList = Array.isArray(baseData?.Value)
        ? (baseData.Value as Array<Record<string, unknown>>)
        : [];
      const dedupedMerged = deduplicateFeedMatches([...baseList, ...multiMatches], sports);

      if (dedupedMerged.length === 0 && !baseData) {
        throw new Error('Impossible de joindre le flux des matchs à venir');
      }

      const sortedMerged = dedupedMerged
        .sort((a, b) => (Number(a.S) || Number.MAX_SAFE_INTEGER) - (Number(b.S) || Number.MAX_SAFE_INTEGER))
        .slice(0, mergeLimit);

      data = {
        ...(baseData ?? { Success: true }),
        Value: sortedMerged,
      };
    } else if (kind === 'upcoming' && VIRTUAL_SPORT_IDS.has(sports)) {
      const plainUrl = new URL(url.toString());
      plainUrl.searchParams.delete('virtualSports');
      const [virtRes, plainRes, multiVirtual] = await Promise.all([
        fetchRaceJson(url, XBET_HOSTS.slice(0, 2), 2600).catch(() => null),
        fetchRaceJson(plainUrl, XBET_HOSTS.slice(0, 2), 2600).catch(() => null),
        fetchMultiChampUpcoming(sports, lng, tfMinutes, Math.max(effectiveCount, 300)).catch(
          () => [] as Array<Record<string, unknown>>
        ),
      ]);

      const virtList = Array.isArray(virtRes?.Value) ? (virtRes.Value as Array<Record<string, unknown>>) : [];
      const plainList = Array.isArray(plainRes?.Value) ? (plainRes.Value as Array<Record<string, unknown>>) : [];
      const merged = deduplicateFeedMatches([...virtList, ...plainList, ...multiVirtual], sports)
        .sort((a, b) => (Number(a.S) || Number.MAX_SAFE_INTEGER) - (Number(b.S) || Number.MAX_SAFE_INTEGER))
        .slice(0, Math.max(effectiveCount, 300));

      data = {
        ...((virtRes ?? plainRes) ?? { Success: true }),
        Value: merged,
      };
    } else {
      try {
        data = await fetchRaceJson(url, XBET_HOSTS.slice(0, 2), 2600);
      } catch {
        data = await fetchRaceJson(url, XBET_HOSTS.slice(2), 3500);
      }
      if (Array.isArray(data.Value)) {
        data = {
          ...data,
          Value: deduplicateFeedMatches(data.Value as Array<Record<string, unknown>>, sports),
        };
      }
    }

    feedCache.set(cacheKey, { timestamp: now, payload: data });
    return {
      fetchedAt: new Date(now).toISOString(),
      cached: false,
      data,
    };
  } catch (err) {
    const stale = feedCache.get(cacheKey);
    if (stale && now - stale.timestamp < STALE_FALLBACK_TTL_MS) {
      return {
        fetchedAt: new Date(stale.timestamp).toISOString(),
        cached: true,
        data: stale.payload,
      };
    }
    throw err;
  }
}

async function fetch1xBetFeed(
  kind: 'live' | 'upcoming',
  sports: number,
  count: number,
  lng: string,
  tfMinutes: number,
  forceFresh: boolean
) {
  const isVirtual = VIRTUAL_SPORT_IDS.has(sports);
  const effectiveCount = isVirtual ? Math.max(count, 120) : count;
  const cacheKey = `${kind}:${sports}:${effectiveCount}:${lng}:${tfMinutes}`;
  const cached = feedCache.get(cacheKey);
  const now = Date.now();

  if (!forceFresh && cached) {
    const age = now - cached.timestamp;
    if (age < CACHE_TTL_MS) {
      return {
        fetchedAt: new Date(cached.timestamp).toISOString(),
        cached: true,
        data: cached.payload,
      };
    }
    if (age < SWR_TTL_MS) {
      // Stale-while-revalidate: serve immediately and refresh silently in background
      if (!inFlightFeedRequests.has(cacheKey)) {
        const bg = execute1xBetFeedFetch(cacheKey, kind, sports, effectiveCount, lng, tfMinutes)
          .catch(() => null)
          .finally(() => {
            inFlightFeedRequests.delete(cacheKey);
          });
        inFlightFeedRequests.set(cacheKey, bg as Promise<{ fetchedAt: string; cached: boolean; data: unknown }>);
      }
      return {
        fetchedAt: new Date(cached.timestamp).toISOString(),
        cached: true,
        data: cached.payload,
      };
    }
  }

  const existing = inFlightFeedRequests.get(cacheKey);
  if (existing) {
    return existing;
  }

  const promise = execute1xBetFeedFetch(cacheKey, kind, sports, effectiveCount, lng, tfMinutes).finally(() => {
    inFlightFeedRequests.delete(cacheKey);
  });
  inFlightFeedRequests.set(cacheKey, promise);
  return promise;
}

interface ResultChampItem {
  id: number;
  name: string;
  sportId: number;
  gamesCount: number;
}

interface ResultChampsResponse {
  count?: number;
  items?: ResultChampItem[];
}

interface ResultGamesResponse {
  count?: number;
  items?: Array<Record<string, unknown>>;
}

async function fetch1xBetFinished(
  sports: number,
  lng: string,
  dayOffset: number,
  champId: number | null,
  forceFresh: boolean,
  priorityLeagueNames?: string[]
) {
  const safeOffset = Math.min(7, Math.max(0, dayOffset));
  const normalizedPriority = Array.isArray(priorityLeagueNames)
    ? Array.from(new Set(priorityLeagueNames.map((n) => n.toLowerCase().trim()).filter(Boolean))).slice(0, 40)
    : [];
  const hasPriority = normalizedPriority.length > 0;
  const priorityKey = hasPriority ? normalizedPriority.slice().sort().join('|').slice(0, 240) : 'top';
  const cacheKey = `finished:${sports}:${lng}:${safeOffset}:${champId ?? priorityKey}`;
  const cached = feedCache.get(cacheKey);
  const now = Date.now();

  if (!forceFresh && cached) {
    const age = now - cached.timestamp;
    if (age < FINISHED_CACHE_TTL_MS) {
      return {
        fetchedAt: new Date(cached.timestamp).toISOString(),
        cached: true,
        payload: cached.payload,
      };
    }
    if (age < FINISHED_SWR_TTL_MS) {
      // Serve cached finished matches instantly while refreshing in background
      void fetch1xBetFinished(sports, lng, dayOffset, champId, true, priorityLeagueNames).catch(() => null);
      return {
        fetchedAt: new Date(cached.timestamp).toISOString(),
        cached: true,
        payload: cached.payload,
      };
    }
  }

  const nowDate = new Date();
  const todayUtcMidnight = Math.floor(
    Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth(), nowDate.getUTCDate()) / 1000
  );
  const dateFrom = todayUtcMidnight - safeOffset * 86400;
  const dateTo = dateFrom + 86400;

  const champsUrl = new URL(RESULT_CHAMPS_URL);
  champsUrl.searchParams.set('dateFrom', String(dateFrom));
  champsUrl.searchParams.set('dateTo', String(dateTo));
  champsUrl.searchParams.set('lng', lng);
  champsUrl.searchParams.set('sportIds', String(sports));

  try {
    const champsRes = await fetch1xBetWithMirror(champsUrl);

    const champsJson = (await champsRes.json()) as ResultChampsResponse;
    const rawChamps = Array.isArray(champsJson.items) ? champsJson.items : [];
    const allChamps = rawChamps.filter((c) => !isSyntheticLeagueName(c.name || '', sports));

    let targetChampIds: number[];
    if (champId) {
      targetChampIds = [champId];
    } else if (hasPriority) {
      const matchedIds = allChamps
        .filter((c) => {
          const cn = (c.name || '').toLowerCase();
          return normalizedPriority.some((t) => cn === t || cn.includes(t) || t.includes(cn));
        })
        .map((c) => c.id);
      if (matchedIds.length > 0) {
        targetChampIds = Array.from(new Set(matchedIds)).slice(0, 35);
      } else {
        targetChampIds = allChamps.slice(0, 10).map((c) => c.id);
      }
    } else {
      targetChampIds = allChamps.slice(0, 8).map((c) => c.id);
    }

    const gameBatches = await Promise.all(
      targetChampIds.map(async (cId) => {
        const gamesUrl = new URL(RESULT_GAMES_URL);
        gamesUrl.searchParams.set('dateFrom', String(dateFrom));
        gamesUrl.searchParams.set('dateTo', String(dateTo));
        gamesUrl.searchParams.set('lng', lng);
        gamesUrl.searchParams.set('champIds', String(cId));

        const res = await fetch1xBetWithMirror(gamesUrl).catch(() => null);
        if (!res || !res.ok) return [] as Array<Record<string, unknown>>;
        const json = (await res.json()) as ResultGamesResponse;
        return Array.isArray(json.items) ? json.items : [];
      })
    );

    const items = deduplicateFinishedItems(gameBatches.flat(), sports).sort((a, b) => {
      const da = typeof a.dateStart === 'number' ? a.dateStart : 0;
      const db = typeof b.dateStart === 'number' ? b.dateStart : 0;
      return db - da;
    });

    const payload = {
      dateFrom,
      dateTo,
      totalChamps: allChamps.length,
      champs: allChamps,
      items,
    };

    feedCache.set(cacheKey, { timestamp: now, payload });

    return {
      fetchedAt: new Date(now).toISOString(),
      cached: false,
      payload,
    };
  } catch (err) {
    if (cached && now - cached.timestamp < 15 * 60 * 1000) {
      return {
        fetchedAt: new Date(cached.timestamp).toISOString(),
        cached: true,
        payload: cached.payload,
      };
    }
    throw err;
  }
}

let lastSettlementRunMs = 0;
let settlementInFlight: Promise<number> | null = null;
const SETTLEMENT_COOLDOWN_MS = 30000;

async function settleActiveAutoSignals(forceFresh = false): Promise<number> {
  const now = Date.now();
  if (!forceFresh && now - lastSettlementRunMs < SETTLEMENT_COOLDOWN_MS) {
    return 0;
  }
  if (settlementInFlight) {
    return settlementInFlight;
  }

  settlementInFlight = (async () => {
    try {
      const activeSignals = listAutoSignals(250).filter((s) => s.status === 'active');
      if (activeSignals.length === 0) {
        lastSettlementRunMs = Date.now();
        return 0;
      }

      const bySport = new Map<number, typeof activeSignals>();
      for (const sig of activeSignals) {
        const list = bySport.get(sig.sportId) ?? [];
        list.push(sig);
        bySport.set(sig.sportId, list);
      }

      const finishedBySport = new Map<number, FinishedGameSettlementItem[]>();

      for (const [sId, sigs] of bySport.entries()) {
        const leagueHints = Array.from(new Set(sigs.map((s) => s.league).filter(Boolean)));
        const hasOlder = sigs.some(
          (s) => Date.now() - Date.parse(s.createdAt) > 6 * 60 * 60 * 1000
        );

        const batches: FinishedGameSettlementItem[] = [];
        try {
          const todayRes = await fetch1xBetFinished(sId, 'fr', 0, null, forceFresh, leagueHints);
          const todayItems = ((todayRes.payload as { items?: FinishedGameSettlementItem[] })?.items ?? []);
          batches.push(...todayItems);
        } catch {
          // Continue if today's finished batch fails
        }

        if (hasOlder) {
          try {
            const yestRes = await fetch1xBetFinished(sId, 'fr', 1, null, forceFresh, leagueHints);
            const yestItems = ((yestRes.payload as { items?: FinishedGameSettlementItem[] })?.items ?? []);
            batches.push(...yestItems);
          } catch {
            // Ignore secondary day fetch failure
          }
        }

        finishedBySport.set(sId, batches);
      }

      const updates: Array<{ id: string; status: 'won' | 'lost' | 'cancelled'; finalScore: string }> = [];
      for (const sig of activeSignals) {
        const games = finishedBySport.get(sig.sportId) ?? [];
        if (games.length === 0) continue;
        const outcome = evaluateSignalOutcome(sig, games);
        if (outcome) {
          updates.push({
            id: sig.id,
            status: outcome.status,
            finalScore: outcome.finalScore,
          });
        }
      }

      lastSettlementRunMs = Date.now();
      return applyAutoSignalUpdates(updates);
    } finally {
      settlementInFlight = null;
    }
  })();

  return settlementInFlight;
}

let lastVipHistorySettlementMs = 0;
let vipHistorySettlementInFlight: Promise<number> | null = null;

async function settlePendingVipHistory(forceFresh = false): Promise<number> {
  const now = Date.now();
  if (!forceFresh && now - lastVipHistorySettlementMs < SETTLEMENT_COOLDOWN_MS) {
    return 0;
  }
  if (vipHistorySettlementInFlight) {
    return vipHistorySettlementInFlight;
  }

  vipHistorySettlementInFlight = (async () => {
    try {
      const nowSec = Math.floor(Date.now() / 1000);
      const pending = listVipHistoryEntries(350).filter(
        (e) =>
          e.status === 'pending' &&
          (!e.kickoffUnix || e.kickoffUnix <= nowSec - (e.sportId === 85 ? 120 : 5400))
      );
      if (pending.length === 0) {
        lastVipHistorySettlementMs = Date.now();
        return 0;
      }

      const bySport = new Map<number, typeof pending>();
      for (const item of pending) {
        const list = bySport.get(item.sportId) ?? [];
        list.push(item);
        bySport.set(item.sportId, list);
      }

      const finishedBySport = new Map<number, FinishedGameSettlementItem[]>();
      for (const [sId, items] of bySport.entries()) {
        const leagueHints = Array.from(new Set(items.map((x) => x.league).filter(Boolean)));
        const batches: FinishedGameSettlementItem[] = [];
        let maxDaysBack = sId === 85 ? 0 : 1;
        if (sId !== 85) {
          for (const item of items) {
            if (item.kickoffUnix) {
              const ageDays = Math.floor((nowSec - item.kickoffUnix) / 86400) + 1;
              if (ageDays > maxDaysBack) maxDaysBack = Math.min(3, ageDays);
            }
          }
        }
        const dayOffsets: number[] = [];
        for (let d = 0; d <= maxDaysBack; d += 1) dayOffsets.push(d);
        for (const dayOffset of dayOffsets) {
          try {
            const res = await fetch1xBetFinished(sId, 'fr', dayOffset, null, forceFresh, leagueHints);
            const list = ((res.payload as { items?: FinishedGameSettlementItem[] })?.items ?? []);
            batches.push(...list);
          } catch {
            // Continue on transient fetch failure
          }
        }
        finishedBySport.set(sId, batches);
      }

      const updates: Array<{
        id: string;
        status: VipHistoryStatus;
        finalScore: string;
        halfTimeScore?: string;
      }> = [];

      for (const item of pending) {
        const games = finishedBySport.get(item.sportId) ?? [];
        if (games.length === 0) continue;
        const outcome = evaluateVipHistoryEntry(item, games);
        if (outcome) {
          updates.push({
            id: item.id,
            status: outcome.status,
            finalScore: outcome.finalScore,
            halfTimeScore: outcome.halfTimeScore,
          });
        }
      }

      lastVipHistorySettlementMs = Date.now();
      const changed = applyVipHistorySettlements(updates);
      if (changed > 0) {
        const todayKey = new Date().toISOString().slice(0, 10);
        void notifyDailyResultsSettled(todayKey, false).catch(() => null);
      }
      return changed;
    } finally {
      vipHistorySettlementInFlight = null;
    }
  })();

  return vipHistorySettlementInFlight;
}

async function fetchVirtualSportUpcomingCombined(
  sports: number,
  count: number,
  lng: string,
  tf: number,
  forceFresh: boolean
): Promise<{
  fetchedAt: string;
  basePayload: Record<string, unknown>;
  matches: Array<Record<string, unknown>>;
}> {
  const nowSec = Math.floor(Date.now() / 1000);
  const [lineRes, liveRes, footballVirtualList] = await Promise.all([
    fetch1xBetFeed('upcoming', sports, Math.max(count, 200), lng, tf, forceFresh).catch(() => null),
    fetch1xBetFeed('live', sports, Math.max(count, 160), lng, 0, forceFresh).catch(() => null),
    sports === 85
      ? fetchVirtualFifaFromFootballChamps(lng, tf, Math.max(count, 200)).catch(
          () => [] as Array<Record<string, unknown>>
        )
      : Promise.resolve([] as Array<Record<string, unknown>>),
  ]);

  if (!lineRes && !liveRes && footballVirtualList.length === 0) {
    throw new Error('Impossible de joindre le flux des matchs virtuels à venir');
  }

  const lineList = ((lineRes?.data as { Value?: Array<Record<string, unknown>> } | undefined)?.Value ?? []).filter(
    (m) => {
      const startSec = typeof m.S === 'number' && Number.isFinite(m.S) ? m.S : 0;
      return startSec === 0 || startSec > nowSec - 60;
    }
  );
  const livePreStart = ((liveRes?.data as { Value?: Array<Record<string, unknown>> } | undefined)?.Value ?? []).filter(
    (m) => isPreStartLiveFeedMatch(m, nowSec)
  );

  const byId = new Map<number, Record<string, unknown>>();
  for (const m of [...lineList, ...livePreStart, ...footballVirtualList]) {
    const id = typeof m?.I === 'number' ? m.I : null;
    if (id !== null && !byId.has(id)) {
      byId.set(id, m);
    }
  }

  const combined = Array.from(byId.values())
    .sort((a, b) => {
      const sa = typeof a.S === 'number' ? a.S : Number.MAX_SAFE_INTEGER;
      const sb = typeof b.S === 'number' ? b.S : Number.MAX_SAFE_INTEGER;
      return sa - sb;
    })
    .slice(0, count);

  const basePayload =
    ((lineRes?.data ?? liveRes?.data) as Record<string, unknown> | undefined) ?? { Success: true };
  const fetchedAt = lineRes?.fetchedAt || liveRes?.fetchedAt || new Date().toISOString();

  return { fetchedAt, basePayload, matches: combined };
}

async function collectSignalsForSport(sportId: number, count = 40, lng = 'fr', forceFresh = false) {
  if (!getSignalsAutoUpdateEnabled()) {
    const frozenSignals = resolveCuratedSignalsForSlot(sportId, []);
    return { fetchedAt: new Date().toISOString(), unmaskedSignals: frozenSignals };
  }

  const sKey = `${sportId}:${lng}:${Math.max(40, count)}`;
  const cachedSig = signalCache.get(sKey);
  if (!forceFresh && cachedSig && Date.now() - cachedSig.timestamp < SIGNAL_CACHE_TTL_MS) {
    return { fetchedAt: cachedSig.fetchedAt, unmaskedSignals: cachedSig.unmaskedSignals };
  }

  const isVirtual = VIRTUAL_SPORT_IDS.has(sportId);
  const nowSec = Math.floor(Date.now() / 1000);
  const [liveRes, upcomingRes, virtualUpcoming] = await Promise.all([
    fetch1xBetFeed('live', sportId, Math.max(isVirtual ? 120 : 40, count), lng, 0, forceFresh),
    isVirtual
      ? Promise.resolve(null)
      : fetch1xBetFeed('upcoming', sportId, Math.max(30, count), lng, 1440, forceFresh).catch(() => null),
    isVirtual
      ? fetchVirtualSportUpcomingCombined(sportId, Math.max(60, count), lng, 1440, forceFresh).catch(() => null)
      : Promise.resolve(null),
  ]);

  const rawLive = ((liveRes.data as { Value?: unknown[] })?.Value ?? []) as Parameters<
    typeof detectSignalsFromMatches
  >[0]['liveMatches'];
  const liveArr = isVirtual
    ? rawLive.filter((m) => !isPreStartLiveFeedMatch(m as unknown as Record<string, unknown>, nowSec))
    : rawLive;
  const upcomingArr = isVirtual
    ? ((virtualUpcoming?.matches ??
        rawLive.filter((m) =>
          isPreStartLiveFeedMatch(m as unknown as Record<string, unknown>, nowSec)
        )) as Parameters<typeof detectSignalsFromMatches>[0]['upcomingMatches'])
    : (((upcomingRes?.data as { Value?: unknown[] })?.Value ?? []) as Parameters<
        typeof detectSignalsFromMatches
      >[0]['upcomingMatches']);

  const allCandidates = detectSignalsFromMatches({
    liveMatches: liveArr,
    upcomingMatches: upcomingArr,
    sportLabelMap: SPORT_LABEL_MAP,
    sportId,
    isVip: true,
    lang: lng,
  });

  const curatedSignals = resolveCuratedSignalsForSlot(sportId, allCandidates);
  recordDetectedSignals(curatedSignals);
  signalCache.set(sKey, {
    timestamp: Date.now(),
    fetchedAt: liveRes.fetchedAt,
    unmaskedSignals: curatedSignals,
  });
  return { fetchedAt: liveRes.fetchedAt, unmaskedSignals: curatedSignals };
}

let vipDailyPackInFlight: Promise<VipDailyPackRecord | null> | null = null;
let vipEliteInFlight: Promise<VipEliteDailyPackRecord | null> | null = null;
let vipEliteCooldownUntilMs = 0;

async function ensureTodayVipEliteDailyPack(force = false): Promise<VipEliteDailyPackRecord | null> {
  const dateKey = new Date().toISOString().slice(0, 10);
  const existing = getVipEliteDailyPack(dateKey);

  // Strictly immutable once saved as ready for today: NEVER overwrite existing football/special picks.
  // Only append missing multi-sport (Basket 2, Tennis 2, Hockey 2) & Safe (1.80+) sections once!
  if (existing && existing.status === 'ready') {
    const missingMultiSport =
      existing.basketballPicks === undefined ||
      existing.tennisPicks === undefined ||
      existing.hockeyPicks === undefined ||
      existing.safePick === undefined;
    if (!missingMultiSport) {
      return existing;
    }
    if (vipEliteInFlight) return vipEliteInFlight;
    vipEliteInFlight = (async () => {
      try {
        const [fbRes, bkRes, tnRes, hkRes] = await Promise.all([
          fetch1xBetFeed('upcoming', 1, 250, 'fr', 1800, false).catch(() => null),
          fetch1xBetFeed('upcoming', 3, 150, 'fr', 1800, false).catch(() => null),
          fetch1xBetFeed('upcoming', 4, 150, 'fr', 1800, false).catch(() => null),
          fetch1xBetFeed('upcoming', 2, 150, 'fr', 1800, false).catch(() => null),
        ]);
        const extractValue = (r: typeof fbRes) =>
          ((r?.data as { Value?: RawSportFixture[] })?.Value ?? []) as RawSportFixture[];
        const multiSport = generateVipEliteMultiSportSections({
          dateKey,
          footballFixtures: extractValue(fbRes),
          basketballFixtures: extractValue(bkRes),
          tennisFixtures: extractValue(tnRes),
          hockeyFixtures: extractValue(hkRes),
        });
        return backfillVipEliteMultiSportSections(dateKey, multiSport) ?? existing;
      } catch {
        return existing;
      } finally {
        vipEliteInFlight = null;
      }
    })();
    return vipEliteInFlight;
  }

  if (!force && existing && existing.status === 'no_matches_today') {
    // If today had 0 matches, retry only after 15 minutes in case fixtures appear later
    const ageMs = Date.now() - Date.parse(existing.publishedAt);
    if (Number.isFinite(ageMs) && ageMs < 15 * 60 * 1000) {
      return existing;
    }
  }

  if (!force && Date.now() < vipEliteCooldownUntilMs) {
    return existing;
  }

  if (vipEliteInFlight) {
    return vipEliteInFlight;
  }

  vipEliteInFlight = (async () => {
    try {
      // Pull broad real 1xBet upcoming feeds for Football, Basketball, Tennis, and Hockey (next 30h)
      const [upcomingRes, bkRes, tnRes, hkRes] = await Promise.all([
        fetch1xBetFeed('upcoming', 1, 300, 'fr', 1800, force).catch(() => null),
        fetch1xBetFeed('upcoming', 3, 150, 'fr', 1800, force).catch(() => null),
        fetch1xBetFeed('upcoming', 4, 150, 'fr', 1800, force).catch(() => null),
        fetch1xBetFeed('upcoming', 2, 150, 'fr', 1800, force).catch(() => null),
      ]);
      const extractValue = (r: typeof upcomingRes) =>
        ((r?.data as { Value?: RawSportFixture[] })?.Value ?? []) as RawSportFixture[];
      const generated = await generateVipEliteDailyPack({
        dateKey,
        upcomingFixtures: extractValue(upcomingRes),
        basketballFixtures: extractValue(bkRes),
        tennisFixtures: extractValue(tnRes),
        hockeyFixtures: extractValue(hkRes),
      });
      vipEliteCooldownUntilMs = 0;
      const saved = saveVipEliteDailyPack(generated);
      if (saved.status === 'ready') {
        void notifyVipEliteDailyPublished(saved, false).catch(() => null);
      }
      return saved;
    } catch (err) {
      vipEliteCooldownUntilMs = Date.now() + 90 * 1000;
      if (force) throw err;
      return existing;
    } finally {
      vipEliteInFlight = null;
    }
  })();

  return vipEliteInFlight;
}
let vipDailyPackLastError: string | null = null;
let vipDailyPackCooldownUntilMs = 0;
let fifaBackfillCooldownUntilMs = 0;

function collectPackExclusions(pack: VipDailyPackRecord | null) {
  const ids = new Set<number>();
  const keys = new Set<string>();
  if (!pack) return { ids, keys };
  const addItem = (m: { matchId: number; homeTeam: string; awayTeam: string } | null | undefined) => {
    if (!m) return;
    ids.add(m.matchId);
    keys.add(normalizeFixtureKey(m.homeTeam, m.awayTeam));
  };
  addItem(pack.safePick);
  for (const m of pack.exactScoreMatches ?? []) addItem(m);
  for (const m of pack.firstHalfExactMatches ?? []) addItem(m);
  for (const m of pack.topFiveMatches ?? []) addItem(m);
  return { ids, keys };
}

function collectFreeExclusions(record: FreeDailyPicksRecord | null) {
  const ids = new Set<number>();
  const keys = new Set<string>();
  if (!record) return { ids, keys };
  for (const p of record.footballPicks ?? []) {
    ids.add(p.matchId);
    keys.add(normalizeFixtureKey(p.homeTeam, p.awayTeam));
  }
  if (record.basketballPick) {
    ids.add(record.basketballPick.matchId);
    keys.add(normalizeFixtureKey(record.basketballPick.homeTeam, record.basketballPick.awayTeam));
  }
  return { ids, keys };
}

async function ensureTodayVipDailyPack(force = false): Promise<VipDailyPackRecord | null> {
  if (force) {
    setVipPackAutoPaused(false);
    vipDailyPackCooldownUntilMs = 0;
  } else if (getVipPackAutoPaused()) {
    return null;
  }
  const schedule = getVipScheduleInfo();
  const rawExistingToday = getVipDailyPack(schedule.dateKey);
  const existingToday = sanitizeVipDailyPack(rawExistingToday);

  // Strictly select VIP pack ONCE per day: if already selected today, never regenerate Football on the same day
  if (!force && rawExistingToday) {
    if (
      existingToday &&
      rawExistingToday.fifaUpcomingMatches.length === 0 &&
      !rawExistingToday.fifaSourceCount &&
      Date.now() >= fifaBackfillCooldownUntilMs &&
      !vipDailyPackInFlight
    ) {
      vipDailyPackInFlight = (async () => {
        try {
          const fifaCombined = await fetchVirtualSportUpcomingCombined(85, 60, 'fr', 1440, false).catch(
            () => null
          );
          const fifaPreStart = (fifaCombined?.matches ?? []) as unknown as RawFootballFixture[];
          if (fifaPreStart.length === 0) {
            fifaBackfillCooldownUntilMs = Date.now() + 90 * 1000;
            return existingToday;
          }
          const fifaGenerated = await generateVipDailyPackWithGemini({
            dateKey: schedule.dateKey,
            upcomingMatches: [],
            fifaUpcomingMatches: fifaPreStart,
          });
          if (fifaGenerated.fifaUpcomingMatches.length > 0) {
            const mergedPack: VipDailyPackRecord = {
              ...rawExistingToday,
              fifaSourceCount: fifaGenerated.fifaSourceCount,
              fifaUpcomingMatches: fifaGenerated.fifaUpcomingMatches,
            };
            fifaBackfillCooldownUntilMs = 0;
            return sanitizeVipDailyPack(saveVipDailyPack(mergedPack));
          }
          fifaBackfillCooldownUntilMs = Date.now() + 2 * 60 * 1000;
          return existingToday;
        } catch {
          fifaBackfillCooldownUntilMs = Date.now() + 2 * 60 * 1000;
          return existingToday;
        } finally {
          vipDailyPackInFlight = null;
        }
      })();
      return vipDailyPackInFlight;
    }
    return existingToday;
  }

  if (!force && !schedule.isReleasedTime) {
    return sanitizeVipDailyPack(getLatestVipDailyPack());
  }
  if (!force && Date.now() < vipDailyPackCooldownUntilMs) {
    return existingToday ?? sanitizeVipDailyPack(getLatestVipDailyPack());
  }
  if (vipDailyPackInFlight) {
    return vipDailyPackInFlight;
  }

  vipDailyPackInFlight = (async () => {
    try {
      const [upcomingRes, fifaCombined] = await Promise.all([
        fetch1xBetFeed('upcoming', 1, 240, 'fr', 4320, force).catch(() => null),
        fetchVirtualSportUpcomingCombined(85, 80, 'fr', 1440, force).catch(() => null),
      ]);

      const rawUpcoming = ((upcomingRes?.data as { Value?: RawFootballFixture[] })?.Value ?? []) as RawFootballFixture[];
      const dedupUpcoming = deduplicateFeedMatches(
        rawUpcoming as unknown as Array<Record<string, unknown>>,
        1
      ) as unknown as RawFootballFixture[];
      const fifaPreStart = (fifaCombined?.matches ?? []) as unknown as RawFootballFixture[];

      const freeExclusions = collectFreeExclusions(getFreeDailyPicks(schedule.dateKey));
      const generated = await generateVipDailyPackWithGemini({
        dateKey: schedule.dateKey,
        upcomingMatches: dedupUpcoming,
        fifaUpcomingMatches: fifaPreStart,
        excludedMatchIds: freeExclusions.ids,
        excludedFixtureKeys: freeExclusions.keys,
      });

      vipDailyPackLastError = null;
      vipDailyPackCooldownUntilMs = 0;
      return sanitizeVipDailyPack(saveVipDailyPack(generated));
    } catch (err) {
      vipDailyPackLastError = err instanceof Error ? err.message : 'Erreur génération pack VIP du jour.';
      vipDailyPackCooldownUntilMs = Date.now() + 60 * 1000;
      if (force) {
        throw err;
      }
      return sanitizeVipDailyPack(getLatestVipDailyPack());
    } finally {
      vipDailyPackInFlight = null;
    }
  })();

  return vipDailyPackInFlight;
}

let freeDailyPicksInFlight: Promise<FreeDailyPicksRecord | null> | null = null;
let freeDailyPicksCooldownUntilMs = 0;

async function ensureTodayFreeDailyPicks(force = false): Promise<FreeDailyPicksRecord | null> {
  const dateKey = new Date().toISOString().slice(0, 10);
  const existing = getFreeDailyPicks(dateKey);
  const hasAnyToday = Boolean(
    existing && (existing.footballPicks.length > 0 || existing.basketballPick !== null)
  );

  // Strictly select Free Daily Picks ONCE per day (never re-select twice on the same day)
  if (!force && hasAnyToday) {
    return existing;
  }

  if (!force && existing && Date.now() < freeDailyPicksCooldownUntilMs) {
    return existing;
  }

  if (freeDailyPicksInFlight) {
    return freeDailyPicksInFlight;
  }

  freeDailyPicksInFlight = (async () => {
    try {
      const [footUpcoming, footLive, basketUpcoming, basketLive] = await Promise.all([
        fetch1xBetFeed('upcoming', 1, 120, 'fr', 2880, force).catch(() => null),
        fetch1xBetFeed('live', 1, 60, 'fr', 0, force).catch(() => null),
        fetch1xBetFeed('upcoming', 3, 80, 'fr', 2880, force).catch(() => null),
        fetch1xBetFeed('live', 3, 40, 'fr', 0, force).catch(() => null),
      ]);

      const footballUpcoming = ((footUpcoming?.data as { Value?: RawSportFixture[] })?.Value ?? []) as RawSportFixture[];
      const footballLive = ((footLive?.data as { Value?: RawSportFixture[] })?.Value ?? []) as RawSportFixture[];
      const basketballUpcoming = ((basketUpcoming?.data as { Value?: RawSportFixture[] })?.Value ?? []) as RawSportFixture[];
      const basketballLive = ((basketLive?.data as { Value?: RawSportFixture[] })?.Value ?? []) as RawSportFixture[];

      const vipExclusions = collectPackExclusions(getVipDailyPack(dateKey));
      const generated = await generateFreeDailyPicks({
        dateKey,
        footballUpcoming,
        footballLive,
        basketballUpcoming,
        basketballLive,
        excludedMatchIds: vipExclusions.ids,
        excludedFixtureKeys: vipExclusions.keys,
      });

      freeDailyPicksCooldownUntilMs = Date.now() + 60 * 1000;
      if (generated.footballPicks.length > 0 || generated.basketballPick) {
        return saveFreeDailyPicks(generated);
      }
      return existing ?? generated;
    } catch {
      freeDailyPicksCooldownUntilMs = Date.now() + 45 * 1000;
      return existing;
    } finally {
      freeDailyPicksInFlight = null;
    }
  })();

  return freeDailyPicksInFlight;
}

function getAuthHeaderFromReq(req: express.Request): string | string[] | undefined {
  return req.headers['x-auth-token'] || req.headers.authorization;
}

async function resolveAdminFromReq(req: express.Request): Promise<VerifiedFirebaseUser | null> {
  const rawAuthHeader = getAuthHeaderFromReq(req);
  const firebaseUser = await verifyFirebaseIdToken(rawAuthHeader);
  if (firebaseUser?.isAdmin) {
    return firebaseUser;
  }

  const rawAdminHeader = extractRawAuthToken(req.headers['x-admin-token']);
  const adminFromHeader = verifyAdminPhoneToken(rawAdminHeader);
  if (adminFromHeader?.isAdmin) {
    return adminFromHeader;
  }

  const rawAuthTok = extractRawAuthToken(rawAuthHeader);
  const adminFromAuth = verifyAdminPhoneToken(rawAuthTok);
  if (adminFromAuth?.isAdmin) {
    return adminFromAuth;
  }

  const rawPhoneToken = extractRawAuthToken(req.headers['x-phone-token']);
  const verifiedPhone = verifyPhoneToken(rawPhoneToken);
  if (verifiedPhone?.isAdmin) {
    return {
      uid: 'phone-admin-22396158059',
      email: 'djinphassa7@gmail.com',
      emailVerified: true,
      isAdmin: true,
    };
  }

  const rawEmailToken = extractRawAuthToken(req.headers['x-email-token']);
  const verifiedEmail = verifyEmailToken(rawEmailToken);
  if (verifiedEmail?.isAdmin) {
    return {
      uid: `email-admin-${verifiedEmail.email}`,
      email: verifiedEmail.email,
      emailVerified: true,
      isAdmin: true,
    };
  }

  return null;
}

async function resolveRequestContext(req: express.Request) {
  const rawAuthHeader = getAuthHeaderFromReq(req);
  const rawToken = extractRawAuthToken(rawAuthHeader);
  const rawAdminHeader = extractRawAuthToken(req.headers['x-admin-token']);
  const firebaseUser = await verifyFirebaseIdToken(rawAuthHeader);
  const adminFromHeader = rawAdminHeader ? verifyAdminPhoneToken(rawAdminHeader) : null;
  const adminUser = firebaseUser?.isAdmin
    ? firebaseUser
    : adminFromHeader?.isAdmin
      ? adminFromHeader
      : await resolveAdminFromReq(req);
  const clientId = String(req.headers['x-client-id'] ?? req.query.clientId ?? req.body?.clientId ?? '');
  const vipToken = String(req.headers['x-vip-token'] ?? req.body?.vipToken ?? '');
  const rawPhoneToken = extractRawAuthToken(req.headers['x-phone-token']);
  const verifiedPhone = verifyPhoneToken(rawPhoneToken);
  const rawEmailToken = extractRawAuthToken(req.headers['x-email-token']);
  const verifiedEmail = verifyEmailToken(rawEmailToken);
  const phoneKey = verifiedPhone?.phoneKey ?? null;
  const accountPhone = phoneKey ? phoneKey.replace(':', ' ') : null;
  const subjectId = verifiedEmail
    ? `email:${verifiedEmail.email}`
    : resolveSubjectId(firebaseUser, clientId, phoneKey);
  const isAdmin = Boolean(
    firebaseUser?.isAdmin ||
      adminUser?.isAdmin ||
      verifiedPhone?.isAdmin ||
      verifiedEmail?.isAdmin
  );
  const adminTokenInvalid = Boolean(rawAdminHeader && !adminFromHeader?.isAdmin);
  const authExpired = Boolean(
    !isAdmin &&
      ((rawToken && !firebaseUser && !adminUser) ||
        adminTokenInvalid ||
        (rawPhoneToken && !verifiedPhone) ||
        (rawEmailToken && !verifiedEmail))
  );
  let vip = checkVipStatus(subjectId, vipToken, phoneKey);
  if (!vip.isVip && !isAdmin && firebaseUser && rawToken && !rawToken.startsWith('admphone.')) {
    const fsVip = await checkFirestoreVipEntitlement(firebaseUser.uid, rawToken);
    if (fsVip.isVip) {
      vip = fsVip;
    }
  }
  if (isAdmin && !vip.isVip) {
    vip = {
      isVip: true,
      expiresAtMs: vip.expiresAtMs ?? Date.now() + 30 * 24 * 60 * 60 * 1000,
      source: 'admin',
      plan: 'vip_premium_30d',
    };
  }
  return {
    firebaseUser,
    adminUser,
    isAdmin,
    isVip: vip.isVip || isAdmin,
    authExpired,
    adminTokenInvalid,
    subjectId,
    vip,
    phoneKey,
    verifiedPhoneKey: verifiedPhone?.phoneKey ?? null,
    accountPhone,
  };
}

export function createApiApp(): express.Express {
  const app = express();
  app.use(express.json({ limit: '8mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/live', async (req, res) => {
    const { sports, count, lng, forceFresh } = parseCommonParams(req.query);
    try {
      const result = await fetch1xBetFeed('live', sports, count, lng, 0, forceFresh);
      let payload = result.data as { Value?: Array<Record<string, unknown>>; [k: string]: unknown };
      if (VIRTUAL_SPORT_IDS.has(sports) && Array.isArray(payload?.Value)) {
        const nowSec = Math.floor(Date.now() / 1000);
        const activeOnly = payload.Value.filter((m) => !isPreStartLiveFeedMatch(m, nowSec));
        payload = { ...payload, Value: activeOnly.slice(0, count) };
      }
      res.json({
        fetchedAt: result.fetchedAt,
        params: { sports, count, lng },
        data: payload,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur réseau inconnue';
      res.status(422).json({
        error: `Impossible de récupérer les matchs live : ${message}`,
        params: { sports, count, lng },
      });
    }
  });

  app.get('/api/upcoming', async (req, res) => {
    const { sports, count, lng, forceFresh } = parseCommonParams(req.query);
    const rawTf = Number.parseInt(String(req.query.tf ?? '2200000'), 10);
    const tf = Number.isFinite(rawTf) && rawTf >= 60 && rawTf <= 2200000 ? rawTf : 2200000;

    try {
      // Virtual sports (FIFA 85, SEGA 276, etc.): combine LineFeed upcoming, LiveFeed pre-start, and FIFA eSports Battle champs
      if (VIRTUAL_SPORT_IDS.has(sports)) {
        const combined = await fetchVirtualSportUpcomingCombined(sports, count, lng, tf, forceFresh);
        res.json({
          fetchedAt: combined.fetchedAt,
          params: { sports, count, lng, tf },
          data: { ...combined.basePayload, Value: combined.matches },
        });
        return;
      }

      const result = await fetch1xBetFeed('upcoming', sports, count, lng, tf, forceFresh);
      const rawObj = result.data as { Value?: Array<Record<string, unknown>> };
      if (Array.isArray(rawObj?.Value) && rawObj.Value.length === 0) {
        const nowSec = Math.floor(Date.now() / 1000);
        const liveFallback = await fetch1xBetFeed('live', sports, Math.max(count, 120), lng, 0, forceFresh);
        const liveData = liveFallback.data as { Value?: Array<Record<string, unknown>>; [k: string]: unknown };
        const preStart = (liveData.Value ?? [])
          .filter((m) => isPreStartLiveFeedMatch(m, nowSec))
          .sort((a, b) => {
            const sa = typeof a.S === 'number' ? a.S : Number.MAX_SAFE_INTEGER;
            const sb = typeof b.S === 'number' ? b.S : Number.MAX_SAFE_INTEGER;
            return sa - sb;
          })
          .slice(0, count);

        res.json({
          fetchedAt: liveFallback.fetchedAt,
          params: { sports, count, lng, tf },
          data: { ...liveData, Value: preStart },
        });
        return;
      }

      res.json({
        fetchedAt: result.fetchedAt,
        params: { sports, count, lng, tf },
        data: result.data,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur réseau inconnue';
      res.status(422).json({
        error: `Impossible de récupérer les matchs à venir : ${message}`,
        params: { sports, count, lng, tf },
      });
    }
  });

  app.get('/api/finished', async (req, res) => {
    const { sports, lng, forceFresh } = parseCommonParams(req.query);
    const rawOffset = Number.parseInt(String(req.query.dayOffset ?? '0'), 10);
    const dayOffset = Number.isFinite(rawOffset) ? Math.min(7, Math.max(0, rawOffset)) : 0;
    const rawChampId = Number.parseInt(String(req.query.champId ?? ''), 10);
    const champId = Number.isFinite(rawChampId) && rawChampId > 0 ? rawChampId : null;
    const rawPriority = String(req.query.priorityLeagues ?? '').trim();
    const priorityLeagues = rawPriority
      ? rawPriority
          .split('||')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 12)
      : undefined;

    try {
      const result = await fetch1xBetFinished(
        sports,
        lng,
        dayOffset,
        champId,
        forceFresh,
        priorityLeagues
      );
      res.json({
        fetchedAt: result.fetchedAt,
        params: { sports, lng, dayOffset, champId },
        data: result.payload,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur réseau inconnue';
      res.status(422).json({
        error: `Impossible de récupérer les matchs terminés : ${message}`,
        params: { sports, lng, dayOffset, champId },
      });
    }
  });

  app.post('/api/finished/verify-snapshots', async (req, res) => {
    const body = (req.body ?? {}) as {
      snapshots?: Array<{
        matchId?: number;
        homeTeam?: string;
        awayTeam?: string;
        league?: string;
        sportId?: number;
        sportName?: string;
        savedAtIso?: string;
      }>;
      lng?: string;
      fresh?: boolean;
      dayOffset?: number;
      allDays?: boolean;
    };
    const rawLng = String(body.lng ?? 'fr').toLowerCase().trim();
    const lng = ALLOWED_LANGS.has(rawLng) ? rawLng : 'fr';
    const forceFresh = Boolean(body.fresh);
    const requestedOffset =
      typeof body.dayOffset === 'number' && Number.isFinite(body.dayOffset)
        ? Math.min(7, Math.max(0, Math.round(body.dayOffset)))
        : 0;
    const scanAllDays = body.allDays !== false && requestedOffset === 0;
    const snapshots = Array.isArray(body.snapshots) ? body.snapshots.slice(0, 150) : [];

    if (snapshots.length === 0) {
      res.json({
        fetchedAt: new Date().toISOString(),
        items: [],
        checkedSports: 0,
        checkedDays: 0,
        checkedChamps: 0,
      });
      return;
    }

    const baseSportIds = [1, 85, 40, 3, 4, 2, 6, 8, 10, 276, 91, 89, 94];
    const sportIdSet = new Set<number>(baseSportIds);
    for (const s of snapshots) {
      if (typeof s.sportId === 'number' && s.sportId >= 1 && s.sportId <= 300) {
        sportIdSet.add(s.sportId);
      }
    }
    const sportIdsParam = Array.from(sportIdSet).join(',');

    const normalizeToken = (raw: string) =>
      String(raw || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();

    const normalizeTeamToken = (raw: string) =>
      String(raw || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\b(fc|cf|sc|ac|as|us|fk|sk|bk|nk|cd|ud|sd|ec|rc|afc|ssc|u19|u20|u21|u23|women|femmes|f)\b/g, ' ')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();

    const isVirtualSnap = (sportId?: number, league?: string) =>
      (typeof sportId === 'number' && VIRTUAL_SPORT_IDS.has(sportId)) ||
      /fifa|fc\s*2[4-9]|5\s*[x×]\s*5|4\s*[x×]\s*4|\brush\b|\bpenalty\b|esports?\s*battle|esoccer|volta\s*daily|virtual/i.test(
        String(league || '')
      );

    const snapshotIds = new Set<number>();
    const nonVirtualTeamPairs = new Array<{ home: string; away: string }>();
    const leagueTargets = new Set<string>();
    let hasFifaSnapshot = false;

    for (const s of snapshots) {
      if (typeof s.matchId === 'number' && Number.isFinite(s.matchId)) {
        snapshotIds.add(s.matchId);
      }
      const virt = isVirtualSnap(s.sportId, s.league);
      if (virt) hasFifaSnapshot = true;
      if (!virt) {
        const h = normalizeTeamToken(s.homeTeam || '');
        const a = normalizeTeamToken(s.awayTeam || '');
        if (h && a) nonVirtualTeamPairs.push({ home: h, away: a });
      }
      const rawLeague = String(s.league || '').trim();
      if (rawLeague) {
        const full = normalizeToken(rawLeague);
        if (full.length >= 3) leagueTargets.add(full);
        for (const part of rawLeague.split(/\.\s*/)) {
          const p = normalizeToken(part);
          if (p.length >= 3) leagueTargets.add(p);
        }
      }
    }
    const leagueTargetList = Array.from(leagueTargets);

    const now = Date.now();
    const nowDate = new Date(now);
    const todayUtcMidnight = Math.floor(
      Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth(), nowDate.getUTCDate()) / 1000
    );

    // Always inspect days 0 and 1, plus every calendar day offset (2..7) present in saved snapshots
    const dayOffsetSet = new Set<number>(requestedOffset > 0 ? [requestedOffset] : [0, 1]);
    if (scanAllDays) {
      for (const s of snapshots) {
        if (!s.savedAtIso) continue;
        const parsedMs = Date.parse(s.savedAtIso);
        if (!Number.isFinite(parsedMs)) continue;
        const snapUtcMidnight = Math.floor(
          Date.UTC(
            new Date(parsedMs).getUTCFullYear(),
            new Date(parsedMs).getUTCMonth(),
            new Date(parsedMs).getUTCDate()
          ) / 1000
        );
        const diffDays = Math.round((todayUtcMidnight - snapUtcMidnight) / 86400);
        if (diffDays >= 0 && diffDays <= 7) {
          dayOffsetSet.add(diffDays);
          // Also include the day right after a match was saved (e.g. saved late at night, finished after midnight)
          if (diffDays > 0) dayOffsetSet.add(diffDays - 1);
        }
      }
    }
    const dayOffsetsToCheck = Array.from(dayOffsetSet).sort((a, b) => a - b);

    const idsSig = Array.from(snapshotIds).sort((a, b) => a - b).join(',');
    const cacheKey = `verify-all-v2:${lng}:d${dayOffsetsToCheck.join('-')}:${idsSig.slice(0, 120)}:${snapshots.length}`;
    const cached = feedCache.get(cacheKey);
    if (!forceFresh && cached && now - cached.timestamp < 15000) {
      res.json(cached.payload);
      return;
    }

    try {
      const dayWindows = dayOffsetsToCheck.map((offset) => ({
        offset,
        dateFrom: todayUtcMidnight - offset * 86400,
        dateTo: todayUtcMidnight - (offset - 1) * 86400,
      }));

      // Fetch championship lists for every needed single-day window
      const champsPerWindow = await Promise.all(
        dayWindows.map(async (win) => {
          const champsUrl = new URL(RESULT_CHAMPS_URL);
          champsUrl.searchParams.set('dateFrom', String(win.dateFrom));
          champsUrl.searchParams.set('dateTo', String(win.dateTo));
          champsUrl.searchParams.set('lng', lng);
          champsUrl.searchParams.set('sportIds', sportIdsParam);
          const champsRes = await fetch1xBetWithMirror(champsUrl).catch(() => null);
          if (!champsRes || !champsRes.ok) return { ...win, champs: [] as ResultChampItem[] };
          const json = (await champsRes.json()) as ResultChampsResponse;
          return { ...win, champs: Array.isArray(json.items) ? json.items : [] };
        })
      );

      // Select all matching championships per day window (up to 80/day, all virtual leagues if any FIFA snapshot exists)
      const batchRequests: Array<{ dateFrom: number; dateTo: number; champIds: number[] }> = [];
      let totalChampsChecked = 0;

      for (const win of champsPerWindow) {
        const scored: Array<{ id: number; score: number }> = [];
        const seenChampIds = new Set<number>();

        for (const c of win.champs) {
          if (!c || typeof c.id !== 'number' || seenChampIds.has(c.id)) continue;
          if (isSyntheticLeagueName(c.name || '', c.sportId)) continue;
          const cn = normalizeToken(c.name || '');
          let score = 0;

          if (cn) {
            for (const t of leagueTargetList) {
              if (cn === t) {
                score = Math.max(score, 100);
              } else if (cn.includes(t) || t.includes(cn)) {
                score = Math.max(score, 80);
              } else {
                const tWords = t.split(' ').filter((w) => w.length >= 4);
                const matches = tWords.filter((w) => cn.includes(w)).length;
                if (tWords.length >= 2 && matches >= 2) {
                  score = Math.max(score, 50 + matches * 5);
                }
              }
            }
          }

          if (hasFifaSnapshot && VIRTUAL_SPORT_IDS.has(c.sportId)) {
            score = Math.max(score, 45);
          }

          if (score > 0) {
            seenChampIds.add(c.id);
            scored.push({ id: c.id, score });
          }
        }

        scored.sort((a, b) => b.score - a.score);
        const dayChampIds = scored.slice(0, 80).map((x) => x.id);
        totalChampsChecked += dayChampIds.length;

        // 1xBet result/mobile/api/v2/games supports comma-separated champIds (batch 12 per call)
        const BATCH_SIZE = 12;
        for (let i = 0; i < dayChampIds.length; i += BATCH_SIZE) {
          batchRequests.push({
            dateFrom: win.dateFrom,
            dateTo: win.dateTo,
            champIds: dayChampIds.slice(i, i + BATCH_SIZE),
          });
        }
      }

      // Execute batched requests with bounded concurrency to stay fast and avoid rate limits
      const allRawGames: Array<Record<string, unknown>> = [];
      const CONCURRENCY = 6;
      for (let i = 0; i < batchRequests.length; i += CONCURRENCY) {
        const chunk = batchRequests.slice(i, i + CONCURRENCY);
        const results = await Promise.all(
          chunk.map(async (reqBatch) => {
            const gamesUrl = new URL(RESULT_GAMES_URL);
            gamesUrl.searchParams.set('dateFrom', String(reqBatch.dateFrom));
            gamesUrl.searchParams.set('dateTo', String(reqBatch.dateTo));
            gamesUrl.searchParams.set('lng', lng);
            gamesUrl.searchParams.set('champIds', reqBatch.champIds.join(','));
            const r = await fetch1xBetWithMirror(gamesUrl).catch(() => null);
            if (!r || !r.ok) return [] as Array<Record<string, unknown>>;
            const json = (await r.json()) as ResultGamesResponse;
            return Array.isArray(json.items) ? json.items : [];
          })
        );
        for (const list of results) {
          allRawGames.push(...list);
        }
      }

      // Filter strictly to games matching at least one snapshot (exact matchId always, or non-virtual team pair)
      const looselyMatch = (a: string, b: string) => {
        if (!a || !b) return false;
        if (a === b) return true;
        return a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a));
      };

      const matchedById = new Map<number, Record<string, unknown>>();
      for (const g of allRawGames) {
        const id = typeof g.id === 'number' ? g.id : null;
        if (id === null || matchedById.has(id)) continue;
        if (snapshotIds.has(id)) {
          matchedById.set(id, g);
          continue;
        }
        const itemSportId = typeof g.sportId === 'number' ? g.sportId : undefined;
        const champName = typeof g.champName === 'string' ? g.champName : '';
        if (isVirtualSnap(itemSportId, champName)) continue;

        const h = normalizeTeamToken(typeof g.opp1 === 'string' ? g.opp1 : '');
        const a = normalizeTeamToken(typeof g.opp2 === 'string' ? g.opp2 : '');
        if (!h || !a) continue;

        if (nonVirtualTeamPairs.some((p) => looselyMatch(p.home, h) && looselyMatch(p.away, a))) {
          matchedById.set(id, g);
        }
      }

      const items = Array.from(matchedById.values()).sort((a, b) => {
        const da = typeof a.dateStart === 'number' ? a.dateStart : 0;
        const db = typeof b.dateStart === 'number' ? b.dateStart : 0;
        return db - da;
      });

      const payload = {
        fetchedAt: new Date(now).toISOString(),
        checkedSports: sportIdSet.size,
        checkedDays: dayOffsetsToCheck.length,
        checkedChamps: totalChampsChecked,
        items,
      };
      feedCache.set(cacheKey, { timestamp: now, payload });
      res.json(payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur réseau inconnue';
      res.status(422).json({
        error: `Vérification multi-sports impossible : ${message}`,
      });
    }
  });

  app.get('/api/live/download', async (req, res) => {
    const { sports, count, lng } = parseCommonParams(req.query);
    try {
      const result = await fetch1xBetFeed('live', sports, count, lng, 0, false);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="live_1xbet.json"');
      res.send(JSON.stringify(result.data, null, 2));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur réseau inconnue';
      res.status(422).json({ error: message });
    }
  });

  // Live & pre-match imbalance signals (auto-recorded to history & settled asynchronously)
  app.get('/api/signals', async (req, res) => {
    const { sports, count, lng, forceFresh } = parseCommonParams(req.query);
    try {
      const ctx = await resolveRequestContext(req);
      const isVip = ctx.isVip;

      const signalsAutoUpdateEnabled = getSignalsAutoUpdateEnabled();
      const { fetchedAt, unmaskedSignals } = await collectSignalsForSport(sports, count, lng, forceFresh);
      if (signalsAutoUpdateEnabled) {
        void settleActiveAutoSignals(false);
      }

      const signals = maskSignalsForViewer(unmaskedSignals, isVip);
      const quota = getFreeQuotaInfo(ctx.subjectId);
      const now = Date.now();
      const freeCycleNextAtMs = Math.ceil(now / FREE_SIGNAL_WINDOW_MS) * FREE_SIGNAL_WINDOW_MS;
      const vipCycleNextAtMs = Math.ceil(now / VIP_SIGNAL_WINDOW_MS) * VIP_SIGNAL_WINDOW_MS;

      res.json({
        fetchedAt,
        isVip,
        signalsAutoUpdateEnabled,
        freeQuotaRemaining: isVip ? null : quota.remaining,
        freeCycleNextAtMs,
        vipCycleNextAtMs,
        totalSignals: signals.length,
        signals,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur lors de la détection des signaux';
      res.status(422).json({ error: message });
    }
  });

  // Automatically recorded & settled Signal History
  app.get('/api/signals/history', async (req, res) => {
    try {
      const ctx = await resolveRequestContext(req);
      const isVip = ctx.isVip;
      const forceFresh = req.query.fresh === '1' || req.query.fresh === 'true';

      const settledNow = await settleActiveAutoSignals(forceFresh);
      const rawItems = listAutoSignals(isVip ? 250 : 30);

      const items = rawItems.map((item) => {
        const hideVipActivePrediction = item.tier === 'vip' && item.status === 'active' && !isVip;
        const tsDate = new Date(item.settledAt || item.createdAt);
        const createdAtText = Number.isNaN(tsDate.getTime())
          ? 'Récent'
          : tsDate.toLocaleString('fr-FR', {
              day: '2-digit',
              month: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
            });

        return {
          id: item.id,
          matchId: item.matchId,
          sportId: item.sportId,
          league: item.league,
          homeTeam: item.homeTeam,
          awayTeam: item.awayTeam,
          homeLogo: item.homeLogo ?? undefined,
          awayLogo: item.awayLogo ?? undefined,
          marketType: item.marketType,
          prediction: hideVipActivePrediction ? 'Signal VIP Premium (en cours)' : item.prediction,
          exactScorePrediction: hideVipActivePrediction
            ? undefined
            : item.exactScorePrediction || undefined,
          halfTimePrediction: hideVipActivePrediction
            ? undefined
            : item.halfTimePrediction || undefined,
          odds: item.odds,
          confidence: item.confidence,
          tier: item.tier,
          status: item.status,
          finalScore: item.finalScore || undefined,
          createdAtText,
        };
      });

      res.json({
        fetchedAt: new Date().toISOString(),
        settledNow,
        isVip,
        items,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur historique automatique';
      res.status(422).json({ error: message });
    }
  });

  // Real Flashscore-style sports news
  app.get('/api/news', async (req, res) => {
    const rawLang = String(req.query.lng ?? 'fr').toLowerCase().trim();
    const forceFresh = req.query.fresh === '1' || req.query.fresh === 'true';
    try {
      const result = await fetchSportsNews(rawLang, forceFresh);
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur actualités sportives';
      res.status(422).json({ error: message });
    }
  });

  // Match detail access check (VIP unlocked vs Free daily 2 Football + 1 Basketball = 3/day per account)
  app.post('/api/match/access', async (req, res) => {
    try {
      const ctx = await resolveRequestContext(req);
      const isVip = ctx.isVip;
      const matchId = typeof req.body?.matchId === 'number' ? req.body.matchId : Number(req.body?.matchId);
      const sportId = typeof req.body?.sportId === 'number' ? req.body.sportId : undefined;
      const sportName = typeof req.body?.sportName === 'string' ? req.body.sportName : undefined;

      if (!Number.isFinite(matchId)) {
        res.status(400).json({ error: 'Identifiant du match invalide.' });
        return;
      }

      if (isVip || ctx.isAdmin) {
        const quota = getFreeQuotaInfo(ctx.subjectId);
        res.json({
          ok: true,
          isVip: true,
          isAdmin: ctx.isAdmin,
          isFreeFeatured: false,
          allowed: true,
          locked: false,
          quota,
        });
        return;
      }

      const access = consumeFreeMatchQuota(ctx.subjectId, matchId, sportId, sportName);
      res.json({
        ok: true,
        isVip: false,
        authExpired: ctx.authExpired,
        allowed: access.allowed,
        locked: !access.allowed,
        sportCategory: access.sportCategory,
        reason: access.reason ?? null,
        quota: access,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur vérification accès match';
      res.status(422).json({ error: message });
    }
  });

  // Available AI analysis engines and live server configuration status
  app.get('/api/ai/engines', (_req, res) => {
    res.json({ engines: getAvailableAiEngines() });
  });

  // Multi-engine AI tactical & exact-score match analysis (IA Gratuit / Gemini / Claude / ChatGPT)
  app.post('/api/ai/analyze', async (req, res) => {
    try {
      const ctx = await resolveRequestContext(req);
      const isVip = ctx.isVip;
      const match = req.body?.match as Record<string, unknown> | undefined;
      const mode: 'live' | 'upcoming' = req.body?.mode === 'upcoming' ? 'upcoming' : 'live';
      const lang = String(req.body?.lang ?? 'fr').toLowerCase().trim();
      const fresh = Boolean(req.body?.fresh);
      const engine = normalizeAiEngineId(req.body?.engine);

      if (!match || typeof match.I !== 'number') {
        res.status(400).json({ error: 'Données du match invalides.' });
        return;
      }

      let remaining = 999;
      let windowResetAtMs = Date.now() + FREE_WINDOW_MS;

      if (!isVip && !ctx.isAdmin) {
        const sportId = typeof match.SI === 'number' ? match.SI : undefined;
        const sportName = typeof match.SN === 'string' ? match.SN : undefined;
        const quota = consumeFreeMatchQuota(ctx.subjectId, match.I, sportId, sportName);
        remaining = quota.remaining;
        windowResetAtMs = quota.windowResetAtMs;
        if (!quota.allowed) {
          res.status(403).json({
            error:
              quota.reason ||
              'Quota gratuit du jour atteint (2 matchs Football + 1 match Basket, soit 3 matchs gratuits/jour par numéro de compte). Passez à VIP Premium.',
            quotaExceeded: true,
            authExpired: ctx.authExpired,
            sportCategory: quota.sportCategory,
            quota,
            windowResetAtMs,
          });
          return;
        }
      }

      const analysis = await analyzeMatchWithGemini({ match, mode, lang, isVip, fresh, engine });
      res.json({
        matchId: match.I,
        isVip,
        freeQuotaRemaining: isVip ? null : remaining,
        windowResetAtMs,
        aiEngineUsed: analysis.aiEngineUsed,
        aiEngineLabel: analysis.aiEngineLabel,
        aiLatencyMs: analysis.aiLatencyMs,
        analysis,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur analyse IA';
      const status = /quota|429/i.test(message) ? 429 : 422;
      res.status(status).json({ error: `Analyse IA indisponible : ${message}` });
    }
  });

  // Client Assistant Chat endpoint for guiding users, troubleshooting, and inspecting screenshots
  app.post('/api/support/chat', async (req, res) => {
    try {
      const ctx = await resolveRequestContext(req);
      const quota = getFreeQuotaInfo(ctx.subjectId);
      const payments = listPaymentsForViewer(ctx.subjectId, ctx.phoneKey);

      const message = typeof req.body?.message === 'string' ? req.body.message : '';
      const history = Array.isArray(req.body?.history)
        ? (req.body.history as SupportChatHistoryItem[])
        : [];
      const activeTab = typeof req.body?.activeTab === 'string' ? req.body.activeTab : 'home';
      const lang = String(req.body?.lang ?? 'fr').toLowerCase().trim();

      let imageBase64: string | undefined;
      let imageMimeType: string | undefined;
      const rawImageDataUrl =
        typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl.trim() : '';
      if (rawImageDataUrl) {
        const m = rawImageDataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/i);
        if (m) {
          imageMimeType = m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase();
          imageBase64 = m[2];
        }
      }

      const freeQuotaText = ctx.isVip
        ? 'Illimité (VIP actif)'
        : `${quota.footballRemaining} Football + ${quota.basketballRemaining} Basket restants aujourd'hui`;

      const result = await generateSupportChatReply({
        message,
        history,
        imageBase64,
        imageMimeType,
        context: {
          isVip: ctx.isVip,
          vipExpiresAtMs: ctx.vip.expiresAtMs,
          accountPhone: ctx.accountPhone,
          userEmail: ctx.firebaseUser?.email ?? null,
          freeQuotaText,
          recentPayments: payments.slice(0, 4).map((p) => ({
            ref: p.reference || p.refKey,
            status: p.status,
            amountFcfa: p.amountFcfa,
            method: p.provider,
            note: p.reviewNote || p.aiSummary,
          })),
          activeTab,
          lang,
        },
      });

      res.json(result);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Erreur Assistant Client. Réessayez.';
      res.status(422).json({ error: message });
    }
  });

  // Consolidated Gemini AI analysis across all currently favorited matches simultaneously
  app.post('/api/ai/favorites-summary', async (req, res) => {
    try {
      const ctx = await resolveRequestContext(req);
      const isVip = ctx.isVip;
      const lang = String(req.body?.lang ?? 'fr').toLowerCase().trim();
      const fresh = Boolean(req.body?.fresh);
      const rawMatches = Array.isArray(req.body?.matches) ? req.body.matches : [];

      const matches: FavoriteSummaryMatchInput[] = rawMatches
        .filter(
          (item: unknown): item is Record<string, unknown> =>
            Boolean(item && typeof item === 'object' && typeof (item as Record<string, unknown>).matchId === 'number')
        )
        .slice(0, 12)
        .map((m: Record<string, unknown>) => ({
          matchId: Number(m.matchId),
          status:
            m.status === 'live' || m.status === 'finished' ? m.status : 'upcoming',
          sport: String(m.sport ?? 'Football').slice(0, 40),
          league: String(m.league ?? 'Compétition').slice(0, 80),
          homeTeam: String(m.homeTeam ?? 'Équipe 1').slice(0, 70),
          awayTeam: String(m.awayTeam ?? 'Équipe 2').slice(0, 70),
          scoreText: String(m.scoreText ?? '—').slice(0, 24),
          clockOrTime: String(m.clockOrTime ?? '—').slice(0, 32),
          odds: m.odds && typeof m.odds === 'object' ? (m.odds as FavoriteSummaryMatchInput['odds']) : undefined,
          winProb:
            m.winProb && typeof m.winProb === 'object'
              ? (m.winProb as FavoriteSummaryMatchInput['winProb'])
              : null,
          statsPreview: Array.isArray(m.statsPreview)
            ? (m.statsPreview as Array<{ label: string; home: string; away: string }>).slice(0, 6)
            : undefined,
        }));

      if (matches.length === 0) {
        res.status(400).json({ error: 'Marquez au moins un match en favori pour générer le résumé IA consolidé.' });
        return;
      }

      const summary = await generateFavoritesConsolidatedSummary({
        matches,
        lang,
        isVip,
        fresh,
      });

      res.json({
        generatedAt: new Date().toISOString(),
        matchCount: matches.length,
        isVip,
        summary,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur résumé IA des favoris';
      const status = /quota|429/i.test(message) ? 429 : 422;
      res.status(status).json({ error: `Résumé IA favoris indisponible : ${message}` });
    }
  });

  // Championship standings, form (5/10/15), probable lineups, coaches & absents/injuries
  app.post('/api/match/intel', async (req, res) => {
    try {
      const league = typeof req.body?.league === 'string' ? req.body.league.trim() : '';
      const leagueId = typeof req.body?.leagueId === 'number' ? req.body.leagueId : undefined;
      const country = typeof req.body?.country === 'string' ? req.body.country.trim() : undefined;
      const sport = typeof req.body?.sport === 'string' ? req.body.sport.trim() : 'Football';
      const sportId = typeof req.body?.sportId === 'number' ? req.body.sportId : undefined;
      const homeTeam = typeof req.body?.homeTeam === 'string' ? req.body.homeTeam.trim() : '';
      const awayTeam = typeof req.body?.awayTeam === 'string' ? req.body.awayTeam.trim() : '';
      const matchId = typeof req.body?.matchId === 'number' ? req.body.matchId : undefined;
      const teamsInLeague = Array.isArray(req.body?.teamsInLeague)
        ? req.body.teamsInLeague.filter((t: unknown): t is string => typeof t === 'string' && t.trim().length > 0).slice(0, 24)
        : [];
      const lang = String(req.body?.lang ?? 'fr').toLowerCase().trim();
      const fresh = Boolean(req.body?.fresh);
      const standingsOnly = Boolean(req.body?.standingsOnly);

      if (!league && !homeTeam && !awayTeam) {
        res.status(400).json({ error: 'Championnat ou équipes manquants.' });
        return;
      }

      if (!standingsOnly && typeof matchId === 'number') {
        const ctx = await resolveRequestContext(req);
        const isVip = ctx.isVip;
        if (!isVip && !ctx.isAdmin) {
          const quota = consumeFreeMatchQuota(ctx.subjectId, matchId, sportId, sport);
          if (!quota.allowed) {
            res.status(403).json({
              error:
                quota.reason ||
                'Détails du match réservés à l’Abonnement VIP Premium (Gratuit : 2 Football + 1 Basket = 3 matchs / jour par compte).',
              quotaExceeded: true,
              authExpired: ctx.authExpired,
              quota,
            });
            return;
          }
        }
      }

      const homeTeamEn = typeof req.body?.homeTeamEn === 'string' ? req.body.homeTeamEn.trim() : undefined;
      const awayTeamEn = typeof req.body?.awayTeamEn === 'string' ? req.body.awayTeamEn.trim() : undefined;
      const kickoffUnix = typeof req.body?.kickoffUnix === 'number' ? req.body.kickoffUnix : undefined;

      const intel = await fetchMatchIntelWithGemini({
        matchId,
        league: league || `${homeTeam} vs ${awayTeam}`,
        leagueId,
        country,
        sport,
        sportId,
        homeTeam,
        awayTeam,
        homeTeamEn,
        awayTeamEn,
        kickoffUnix,
        teamsInLeague,
        lang,
        fresh,
        standingsOnly,
      });

      res.json({ ok: true, intel });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur récupération classements & compositions';
      const status = /quota|429/i.test(message) ? 429 : 422;
      res.status(status).json({ error: message });
    }
  });

  // Real-time Flashscore & FIFA Virtual (1xBet/MelBet) Form, Recent Matches, Active Streaks & Head-to-Head
  app.post('/api/match/flashscore', async (req, res) => {
    try {
      const matchId = typeof req.body?.matchId === 'number' ? req.body.matchId : undefined;
      const league = typeof req.body?.league === 'string' ? req.body.league.trim() : undefined;
      const leagueId = typeof req.body?.leagueId === 'number' ? req.body.leagueId : undefined;
      const sport = typeof req.body?.sport === 'string' ? req.body.sport.trim() : 'Football';
      const sportId = typeof req.body?.sportId === 'number' ? req.body.sportId : undefined;
      const homeTeam = typeof req.body?.homeTeam === 'string' ? req.body.homeTeam.trim() : '';
      const awayTeam = typeof req.body?.awayTeam === 'string' ? req.body.awayTeam.trim() : '';
      const homeTeamEn = typeof req.body?.homeTeamEn === 'string' ? req.body.homeTeamEn.trim() : undefined;
      const awayTeamEn = typeof req.body?.awayTeamEn === 'string' ? req.body.awayTeamEn.trim() : undefined;
      const kickoffUnix = typeof req.body?.kickoffUnix === 'number' ? req.body.kickoffUnix : undefined;

      if (!homeTeam || !awayTeam) {
        res.status(400).json({ error: 'Équipes manquantes pour la recherche Flashscore.' });
        return;
      }

      if (typeof matchId === 'number') {
        const ctx = await resolveRequestContext(req);
        const isVip = ctx.isVip;
        if (!isVip && !ctx.isAdmin) {
          const quota = consumeFreeMatchQuota(ctx.subjectId, matchId, sportId, sport);
          if (!quota.allowed) {
            res.status(403).json({
              error:
                quota.reason ||
                'Détails du match réservés à l’Abonnement VIP Premium (Gratuit : 2 Football + 1 Basket = 3 matchs / jour par compte).',
              quotaExceeded: true,
              authExpired: ctx.authExpired,
              quota,
            });
            return;
          }
        }
      }

      const flashscore = await fetchFlashscoreMatchData({
        homeTeam,
        awayTeam,
        homeTeamEn,
        awayTeamEn,
        league,
        leagueId,
        sportId,
        sportName: sport,
        kickoffUnix,
        standingsOnly: req.body?.includeLineups ? false : true,
        fresh: Boolean(req.body?.fresh),
      });

      res.json({ ok: true, flashscore });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur fournisseur Flashscore temps réel';
      res.status(422).json({ error: message });
    }
  });

  // Coupon Generator (VIP 98% unlimited vs Gratuit 88% limited 2x/day)
  app.get('/api/coupons', async (req, res) => {
    const ctx = await resolveRequestContext(req);
    const isVipUser = ctx.isVip;
    res.json({
      isVip: isVipUser,
      freeCouponQuota: getFreeCouponQuota(ctx.subjectId),
      coupons: listGeneratedCoupons(ctx.subjectId),
    });
  });

  app.delete('/api/coupons/last', async (req, res) => {
    const ctx = await resolveRequestContext(req);
    const result = deleteLastGeneratedCoupon(ctx.subjectId);
    if (!result.deleted) {
      res.status(404).json({
        error: 'Aucun coupon à supprimer.',
        coupons: result.coupons,
      });
      return;
    }
    res.json({
      ok: true,
      deletedId: result.deletedId,
      coupons: result.coupons,
    });
  });

  app.delete('/api/coupons/:id', async (req, res) => {
    const ctx = await resolveRequestContext(req);
    const couponId = String(req.params.id ?? '').trim();
    if (!couponId || couponId.length > 128) {
      res.status(400).json({ error: 'Identifiant de coupon invalide.' });
      return;
    }
    const result = deleteGeneratedCoupon(ctx.subjectId, couponId);
    if (!result.deleted) {
      res.status(404).json({
        error: 'Coupon introuvable.',
        coupons: result.coupons,
      });
      return;
    }
    res.json({
      ok: true,
      deletedId: result.deletedId,
      coupons: result.coupons,
    });
  });

  app.post('/api/coupons/generate', async (req, res) => {
    try {
      const ctx = await resolveRequestContext(req);
      const isVipUser = ctx.isVip;
      const requestedTier: 'vip' | 'free' = req.body?.tier === 'vip' ? 'vip' : 'free';

      if (requestedTier === 'vip' && !isVipUser) {
        res.status(403).json({
          error: 'Accès VIP GOLD requis pour générer un coupon VIP (analyse 98%). Utilisez le mode Gratuit ou activez VIP GOLD.',
        });
        return;
      }

      if (!isVipUser) {
        const quota = getFreeCouponQuota(ctx.subjectId);
        if (quota.remaining <= 0) {
          res.status(429).json({
            error: 'Limite quotidienne atteinte : 2 coupons gratuits par jour. Activez VIP GOLD pour des coupons illimités (analyse 98%).',
            freeCouponQuota: quota,
          });
          return;
        }
      }

      const rawSports = Number(req.body?.sportId ?? 1);
      const sportId = Number.isFinite(rawSports) && rawSports >= 1 && rawSports <= 300 ? rawSports : 1;
      const sportLabel = SPORT_LABEL_MAP[sportId] ?? 'Football';
      const legCount = Math.min(7, Math.max(1, Number(req.body?.legCount ?? 3) || 3));
      const matchTiming: CouponMatchTiming =
        req.body?.matchTiming === 'live' || req.body?.matchTiming === 'upcoming'
          ? req.body.matchTiming
          : 'both';
      const oddsLevel =
        req.body?.oddsLevel === 'low' || req.body?.oddsLevel === 'high' ? req.body.oddsLevel : 'medium';
      const selectedDays: string[] = Array.isArray(req.body?.selectedDays)
        ? req.body.selectedDays.filter((d: unknown): d is string => typeof d === 'string').slice(0, 7)
        : [];
      const selectedLeagues: string[] = Array.isArray(req.body?.selectedLeagues)
        ? req.body.selectedLeagues.filter((l: unknown): l is string => typeof l === 'string').slice(0, 20)
        : [];
      const allowedMarketKeys = new Set<CouponMarketKey>([
        'ALL',
        '1X2',
        'DOUBLE_CHANCE',
        'TOTAL_GOALS',
        'BTTS',
        'FIRST_HALF',
        'HOME_GOALS',
        'AWAY_GOALS',
        'BTTS_TOTAL',
        'CORNERS',
        'YELLOW_CARDS',
      ]);
      const rawMarkets: unknown[] = Array.isArray(req.body?.markets) ? req.body.markets : ['ALL'];
      const markets = rawMarkets
        .filter((m): m is CouponMarketKey => typeof m === 'string' && allowedMarketKeys.has(m as CouponMarketKey));
      const lang = typeof req.body?.lang === 'string' && ALLOWED_LANGS.has(req.body.lang) ? req.body.lang : 'fr';

      const [liveFeed, upcomingFeed, virtualUpcoming] = await Promise.all([
        matchTiming !== 'upcoming' || VIRTUAL_SPORT_IDS.has(sportId)
          ? fetch1xBetFeed('live', sportId, 50, lang, 0, false).catch(() => null)
          : Promise.resolve(null),
        matchTiming !== 'live' && !VIRTUAL_SPORT_IDS.has(sportId)
          ? fetch1xBetFeed('upcoming', sportId, 60, lang, 2200000, false).catch(() => null)
          : Promise.resolve(null),
        matchTiming !== 'live' && VIRTUAL_SPORT_IDS.has(sportId)
          ? fetchVirtualSportUpcomingCombined(sportId, 60, lang, 1440, false).catch(() => null)
          : Promise.resolve(null),
      ]);

      const nowSecCoupon = Math.floor(Date.now() / 1000);
      const rawLiveList = ((liveFeed?.data as { Value?: CandidateMatchInput[] })?.Value ?? []) as CandidateMatchInput[];
      let upcomingMatches = (
        VIRTUAL_SPORT_IDS.has(sportId)
          ? ((virtualUpcoming?.matches ?? []) as unknown as CandidateMatchInput[])
          : (((upcomingFeed?.data as { Value?: CandidateMatchInput[] })?.Value ?? []) as CandidateMatchInput[])
      );

      const isPreStartMatch = (m: CandidateMatchInput) =>
        isPreStartLiveFeedMatch(m as unknown as Record<string, unknown>, nowSecCoupon);

      let liveMatches = rawLiveList.filter((m) => !isPreStartMatch(m));
      if (matchTiming === 'live' && liveMatches.length === 0 && rawLiveList.length > 0) {
        liveMatches = rawLiveList;
      }

      // Fallback when LineFeed upcoming is empty: extract pre-start fixtures from LiveFeed
      if (matchTiming !== 'live' && upcomingMatches.length === 0) {
        const fallbackSource =
          rawLiveList.length > 0
            ? rawLiveList
            : ((((await fetch1xBetFeed('live', sportId, 80, lang, 0, false).catch(() => null))?.data as {
                Value?: CandidateMatchInput[];
              })?.Value ?? []) as CandidateMatchInput[]);
        upcomingMatches = fallbackSource.filter(isPreStartMatch);
      }

      const coupon = await generateCouponWithGemini({
        tier: requestedTier,
        sportId,
        sportLabel,
        legCount,
        matchTiming,
        oddsLevel,
        selectedDays,
        selectedLeagues,
        markets: markets.length > 0 ? markets : ['ALL'],
        liveMatches,
        upcomingMatches,
        lang,
      });

      const updatedQuota = !isVipUser
        ? consumeFreeCouponQuota(ctx.subjectId)
        : getFreeCouponQuota(ctx.subjectId);
      const coupons = saveGeneratedCoupon(ctx.subjectId, coupon);

      res.json({
        ok: true,
        coupon,
        coupons,
        freeCouponQuota: {
          remaining: updatedQuota.remaining,
          used: updatedQuota.used,
          limit: updatedQuota.limit,
          dateKey: updatedQuota.dateKey,
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur génération coupon';
      const status = /quota|429/i.test(message) ? 429 : 422;
      res.status(status).json({ error: `Génération de coupon indisponible : ${message}` });
    }
  });

  app.get('/api/coupons/converter-status', (_req, res) => {
    const configured = Boolean(process.env.CONVERTBETCODES_API_KEY?.trim());
    res.json({
      configured,
      bookmakers: ['1xbet', 'melbet', 'megapari'],
    });
  });

  app.post('/api/coupons/convert-code', async (req, res) => {
    const sourceCode =
      typeof req.body?.sourceCode === 'string' ? req.body.sourceCode.trim().toUpperCase() : '';
    const rawFrom = typeof req.body?.fromBookie === 'string' ? req.body.fromBookie.trim().toLowerCase() : '1xbet';
    const fromBookie: '1xbet' | 'melbet' | 'megapari' =
      rawFrom === 'melbet' || rawFrom === 'megapari' ? rawFrom : '1xbet';

    if (!/^[A-Z0-9]{3,14}$/.test(sourceCode)) {
      res.status(400).json({ error: 'Saisissez un code coupon valide (3 à 14 caractères alphanumériques).' });
      return;
    }

    const apiKey = process.env.CONVERTBETCODES_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        configured: false,
        error:
          'Conversion automatique indisponible : la clé serveur CONVERTBETCODES_API_KEY n’est pas configurée (1xBet, Melbet et MegaPari ne fournissent pas d’API publique ouverte pour générer ou convertir des codes).',
      });
      return;
    }

    const targets = (['1xbet', 'melbet', 'megapari'] as const).filter((b) => b !== fromBookie);
    const conversions: Array<{ bookmaker: '1xbet' | 'melbet' | 'megapari'; code: string | null; error?: string }> = [];

    await Promise.all(
      targets.map(async (target) => {
        try {
          const url = new URL('https://convertbetcodes.com/api/conversion_v2');
          url.searchParams.set('from', fromBookie);
          url.searchParams.set('to', target);
          url.searchParams.set('booking_code', sourceCode);
          url.searchParams.set('api_key', apiKey);
          const apiRes = await fetch(url.toString(), { signal: AbortSignal.timeout(10000) });
          const json = (await apiRes.json().catch(() => null)) as {
            booking_code?: string;
            code?: string;
            data?: { booking_code?: string; code?: string };
            error?: string;
            message?: string;
          } | null;
          const converted =
            json?.booking_code || json?.code || json?.data?.booking_code || json?.data?.code || null;
          if (!apiRes.ok || !converted) {
            conversions.push({
              bookmaker: target,
              code: null,
              error: json?.error || json?.message || `Échec (${apiRes.status})`,
            });
            return;
          }
          conversions.push({ bookmaker: target, code: String(converted).trim().toUpperCase() });
        } catch (err) {
          conversions.push({
            bookmaker: target,
            code: null,
            error: err instanceof Error ? err.message : 'Erreur réseau',
          });
        }
      })
    );

    res.json({
      ok: true,
      configured: true,
      fromBookie,
      sourceCode,
      conversions,
    });
  });

  // Phone account & Admin PIN session sync (registers or validates PIN, issues signed VIP & Admin tokens)
  app.post('/api/auth/phone-session', (req, res) => {
    const countryCode = typeof req.body?.countryCode === 'string' ? req.body.countryCode.trim() : '';
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    const rawMode = typeof req.body?.mode === 'string' ? req.body.mode.trim() : 'auto';
    const mode = rawMode === 'register' || rawMode === 'login' ? rawMode : 'auto';
    const accepted18 = req.body?.accepted18 === undefined ? true : Boolean(req.body.accepted18);

    const authRes = authenticateOrRegisterPhoneUser(countryCode, phone, pin, mode, accepted18);
    if (!authRes.ok) {
      res.status(authRes.status).json({ error: authRes.error || 'Identifiants invalides.' });
      return;
    }

    res.json({
      ok: true,
      isNewAccount: Boolean(authRes.isNewAccount),
      isAdmin: Boolean(authRes.isAdmin),
      isVip: Boolean(authRes.isVip),
      adminToken: authRes.adminToken,
      phoneToken: authRes.phoneToken,
      phoneKey: authRes.phoneKey,
      vipToken: authRes.vipToken,
      expiresAtMs: authRes.expiresAtMs,
    });
  });

  // Email admin bootstrap status (never returns any secrets)
  app.get('/api/auth/admin-email-status', (_req, res) => {
    res.json(getAdminEmailAuthStatus());
  });

  // Email & Password account register / login (scrypt hashed on server)
  app.post('/api/auth/email-session', (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const firstName = typeof req.body?.firstName === 'string' ? req.body.firstName.trim() : '';
    const lastName = typeof req.body?.lastName === 'string' ? req.body.lastName.trim() : '';
    const countryCode = typeof req.body?.countryCode === 'string' ? req.body.countryCode.trim() : '+223';
    const rawMode = typeof req.body?.mode === 'string' ? req.body.mode.trim() : 'auto';
    const mode = rawMode === 'register' || rawMode === 'login' ? rawMode : 'auto';
    const accepted18 = req.body?.accepted18 === undefined ? true : Boolean(req.body.accepted18);

    const authRes = authenticateOrRegisterEmailUser({
      email,
      password,
      firstName,
      lastName,
      countryCode,
      mode,
      accepted18,
    });
    if (!authRes.ok) {
      res.status(authRes.status).json({ error: authRes.error || 'Identifiants invalides.' });
      return;
    }

    res.json({
      ok: true,
      isNewAccount: Boolean(authRes.isNewAccount),
      isAdmin: Boolean(authRes.isAdmin),
      isVip: Boolean(authRes.isVip),
      email: authRes.email,
      firstName: authRes.firstName,
      lastName: authRes.lastName,
      countryCode: authRes.countryCode,
      adminToken: authRes.adminToken,
      emailToken: authRes.emailToken,
      vipToken: authRes.vipToken,
      expiresAtMs: authRes.expiresAtMs,
    });
  });

  // VIP & Admin Status
  app.get('/api/vip/status', async (req, res) => {
    const ctx = await resolveRequestContext(req);
    const quota = getFreeQuotaInfo(ctx.subjectId);
    res.json({
      isVip: ctx.isVip,
      plan: ctx.vip.plan,
      expiresAtMs: ctx.vip.expiresAtMs,
      source: ctx.vip.source,
      isAdmin: ctx.isAdmin,
      authExpired: ctx.authExpired,
      adminTokenInvalid: ctx.adminTokenInvalid,
      email: ctx.firebaseUser?.email ?? ctx.adminUser?.email ?? null,
      freeQuotaRemaining: quota.remaining,
      freeFootballRemaining: quota.footballRemaining,
      freeFootballLimit: quota.footballLimit,
      freeBasketballRemaining: quota.basketballRemaining,
      freeBasketballLimit: quota.basketballLimit,
      freeWindowResetAtMs: quota.windowResetAtMs,
    });
  });

  // Daily Automatic Free Picks (2 Football + 1 Basketball = 3/day once per day for everyone at top of Home)
  app.get('/api/free/daily-picks', async (req, res) => {
    try {
      const forceFresh = req.query.fresh === '1' || req.query.fresh === 'true';
      void settlePendingVipHistory(false).catch(() => 0);
      const record = await ensureTodayFreeDailyPicks(false);
      if (!record) {
        res.json({
          dateKey: new Date().toISOString().slice(0, 10),
          generatedAt: new Date().toISOString(),
          footballPicks: [],
          basketballPick: null,
          totalSelected: 0,
        });
        return;
      }

      const [footLive, basketLive] = await Promise.all([
        fetch1xBetFeed('live', 1, 60, 'fr', 0, forceFresh).catch(() => null),
        fetch1xBetFeed('live', 3, 40, 'fr', 0, forceFresh).catch(() => null),
      ]);
      const enriched = enrichFreeDailyPicksWithLiveState(
        record,
        ((footLive?.data as { Value?: RawSportFixture[] })?.Value ?? []) as RawSportFixture[],
        ((basketLive?.data as { Value?: RawSportFixture[] })?.Value ?? []) as RawSportFixture[]
      );

      res.json({
        dateKey: enriched.dateKey,
        generatedAt: enriched.generatedAt,
        footballPicks: enriched.footballPicks,
        basketballPick: enriched.basketballPick,
        totalSelected:
          enriched.footballPicks.length + (enriched.basketballPick ? 1 : 0),
      });
    } catch {
      res.json({
        dateKey: new Date().toISOString().slice(0, 10),
        generatedAt: new Date().toISOString(),
        footballPicks: [],
        basketballPick: null,
        totalSelected: 0,
      });
    }
  });

  // Daily VIP Premium Pack (automatically released ONCE per day at 10:30 UTC/GMT)
  app.get('/api/vip/daily-pack', async (req, res) => {
    try {
      const ctx = await resolveRequestContext(req);
      void settlePendingVipHistory(false).catch(() => 0);
      const schedule = getVipScheduleInfo();
      const autoPaused = getVipPackAutoPaused();

      if (autoPaused) {
        res.json(
          buildVipDailyPackPayload({
            pack: null,
            schedule,
            isVip: ctx.isVip,
            isAdmin: ctx.isAdmin,
            generating: false,
            error: null,
          })
        );
        return;
      }

      const rawTodayPack = getVipDailyPack(schedule.dateKey);
      let pack = sanitizeVipDailyPack(rawTodayPack);

      if (!rawTodayPack && schedule.isReleasedTime && Date.now() >= vipDailyPackCooldownUntilMs) {
        pack = await ensureTodayVipDailyPack(false);
      } else if (rawTodayPack && !vipDailyPackInFlight) {
        pack = await ensureTodayVipDailyPack(false);
      }
      if (!rawTodayPack && !pack) {
        pack = sanitizeVipDailyPack(getLatestVipDailyPack());
      }

      res.json(
        buildVipDailyPackPayload({
          pack,
          schedule,
          isVip: ctx.isVip,
          isAdmin: ctx.isAdmin,
          generating: Boolean(vipDailyPackInFlight),
          error: null,
        })
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur pack VIP Premium';
      res.status(422).json({ error: message });
    }
  });

  // VIP Historique (archived VIP GOLD daily packs + settled VIP signals)
  app.get('/api/vip/history', async (req, res) => {
    try {
      const ctx = await resolveRequestContext(req);
      const forceFresh = req.query.fresh === '1' || req.query.fresh === 'true';

      await Promise.all([
        settlePendingVipHistory(forceFresh).catch(() => 0),
        settleActiveAutoSignals(forceFresh).catch(() => 0),
      ]);

      const entries = listVipHistoryEntries(350);
      const autoSignals = listAutoSignals(250);
      res.json(
        buildVipHistoryPayload({
          isVip: ctx.isVip,
          entries,
          autoSignals,
        })
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur historique VIP GOLD';
      res.status(422).json({ error: message });
    }
  });

  // 1-Click JSON Export: VIP predictions history + VIP coupons
  app.get('/api/vip/export-json', async (req, res) => {
    try {
      const ctx = await resolveRequestContext(req);
      await Promise.all([
        settlePendingVipHistory(false).catch(() => 0),
        settleActiveAutoSignals(false).catch(() => 0),
      ]);

      const entries = listVipHistoryEntries(350);
      const autoSignals = listAutoSignals(250);
      const historyPayload = buildVipHistoryPayload({
        isVip: ctx.isVip,
        entries,
        autoSignals,
      });

      const userCoupons = listGeneratedCoupons(ctx.subjectId);
      const vipCoupons = userCoupons.filter((c) => c.tier === 'vip');

      const exportPayload = {
        exportedAt: new Date().toISOString(),
        app: 'Radar Match',
        isVip: ctx.isVip,
        vipPredictionsHistory: {
          stats: historyPayload.stats,
          dates: historyPayload.dates,
          items: historyPayload.items,
        },
        vipCoupons: {
          total: vipCoupons.length,
          items: vipCoupons,
        },
        allCoupons: {
          total: userCoupons.length,
          items: userCoupons,
        },
      };

      const dateTag = new Date().toISOString().slice(0, 10);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="radar-match-vip-${dateTag}.json"`
      );
      res.send(JSON.stringify(exportPayload, null, 2));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur export JSON VIP';
      res.status(422).json({ error: message });
    }
  });

  // Server-side VIP code activation (never sends code list to client)
  app.post('/api/vip/activate', async (req, res) => {
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    if (!code.trim()) {
      res.status(400).json({ error: 'Veuillez saisir un code VIP.' });
      return;
    }
    const ctx = await resolveRequestContext(req);
    const bodyEmail = typeof req.body?.userEmail === 'string' ? req.body.userEmail.trim() : '';
    const redeemedByLabel = ctx.firebaseUser?.email || bodyEmail || ctx.subjectId;
    const result = activateVipWithCode(code, ctx.subjectId, redeemedByLabel);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({
      ok: true,
      isVip: true,
      plan: 'vip_premium_30d',
      expiresAtMs: result.expiresAtMs,
      vipToken: result.vipToken,
    });
  });

  // Current user/phone submitted payment requests
  app.get('/api/payments/mine', async (req, res) => {
    const ctx = await resolveRequestContext(req);
    res.json({
      payments: listPaymentsForViewer(ctx.subjectId, ctx.phoneKey),
    });
  });

  // Wave / Moov Money payment proof verification (unique ref + Gemini screenshot inspection)
  app.post('/api/payments/verify-screenshot', async (req, res) => {
    try {
      const ctx = await resolveRequestContext(req);
      const rawBodyPhone = typeof req.body?.accountPhone === 'string' ? req.body.accountPhone.trim() : '';
      const rawHeaderPhone = typeof req.headers['x-phone-account'] === 'string' ? req.headers['x-phone-account'].trim() : '';
      const suppliedPhone = rawBodyPhone || rawHeaderPhone;

      if (suppliedPhone) {
        const suppliedCheck = validatePhoneLabel(suppliedPhone);
        if (!suppliedCheck.ok) {
          res.status(400).json({ error: suppliedCheck.error });
          return;
        }
        if (ctx.verifiedPhoneKey && suppliedCheck.phoneKey !== ctx.verifiedPhoneKey) {
          res.status(403).json({
            error: 'Le numéro de compte envoyé ne correspond pas à votre session WhatsApp connectée.',
          });
          return;
        }
      }

      if (!ctx.verifiedPhoneKey && !ctx.firebaseUser) {
        res.status(401).json({
          error: 'Veuillez connecter un compte WhatsApp valide correspondant à votre pays avant de soumettre un paiement.',
        });
        return;
      }

      if (!ctx.phoneKey) {
        res.status(400).json({
          error: 'Un numéro WhatsApp valide et réel est obligatoire pour effectuer un paiement.',
        });
        return;
      }

      const provider = req.body?.provider === 'moov' ? 'moov' : 'wave';
      const rawRef = typeof req.body?.reference === 'string' ? req.body.reference.trim() : '';
      const cleanRef = rawRef.replace(/[^a-zA-Z0-9_-]/g, '');
      const amountFcfa = Number(req.body?.amountFcfa ?? 15000);
      const imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : '';
      const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'image/jpeg';
      const lang = String(req.body?.lang ?? 'fr');

      if (cleanRef.length < 4 || cleanRef.length > 64) {
        res.status(400).json({ error: 'Référence de transaction invalide (4 à 64 caractères alphanumériques).' });
        return;
      }

      if (amountFcfa !== 15000) {
        res.status(400).json({ error: 'Le montant requis pour VIP Premium 30 jours est de 15 000 FCFA.' });
        return;
      }

      if (!imageBase64.startsWith('data:image/') || imageBase64.length <= 100) {
        res.status(400).json({ error: 'Veuillez joindre la capture d’écran du paiement avant de soumettre.' });
        return;
      }

      if (isPaymentRefUsed(provider, cleanRef)) {
        res.status(409).json({
          error: 'Cette référence de transaction a déjà été soumise. Chaque référence est unique.',
        });
        return;
      }

      const inspection = await verifyPaymentScreenshotWithGemini({
        provider,
        reference: cleanRef,
        amountFcfa,
        imageBase64,
        mimeType,
        lang,
      });

      const aiVerdict = inspection.aiVerdict;
      const aiConfidence = inspection.aiConfidence;
      const aiSummary = inspection.aiSummary;

      const refKey = `${provider}_${cleanRef.toUpperCase()}`;
      const nowIso = new Date().toISOString();

      // Always default to 'en attente' until admin manual confirmation
      const status: 'en attente' = 'en attente';

      const safeScreenshotUrl =
        imageBase64.startsWith('data:image/') && imageBase64.length <= 2_500_000
          ? imageBase64
          : undefined;
      const bodyEmail = typeof req.body?.userEmail === 'string' ? req.body.userEmail.trim().slice(0, 160) : '';
      const resolvedAccountPhone = ctx.accountPhone!;

      registerPaymentRef({
        refKey,
        provider,
        reference: cleanRef,
        amountFcfa: 15000,
        subjectId: ctx.subjectId,
        accountPhone: resolvedAccountPhone,
        email: ctx.firebaseUser?.email ?? resolvedAccountPhone,
        screenshotDataUrl: safeScreenshotUrl,
        aiVerdict,
        aiConfidence,
        aiSummary,
        detectedDate: inspection.detectedDate,
        fakeDateSuspected: inspection.fakeDateSuspected,
        detectedAmountFcfa: inspection.detectedAmountFcfa,
        detectedRecipient: inspection.detectedRecipient,
        detectedReference: inspection.detectedReference,
        status,
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      res.json({
        ok: true,
        refKey,
        reference: cleanRef,
        provider,
        amountFcfa: 15000,
        accountPhone: resolvedAccountPhone ?? null,
        aiVerdict,
        aiConfidence,
        aiSummary,
        detectedDate: inspection.detectedDate,
        fakeDateSuspected: inspection.fakeDateSuspected,
        detectedAmountFcfa: inspection.detectedAmountFcfa,
        detectedRecipient: inspection.detectedRecipient,
        detectedReference: inspection.detectedReference,
        status,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur vérification paiement';
      const status = /quota|429/i.test(message) ? 429 : 422;
      res.status(status).json({ error: message });
    }
  });

  // Admin endpoints (Firebase Auth ID token + verified admin email, admin phone token, or signed admin session required)
  app.get('/api/admin/overview', async (req, res) => {
    const adminUser = await resolveAdminFromReq(req);
    if (!adminUser || !adminUser.isAdmin) {
      res.status(403).json({ error: 'Accès administrateur requis.' });
      return;
    }
    res.json({
      payments: listAllPaymentRefs(),
      accounts: listAdminPhoneAccounts(),
      codes: listAdminExtraCodes().map((c) => ({
        id: c.id,
        displayCode: c.displayCode,
        plan: c.plan ?? 'premium',
        label: c.label,
        note: c.note,
        durationDays: c.durationDays,
        active: c.active,
        maxUses: c.maxUses,
        usedCount: c.usedCount,
        redeemedBy: c.redeemedBy,
        createdBy: c.createdBy,
        createdAt: c.createdAt,
      })),
    });
  });

  app.post('/api/admin/payments/review', async (req, res) => {
    const firebaseUser = await resolveAdminFromReq(req);
    if (!firebaseUser || !firebaseUser.isAdmin) {
      res.status(403).json({ error: 'Accès administrateur requis.' });
      return;
    }
    const refKey = typeof req.body?.refKey === 'string' ? req.body.refKey : '';
    const rawStatus = req.body?.status;
    const status: 'validé' | 'refusé' | 'désactivé' | null =
      rawStatus === 'validé' || rawStatus === 'refusé' || rawStatus === 'désactivé'
        ? rawStatus
        : null;
    const reviewNote = typeof req.body?.reviewNote === 'string' ? req.body.reviewNote.slice(0, 300) : '';
    if (!refKey || !status) {
      res.status(400).json({ error: 'Paramètres de révision invalides.' });
      return;
    }
    const updated = reviewServerPaymentRef(refKey, status, firebaseUser.email || firebaseUser.uid, reviewNote);
    if (!updated) {
      res.status(404).json({ error: 'Paiement introuvable sur le serveur.' });
      return;
    }
    res.json({ ok: true, payment: updated, accounts: listAdminPhoneAccounts() });
  });

  app.post('/api/admin/accounts/vip', async (req, res) => {
    const firebaseUser = await resolveAdminFromReq(req);
    if (!firebaseUser || !firebaseUser.isAdmin) {
      res.status(403).json({ error: 'Accès administrateur requis.' });
      return;
    }
    const phoneKey = typeof req.body?.phoneKey === 'string' ? req.body.phoneKey.trim() : '';
    const action: 'grant_30d' | 'disable' | null =
      req.body?.action === 'grant_30d' || req.body?.action === 'disable' ? req.body.action : null;
    if (!phoneKey || !action) {
      res.status(400).json({ error: 'Paramètres de compte invalides.' });
      return;
    }
    const account = setAdminPhoneAccountVip(phoneKey, action, firebaseUser.email || firebaseUser.uid);
    if (!account) {
      res.status(400).json({ error: 'Numéro de compte invalide.' });
      return;
    }
    res.json({ ok: true, account, accounts: listAdminPhoneAccounts() });
  });

  app.post('/api/admin/codes', async (req, res) => {
    const firebaseUser = await resolveAdminFromReq(req);
    if (!firebaseUser || !firebaseUser.isAdmin) {
      res.status(403).json({ error: 'Accès administrateur requis.' });
      return;
    }
    const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const plan = typeof req.body?.plan === 'string' ? req.body.plan.trim() : 'premium';
    const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
    const label = typeof req.body?.label === 'string' ? req.body.label.trim() : '';
    const durationDays = Number(req.body?.durationDays ?? 30);
    const maxUses = Number(req.body?.maxUses ?? 1);
    if (rawCode.length > 0 && (rawCode.length < 4 || rawCode.length > 48)) {
      res.status(400).json({ error: 'Le code personnalisé doit contenir entre 4 et 48 caractères (ou laisser vide pour génération auto).' });
      return;
    }
    const created = addAdminVipCode({
      rawCode,
      plan,
      label: label || undefined,
      note,
      durationDays,
      maxUses,
      createdBy: firebaseUser.email || firebaseUser.uid,
    });
    res.json({
      ok: true,
      code: {
        id: created.id,
        displayCode: created.displayCode,
        plan: created.plan ?? 'premium',
        label: created.label,
        note: created.note,
        durationDays: created.durationDays,
        active: created.active,
        maxUses: created.maxUses,
        usedCount: created.usedCount,
        redeemedBy: created.redeemedBy,
        createdBy: created.createdBy,
        createdAt: created.createdAt,
      },
    });
  });

  app.post('/api/admin/codes/toggle', async (req, res) => {
    const firebaseUser = await resolveAdminFromReq(req);
    if (!firebaseUser || !firebaseUser.isAdmin) {
      res.status(403).json({ error: 'Accès administrateur requis.' });
      return;
    }
    const id = typeof req.body?.id === 'string' ? req.body.id : '';
    const active = Boolean(req.body?.active);
    const updated = toggleAdminVipCode(id, active);
    if (!updated) {
      res.status(404).json({ error: 'Code introuvable.' });
      return;
    }
    res.json({ ok: true, id: updated.id, active: updated.active });
  });

  app.post('/api/admin/signals/purge', async (req, res) => {
    const firebaseUser = await resolveAdminFromReq(req);
    if (!firebaseUser || !firebaseUser.isAdmin) {
      res.status(403).json({ error: 'Accès administrateur requis.' });
      return;
    }
    const rawMode = req.body?.mode;
    const mode: 'all' | 'old' | 'settled' =
      rawMode === 'old' || rawMode === 'settled' ? rawMode : 'all';
    const maxAgeHours = Number(req.body?.maxAgeHours ?? 6);
    const result = purgeAutoSignals(mode, Number.isFinite(maxAgeHours) ? maxAgeHours : 6);
    res.json({
      ok: true,
      mode,
      deletedCount: result.deletedCount,
      remainingCount: result.remainingCount,
    });
  });

  app.delete('/api/admin/signals/:id', async (req, res) => {
    const firebaseUser = await resolveAdminFromReq(req);
    if (!firebaseUser || !firebaseUser.isAdmin) {
      res.status(403).json({ error: 'Accès administrateur requis.' });
      return;
    }
    const id = String(req.params.id || '').trim();
    if (!id) {
      res.status(400).json({ error: 'Identifiant de signal invalide.' });
      return;
    }
    const deleted = deleteSingleAutoSignal(id);
    if (!deleted) {
      res.status(404).json({ error: 'Signal introuvable.' });
      return;
    }
    res.json({ ok: true, id });
  });

  app.post('/api/admin/signals/toggle-updates', async (req, res) => {
    const firebaseUser = await resolveAdminFromReq(req);
    if (!firebaseUser || !firebaseUser.isAdmin) {
      res.status(403).json({ error: 'Accès administrateur requis.' });
      return;
    }
    const enabled = Boolean(req.body?.enabled);
    const signalsAutoUpdateEnabled = setSignalsAutoUpdateEnabled(enabled);
    res.json({ ok: true, signalsAutoUpdateEnabled });
  });

  app.post('/api/admin/vip-pack/refresh', async (req, res) => {
    const adminUser = await resolveAdminFromReq(req);
    if (!adminUser || !adminUser.isAdmin) {
      res.status(403).json({ error: 'Accès administrateur requis.' });
      return;
    }
    try {
      const pack = await ensureTodayVipDailyPack(true);
      const schedule = getVipScheduleInfo();
      res.json(
        buildVipDailyPackPayload({
          pack,
          schedule,
          isVip: true,
          isAdmin: true,
          generating: false,
          error: null,
        })
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur actualisation pack VIP';
      const status = /quota|429/i.test(message) ? 429 : 422;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/admin/vip-pack/clear', async (req, res) => {
    const adminUser = await resolveAdminFromReq(req);
    if (!adminUser || !adminUser.isAdmin) {
      res.status(403).json({ error: 'Accès administrateur requis.' });
      return;
    }
    const rawScope = String(req.body?.scope ?? 'all').toLowerCase();
    const scope: 'all' | 'pack' | 'history' =
      rawScope === 'pack' || rawScope === 'history' ? rawScope : 'all';

    let cleared: Record<string, number> = {};
    if (scope === 'pack') {
      cleared = clearVipPackData();
      vipDailyPackCooldownUntilMs = 0;
    } else if (scope === 'history') {
      cleared = clearVipHistoryData();
      signalCache.clear();
    } else {
      cleared = clearAllVipEliteData();
      vipDailyPackCooldownUntilMs = 0;
      signalCache.clear();
    }

    const schedule = getVipScheduleInfo();
    const currentPack = getVipPackAutoPaused() ? null : sanitizeVipDailyPack(getVipDailyPack(schedule.dateKey));
    const packPayload = buildVipDailyPackPayload({
      pack: currentPack,
      schedule,
      isVip: true,
      isAdmin: true,
      generating: false,
      error: null,
    });
    const historyPayload = buildVipHistoryPayload({
      isVip: true,
      entries: listVipHistoryEntries(350),
      autoSignals: listAutoSignals(250),
    });

    res.json({
      ok: true,
      scope,
      cleared,
      vipPackAutoPaused: getVipPackAutoPaused(),
      signalsAutoUpdateEnabled: getSignalsAutoUpdateEnabled(),
      packPayload,
      historyPayload,
    });
  });

  // VIP Élite — Pronostic du jour (strictly once per day, up to 15 unique matches, real 1xBet markets + Gemini AI)
  app.get('/api/vip-elite/daily', async (req, res) => {
    try {
      const ctx = await resolveRequestContext(req);
      const dateKey = new Date().toISOString().slice(0, 10);
      let pack = getVipEliteDailyPack(dateKey);
      let errorMsg: string | null = null;

      if (!pack) {
        try {
          pack = await ensureTodayVipEliteDailyPack(false);
        } catch (err) {
          errorMsg = err instanceof Error ? err.message : 'Erreur analyse automatique VIP Élite.';
        }
      } else if (pack.status === 'no_matches_today') {
        const ageMs = Date.now() - Date.parse(pack.publishedAt);
        if (!Number.isFinite(ageMs) || ageMs >= 15 * 60 * 1000) {
          pack = await ensureTodayVipEliteDailyPack(false);
        }
      } else if (
        pack.status === 'ready' &&
        (pack.basketballPicks === undefined ||
          pack.tennisPicks === undefined ||
          pack.hockeyPicks === undefined ||
          pack.safePick === undefined)
      ) {
        try {
          pack = await ensureTodayVipEliteDailyPack(false);
        } catch {
          // Keep existing locked pack cleanly
        }
      }

      // Trigger non-blocking real-time settlement so finished matches record into Historique
      void settlePendingVipHistory(false).catch(() => 0);

      res.json(
        buildVipElitePayload({
          pack,
          dateKey,
          isVip: ctx.isVip,
          isAdmin: ctx.isAdmin,
          generating: Boolean(vipEliteInFlight),
          error: errorMsg,
        })
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur VIP Élite.';
      res.status(422).json({ error: message });
    }
  });

  app.post('/api/admin/vip-elite/refresh', async (req, res) => {
    const adminUser = await resolveAdminFromReq(req);
    if (!adminUser || !adminUser.isAdmin) {
      res.status(403).json({ error: 'Accès administrateur requis.' });
      return;
    }
    const dateKey = new Date().toISOString().slice(0, 10);
    const existing = getVipEliteDailyPack(dateKey);
    if (existing && existing.status === 'ready') {
      res.json(
        buildVipElitePayload({
          pack: existing,
          dateKey,
          isVip: true,
          isAdmin: true,
          generating: false,
          error: null,
        })
      );
      return;
    }
    try {
      vipEliteCooldownUntilMs = 0;
      const pack = await ensureTodayVipEliteDailyPack(true);
      res.json(
        buildVipElitePayload({
          pack,
          dateKey,
          isVip: true,
          isAdmin: true,
          generating: false,
          error: null,
        })
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur actualisation VIP Élite.';
      const status = /quota|429/i.test(message) ? 429 : 422;
      res.status(status).json({ error: message });
    }
  });

  // Web Push Notifications (VIP Élite daily picks & daily results)
  app.get('/api/push/public-key', async (req, res) => {
    try {
      const ctx = await resolveRequestContext(req);
      const publicKey = getPublicVapidKey();
      res.json({
        publicKey,
        enabled: true,
        ...(ctx.isAdmin ? { subscriberCount: listPushSubscriptions().length } : {}),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Clé push indisponible.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/push/status', async (req, res) => {
    try {
      const ctx = await resolveRequestContext(req);
      const endpoint = typeof req.query.endpoint === 'string' ? req.query.endpoint.trim() : '';
      const sub = endpoint ? getPushSubscriptionByEndpoint(endpoint) : null;
      res.json({
        subscribed: Boolean(sub),
        notifyDailyPicks: sub?.notifyDailyPicks ?? true,
        notifyResults: sub?.notifyResults ?? true,
        ...(ctx.isAdmin ? { subscriberCount: listPushSubscriptions().length } : {}),
      });
    } catch {
      res.json({ subscribed: false, notifyDailyPicks: true, notifyResults: true });
    }
  });

  app.post('/api/push/subscribe', async (req, res) => {
    try {
      const ctx = await resolveRequestContext(req);
      const body = req.body as {
        subscription?: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
        notifyDailyPicks?: unknown;
        notifyResults?: unknown;
      };
      const endpoint =
        typeof body?.subscription?.endpoint === 'string' ? body.subscription.endpoint.trim() : '';
      const p256dh =
        typeof body?.subscription?.keys?.p256dh === 'string'
          ? body.subscription.keys.p256dh.trim()
          : '';
      const authKey =
        typeof body?.subscription?.keys?.auth === 'string' ? body.subscription.keys.auth.trim() : '';

      if (!endpoint || !isValidPushEndpoint(endpoint) || !p256dh || !authKey) {
        res.status(400).json({ error: 'Abonnement push invalide.' });
        return;
      }

      const saved = upsertPushSubscription({
        endpoint,
        keys: { p256dh, auth: authKey },
        subjectId: ctx.subjectId || null,
        phoneKey: ctx.phoneKey || null,
        notifyDailyPicks:
          typeof body.notifyDailyPicks === 'boolean' ? body.notifyDailyPicks : undefined,
        notifyResults: typeof body.notifyResults === 'boolean' ? body.notifyResults : undefined,
      });

      res.json({
        ok: true,
        subscribed: true,
        notifyDailyPicks: saved.notifyDailyPicks,
        notifyResults: saved.notifyResults,
        ...(ctx.isAdmin ? { subscriberCount: listPushSubscriptions().length } : {}),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur abonnement push.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/push/unsubscribe', (req, res) => {
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
    if (endpoint) {
      removePushSubscription(endpoint);
    }
    res.json({ ok: true, subscribed: false });
  });

  app.post('/api/admin/push/send', async (req, res) => {
    const adminUser = await resolveAdminFromReq(req);
    if (!adminUser || !adminUser.isAdmin) {
      res.status(403).json({ error: 'Accès administrateur requis.' });
      return;
    }

    const modeRaw = typeof req.body?.mode === 'string' ? req.body.mode : 'daily';
    const mode = modeRaw === 'results' || modeRaw === 'test' ? modeRaw : 'daily';
    const dateKey = new Date().toISOString().slice(0, 10);

    try {
      if (mode === 'daily') {
        const pack = getVipEliteDailyPack(dateKey);
        if (pack) {
          const result = await notifyVipEliteDailyPublished(pack, true);
          res.json({ ok: true, mode, preview: buildDailyPackPushCopy(pack), ...result });
          return;
        }
        const copy = buildDailyPackPushCopy(null);
        const result = await sendWebPushBroadcast({ kind: 'daily', ...copy });
        res.json({ ok: true, mode, preview: copy, ...result });
        return;
      }

      if (mode === 'results') {
        const copy = buildResultsPushCopy(dateKey);
        const result = await notifyDailyResultsSettled(dateKey, true);
        res.json({ ok: true, mode, preview: copy, ...result });
        return;
      }

      const testCopy = {
        title: 'VIP Élite · Test Push',
        body: 'Les notifications push Radar Match fonctionnent correctement.',
        url: '/?tab=vip',
        tag: 'vip-elite-test',
      };
      const result = await sendWebPushBroadcast({ kind: 'test', ...testCopy });
      res.json({ ok: true, mode, preview: testCopy, ...result });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur envoi push.';
      res.status(500).json({ error: message });
    }
  });

  // Guarantee /api/* never falls through to Vite/SPA HTML <!doctype html>
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Route API introuvable.' });
  });

  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (!req.path.startsWith('/api')) {
        next(err);
        return;
      }
      const message = err instanceof Error ? err.message : 'Erreur interne du serveur API.';
      res.status(500).json({ error: message });
    }
  );

  return app;
}

async function startServer() {
  const app = createApiApp();

  app.get('/sw.js', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Service-Worker-Allowed', '/');
    next();
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Application non compilée');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);

    const warmInitialFeeds = async () => {
      await Promise.allSettled([
        fetch1xBetFeed('live', 1, 30, 'fr', 0, false),
        fetch1xBetFeed('upcoming', 1, 30, 'fr', 2200000, false),
        fetch1xBetFeed('live', 85, 120, 'fr', 0, false),
      ]);
    };

    const runBackgroundSignalSync = async () => {
      try {
        await settlePendingVipHistory(false).catch(() => 0);
        if (!getSignalsAutoUpdateEnabled()) return;
        purgeAutoSignals('old', 24);
        await Promise.allSettled([
          collectSignalsForSport(1, 40, 'fr', false),
          collectSignalsForSport(85, 60, 'fr', false),
        ]);
        await settleActiveAutoSignals(false);
      } catch {
        // Silent background loop retry
      }
    };

    const runDailyVipPackScheduler = async () => {
      try {
        await ensureTodayFreeDailyPicks(false);
        await ensureTodayVipEliteDailyPack(false);
        const schedule = getVipScheduleInfo();
        if (!getVipPackAutoPaused() && schedule.isReleasedTime && !getVipDailyPack(schedule.dateKey)) {
          await ensureTodayVipDailyPack(false);
        }
        await settlePendingVipHistory(false);
      } catch {
        // Silent retry on next interval
      }
    };

    setTimeout(() => {
      void warmInitialFeeds();
    }, 300);
    setTimeout(() => {
      void runBackgroundSignalSync();
      void runDailyVipPackScheduler();
    }, 2500);
    setInterval(() => {
      void settlePendingVipHistory(false).catch(() => 0);
    }, 60 * 1000);
    setInterval(() => {
      void runBackgroundSignalSync();
    }, 90 * 1000);
    setInterval(() => {
      void runDailyVipPackScheduler();
    }, 5 * 60 * 1000);
  });
}

const isServerlessRuntime = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
);

if (!isServerlessRuntime) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
