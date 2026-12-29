# Stan implementacji 0.2.2

## Przyrost 0.2.2 — 2026-12-15

- Rozpoznanie aktywacji systemowego `Loot`, niezależnie od nominal=0, z diagnostyką oraz uwzględnieniem domyślnych wydarzeń pakietu terenu. Brak lub active=0 odrzuca zwykły loot; duplikaty, uszkodzony dokument i niepełne dane pozostają nierozstrzygnięte. Potwierdzenie: sparowana próba Diag ze zmianą tylko events.xml.
- Kontrolowane `SpawnAnalyze`: 24 przypadki, dwie kontrole dodatnie, stabilne 19 obiektów przed/po i wolne miejsca. 22 klasy bez duplikatów zgadzają się z modelem filtrów, punktów i lokalnych slotów. Literalne usage/value kontenera nie ograniczają dopasowania w tej próbie. Algorytm `ce-local-v3`; aliasy kontenera i konteksty poza próbą nadal nierozstrzygnięte.
- Nowy kolektor wiąże pomiar przez UUID, numer próby, wersję, teren, jawny wynik API i hash misji. Stary CSV przy odmowie API nie przechodzi kontroli. `SpawnAnalyze` tworzy obiekty — testy używają wyłącznie osobnych misji. Szczegóły i dane regresji: [DIAG.md](DIAG.md).
- Scenariusze administratora zapisano w [USER_SCENARIOS.md](USER_SCENARIOS.md); ich równoległy odbiór i poprawki są osobnym zakresem. Poniższe historyczne wyniki 0.2.1 nie stanowią ich odbioru.

Weryfikacja 0.2.2: 79/79 testów, TypeScript i instalator NSIS poprawne. GUI na misji użytkownika: `.artifacts/gui-smoke-1797344419273/result.json`, bez błędów JavaScript. Spakowany EXE 0.2.2 z systemowym PATH: `.artifacts/packaged-verification-1797344511832/verification.json`; eksport identyczny bajtowo, projekt ponownie otwarty, źródło niezmienione. Instalator: `release/DayZ CE Atlas Setup 0.2.2.exe`. To testy lokalne, bez odbioru na czystym Windows. Pełna roadmapa pozostaje otwarta w zakresach wymienionych poniżej.

## Przyrost 0.2.1 — 2026-12-15

- Reguła OR dla flag prototypu grupy i rastra ma 24 pomiary z natywnego `map_complete` w DayZ Diag `1.30.164484.93`. Fixture i test sprawdzają każdy rozpoznany bit usage/value w przepływie importer → raster → analizator. Dane z 1.30.164446 nie zostały przepisane jako wynik nowego builda.
- Analizator korzysta z tej reguły zamiast oznaczać wszystkie zapytania z rastrem jako nierozstrzygnięte. Nieznane bity/aliasy, pozycje poza rastrem, niepotwierdzone ograniczenia kontenerów, proxy oraz dispatch nadal mają stan nierozstrzygnięty. To potwierdzenie składania masek instancji, nie całego algorytmu dopasowania ani spawnu.
- Grupy `mapgroupdirt.xml` są uwzględniane w indeksie i analizie z własnym pochodzeniem, zamiast pozostawać tylko w katalogu źródeł. Punkty wymagają jawnego RPY; nie zgadujemy kąta z nierozstrzygniętego formatu.
- Kontroler nie potwierdza już samego zdarzenia utworzenia procesu. Wymaga minimalnego czasu działania, pozytywnego sprawdzenia PID oraz opcjonalnego programu gotowości. GUI udostępnia parametry w sekcji zaawansowanej. Testy obejmują natychmiastowy błąd procesu, opóźnioną gotowość, timeout bez wymuszonego zabijania oraz brak potwierdzenia restartu po błędzie gotowości.
- Parsery referencji Diag zachowują osobno surowe liczniki `SpawnAnalyze` i maski `map_complete`; nie przekształcają uszkodzonej lub pustej próbki w pomiar zerowy.
- `scripts/isolated-dzl.ps1` blokuje start/stop przy aktywnym tray/globalnym IPC, obcych procesach lub ścieżkach poza `.artifacts`. To zabezpieczenie przed zaobserwowanym przekierowaniem `--config` przez tray DZL.
- Import, otwieranie/zapis projektu, dołączanie pakietów, eksport misji oraz ZIP mają postęp i wspólne anulowanie. Główny proces ustawia flagę we współdzielonej pamięci, więc anulowanie nie czeka na kolejkę komunikatów zajętego workera. Operacje sprawdzają ją na granicach plików i przed zatwierdzeniem/publikacją. Nowy projekt powstaje w staging; anulowany zapis istniejącego projektu wycofuje transakcję metadanych. Niezmienne, pełne bloby zapisane wcześniej mogą pozostać w magazynie.
- Spakowana aplikacja ma diagnostyczne `--verify-mission <wejście> <nowy-katalog>` korzystające z tego samego workera co GUI. Próbę wykonano z PATH ograniczonym do katalogów Windows: eksport bajtowo identyczny, projekt SQLite ponownie otwarty i źródło o niezmienionym hashu. To próba niezależności paczki od zewnętrznego runtime, nie zastępstwo odbioru na czystym Windows.
- Granica harmonogramu podczas instalacji blokuje start starego setu. Konfiguracja pozostaje przy zatrzymanym serwerze, a nowy cykl wybiera aktualny set. Test nie dopuszcza uruchomienia starego setu nawet po poprawnym zapisie jego plików.

