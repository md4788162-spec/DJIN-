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

interface NewsCacheEntry {
  timestamp: number;
  articles: NewsArticle[];
}

const newsCache = new Map<string, NewsCacheEntry>();
const articleSummaryCache = new Map<string, string>();
const NEWS_TTL_MS = 2 * 60 * 1000;

interface FlashscoreNewsConfig {
  baseUrl: string;
  path: string;
  source: string;
  acceptLanguage: string;
}

const FLASHSCORE_BY_LANG: Record<string, FlashscoreNewsConfig> = {
  fr: {
    baseUrl: 'https://www.flashscore.fr',
    path: '/actualites/',
    source: 'Flashscore',
    acceptLanguage: 'fr-FR,fr;q=0.9',
  },
  en: {
    baseUrl: 'https://www.flashscore.com',
    path: '/news/',
    source: 'Flashscore',
    acceptLanguage: 'en-US,en;q=0.9',
  },
  es: {
    baseUrl: 'https://www.flashscore.es',
    path: '/noticias/',
    source: 'Flashscore',
    acceptLanguage: 'es-ES,es;q=0.9',
  },
  ar: {
    baseUrl: 'https://www.flashscore.com',
    path: '/news/',
    source: 'Flashscore',
    acceptLanguage: 'en-US,en;q=0.9',
  },
};

const RSS_FALLBACKS_BY_LANG: Record<string, Array<{ url: string; source: string; category: string }>> = {
  fr: [
    { url: 'https://rmcsport.bfmtv.com/rss/football/', source: 'RMC Sport', category: 'Football' },
    { url: 'https://www.footmercato.net/flux-rss', source: 'Foot Mercato', category: 'Transferts & Actu' },
    { url: 'https://dwh.lequipe.fr/api/edito/rss?path=/Football/', source: "L'Équipe", category: 'Football' },
    { url: 'https://feeds.bbci.co.uk/sport/football/rss.xml', source: 'BBC Sport', category: 'International' },
  ],
  en: [
    { url: 'https://feeds.bbci.co.uk/sport/football/rss.xml', source: 'BBC Sport', category: 'Football' },
    { url: 'https://www.espn.com/espn/rss/soccer/news', source: 'ESPN FC', category: 'Soccer' },
  ],
  es: [
    { url: 'https://e00-marca.uecdn.es/rss/futbol/primera-division.xml', source: 'Marca', category: 'Fútbol' },
    { url: 'https://feeds.bbci.co.uk/sport/football/rss.xml', source: 'BBC Sport', category: 'Fútbol' },
  ],
  ar: [
    { url: 'https://www.france24.com/ar/%D8%B1%D9%8A%D8%A7%D8%B6%D8%A9/rss', source: 'فرانس 24 رياضة', category: 'أخبار الرياضة' },
    { url: 'https://feeds.bbci.co.uk/sport/football/rss.xml', source: 'BBC Sport', category: 'كرة القدم' },
  ],
};

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#039;/g, "'")
    .replace(/&rsquo;/g, '’')
    .replace(/&lsquo;/g, '‘')
    .replace(/&laquo;/g, '«')
    .replace(/&raquo;/g, '»')
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block: string, tagName: string): string {
  const regex = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = block.match(regex);
  return match ? decodeHtmlEntities(match[1]) : '';
}

function extractRssImageUrl(block: string): string | null {
  const mediaMatch =
    block.match(/<media:(?:thumbnail|content)[^>]+url=["']([^"']+)["']/i) ||
    block.match(/<enclosure[^>]+url=["']([^"']+)["']/i) ||
    block.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (!mediaMatch) return null;
  const raw = mediaMatch[1].replace(/&amp;/g, '&').trim();
  if (!raw.startsWith('http')) return null;
  // Upgrade BBC Sport small thumbnails to crisp 976px images
  if (raw.includes('ichef.bbci.co.uk/ace/standard/')) {
    return raw.replace(/\/ace\/standard\/\d+\//, '/ace/standard/976/');
  }
  return raw;
}

function parseRssXml(xml: string, source: string, category: string): NewsArticle[] {
  const items: NewsArticle[] = [];
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];

  for (let i = 0; i < itemMatches.length && items.length < 16; i += 1) {
    const block = itemMatches[i];
    const title = extractTag(block, 'title');
    const summary = extractTag(block, 'description');
    const link = extractTag(block, 'link');
    const pubDate = extractTag(block, 'pubDate');
    const imageUrl = extractRssImageUrl(block);

    if (!title || !link || !imageUrl) continue;

    let publishedAt = pubDate;
    const parsedDate = Date.parse(pubDate);
    if (Number.isFinite(parsedDate)) {
      publishedAt = new Date(parsedDate).toISOString();
    }

    items.push({
      id: `${source.toLowerCase().replace(/[^a-z0-9]/g, '')}_${i}_${Buffer.from(link).toString('base64url').slice(0, 10)}`,
      title,
      summary: summary || title,
      source,
      category,
      publishedAt: publishedAt || new Date().toISOString(),
      link,
      imageUrl,
    });
  }

  return items;
}

