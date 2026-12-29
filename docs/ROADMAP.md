# Plan realizacji

Status: plan docelowy, bez zadeklarowanych terminów. Od 2026-12-14 istnieje działająca wersja 0.2 obejmująca importer, pakiety, atlas, rodziny/pule, scheduler, lokalny automat i aktualizator. Szczegółowy zakres kodu, testów i nadal otwartych kryteriów: [IMPLEMENTATION.md](IMPLEMENTATION.md). Żaden etap nie jest uznany za całkowicie odebrany bez spełnienia wszystkich poniższych kryteriów. Nazwy setów, flag i terenów nie są stałymi regułami aplikacji.

## Etap 0 — próbki i kontrakty zgodności

Scenariusze użytkownika do późniejszego odbioru UX oraz warunek rozpoczęcia tego odbioru: [USER_SCENARIOS.md](USER_SCENARIOS.md).

Cel: ustalić, co umiemy potwierdzić, zanim powstaną procenty i automatyczne modyfikacje.

Zakres:
- Uporządkowanie udokumentowanej i niepotwierdzonej semantyki CE według wersji.
- Zestaw małych misji testowych: zwykły loot, obszarowe flagi, dodatkowe ce, duplikaty, dispatch, wydarzenie, brak prototypu, nieznane elementy i wieloplikowe klastry.
- Próbki co najmniej dwóch terenów i pliku areaflags o różnych parametrach. Dane dużego serwera wyłącznie jako dodatkowy przypadek, bez uzależnienia produktu od jego nazwy.
- Oczekiwane wyniki przestrzenne i dane do późniejszego porównania z eksportem silnika.

Odbiór: opisane zachowania potwierdzone źródłem lub próbą; niepotwierdzone przypadki mają oczekiwany stan nierozstrzygnięty. Brak kopiowania cudzej implementacji jako dowodu działania DayZ.

## Etap 1 — projekt i importer całej misji

Zakres:
- Format projektu i pierwsze migracje, wersje źródeł, katalog źródeł i ich pochodzenie.
- Folder misji, ZIP, aktywne ce, podłączane dane domyślne terenu, katalog danych klas.
- Dokumenty źródłowe z zachowaniem bajtów i nieznanych danych; model odwołań.
- Raport błędów składni, braków plików, duplikatów i nieobsługiwanych wejść.
- Proste GUI: otwórz projekt, wybierz misję, śledź postęp, obejrzyj raport.

Odbiór:
- Import nie zapisuje nic do wskazanej misji.
- Eksport bez zmian jest identyczny dla wszystkich obsługiwanych dokumentów; pozostałe są zachowane jako nieedytowane zasoby.
- Brakujące dane domyślne terenu nie są mylone z pewnym błędem misji.
- Ponowny import tych samych wejść daje to samo rozstrzygnięcie i nie gubi duplikatów.
- Nie wykonujemy init.c ani kodu modów podczas importu.

## Etap 2 — areaflags i model przestrzeni

Zakres:
- Parser areaflags.map z warstwami, słownikami, kontrolą wymiarów i nieznanych bitów.
- Instancje grup, prototypy, kontenery, punkty, proxy, klastry i możliwe instancje wydarzeń.
- Transformacje układów współrzędnych, indeks przestrzenny, drogi spawnu i wyjaśnienia.
- Mapa 2D: punkty, flagi, warstwy usage/value i problemy z lokalizacją.
- Import pakietu danych własnego terenu; brak wymogu publicznej mapy w internecie.

Odbiór:
- Znane komórki rastra dają właściwe flagi, także przy krawędzi i zmianie rozdzielczości.
- Punkty i proxy wybranych obiektów pokrywają się z referencją z gry w jawnie ustalonej tolerancji.
- Brak prototypu lub danych modelu pozostaje widoczny na mapie i w pokryciu analizy.
- Zwykłe źródła, wydarzenia i dispatch są rozróżniane; nie liczymy wszystkich możliwych wydarzeń jako równocześnie aktywnych.
- Duży raster i indeksowanie nie blokują GUI.

## Etap 3 — reguły CE i konkretne wskaźniki

Zakres:
- Dopasowanie po category/tag/usage/value, grupach użytkownika i kontekście źródła spawnu.
- Walidacja zależności oraz wartości uwzględniająca szczególne role klas i wydarzeń.
- Liczba dopuszczonych budynków, punktów, konfiguracyjna pojemność i wykrywanie współdzielonych ograniczeń.
- Metryki z jednostką, zakresem, źródłem, pokryciem, licznikiem i mianownikiem procentu.
- Heatmapa zagęszczenia miejsc i pojemności. Szczegóły miejsca oraz przyczyna dopuszczenia/odrzucenia/nierozstrzygnięcia.

Odbiór:
- Nie pokazujemy obliczonej pojemności jako zmierzonego zajęcia.
- Te same sloty nie są wielokrotnie dodawane w zbiorczym wyniku kilku kategorii.
- Nie wyprowadzamy globalnej szansy spawnu z nominal ani samej liczby budynków.
- Niekompletny model ma jawny zakres wyniku; brak danych nie jest zerem.
- Szczególne wpisy klas sterowanych przez wydarzenia nie są oceniane naiwną regułą walidacji zwykłego lootu.

## Etap 4 — edycja, sety i rodziny wariantów

