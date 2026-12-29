# Referencje silnika

## Kontrolowane filtry i aktywacja Loot — 2026-12-15

W Diag `1.30.164484.93` ustalono przyczynę wcześniejszych zerowych kontroli: mała misja nie zawierała systemowego zdarzenia `Loot`. Przywrócenie tylko tej definicji, z `nominal=0` i `active=1`, dało dla Crowbar Group=1, Slot=2, Point=3. Zmiana wyłącznie `active` na 0 przywróciła zera. Każda próba miała świeżą misję i persistence. Fixture: `tests/fixtures/diag/dayz-1.30-loot-activation.json`. Importer rozpoznaje ten warunek; brak danych domyślnych i duplikaty pozostają nierozstrzygnięte.

Następnie przeprowadzono 24 kontrolowane przypadki filtrów. Grupy dzieliło co najmniej 150 m, punkty mieściły się w promieniu obserwacji 30 m, każda grupa miała 3 punkty i limit 2. Sztuczne rozmiary punktów range=2/height=3 eliminowały ograniczenie rozmiaru przedmiotu w tej próbie. Po rozgrzaniu `SpawnAnalyze` zwrócił powodzenie; lokalna obserwacja wykazała 19 obiektów przed i po pomiarze, zgodnie z sumą Total CSV. Dwie kontrole dodatnie miały Group=1, Container=1, Slot=2, Point=3, a klasy bez duplikatów miały wolne sloty/punkty. Nie jest to pomiar globalnego zajęcia świata.

22 klasy bez duplikatów potwierdziły dopasowanie: OR wewnątrz listy flag, AND między usage i value, brak ograniczenia przy pustej liście przedmiotu, filtrowanie tag/category oraz brak wpływu literalnych usage/value kontenera w badanym kontekście zwykłego lootu. Aliasy kontenera, proxy, dispatch, powiązania między grupami, restock i konteksty wydarzeń pozostają poza tym potwierdzeniem. Dwa przypadki duplikatów pokazują surowe liczniki, ale nie rozstrzygają ogólnej kolejności ładowania; aplikacja nadal ich nie wybiera.

Fixture `tests/fixtures/diag/dayz-1.30-spawn-filters.json` zachowuje wejściowe flagi, surowy CSV, identyfikator próby, wersję, hashe oraz obserwację. Test odtwarza dane syntetycznie i porównuje klasyfikację oraz lokalne liczniki z pomiarem. Narzędzie utrwalania fixture ponownie uruchamia weryfikator kontroli.

**`SpawnAnalyze` zmienia świat.** W próbie początkowej utworzył 19 przedmiotów pomimo wyłączonego InitialSpawn. Używać wyłącznie jednorazowej misji testowej. Kolektor `tests/diag/CEAtlasSpawnProbe.c` zapisuje do profilu osobne JSON/CSV z UUID i numerem próby. Sam istniejący CSV nie zalicza kontroli: flaga API musi potwierdzić powodzenie, tożsamość/world i hash misji muszą się zgadzać. Stary dodatni CSV przy `SpawnAnalyzeStarted=0` jest odrzucany.

```powershell
node --import tsx scripts/prepare-spawn-baseline.ts <dane-CE> <nowa-misja.world>
node --import tsx scripts/verify-spawn-probe.ts <misja.spawn-input.json> <profile> <próba-1-3> <raport.json>
node --import tsx scripts/verify-ce-contracts.ts <misja.contract-input.json> <misja> <unikalny-CSV> <raport.json> <unikalny-JSON>
node --import tsx scripts/capture-filter-fixture.ts <manifest> <misja> <JSON> <CSV> <nowy-fixture.json>
```

Własną misję można wybrać przez `isolated-dzl.ps1 -Operation start ... -Mission <przygotowana-misja>`. Parametr ustawia zgodnie szablon serwera i klienta, wyłącznie przy zatrzymanej izolowanej instancji. Po tych pomiarach serwer i klient testowy zostały zatrzymane, a tray DZL przywrócony bez startu TLA.

## Dalsza próba masek i filtrów — 2026-12-15

Poniższa sekcja opisuje wcześniejsze próby 0.2.1; ich zerowe kontrole wyjaśniono w nowej próbie powyżej.

`scripts/prepare-ce-contracts.ts` tworzy nową małą misję z 24 przypadkami i kopią rastra pomalowaną jednolicie: Farm/Tier2. Wymiary oraz szerokości masek pozostają zgodne z lokalną referencją 32/8-bit. Każdy przypadek ma oddzielną kategorię, a dwa dodatkowe przypadki są kontrolami dodatnimi. Generator odrzuca istniejący cel i zapisuje opis wejścia obok misji. To narzędzie badawcze, nie kreator misji produkcyjnej.

