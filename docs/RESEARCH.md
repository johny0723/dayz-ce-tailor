# Źródła i otwarte kwestie

Stan researchu: 2026-12-14. Publiczne projekty opisują własne możliwości; nie oznacza to przeprowadzenia testu ich działania. Wiedza z projektów społecznościowych jest materiałem do weryfikacji, a nie automatycznym odpowiednikiem specyfikacji silnika.

## Źródła podstawowe

1. [Bohemia — DayZ Central Economy](https://github.com/BohemiaInteractive/DayZ-Central-Economy): wersjonowane pliki misji i dane referencyjne. Pakiety projektu należy przypinać do konkretnego commita, zamiast polegać na ruchomej gałęzi.
2. [Bohemia — konfiguracja CE](https://community.bistudio.com/wiki/DayZ:Central_Economy_Configuration): konfiguracja, parametry i logowanie. Materiał zawiera informacje historyczne; szczegóły potwierdzamy dla obsługiwanej wersji.
3. [Bohemia — własne tereny](https://community.bistudio.com/wiki/DayZ:Central_Economy_setup_for_custom_terrains): role dokumentów, opcjonalny areaflags.map i domyślne pliki terenu przez ceFiles. Brak lokalnego pliku może być prawidłowy. Historycznych instrukcji usuwania storage nie przenosimy do automatyzacji produkcyjnej.
4. [Bohemia — modyfikowanie plików CE](https://community.bistudio.com/wiki/DayZ:Central_Economy_mission_files_modding): rozszerzanie misji dodatkowymi dokumentami.
5. [Oficjalne projekty CETool](https://github.com/BohemiaInteractive/DayZ-Central-Economy/tree/master/CETool): strefy i dane terenów jako materiał referencyjny. Nie zastępują automatycznie lokalnego areaflags innej misji.
6. [Bohemia — Diag Menu](https://community.bistudio.com/wiki/DayZ:Diag_Menu): eksporty mapgrouppos/proto, klastrów i diagnostyka ekonomii. Należy sprawdzić ograniczenia multiplayer i diagnostycznego executable.
7. [Oficjalne źródła skryptowe](https://github.com/BohemiaInteractive/DayZ-Script-Diff): kontrakty i komentarze funkcji CE. W lokalnym scripts/3_game/ce/centraleconomy.c funkcje EconomyLog i EconomyMap są oznaczone DEVELOPER/DIAG ONLY. Nie obiecujemy ich dostępności na produkcyjnym retail serverze.

## Źródła pomocnicze i punkty odniesienia

- [DZWorldEditor — Mission editor](https://github.com/MrKamil404/DZWorldEditor/wiki/Mission-editor): struktura dokumentów, binarny areaflags, kolejność bitów, współrzędne i diagnostyka. Funkcja opisana jako eksperymentalna. Szczegóły implementacyjne wymagają niezależnych testów z silnikiem.
- [DZPage API/MCP](https://dzpage.com/en/api#mcp): udokumentowane narzędzia search_items, get_item, where_to_find_item, dayz_update_changes, explain_server_setting, validate_config_file i analyze_server_log. REST wymaga klucza; MCP jest opisane jako read-only bez klucza. Próba inicjalizacji MCP w tej sesji została zablokowana przez Cloudflare HTTP 403, bez dalszych prób obejścia. Nie potwierdzono poprawnego wywołania narzędzi.
- [DZPage CE Doctor](https://dzpage.com/en/ce-doctor): analiza całej misji i pojemności mapy; punkt odniesienia dla diagnostyki. Publiczne dane vanilli nie są konfiguracją konkretnego serwera.
- [ZIPANG — mapa przedmiotów](https://dayz.zipang.games/en/map/): wyszukiwanie potencjalnych miejsc, heatmapa i jawne rozróżnienie miejsc od prawdopodobieństwa spawnu.
- [dayz-ce-tool](https://github.com/deadlynch/dayz-ce-tool): deklarowane receptury, dry run i diagnostyka CLI; inspiracja do przepływu reguł.
- [RaG Economy Manager](https://github.com/Tyson89/RaG-Economy-Manager): deklarowana walidacja całej misji i edycja CE, Windows beta. Repozytorium opisuje własnościową licencję; nie zakładamy prawa kopiowania implementacji.
- [Asmond Vanilla Weapons](https://github.com/Asmond/Asmond-Vanilla-Weapons) i [Asmond Vanilla Clothing](https://github.com/Asmond/Asmond-Vanilla-Clothing): przypadki testowe katalogów wariantów, nie zależność architektury od konkretnego moda. Aktualnie sprawdzone RAW types mają nominal/min=0. Katalog nazw nie dowodzi dziedziczenia ani identyczności wszystkich właściwości.
- [Electron](https://www.electronjs.org/docs/latest/) i [dystrybucja](https://www.electronjs.org/docs/latest/tutorial/distribution-overview): proponowany sposób dostarczenia samodzielnego GUI z własnym runtime.

## Kwestie do potwierdzenia przed odpowiednią funkcją

| Kwestia | Jak rozstrzygnąć | Zachowanie do czasu potwierdzenia |
|---|---|---|
| Nakładanie definicji, duplikaty i kolejność ładowania | Kontrolowane misje oraz logi obsługiwanej wersji | Zachować definicje, oznaczyć konflikt; bez zgadywania |
| Składanie flag prototypu, areaflags i wydarzeń | Małe przypadki w grze i eksporty | Wynik nierozstrzygnięty dla spornego kontekstu |
| Różne rozmiary warstw i kolejność bitów rastra | Zestaw plików CETool i testy zgodności | Obsługiwać tylko rozpoznany format, zachować bajty |
| Dokładne początki układów modeli, rotacje i proxy | Referencyjne eksporty i punkty gry | Pozycja grupy z opisem ograniczenia dokładności |
| Filtry i limity dispatch oraz ilość lootu wydarzeń | Kontrolowane spawn-testy | Oddzielna droga spawnu, bez utożsamiania z nominal |
| Źródła danych klas modów | Udokumentowany eksport/pakiet metadanych i dostępne konfiguracje | Dopasowanie nazw jako propozycja, nie dowód |
| Pomiar zajętych slotów na retail serverze | Prototyp kolektora i kontrola zgodności | Brak pomiaru, nie zero |
| Wpływ pozostających wariantów po rotacji | Próby z persistence i różnymi flagami count | Bez deklaracji wspólnego twardego limitu |
| Tryb działania restartów | Pierwsza konkretna integracja z kontrolerem procesu | Eksport ręczny; bez pozornej gwarancji automatu |
| Prawa do dystrybucji podkładów i danych | Weryfikacja licencji każdego pakietu | Brak pakowania zasobów bez ustalonego pochodzenia |

## Zasada wersjonowania wiedzy

Wynik analizy jest przypięty do wersji danych i reguł. Wykrycie aktualizacji DayZ lub moda nie przepisuje projektu. Aktualizacja danych wejściowych jest osobną operacją, po której użytkownik otrzymuje problemy wymagające rozstrzygnięcia w aktualnym projekcie; nie dodajemy porównywania setów.