Pełna próba małej misji nie została zaliczona: `SpawnAnalyze` zwrócił zera także dla dodatnich kontroli. Raport ma jawne `controlsPassed: false`; nie wykorzystano go jako potwierdzenia dopasowania lub spawnu. Oddzielny raport masek ma 24/24 zgodne instancje. Nie zmieniono polityki blokowania duplikatów na podstawie pojedynczej próby kolejności ładowania.

Weryfikacja końcowa: 64/64 testy, poprawny TypeScript i instalator 0.2.1. GUI na misji użytkownika: `.artifacts/gui-smoke-1797338916722/result.json`, bez błędów JavaScript. Końcowy spakowany EXE z systemowym PATH: `.artifacts/packaged-verification-1797338918614/verification.json`, `packaged: true`, import/eksport/SQLite/ponowny import zgodne. Samodzielna paczka nie potrzebowała zewnętrznego Node/Pythona/DayZ Tools w PATH; nie wykonano odbioru na czystym Windows. Sesje Diag zakończono, tray DZL przywrócono.

Praktyczny wynik lokalnego modelu dla Canteen w bieżącej misji użytkownika: 910 dopuszczonych i 1229 nierozstrzygniętych spośród 12415 grup, 10594 punkty rozstrzygniętego podzbioru. To wynik filtrów konfiguracji, nie zmierzony spawn lub zapełnienie. Pełny raport: `.artifacts/canteen-v021.json`. Ponowna próba transformacji w buildzie `1.30.164484.93` zachowała 51/51 próbek w tolerancji 1 cm (`.artifacts/diag-verification-v021.json`).

## Przyrost 0.2 i odbiór roadmapy

Wersja 0.2 dodaje pakiety terenu/katalogi klas, migrację projektu v1→v2 i archiwum ZIP, indeks odwołań i zakresowe podmiany, transformacje punktów i proxy, indeks przestrzenny, trzy stany dopasowania, heatmapy, GUI rodzin/pul/rotacji, osobny automat, lokalny kontroler procesu, dziennik/rollback/odzyskiwanie, jawne przyjęcie nowej bazy po obcych zmianach, autostart po zalogowaniu i aktualizator z manifestem HTTPS oraz SHA-256.

Weryfikacja obejmuje m.in. rzeczywiste przerwanie podprocesu po każdej z dwóch podmian CE, odtworzenie konfiguracji, ochronę obcych zmian, idempotencję, wybór setu po opóźnionym zatrzymaniu, niezależny automat sterujący własnym sztucznym procesem, podział nominal=1 na warianty, trwałe wykluczenia i podmiany bez zmiany szans. Nie uruchomiono tym automatem produkcyjnego serwera użytkownika.