Polecenia start/stop należy wykonywać przez `scripts/isolated-dzl.ps1 -Operation start|stop -Config <konfiguracja-pod-.artifacts> -Dzl <dzl.exe>`. Skrypt odrzuca aktywny tray/IPC, obce procesy, port spoza 2400–2499, mody i ścieżki poza artefaktami. Nie zamyka sam cudzej sesji ani tray. Po zakończeniu przywrócić dotychczasowy tray, jeżeli został zamknięty na potrzeby uzgodnionego testu.

W buildzie `1.30.164484.93` natywny `map_complete.csv` potwierdził dla 24/24 grup `usage = prototypeUsage OR rasterUsage` oraz analogicznie value. Wpisy usage/value kontenera nie zmieniły maski grupy; ich ewentualny wpływ na filtrowanie kontenera pozostaje niepotwierdzony. Fixture `tests/fixtures/diag/dayz-1.30-group-flags.json` zawiera własne liczbowe wyniki próby i pochodzenie. Nie jest eksportem zapełnienia mapy.

Weryfikatory mają osobne zakresy:

```powershell
node --import tsx scripts/verify-group-flags.ts <misja.contract-input.json> <map_complete.csv> <RPT-tej-próby> <raport-masek.json>
node --import tsx scripts/verify-ce-contracts.ts <misja.contract-input.json> <misja> <spawn_analyze.csv> <raport-spawnu.json> <RPT-tej-próby>
```

Pierwszy zalicza jedynie porównanie masek. Drugi wymaga także dodatnich kontroli liczników i zwraca kod 2, gdy nie przejdą. Dotychczasowe małe próby mają zerowe `SpawnAnalyze`, również dla kontroli dodatnich, więc nie dowodzą semantyki dopasowania. Oddzielny wynik masek pozostaje potwierdzony. Bieżące artefakty: `.artifacts/group-flags-v04.json` oraz `.artifacts/ce-contracts-v04.json`.

Pełna referencyjna misja CE w nowym buildzie zwróciła niezerowy CSV, a 51 punktów transformacji ponownie przeszło tolerancję 1 cm. Pole `SpawnAnalyzeStarted` w raporcie tego uruchomienia ma jednak wartość 0; nie utożsamiamy wyników transformacji ani samego powstania CSV z zaliczeniem całego protokołu spawn-testu. Małe próby z oryginalnymi rozmiarami punktów i przełącznikiem `randoms.respawn=1` nadal miały zerowe kontrole. Dalsze rozstrzygnięcie wymaga działającej minimalnej kontroli dodatniej, nie zmiany oczekiwań na zero.

## Procedura referencji transformacji

Kolektor przygotowuje wyłącznie osobną misję pod katalogiem repozytorium `.artifacts/`. Nie należy wskazywać aktywnej misji serwera. Korzysta z własnej instancji DZL, osobnych profili, portu 2442 i danych CE terenu dostępnych lokalnie.

W DZL 0.1.35 aktywny tray przekazuje polecenia przez globalne IPC; parametr `--config` nie zapewnia izolacji poleceń start/stop, gdy działa tray innego profilu. Przed testem trzeba uzgodnić jego zamknięcie, potwierdzić brak serwera/klienta użytkownika i użyć osobnej konfiguracji bez danych konta, modów oraz automatycznego uruchamiania tray. Po teście należy przywrócić dotychczasowy tray. Nie kopiować konfiguracji zawierającej hasła do repozytorium.

Po utworzeniu osobnej instancji DZL i pustej misji:

```powershell
node --import tsx scripts/prepare-diag.ts P:/DZ/worlds/chernarusplus/ce .artifacts/dzl/projects/servers/CEAtlasDiag/mpmissions/dayzOffline.chernarusplus
dzl --config .artifacts/dzl/config.json start --debug --client
```

Sprawdzić rzeczywiste argumenty procesów: profile muszą znajdować się pod `.artifacts/dzl/`, port serwera musi wynosić 2442. Kolektor czeka 60 sekund od startu misji; eksporty mogą trwać kolejną minutę. Wynik trafia do `profiles/ce-atlas-reference.json`, eksporty do `storage_1/export/`, a analiza do `storage_1/log/spawn_analyze.csv`. Przy powtarzaniu testu sprawdzić czas modyfikacji referencji, aby nie porównać starego wyniku.

```powershell
npm run verify:diag -- .artifacts/dzl/projects/servers/CEAtlasDiag/profiles/ce-atlas-reference.json P:/DZ/worlds/chernarusplus/ce .artifacts/diag-verification-v02.json
dzl --config .artifacts/dzl/config.json stop --client
```

`verify:diag` porównuje punkty lokalne z pomiarem `ModelToWorld`, zachowuje osobno błąd względem początku CE i początku obiektu i kończy kodem 2 przy przekroczeniu 1 cm. Dotychczasowy pomiar 1.30: 16 próbek syntetycznych i 35 punktów dziesięciu grup, bez brakujących obiektów. Próba nie rozstrzyga semantyki łączenia flag, wszystkich modeli, proxy ani równowagi dynamicznej ekonomii.
