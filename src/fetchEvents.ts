import {
  EventType,
  scrapeFbEventFromFbid,
  scrapeFbEventList,
  type ScrapeOptions,
} from 'facebook-event-scraper';
import { normalizeEvent, type AllInEvent } from './normalize.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** FB zamiast strony pokazał ekran logowania. */
class LoginWallError extends Error {
  constructor() {
    super('FB przekierował na logowanie (limit zapytań z jednego adresu IP)');
  }
}

/**
 * Ponawia zapytanie przy chwilowych problemach z siecią (zdarzają się timeouty połączenia z FB).
 * Ekranu logowania nie ponawia: blokada trwa od kilkunastu sekund do ponad 4 minut.
 */
async function withRetry<T>(fn: () => Promise<T>, attempts = 3, backoffMs = 5000): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i >= attempts || err instanceof LoginWallError) throw err;
      await sleep(backoffMs * i);
    }
  }
}

/** Biblioteka nie akceptuje końcowego „/” ani parametrów w URL strony. */
export function normalizePageUrl(url: string): string {
  return url.split(/[?#]/)[0].replace(/\/+$/, '');
}

/**
 * FB oddaje serwerom GitHuba tylko ok. 4–6 list wydarzeń z jednego IP, a potem przekierowuje na logowanie
 * (zmierzone 23.12.2026; stron pojedynczych wydarzeń to nie dotyczy). Trzy listy na przebieg to bezpieczny zapas.
 */
const MAX_PAGES_PER_RUN = 3;

/** Strony na ten przebieg: pierwsza (główna) zawsze, pozostałe na zmianę. Bez numeru przebiegu: wszystkie. */
export function pagesForRun(pageUrls: string[], runNumber: number | undefined): string[] {
  if (runNumber === undefined || pageUrls.length <= MAX_PAGES_PER_RUN) return pageUrls;
  const [main, ...rest] = pageUrls;
  const size = MAX_PAGES_PER_RUN - 1;
  const start = (runNumber % Math.ceil(rest.length / size)) * size;
  return [main, ...rest.slice(start, start + size)];
}

/** Lista nadchodzących wydarzeń jednej strony FB. */
async function fetchPageList(pageUrl: string, scrapeOpts: ScrapeOptions) {
  let loginWall = false;
  // Biblioteka przekazuje te opcje do axiosa. Bez tego ekran logowania wygląda jak „No event data found”.
  const options = {
    ...scrapeOpts,
    beforeRedirect: (o: { path?: string }) => {
      if (o.path?.startsWith('/login')) loginWall = true;
    },
  };
  try {
    const list = await scrapeFbEventList(normalizePageUrl(pageUrl), EventType.Upcoming, options);
    return list.filter((item) => !item.isPast);
  } catch (err) {
    throw loginWall ? new LoginWallError() : err;
  }
}

export interface FetchResult {
  events: AllInEvent[];
  /** Strony i wydarzenia, których nie udało się pobrać. */
  failures: { source: string; error: string }[];
}

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

export async function fetchUpcomingEvents(opts: {
  pageUrls: string[];
  cookies?: string;
  delayMs: number;
  log?: (msg: string) => void;
}): Promise<FetchResult> {
  const log = opts.log ?? (() => {});
  const scrapeOpts: ScrapeOptions = opts.cookies ? { cookies: opts.cookies } : {};
  const failures: FetchResult['failures'] = [];

  // To samo wydarzenie bywa na kilku stronach (i kilka razy na jednej, gdy jest wielodniowe): ID jest wspólne.
  const names = new Map<string, string>();
  for (const [i, pageUrl] of opts.pageUrls.entries()) {
    if (i > 0) await sleep(opts.delayMs);
    try {
      const upcoming = await withRetry(() => fetchPageList(pageUrl, scrapeOpts));
      for (const item of upcoming) names.set(item.id, item.name);
      log(`  ${pageUrl}: ${upcoming.length} nadchodzących`);
    } catch (err) {
      failures.push({ source: `strona ${pageUrl}`, error: errorMessage(err) });
    }
  }
  // Nic się nie pobrało (np. ekran logowania FB): przerywamy cały przebieg.
  if (failures.length === opts.pageUrls.length) {
    throw new Error(
      'Nie udało się pobrać żadnej strony FB:\n' + failures.map((f) => `  ${f.source}: ${f.error}`).join('\n'),
    );
  }
  log(`Na FB jest ${names.size} nadchodzących wydarzeń (bez powtórzeń).`);

  const byId = new Map<string, AllInEvent>();
  for (const [id, name] of names) {
    await sleep(opts.delayMs);
    try {
      const data = await withRetry(() => scrapeFbEventFromFbid(id, scrapeOpts));
      // Kilka dat jednego wydarzenia wielodniowego opisuje te same wystąpienia, więc deduplikujemy po ID.
      for (const ev of normalizeEvent(data)) byId.set(ev.fbId, ev);
    } catch (err) {
      failures.push({ source: `wydarzenie ${name} (${id})`, error: errorMessage(err) });
    }
  }

  const events = [...byId.values()].sort((a, b) => a.start - b.start);
  return { events, failures };
}