interface FlashscoreRawImage {
  variantType?: number;
  url?: string;
  altText?: string;
}

interface FlashscoreRawArticle {
  id?: string;
  title?: string;
  published?: number;
  url?: string;
  articleType?: string;
  images?: FlashscoreRawImage[];
}

interface FlashscoreSection {
  name?: string;
  title?: string;
  articles?: FlashscoreRawArticle[];
}

function pickBestFlashscoreImage(images?: FlashscoreRawImage[]): { url: string | null; alt: string } {
  if (!Array.isArray(images) || images.length === 0) {
    return { url: null, alt: '' };
  }
  // Prefer crisp 900px/1200px JPEG or WebP (universal compatibility across Safari/Android/Chrome)
  const preferredOrder = [4, 5, 3, 8, 9, 7, 2, 1];
  for (const variant of preferredOrder) {
    const match = images.find((img) => img.variantType === variant && typeof img.url === 'string' && img.url.startsWith('http'));
    if (match?.url) {
      return {
        url: match.url,
        alt: typeof match.altText === 'string' ? decodeHtmlEntities(match.altText) : '',
      };
    }
  }
  const fallback = images.find((img) => typeof img.url === 'string' && img.url.startsWith('http') && !img.url.endsWith('.avif'))
    || images.find((img) => typeof img.url === 'string' && img.url.startsWith('http'));
  return {
    url: fallback?.url ?? null,
    alt: typeof fallback?.altText === 'string' ? decodeHtmlEntities(fallback.altText) : '',
  };
}

async function fetchFlashscoreMetaDescription(articleUrl: string, acceptLanguage: string): Promise<string | null> {
  const cached = articleSummaryCache.get(articleUrl);
  if (cached) return cached;

  try {
    const res = await fetch(articleUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': acceptLanguage,
      },
      signal: AbortSignal.timeout(2600),
    });
    if (!res.ok) return null;
    const html = await res.text();
    const match =
      html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i) ||
      html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i);
    const cleaned = match?.[1] ? decodeHtmlEntities(match[1]) : '';
    if (cleaned.length >= 25) {
      articleSummaryCache.set(articleUrl, cleaned);
      if (articleSummaryCache.size > 200) {
        const firstKey = articleSummaryCache.keys().next().value;
        if (firstKey) articleSummaryCache.delete(firstKey);
      }
      return cleaned;
    }
    return null;
  } catch {
    return null;
  }
}

