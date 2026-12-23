import {
  EventType,
  scrapeFbEventFromFbid,
  scrapeFbEventList,
  type ScrapeOptions,
} from 'facebook-event-scraper';
import { normalizeEvent, type AllInEvent } from './normalize.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Ponawia zapytanie przy chwilowych problemach z siecią (zdarzają się timeouty połączenia z FB). */
async function withRetry<T>(fn: () => Promise<T>, attempts = 3, backoffMs = 5000): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i >= attempts) throw err;
      await sleep(backoffMs * i);
    }
  }
}

/** Biblioteka nie akceptuje końcowego „/” ani parametrów w URL strony. */
export function normalizePageUrl(url: string): string {
  return url.split(/[?#]/)[0].replace(/\/+$/, '');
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
      const list = await withRetry(() =>
        scrapeFbEventList(normalizePageUrl(pageUrl), EventType.Upcoming, scrapeOpts),
      );
      const upcoming = list.filter((item) => !item.isPast);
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