Zakres:
- Dowolnie nazwane sety, stabilne identyfikatory, reguły kategorii/klas/rodzin i priorytety.
- Edycja pojedyncza i zbiorcza z natychmiastowym przeliczeniem wybranego setu.
- Rodziny wykrywane po dowodach klasowych, katalogach mapowań i heurystykach nazw; własne przypisania.
- Pule z polityką stałego wariantu, podziału i rotacji. Reguła automatycznego dołączania nowych wariantów oddzielna od wykrywania.
- Kontrolowane podmiany rozpoznanych odwołań w różnych drogach spawnu.
- Generator i eksport kompletnego, deterministycznego wydania do osobnego katalogu.

Odbiór:
- GUI nie ma porównywania setów ani narzuconych nazw.
- Zmiana nazwy setu nie uszkadza reguł ani odwołań.
- Podział zachowuje zadany całkowity budżet i nie obiecuje równoważności restock ani wspólnego licznika.
- Rzadki przedmiot z nominal=1 i wieloma skórkami przechodzi przez wybraną politykę bez niejawnego zwiększenia puli.
- Wyposażenie, lifetime, count flags, usage i kontekst spawnów nie zmieniają się bez właściwej reguły.
- Aktualizacja katalogu moda zachowuje ręczne wykluczenia i nie aktywuje samoczynnie nowych skórek.
- Anulowane i spóźnione obliczenia nie podmieniają aktualnego podglądu.

## Etap 5 — scheduler i lokalne wdrożenia

Zakres:
- Edytor dni, godzin, zakresów dat, stref czasowych i priorytetów.
- Kalendarz obowiązywania i najbliższych terminów, bez porównywania zawartości setów.
- Opcjonalny automat przy serwerze i pierwsza integracja zarządzania restartami.
- Staging, walidacja, potwierdzenie zatrzymania, instalacja, dziennik, odzyskiwanie i przywracanie plików.
- Dwa stany prezentacji: wybrany set roboczy i rzeczywiście wdrożone wydanie; pomiar serwera pozostaje osobny.

Odbiór:
- Harmonogram działa po zamknięciu GUI i po restarcie maszyny zgodnie z konfiguracją automatu.
- Sprawdzone północ, tydzień, zmiana czasu, kolizje i luki.
- Ponowienie tego samego cyklu nie losuje innego wariantu i nie powiela operacji.
- Przesunięty restart stosuje set właściwy dla rzeczywistego startu.
- Awaria podczas każdej operacji na pliku kończy się odtworzeniem spójnego stanu przed zarządzanym startem.
- storage_* i niezarządzane dane pozostają nietknięte.

## Etap 6 — produkt plug and play

Zakres:
- Instalator EXE, aktualizacje aplikacji, kreator projektu, import/eksport przenośnego projektu.
- Przygotowane i opisane pakiety danych terenów; jasne wymagania dla map niestandardowych.
- Przyjazne opisy pól, przejście od problemu do miejsca i źródła, widok zaawansowany.
- Działanie podstawowych funkcji offline; opcjonalne dane sieciowe pobierane i wersjonowane oddzielnie.
- Benchmarki dużych misji, limitowanie cache, postęp i anulowanie operacji.

Odbiór:
- Czysty obsługiwany Windows, bez Node/Pythona/DayZ Tools: instalacja, import próbki, mapa, edycja i eksport.
- Projekt przeniesiony na inną maszynę zachowuje dane; nowe ścieżki celu są konfigurowane osobno.
- Aktualizacja aplikacji nie modyfikuje aktywnego setu ani plików serwera.
- Zadeklarowane limity czasu i pamięci są zmierzone na opisanym zestawie sprzętu.

## Dalszy rozwój po stabilnym fundamencie

- Obserwacje serwera: najpierw sprawdzenie możliwości retail/diag, później minimalny kolektor z czasem i pokryciem danych. Bez pełnego skanowania świata w każdej klatce.
- Zapełnienie zmierzone tylko tam, gdzie dane pozwalają wiarygodnie przypisać zajęcie do grup/slotów; pozostałe pomiary opisują to, co faktycznie zliczono.
- Model dostępności i estymacja prawdopodobieństw dopiero po zebraniu danych do kalibracji oraz określeniu zdarzeń i okien czasu.
- Edycja stref areaflags z bezpieczną migracją słowników i ponowną walidacją binarnego zapisu.
- Dodatkowe integracje paneli, cele zdalne i automat dla Linuxa. Rdzeń od początku bez zależności od Windows.
- Podgląd modeli/3D jako rozszerzenie mapy, bez przenoszenia reguł CE do renderera.
- Opcjonalne źródła wiedzy, np. DZPage/MCP; awaria zewnętrznego źródła nie zmienia wyników przypiętego projektu.

## Najbliższy krok implementacyjny

Domknięcie odbioru z silnikiem: w izolowanym DZL wykonano eksporty CE, porównanie 51 punktów ModelToWorld, 24 potwierdzone maski OR flag grupy i rastra oraz 24 kontrolowane przypadki filtrów ([wyniki](DIAG.md)). Dla 22 klas bez duplikatów model odpowiada natywnym filtrom i lokalnym licznikom; dwa przypadki duplikatów pozostają nierozstrzygnięte. Potwierdzono też zależność zwykłego lootu od aktywnego systemowego Loot. Następne próby: semantyka duplikatów/ładowania, proxy/dispatch, współdzielone ograniczenia i dynamika restock. Następnie rzeczywisty test lokalnego kontrolera DayZ i próba czystej instalacji Windows. W 0.2.1 dodano postęp/anulowanie operacji, kontrolę gotowości oraz próbę spakowanego EXE bez zewnętrznego runtime w PATH; nie zastępują one pozostałych kryteriów odbioru.