async function fetchFlashscoreNews(lang: string): Promise<NewsArticle[]> {
  const cfg = FLASHSCORE_BY_LANG[lang] ?? FLASHSCORE_BY_LANG.fr;
  const pageUrl = `${cfg.baseUrl}${cfg.path}`;

  const res = await fetch(pageUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Accept-Language': cfg.acceptLanguage,
      Accept: 'text/html,application/xhtml+xml',
    },
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) return [];

  const html = await res.text();
  const sections: FlashscoreSection[] = [];

  const newsMatch = html.match(/window\.fsNewsData\s*=\s*(\{[\s\S]*?\});/);
  if (newsMatch?.[1]) {
    try {
      const parsed = JSON.parse(newsMatch[1]) as { data?: { sections?: FlashscoreSection[] } };
      if (Array.isArray(parsed?.data?.sections)) {
        sections.push(...parsed.data.sections);
      }
    } catch {
      // Ignore parse error
    }
  }

  const mostReadMatch = html.match(/window\.fsNewsMostReadData\s*=\s*(\{[\s\S]*?\});/);
  if (mostReadMatch?.[1]) {
    try {
      const parsed = JSON.parse(mostReadMatch[1]) as { data?: { articles?: FlashscoreRawArticle[] } };
      if (Array.isArray(parsed?.data?.articles)) {
        sections.push({ name: 'Les plus lus', articles: parsed.data.articles });
      }
    } catch {
      // Ignore parse error
    }
  }

  const seenIds = new Set<string>();
  const collected: NewsArticle[] = [];

  for (const sec of sections) {
    const rawCat = (sec.name || sec.title || 'Actualités').trim();
    if (/newsletter|promo/i.test(rawCat)) continue;
    const category = /fil info/i.test(rawCat) ? 'Fil Info' : rawCat;

    for (const art of sec.articles ?? []) {
      if (!art?.id || !art?.title || !art?.url) continue;
      if (art.articleType && art.articleType !== 'STANDARD') continue;
      if (/newsletter/i.test(art.url) || seenIds.has(art.id)) continue;

      const { url: imageUrl, alt } = pickBestFlashscoreImage(art.images);
      if (!imageUrl) continue;

      seenIds.add(art.id);
      const link = art.url.startsWith('http') ? art.url : `${cfg.baseUrl}${art.url}`;
      const publishedMs =
        typeof art.published === 'number' && art.published > 1_000_000_000
          ? art.published * 1000
          : Date.now();

      collected.push({
        id: `fs_${art.id}`,
        title: decodeHtmlEntities(art.title),
        summary: alt || `${category} · ${decodeHtmlEntities(art.title)}`,
        source: cfg.source,
        category,
        publishedAt: new Date(publishedMs).toISOString(),
        link,
        imageUrl,
      });
    }
  }

  const sorted = collected
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, 18);

  // Enrich top 12 Flashscore items with crisp editorial meta description in parallel
  await Promise.all(
    sorted.slice(0, 12).map(async (article) => {
      const desc = await fetchFlashscoreMetaDescription(article.link, cfg.acceptLanguage);
      if (desc) {
        article.summary = desc;
      }
    })
  );

  return sorted;
}

export async function fetchSportsNews(lang: string, forceFresh = false): Promise<{
  fetchedAt: string;
  articles: NewsArticle[];
}> {
  const safeLang = FLASHSCORE_BY_LANG[lang] ? lang : 'fr';
  const cached = newsCache.get(safeLang);
  const now = Date.now();

  if (!forceFresh && cached && now - cached.timestamp < NEWS_TTL_MS) {
    return {
      fetchedAt: new Date(cached.timestamp).toISOString(),
      articles: cached.articles,
    };
  }

  const rssSources = RSS_FALLBACKS_BY_LANG[safeLang] ?? RSS_FALLBACKS_BY_LANG.fr;

  const [flashscoreArticles, ...rssBatches] = await Promise.all([
    fetchFlashscoreNews(safeLang).catch(() => [] as NewsArticle[]),
    ...rssSources.map(async (src) => {
      try {
        const res = await fetch(src.url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; RadarMatchBot/1.0)',
            Accept: 'application/rss+xml, application/xml, text/xml',
          },
          signal: AbortSignal.timeout(7000),
        });
        if (!res.ok) return [];
        const xml = await res.text();
        return parseRssXml(xml, src.source, src.category);
      } catch {
        return [];
      }
    }),
  ]);

  const seenTitleKeys = new Set<string>();
  const deduped: NewsArticle[] = [];

  for (const article of [...flashscoreArticles, ...rssBatches.flat()]) {
    const key = article.title.toLowerCase().replace(/[^a-z0-9à-ÿ]/g, '').slice(0, 48);
    if (!key || seenTitleKeys.has(key)) continue;
    seenTitleKeys.add(key);
    deduped.push(article);
  }

  // Keep Flashscore articles sorted newest-first at the top, followed by fresh RSS items with crisp images
  const flashscoreList = deduped
    .filter((a) => a.source === 'Flashscore')
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  const extraList = deduped
    .filter((a) => a.source !== 'Flashscore')
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));

  const articles = [...flashscoreList, ...extraList].slice(0, 24);

  if (articles.length === 0) {
    if (cached) {
      return {
        fetchedAt: new Date(cached.timestamp).toISOString(),
        articles: cached.articles,
      };
    }
    throw new Error('Aucun flux d’actualités sportives disponible pour le moment.');
  }

  newsCache.set(safeLang, { timestamp: now, articles });
  return {
    fetchedAt: new Date(now).toISOString(),
    articles,
  };
}
