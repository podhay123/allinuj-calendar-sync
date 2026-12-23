import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { scrapeFbEventFromFbid, scrapeFbEventList } from 'facebook-event-scraper';
import { loadConfig } from '../src/config.js';
import { fetchUpcomingEvents } from '../src/fetchEvents.js';

// Podmieniamy tylko granicę z siecią (zapytania do FB); scalanie i obsługa błędów są prawdziwe.
vi.mock('facebook-event-scraper', () => ({
  EventType: { Upcoming: 'upcoming', Past: 'past' },
  scrapeFbEventList: vi.fn(),
  scrapeFbEventFromFbid: vi.fn(),
}));

const MAIN = 'https://www.facebook.com/allinuj';
const PARTY = 'https://www.facebook.com/allinujimpreza';
const START = 4_102_444_800; // 2100-01-01, zawsze w przyszłości

/** Udaje FB: strona → ID jej wydarzeń albo błąd. */
function fakeFacebook(pages: Record<string, string[] | Error>) {
  vi.mocked(scrapeFbEventList).mockImplementation(async (url) => {
    const page = pages[url];
    if (!page) throw new Error(`Nieznana strona: ${url}`);
    if (page instanceof Error) throw page;
    return page.map((id) => ({ id, name: `Wydarzenie ${id}`, isPast: false })) as never;
  });
  vi.mocked(scrapeFbEventFromFbid).mockImplementation(
    async (id) =>
      ({
        id,
        name: `Wydarzenie ${id}`,
        description: '',
        url: `https://www.facebook.com/events/${id}/`,
        startTimestamp: START + Number(id),
        endTimestamp: null,
        siblingEvents: [],
        location: null,
        isOnline: false,
        onlineDetails: null,
        ticketUrl: null,
        isCanceled: false,
      }) as never,
  );
}

/** Uruchamia pobieranie bez czekania na prawdziwe pauzy i ponowienia. */
async function run(pageUrls: string[]) {
  const result = fetchUpcomingEvents({ pageUrls, delayMs: 2000 });
  result.catch(() => {}); // błąd sprawdza test, nie „unhandled rejection”
  await vi.runAllTimersAsync();
  return result;
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});

describe('fetchUpcomingEvents: kilka stron FB', () => {
  it('zbiera wydarzenia ze wszystkich stron', async () => {
    fakeFacebook({ [MAIN]: ['1'], [PARTY]: ['2'] });
    const { events, failures } = await run([MAIN, PARTY]);
    expect(events.map((e) => e.fbId)).toEqual(['1', '2']);
    expect(failures).toEqual([]);
  });

  it('wydarzenie widoczne na dwóch stronach pobiera i zwraca raz', async () => {
    fakeFacebook({ [MAIN]: ['1', '2'], [PARTY]: ['2', '3'] });
    const { events } = await run([MAIN, PARTY]);
    expect(events.map((e) => e.fbId)).toEqual(['1', '2', '3']);
    expect(scrapeFbEventFromFbid).toHaveBeenCalledTimes(3);
  });

  it('awaria jednej strony nie blokuje pozostałych, ale jest zgłoszona', async () => {
    fakeFacebook({ [MAIN]: ['1'], [PARTY]: new Error('No event data found') });
    const { events, failures } = await run([MAIN, PARTY]);
    expect(events.map((e) => e.fbId)).toEqual(['1']);
    expect(failures).toEqual([{ source: `strona ${PARTY}`, error: 'No event data found' }]);
  });

  it('rzuca wyjątek, gdy nie udało się pobrać żadnej strony', async () => {
    fakeFacebook({ [MAIN]: new Error('No event data found'), [PARTY]: new Error('timeout') });
    await expect(run([MAIN, PARTY])).rejects.toThrow(/No event data found[\s\S]*timeout/);
  });
});

describe('loadConfig: strony FB', () => {
  it('domyślnie bierze stronę główną i cztery filary', () => {
    vi.stubEnv('FB_PAGE_URLS', '');
    expect(loadConfig([]).fbPageUrls).toEqual([
      'https://www.facebook.com/allinuj',
      'https://www.facebook.com/AllInUJnauka',
      'https://www.facebook.com/allinujimpreza',
      'https://www.facebook.com/allinujkultura',
      'https://www.facebook.com/AllInUJSport',
    ]);
  });

  it('czyta własną listę z FB_PAGE_URLS (przecinki, spacje albo nowe linie)', () => {
    vi.stubEnv('FB_PAGE_URLS', ` ${MAIN}, ${PARTY}\n`);
    expect(loadConfig([]).fbPageUrls).toEqual([MAIN, PARTY]);
  });
});