| Etap | Dostarczony zakres | Kryteria nadal otwarte |
| --- | --- | --- |
| 0 | Próbki syntetyczne, dwa rzeczywiste tereny, parser rastra 32/8 i 32/4 bit | Pełna macierz zgodności z silnikiem dla ładowania, flag i spawnów; przygotowany kolektor Diag, wyniki odnotowane osobno |
| 1 | Folder/ZIP, pochodzenie/hash, pakiety terenu i katalogi klas, migracja z kopią, odwołania, bezstratny eksport, GUI | Kryteria obsługiwanego kontraktu importu/eksportu pokryte testami. Nieobsługiwane formaty są zachowane i opisane; wykonanie dowolnych skryptów nie jest wymaganiem tego etapu |
| 2 | Raster, punkty RPY, nazwane proxy, cykle, indeks, mapa i pakiety | Zweryfikowane początki wszystkich modeli, pełne rozstrzygnięcie klastrów i kontekstów wydarzeń |
| 3 | Lokalne filtry, OR flag grupy i rastra potwierdzone w 24 instancjach Diag, wspólne lokalne limity, metryki z jednostką/zakresem/źródłem/mianownikiem, heatmapy | Pełna zgodność dopasowania i ograniczeń dispatch/powiązań grup; pomiary zajęcia nie są deklarowane |
| 4 | Sety, rodziny, ręczne wyjątki, polityki pul, deterministyczne cykle, rozdzielone wykrywanie/aktywacja, podmiany, eksport | Weryfikacja mechanicznej równoważności katalogów i dynamiki restock w silniku; nierozpoznane odwołania pozostają poza podmianą |
| 5 | Osobny automat, lokalny adapter, dowód zatrzymania, kopie/dziennik/blokada, odzyskiwanie i autostart po zalogowaniu | Test kontrolera na rzeczywistym DayZ, przejmowanie osieroconego procesu, pełna odporność potwierdzenia startu; to nie integracja dowolnego panelu |
| 6 | Instalator, przenośny projekt, offline, manifest aktualizacji, generator pakietu, testy dwóch terenów, dane sprzętu, postęp/anulowanie operacji i próba samodzielnego EXE | Dystrybucja gotowych danych z ustalonymi prawami, test czystego Windows i formalne limity sprzętowe. Publiczny kanał i podpisywanie pozostają osobnymi ograniczeniami dystrybucji |

Żaden otwarty wymóg nie jest uznawany za zaliczony samym istnieniem kodu. Instrukcje operacyjne: [pakiety](PACKAGES.md), [automat i aktualizacje](DEPLOYMENT.md).

### Pomiary DayZ Diag 1.30

Izolowana instancja DZL `CEAtlasDiag` na porcie 2442 wykonała kolektor `tests/diag/CEAtlasProbe.c` na ChernarusPlus, bez modów. Silnik zgłosił wersję `1.30.164446.90`. Porównano 16 syntetycznych próbek bazowych `ModelToWorld` i 35 punktów z 10 rzeczywistych grup, także z jednoczesnym pochyleniem i przechyłem. Wszystkie przeszły tolerancję 0,01 m; największe błędy wyniosły odpowiednio 0,000275 m i 0,000464 m. Pomiary wykryły i skorygowały znaki pitch/roll: transformacja to `Ry(yaw) * Rx(-pitch) * Rz(-roll)`. Zapisane własne próbki pomiarowe stanowią test regresji w `tests/fixtures/diag/`.

Powstały również eksporty `mapgrouppos.xml`, `mapgroupproto.xml`, flag obszarowych oraz `spawn_analyze.csv`. Ich samo wygenerowanie nie potwierdza jeszcze całej semantyki ładowania, filtrów, proxy ani dynamicznego spawnu. Test potwierdza opisany zakres serwerowego API; nie jest potwierdzeniem wejścia klienta do gry ani wszystkich początków modeli. Instancję testową zatrzymano i przywrócono tray DZL z dotychczasową konfiguracją, bez ponownego uruchamiania TLA.

