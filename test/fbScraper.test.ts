import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

// Sprawdza zachowanie samej biblioteki facebook-event-scraper. W wersji 0.2.8 getLocation rzuca wyjątek
// dla wydarzeń bez ustawionego miejsca, przez co całe wydarzenie wypada z kalendarza.
// Poprawka: https://github.com/francescov1/facebook-event-scraper/pull/42, do czasu wydania
// nakładana przez patch-package (patches/). Ten test pilnuje, żeby łatka faktycznie była nałożona.
const require = createRequire(import.meta.url);
const { getLocation } = require('facebook-event-scraper/dist/utils/htmlParser') as {
  getLocation: (html: string) => { name: string } | null;
};

// Fragmenty w kształcie strony wydarzenia: główny obiekt wydarzenia i sugerowane wydarzenia dalej na stronie.
const eventWithoutPlace =
  '<script>{"event":{"id":"1","day_time_sentence":"Monday, December 14, 2026 at 7:00 PM","event_place":null,"is_online":false}}</script>';
const suggested = (place: string) =>
  `<script>{"event_suggested_events":{"edges":[{"node":{"id":"2","event_place":${place}}}]}}</script>`;

describe('facebook-event-scraper: getLocation', () => {
  it('zwraca null dla wydarzenia bez miejsca zamiast rzucać wyjątek', () => {
    const html =
      eventWithoutPlace +
      suggested('{"__typename":"FreeformPlace","contextual_name":"Barka Aquarius","id":"3"}');
    expect(getLocation(html)).toBeNull();
  });

  it('nie bierze miejsca innego wydarzenia ze strony', () => {
    const html =
      eventWithoutPlace +
      suggested(
        '{"__typename":"Page","name":"Cudze miejsce","location":{"latitude":50,"longitude":19},"place_type":"PLACE","id":"3"}',
      );
    expect(getLocation(html)).toBeNull();
  });

  it('zwraca miejsce, gdy wydarzenie je ma', () => {
    const html =
      '<script>{"event":{"id":"1","event_place":{"__typename":"Page","name":"HEVRE","location":{"latitude":50.05,"longitude":19.94},"id":"4","place_type":"PLACE"}}}</script>' +
      '<script>{"event":{"id":"1","day_time_sentence":"Thursday, December 10, 2026 at 6:00 PM","event_place":{"__typename":"Page","name":"HEVRE","id":"4"},"is_online":false}}</script>';
    expect(getLocation(html)).toMatchObject({ name: 'HEVRE' });
  });
});
