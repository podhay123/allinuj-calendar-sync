# allinuj-calendar-sync

Co 6 godzin pobiera nadchodzące wydarzenia z pięciu stron All in UJ na Facebooku ([główna](https://www.facebook.com/allinuj), [nauka](https://www.facebook.com/AllInUJnauka), [impreza](https://www.facebook.com/allinujimpreza), [kultura](https://www.facebook.com/allinujkultura), [sport](https://www.facebook.com/AllInUJSport)), publikuje je jako **kalendarz do subskrypcji (.ics)** na GitHub Pages i wysyła **maila o każdym nowym wydarzeniu**. Wklejasz adres raz do Google Calendar, Apple Calendar albo Outlooka, a nowe wydarzenia pojawiają się same, bez wchodzenia na FB/IG.

- **Darmowe:** scraping publicznej zakładki Wydarzenia (biblioteka [`facebook-event-scraper`](https://github.com/francescov1/facebook-event-scraper)), bez logowania, bez płatnych API i serwerów.
- **Stabilne ID:** każde wydarzenie ma stały `UID` oparty na ID z FB, więc zmiana godziny czy miejsca aktualizuje wpis, zamiast go dublować.
- **Historia:** stan trzymany jest w `data/events.json`, a workflow commituje go po każdej zmianie. Wydarzenia, które się odbyły albo zniknęły z FB, zostają w kalendarzu (przez 180 dni). Odwołane dostają prefiks `[ODWOŁANE]`.
- **Kilka stron, bez duplikatów:** część wydarzeń jest tylko na stronie filaru, a część na kilku stronach naraz; te drugie rozpoznajemy po ID z FB. Na GitHubie każdy przebieg czyta stronę główną i dwa filary na zmianę (nauka i impreza, potem kultura i sport), więc każdy filar jest sprawdzany co drugi przebieg, czyli mniej więcej co 12 godzin. Lokalnie czytane są wszystkie strony. Własną listę ustawisz zmienną repo `FB_PAGE_URLS` (adresy po przecinku, pierwszy jest czytany zawsze).
- **Głośno pada:** błąd = nieudany workflow = mail od GitHuba. Awaria jednej strony nie blokuje pozostałych: kalendarz się zaktualizuje, a workflow i tak zgłosi błąd.

## Adres kalendarza

Po wdrożeniu:

- strona z przyciskami „Kopiuj” / „Dodaj do Google Calendar”: `https://<twój-login>.github.io/<repo>/`
- sam kalendarz: `https://<twój-login>.github.io/<repo>/allinuj.ics`

**Google Calendar:** po lewej „Inne kalendarze” → **+** → **Z adresu URL** → wklej adres `.ics`. Musisz to zrobić w przeglądarce na komputerze; w aplikacji mobilnej tej opcji nie ma, ale kalendarz potem się w niej pokaże.

Ograniczenia subskrypcji w Google:
- Google sam decyduje, kiedy odświeżyć subskrypcję (zwykle co kilka do kilkunastu godzin).
- Zwykle ignoruje przypomnienia zapisane w pliku. Apple Calendar i Outlook je respektują (1 dzień i 2 h przed).

Jeśli potrzebujesz natychmiastowych zmian albo przypomnień w Google, zobacz [Opcjonalnie: Google Calendar API](#opcjonalnie-google-calendar-api).

## Wdrożenie (jednorazowo)

1. Utwórz **publiczne** repo na GitHubie i wypchnij kod. GitHub Pages w prywatnym repo wymaga GitHub Pro (za darmo w GitHub Student Developer Pack).
2. **Settings → Pages → Build and deployment → Source: GitHub Actions.**
3. **Actions → „Sync All in UJ → kalendarz (.ics)” → Run workflow.** Po ~1 min kalendarz jest pod adresem powyżej.

Potem workflow uruchamia się sam co 6 godzin: o 05:17, 11:17, 17:17 i 23:17 UTC. GitHub nie gwarantuje punktualności: przebieg bywa opóźniony, a czasem w ogóle pominięty, dlatego jest ich kilka dziennie. Jeśli przez 30 dni nic się nie zmieni (np. w wakacje), robi pusty commit „keepalive”, bo GitHub wyłącza crony w publicznych repo po 60 dniach bez aktywności.

## Powiadomienia e-mail o nowych wydarzeniach

Gdy na FB pojawi się nowe wydarzenie, przychodzi mail z datą, miejscem, linkiem do zapisów i początkiem opisu. Jeśli w jednym przebiegu pojawi się więcej niż 5 nowych wydarzeń, przychodzi jeden mail zbiorczy. Nieudana wysyłka jest ponawiana przy następnym przebiegu.

Konfiguracja przez Gmail (za darmo):
1. Konto Google musi mieć włączoną weryfikację dwuetapową. Potem na [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords) utwórz **hasło aplikacji** (np. o nazwie „allinuj”) i skopiuj 16 znaków.
2. W repo: **Settings → Secrets and variables → Actions → New repository secret**:
   - `SMTP_USER`: Twój adres Gmail (z niego wysyłamy i na niego przychodzą powiadomienia),
   - `SMTP_PASS`: hasło aplikacji z kroku 1,
   - opcjonalnie `NOTIFY_TO`: inny adres odbiorcy.
3. Sprawdź konfigurację: **Actions → Run workflow → zaznacz „Wyślij mail testowy”**. Powinien przyjść mail `[TEST] …`.

Adresy i hasło są w sekretach, więc nie widać ich w kodzie ani w publicznych logach. Inny serwer SMTP ustawisz zmiennymi repo `SMTP_HOST` i `SMTP_PORT` (domyślnie `smtp.gmail.com:465`).

## Lokalnie

```bash
npm install
npm test
npm run sync:dry   # tylko wypisuje wydarzenia z FB, nic nie zapisuje
npm run sync       # aktualizuje data/events.json i generuje public/allinuj.ics + public/index.html
```

## Gdy coś przestanie działać

- **„FB przekierował na logowanie (limit zapytań…)”:** z jednego IP serwera GitHuba FB oddaje ok. 4–6 list wydarzeń, a potem na jakiś czas pokazuje ekran logowania (stron pojedynczych wydarzeń to nie dotyczy). Dlatego jeden przebieg czyta 3 strony. Pojedynczy taki błąd możesz zignorować. Jeśli powtarza się w każdym przebiegu, limit się zaostrzył: skróć listę `FB_PAGE_URLS` albo dodaj sekret `FB_COOKIES` (`c_user=...; xs=...` z pobocznego konta FB, z DevTools → Application → Cookies). Cookies wygasają co jakiś czas.
- **Błąd także lokalnie:** FB zmienił HTML. Zaktualizuj bibliotekę (`npm install facebook-event-scraper@latest`) i uruchom testy.
- **Tymczasowa łatka biblioteki:** `patches/facebook-event-scraper+0.2.8.patch` naprawia błąd wersji 0.2.8, przez który wydarzenia bez ustawionego miejsca wypadały z kalendarza ([issue #41](https://github.com/francescov1/facebook-event-scraper/issues/41), [PR #42](https://github.com/francescov1/facebook-event-scraper/pull/42)). Druga poprawka w tym samym pliku sprawia, że brak nadchodzących wydarzeń na stronie FB daje pustą listę zamiast błędu „No event data found…” ([issue #30](https://github.com/francescov1/facebook-event-scraper/issues/30)); taki przebieg kończy się sukcesem, a kalendarz zachowuje dotychczasowe wydarzenia. Nakłada ją `patch-package` przy każdym `npm install` / `npm ci`. Gdy wyjdzie wersja z obiema poprawkami: zaktualizuj bibliotekę, usuń katalog `patches/`, z `package.json` usuń `patch-package` i skrypt `postinstall`, a potem uruchom testy (`test/fbScraper.test.ts` sprawdza oba przypadki).
- Gdy pobieranie się nie uda, poprzednia wersja kalendarza zostaje online. Nic nie znika.

> Regulamin Facebooka zabrania automatycznego scrapowania. Skala jest minimalna (pięć publicznych stron jednej organizacji, 4 razy dziennie, pauza 2 s między zapytaniami), ale korzystasz na własną odpowiedzialność.

## Opcjonalnie: Google Calendar API

Daje natychmiastowe wpisy i przypomnienia w Google, ale wymaga konta serwisowego.

1. W Google Calendar utwórz kalendarz „All in UJ”. W jego ustawieniach ustaw **Powiadomienia o wydarzeniach** i skopiuj **Identyfikator kalendarza**.
2. W [Google Cloud Console](https://console.cloud.google.com) włącz **Google Calendar API**, utwórz **konto serwisowe** i pobierz jego klucz JSON. To sekret: nie commituj go.
3. Udostępnij kalendarz e-mailowi konta serwisowego z uprawnieniem **„Wprowadzanie zmian w wydarzeniach”**.
4. Dodaj sekrety repo `GOOGLE_CALENDAR_ID` i `GOOGLE_SERVICE_ACCOUNT_JSON` (cała zawartość pliku JSON).

Skrypt nie przywraca wydarzeń, które usuniesz z tego kalendarza ręcznie.

## Struktura
| Plik | Rola |
|---|---|
| `src/fetchEvents.ts` | pobranie list i szczegółów wydarzeń ze stron FB (z ponawianiem, bez duplikatów) |
| `src/normalize.ts` | dane z FB → `AllInEvent` (wydarzenia wielodniowe rozbite na dni) |
| `src/store.ts` | stan między uruchomieniami (`data/events.json`), scalanie i retencja |
| `src/ics.ts` | generowanie pliku `.ics` (RFC 5545) |
| `src/page.ts` | strona `index.html` z adresem subskrypcji |
| `src/notify.ts` | powiadomienia e-mail o nowych wydarzeniach (SMTP) |
| `src/mapEvent.ts`, `src/calendar.ts` | opcjonalna synchronizacja przez Google Calendar API |
| `src/index.ts` | orkiestracja, log, kod wyjścia |
| `test/` | testy jednostkowe (`npm test`) |
| `patches/` | tymczasowe łatki zależności (patch-package) |