Procedura i ograniczenia: [DIAG.md](DIAG.md). Pełny raport liczbowy pozostaje lokalnie w `.artifacts/diag-verification-v02.json`.

### Końcowa weryfikacja 0.2

- 51/51 testów automatycznych, w tym rzeczywiste przerwania podprocesów, samodzielny agent i regresja pomiarów Diag.
- `npm run dist`: poprawny TypeScript, produkcyjny bundle oraz instalator NSIS Windows x64.
- Natywny test Electron na aktualnej misji użytkownika: import, edycja, analiza przestrzenna, rodzina i pula nominal=1, dołączenie katalogu, archiwum ZIP, ustawienia wdrożeń, harmonogram, zapis/otwarcie SQLite i eksport. Bez błędów JavaScript, bez poziomego overflow przy szerokościach 1440/768/390. Wynik: `.artifacts/gui-smoke-1797288356186/result.json`.
- Końcowy inspektor renderowania 1440/768/390: 0 FAIL, 0 WARN; IBM Plex Sans renderuje również podstawowy alfabet łaciński bez fallbacku. Raport: `.artifacts/ui-v02-final-inspection/report.json`.

### Rzeczywiste dane w 0.2

- Livonia: 44 pliki, 2391 definicji, 5753 grupy, raster 4096², teren 12800² m, usage 32-bit/value 4-bit; pełny import/eksport/projekt/ponowny import ok. 4,04 s, RSS 840 MiB.
- Aktualny snapshot misji użytkownika: 90 plików, 3587 definicji, 12415 grup, raster 4096², teren 15360² m, usage 32-bit/value 8-bit; ten sam przepływ ok. 4,84 s, RSS 920 MiB. Źródła użytkownika zmieniły się między testami 0.1 i 0.2; w obrębie testu 0.2 hash przed/po pozostał identyczny.
- Sprzęt pomiaru: Windows 10.0.26300, x64, Intel i5-11400F 2,60 GHz, 12 logicznych CPU, 32647 MiB RAM, Node 24.4.1. To pojedyncze pomiary, nie zadeklarowane gwarancje wydajności. Szczegóły w `.artifacts/*-verification-v02/verification.json`.

Nowe moduły: `packages.ts`, `archive.ts`, `references.ts`, `spatial.ts`, `policies.ts`, `deployment.ts`, `controller.ts`, `restart.ts`, `agent.ts`, `updates.ts`. Renderer i generator używają tego samego resolvera reguł i budżetów. Pakiety nie są eksportowane jako pliki misji. Konfiguracja celów i polecenia procesu są poza przenośnym projektem.

## Historyczna weryfikacja fundamentu 0.1

Weryfikacja: 2026-12-14. To pionowy przepływ działającej aplikacji, nie deklaracja zakończenia całej roadmapy.

## Moduły

| Kod | Odpowiedzialność |
| --- | --- |
| `src/core/importer.ts` | Folder/ZIP, snapshot, źródła aktywne, definicje, pochodzenie, diagnostyka |
| `src/core/xml.ts` | Parser XML bez DTD, kodowania, granice tekstu do kontrolowanych poprawek |
| `src/core/areaflags.ts` | Walidacja binarna, odczyt komórki, maski i próbkowany podgląd |
| `src/core/resolution.ts` | Wspólny resolver reguł używany w GUI i generatorze |
| `src/core/sets.ts` | Materializacja plików, walidacja reguł i pomocnicze algorytmy wariantów |
| `src/core/schedule.ts` | Wybór setu, polityka DST i rzeczywiste terminy |
| `src/core/project.ts` | SQLite v1, magazyn SHA-256, kontrola integralności i eksport |
| `src/desktop` | Electron, izolowany preload, wąski IPC i worker utrzymujący snapshot |
| `src/ui` | React; widoki nie parsują XML ani nie odczytują dysku |
| `src/cli.ts` | Dostęp do tego samego importera, projektu i eksportera bez GUI |

Snapshot identyfikuje uporządkowany zestaw ścieżek i hashy, niezależnie od ścieżki bezwzględnej i nazwy projektu. Definicje mają identyfikatory oparte na pliku i wystąpieniu. Duplikaty zachowują wszystkie wystąpienia i blokują ich zapis. Nie ma semantyki „ostatnia definicja wygrywa”.

Reguły stosowane są w rosnącym priorytecie. Różne wartości tego samego pola dla definicji przy równym priorytecie są konfliktem. GUI nadaje nowej edycji wyższy priorytet i przechowuje ją jako regułę. Selektory rdzenia: identyfikatory, źródło, category, tag, usage i value. GUI zapisuje jawny zbiór zaznaczonych definicji.

Projekt przechowuje `project.sqlite` i `objects/<sha256>`. Aktualizacja metadanych i katalogu źródeł używa transakcji SQLite. Bloby są niezmienne, zapisane przed transakcją i weryfikowane podczas otwarcia. Format ma wersję 1; starszego wdrożonego formatu jeszcze nie było. Nieznana wersja jest odrzucana. Cały katalog jest przenośny; cele wdrożeń nie są jego częścią.

Eksporter najpierw tworzy i weryfikuje osobny katalog staging, potem zmienia jego nazwę na nowy katalog docelowy. Istniejący cel jest odrzucany. To publikacja nowego katalogu wydania, **nie mechanizm transakcyjnego wdrażania do aktywnej misji**. Manifestem pochodzenia pozostaje snapshot i stan projektu; CLI zwraca deterministyczny identyfikator zawartości wydania. Nie dopisujemy manifestu do eksportowanej misji, aby eksport bez zmian miał ten sam zestaw plików.

Ciężki import, XML, zapis projektu i raster działają w workerze poza rendererem. Nowy import ma własnego workera; anulowanie go zachowuje dotychczas otwarty projekt. Wyniki podglądu warstwy są odrzucane po zmianie parametrów. Renderer ma `sandbox`, `contextIsolation`, wyłączoną integrację Node, lokalny protokół, CSP, blokadę nawigacji i nowych okien.

## Zgodność i sprawdzenia

- 22 testy kontraktowe: folder/ZIP, niepodłączone źródła, duplikaty, wieloplikowe klastry, pozycje wydarzeń, persistence, byte-identical eksport, poprawki UTF-16/BOM/CRLF/znaki spoza BMP, dokładne linie, nieznane elementy, przeniesiony/uszkodzony projekt, ochrona przyszłego formatu i obcych katalogów, DTD, ścieżki ZIP, rastry, budżety, deterministyczność, północ, tydzień, kolizje i obie zmiany czasu.
- `npm run build`: TypeScript, bundle desktopu i produkcyjny Vite. `npm run dist`: rzeczywisty instalator NSIS Windows x64, bez certyfikatu podpisu.
- Sprawdzenie aplikacji Electron na próbce: izolowany preload, import przez dialog, utworzenie setu, zmiana scalarna, mapa, źródła, harmonogram, zapis/otwarcie SQLite i eksport. Bez błędów JavaScript. Kontrola szerokości 1440/768/390 bez poziomego overflow całej strony.
- Inspector interfejsu na trzech szerokościach: 0 FAIL. Lint: 0 FAIL. Ostrzeżenie o monospace dotyczy rzeczywistych dokumentów i identyfikatorów. Ostrzeżenie o wolnym miejscu dotyczy minimalnej wysokości arkusza startowego, nie pustego panelu danych.
- `npm audit --omit=dev`: 0 podatności. Zależności pakowania mają nadal zgłoszenia moderate w tranzytywnych narzędziach glob/minimatch/rimraf; nie rozwiązujemy ich przez automatyczny downgrade electron-builder lub niesprawdzone wymuszenie niezgodnych głównych wersji.

### Rzeczywista misja jako zewnętrzny przypadek testowy

Użyto wskazanej przez użytkownika misji, bez kopiowania jej do kodu ani utrwalania ścieżki serwera w produkcie. Artefakty są ignorowane przez Git w `.artifacts/`.

| Wynik | Wartość |
| --- | --- |
| Pliki poza persistence/repozytorium | 88 |
| Bajty konfiguracji i zasobów | 111 483 507 |
| Definicje przedmiotów | 2587 |
| Instancje zwykłych grup | 12 415 |
| Raster | 4096 × 4096, usage 32-bit, value 8-bit |
| Wymiary z nagłówka | 15 360 × 15 360 m |
| Snapshot SHA-256 | `29e530f5308997bd45d474d06bfbfa300ecac1ac1d9602bf07a2f36a5db92d1b` |
| Eksport bez zmian | identyczne bajty wszystkich plików |
| Ponowne otwarcie projektu | identyczny snapshot |
| Ponowny import źródła | niezmieniony snapshot |

Pomiar lokalny: pojedyncza analiza około 1,37 s, RSS około 505 MiB; pełne sprawdzenie (kilka importów, eksport, projekt i porównania) około 4,96 s, RSS około 825 MiB na Node 24.4.1. To opis pojedynczego uruchomienia w środowisku roboczym, nie gwarantowane limity wydajności ani benchmark sprzętowy. Skrypt powtarzalnej weryfikacji: `npm run verify:mission -- <misja> <nowy-katalog-artefaktów>`.

## Zakresy otwarte po 0.1 (historia; bieżący stan w tabeli 0.2 powyżej)

- Etap 0: próbki są syntetyczne. Brak referencyjnych eksportów silnika oraz drugiego rzeczywistego terenu. Nie uznajemy testu własnego modelu za potwierdzenie semantyki DayZ.
- Etap 1: brak podłączanych pakietów terenu, katalogu klas, pełnego grafu odwołań i archiwum przenośnego projektu.
- Etapy 2–3: brak transformacji punktów i proxy, indeksu przestrzennego, dopasowania przedmiotu do miejsca, pełnych filtrów/ograniczeń dispatch oraz metryk zajęcia. Renderer mapy iteruje po grupach; dla większych terenów trzeba zmierzyć potrzebę indeksu i kafli.
- Etap 4: brak GUI rodzin, pul i rotacji oraz podmian odwołań w wyposażeniu i dispatch. Rdzeń algorytmów pomocniczych jest testowany, lecz nie uruchamia automatycznych zmian.
- Etap 5: scheduler jest funkcjonalnym planem wyboru setów. Brak automatu przy serwerze, potwierdzania zatrzymania, dziennika instalacji, odzyskiwania i integracji restartów. Te funkcje wymagają wybrania konkretnego kontrolera procesu.
- Etap 6: instalator istnieje, lecz nie ma podpisywania, aktualizatora, gotowych pakietów terenów ani deklarowanych limitów wydajności na opisanym sprzęcie.

Format rastra i kolejność bitów: [DZWorldEditor — Mission editor](https://github.com/MrKamil404/DZWorldEditor/wiki/Mission-editor#areaflagsmap). Izolacja desktopu: [Electron — Security](https://www.electronjs.org/docs/latest/tutorial/security). To źródła kontraktów implementacyjnych; pierwsze nie jest dowodem zachowania silnika gry.

## Interfejs

Styl `framed-sheet`, seed `1248310466`, bez ponownego losowania. Własny charakter: zielonoszara rama i rzeczywista geometria misji zamiast podkładu mapy o nieznanym pochodzeniu; IBM Plex Sans dostarczany lokalnie. Układ i kontrole zweryfikowano w Chromium oraz aplikacji Electron. Odpowiedzi poszczególnych ekranów: przegląd — co zostało rozpoznane; atlas — gdzie znajdują się grupy i flagi; przedmioty — jakie wartości ma wybrany set; źródła — skąd pochodzą dane; diagnostyka — co pozostaje błędem lub brakiem; harmonogram — który set obowiązuje w danej chwili. Brak danych pokazuje stan braku, a wszystkie liczniki pochodzą z aktywnego raportu.
