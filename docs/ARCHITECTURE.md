# Architektura dayz-ce-tailor

Status: architektura docelowa. Implementację wersji 0.2 i odchylenia od pełnego planu opisuje [IMPLEMENTATION.md](IMPLEMENTATION.md). Zakres ustalony 2026-12-14. Nazwy i model domeny: [CONTEXT.md](../CONTEXT.md).

## 1. Kształt rozwiązania

Aplikacja desktopowa Windows z instalatorem EXE. Proponowany stos: Electron, TypeScript, React, SQLite. Modułowe obliczenia są współdzielone przez GUI i automat pracujący przy serwerze. Podstawowy przepływ nie wymaga chmury, konta, MCP, Pythona ani środowiska programistycznego.

Na początku jeden projekt kodu z jasno kontrolowanymi zależnościami. Moduły logiczne nie muszą od razu być osobnymi pakietami. Nie wprowadzamy mikroserwisów, publicznego systemu wtyczek ani osobnego procesu dla każdej funkcji.

```mermaid
flowchart TD
  GUI[GUI desktopowe] --> APP[Operacje projektu]
  RUN[Automat przy serwerze] --> APP
  APP --> IMPORT[Import i rozstrzyganie źródeł]
  APP --> ANALYSIS[Analiza CE i przestrzeni]
  APP --> SETS[Sety i rodziny wariantów]
  APP --> SCHEDULE[Harmonogram]
  APP --> RELEASE[Budowanie wydań]
  IMPORT --> MODEL[Model domeny i pochodzenie danych]
  ANALYSIS --> MODEL
  SETS --> MODEL
  RELEASE --> MODEL
  APP --> STORE[Zapis projektu i historia operacji]
  RUN --> DEPLOY[Wdrożenie i integracja restartów]
  DEPLOY --> RELEASE
  OBS[Obserwacje serwera] --> APP
```

GUI nie interpretuje XML i nie implementuje reguł CE. Automat nie ma własnej kopii algorytmu generowania setów. Mapa wyświetla wyniki analizy, a nie samodzielnie obliczone dopasowania.

## 2. Moduły i ich odpowiedzialność

| Moduł | Odpowiedzialność | Przykład małego interfejsu |
|---|---|---|
| Źródła misji | Inwentaryzacja, odczyt dokumentów, dane terenu/modów, aktywność plików, rozstrzyganie definicji | openMission(request) -> snapshot |
| Model CE | Pojęcia, tożsamość encji, wersjonowane reguły semantyki, odwołania do źródeł | resolve(snapshot, ruleset) -> resolvedMission |
| Analiza | Przestrzeń, drogi spawnu, problemy, pojemność i metryki z wyjaśnieniami | analyze(mission, set, query) -> analysis |
| Sety i warianty | Reguły użytkownika, budżety pul, propozycje rodzin, jawne wyjątki | resolveSet(mission, set) -> effectiveConfiguration |
| Harmonogram | Wybór setu, strefy czasowe, kolizje, przedziały obowiązywania | selectSet(schedule, instant) -> selection |
| Wydania | Deterministyczne wygenerowanie i walidacja kompletu plików | buildRelease(input) -> release albo problemy blokujące |
| Wdrożenie | Staging, kopie plików, dziennik operacji, odzyskiwanie, integracja restartów | execute(plan, target) -> deploymentResult |
| Zapis projektu | Trwałość źródeł, reguł, wydań i dziennika; odbudowywalne indeksy | save/load/exportProject |
| Obserwacje | Odczyt i normalizacja danych serwera, czas i zakres pomiaru | ingest(observations) -> observationSnapshot |

To są interfejsy koncepcyjne, nie zobowiązanie do dokładnie takich nazw funkcji. Każdy moduł ma ukrywać rzeczywistą złożoność i być testowany przez interfejs używany przez pozostałe moduły.

Rzeczywiście zmienne wejścia mają adaptery: katalog/ZIP/pakiet danych, zegar rzeczywisty/testowy, cel lokalny/zdalny. Adaptery zdalne powstają wtedy, gdy implementujemy daną integrację, nie jako puste szkielety.

## 3. Import całej misji i zachowanie danych

Przepływ: inwentaryzacja -> bezstratny odczyt dokumentów -> rozpoznanie aktywnych źródeł -> model odwołań -> rozstrzygnięcie konfiguracji -> diagnostyka.

Odczytujemy standardowe pliki CE, wpisy ce z cfgeconomycore.xml, mapgrouppos/proto/dirt, wszystkie pliki mapgroupcluster*, mapclusterproto, wydarzenia i grupy, spawnabletypes, randompresets, globals, economy, limity, areaflags.map i env. Pozostałe dokumenty są zachowane i opisane jako obsługiwane, częściowo obsługiwane lub nieobsługiwane.

### Rozstrzyganie źródeł

- Folder misji nie jest całą zawartością gry: brakujące dokumenty mogą pochodzić z domyślnego ceFiles terenu lub modów.
- Pakiet terenu i katalog klas są jawnie powiązane z wersją gry/terenu/modów. Brak pliku misji nie oznacza automatycznie braku definicji w silniku.
- Reguły ładowania, duplikatów i nadpisywania muszą mieć potwierdzenie dla obsługiwanej wersji DayZ. Nie stosujemy wymyślonej zasady „ostatni plik wygrywa”.
- Znaleziony plik niepodłączony do CE nie wpływa na liczebności. Jego status i ewentualne odwołania są widoczne.
- Każda definicja zachowuje własną tożsamość i pochodzenie, nawet jeśli konkuruje z inną definicją tej samej klasy.
- Dopasowanie nazw klas uwzględnia semantykę DayZ; zachowujemy pisownię źródłową. Rozstrzyganie ścieżek uwzględnia również docelowy system plików.
- Skryptów misji nie wykonujemy podczas importu. Obsługiwane formaty spawnerów mają dedykowany parser. Dowolny kod i nierozpoznane konfiguracje modów pozostają jawną luką analizy.
- Katalog storage_* nie jest wejściem konfiguracji. Nie dekodujemy persistence jako wiarygodnego stanu gry w pierwszej wersji i nie dołączamy go domyślnie do projektu/eksportu.

### Dokument źródłowy i model domeny

Źródłowe bajty i reprezentacja dokumentu przechowują komentarze, kolejność, nieznane elementy i atrybuty, kodowanie oraz zakończenia linii. Model domeny służy obliczeniom; nie zastępuje źródłowego dokumentu jako materiału eksportu.

Niezmieniony plik wychodzi identyczny bajtowo. Zmiana korzysta z kontrolowanej poprawki dokumentu. Jeśli format nie pozwala bezpiecznie zachować treści, zapis tego dokumentu jest blokowany z konkretną przyczyną. Nie obiecujemy zachowania komentarzy przez zwykły serializer XML.

Import tworzy niezmienną wersję źródeł. Przed zapisem do zewnętrznej misji porównujemy jej aktualne hashe z wersją wejściową. Zmiana pliku przez inny program wymaga ponownego rozstrzygnięcia, zamiast cichego nadpisania.

## 4. Model danych i pochodzenie

Stabilne identyfikatory mają projekt, set, harmonogram, reguła, rodzina, pula, dokument, definicja i instancja przestrzenna. Nazwy wyświetlane można zmieniać bez zrywania odwołań. Identyfikator definicji uwzględnia dokument i wystąpienie, więc duplikaty nie znikają podczas importu.

Źródła i zależności tworzą indeksowany graf: definicja przedmiotu -> filtry -> dopuszczona droga spawnu -> prototyp/kontener/punkt -> instancja/zdarzenie -> współrzędne świata. Odwołania od wyposażenia, cargo i dispatch także są częścią tego grafu.

Każdy wynik przechowuje: wersję źródeł, set i jego rewizję, wersję algorytmu, źródła reguł, zakres analizy oraz nierozstrzygnięte zależności. Odwołanie do tekstu ma plik, linię i element; odwołanie do binarnego areaflags ma komórkę/warstwę i zakres bajtów.

Wynik dopasowania ma trzy stany: dopuszczony, odrzucony, nierozstrzygnięty. Brak danych nie staje się fałszywym „nie spawnuję”. Część potwierdzona i nierozwiązana są raportowane osobno.

## 5. areaflags.map — obowiązkowa obsługa w pierwszej analizie przestrzennej

Obsługa areaflags.map jest częścią fundamentu, nie dodatkiem do końcowej mapy.

Oficjalna dokumentacja opisuje go jako opcjonalny plik limitujący obszarowo usage/value grup. Brak lokalnego pliku może oznaczać użycie domyślnych danych terenu; dopiero po rozstrzygnięciu źródeł rozróżniamy brak pliku od braku danych. [Bohemia](https://community.bistudio.com/wiki/DayZ:Central_Economy_setup_for_custom_terrains).

### Odczyt i interpretacja

- Oddzielny parser binarny z walidacją nagłówka, długości, rozmiarów i obsługiwanej szerokości masek.
- Rozmiary siatki i świata pochodzą z danych; nie zakładamy Chernarusa, 15360 metrów ani siatki 4096.
- Uporządkowane definicje usage/value są częścią interpretacji bitów. Zachowujemy również nierozpoznane bity.
- Współrzędne świata x/z i wysokość y są rozróżniane od osi obrazu i komórek siatki. Transformacja mapy ma testy na granicach i znanych pozycjach.
- Duże rastry są odczytywane jako bufory i kafle, bez tworzenia milionów obiektów JavaScript. Nakładki i indeksy są wyliczane poza wątkiem GUI.
- Sposób łączenia flag obszarowych, prototypu i kontekstu wydarzenia jest częścią wersjonowanych reguł CE. Nie przyjmujemy uniwersalnego AND/OR bez sprawdzenia w silniku.

Kolejność flag odpowiada bitom rastra według dokumentacji implementacyjnej DZWorldEditor; wymaga testów zgodności z próbkami gry. [Opis formatu](https://github.com/MrKamil404/DZWorldEditor/wiki/Mission-editor#areaflagsmap).

### GUI i zapis

Mapa oferuje warstwy usage i value, podgląd maski pod kursorem oraz wyjaśnienie wpływu na dopasowanie przedmiotu. Nie narzucamy liczby tierów ani nazw flag.

Pierwsza wersja odczytuje i zachowuje oryginalny plik bez zmian. Zmiana kolejności definicji powiązanych z rastrami jest blokowana, dopóki nie wdrożymy poprawnej migracji masek. Późniejszy edytor stref zapisuje mapę i odpowiadające definicje jako spójny komplet, z walidacją ponownego odczytu.

Gdy źródła nie pozwalają ustalić flag, pokazujemy znany zakres i nierozwiązane miejsca. Nie podstawiamy po cichu oficjalnych stref innej wersji terenu.

## 6. Przestrzeń, drogi spawnu i metryki

### Przestrzeń

Osobno reprezentujemy zwykłe instancje grup, klastry i możliwe instancje wydarzeń. Możliwe lokalizacje wydarzenia nie oznaczają równoczesnej obecności wszystkich jego instancji.

Punkty lokalne oraz proxy są przekształcane do świata z uwzględnieniem rotacji, zagnieżdżenia i właściwego początku układu modelu. Różne formaty rotacji i offsetów mają własne przekształcenia; nie stosujemy jednej formuły do każdego rodzaju pliku.

Wykrywamy cykle proxy, nieznane prototypy i brak danych modelu. Przy braku danych potrzebnych do dokładnego punktu można pokazać pozycję grupy z oznaczeniem dokładności. Nie udajemy dokładnej pozycji wewnątrz budynku.

Położenia spoza mapy i brak prototypu są problemami do wyjaśnienia, nie automatycznym dowodem błędu serwera. Dostępne pakiety terenu/modów i kontekst wydarzeń muszą zostać sprawdzone.

### Pojemność i zapełnienie

Punkty, pojemność konfiguracyjna i zmierzone zajęcie to różne wielkości. Limity zagnieżdżonych grup/kontenerów oraz współdzielone miejsca są uwzględniane bez podwójnego liczenia.

Nie wyznaczamy zapełnienia jako sumy nominal podzielonej przez wszystkie punkty. Rozpatrujemy kompatybilność puli przedmiotów z miejscami i współdzielone ograniczenia. Gdy możliwe, podajemy konfiguracyjne ograniczenie górne; wynik zależny od rozmiaru przedmiotu, kolizji lub aktywnych wydarzeń oznaczamy jako warunkowy.

Źródła cargo/attachments mają własny zakres i nie są sztucznie dodawane jako nowe punkty naziemne. Przedmioty wyrzucone przez graczy nie oznaczają automatycznie zajętych slotów CE.

### Kontrakt każdej metryki

Metryka ma identyfikator, jednostkę, zakres, wartość lub stan niedostępności, rodzaj dowodu, pokrycie analizy i pochodzenie. Procent ma jawny licznik i mianownik. Dla pomiaru dochodzi czas, wiek danych i okno obserwacji; dla estymacji założenia i wersja modelu.

Rodzaje dowodu: konfiguracja, oszacowanie, pomiar. Nie wymyślamy liczbowego „procentu pewności”. Mianownik równy zero oznacza „nie dotyczy”, nie 0% ani nieskończoność.

Prawdopodobieństwo zawsze określa zdarzenie: wybór wariantu w rotatorze, warunkowe losowanie zawartości albo obserwowana częstość w oknie czasu. Nie istnieje jeden ogólny procent szansy spawnu wyprowadzony z nominal.

GUI pokazuje konkretne liczby/procenty wybranego setu. Nie zawiera porównań setów, różnicowych heatmap ani narzuconych nazw. Aktualny projekt roboczy, wydanie wdrożone i pomiar serwera mają odrębne oznaczenia.

## 7. Sety, reguły i warianty

Set odnosi się do określonej wersji źródeł. Zmiany zapisujemy jako deklaratywne reguły, z możliwością materializacji kompletnego wydania. Reguły nie zawierają dowolnego kodu użytkownika.

Selektory obejmują identyfikatory klas/rodzin, kategorie, usage/value, źródło/mod i jawne zbiory. Reguły mają precyzyjnie zdefiniowaną kolejność i priorytet. Nierozstrzygnięta kolizja blokuje generowanie; GUI wyjaśnia, które reguły ustawiają tę samą właściwość.

### Warianty

- Rodzina i pula są osobne. Pokrewieństwo klas nie wymusza połączenia ich liczebności.
- Dziedziczenie i dane właściwości, zweryfikowany katalog moda oraz nazwa klasy stanowią różne dowody dopasowania.
- Dziedziczenie od tej samej bazy samo nie potwierdza równoważności mechanicznej. Wersje obcięte, magazynki, dodatki i warianty o innych parametrach są rozpatrywane oddzielnie.
- Pełne dane klas wymagają pakietu danych lub importu katalogu. Z types.xml nie odtworzymy dziedziczenia.
- Własne przypisania i wykluczenia użytkownika mają pierwszeństwo i przeżywają aktualizację katalogu.
- Wykrycie nowego wariantu nie musi oznaczać jego włączenia. Automatyczne dołączanie do puli jest osobną polityką.

### Polityki puli

Stały wariant, podział liczebności i rotacja to różne polityki. Podział całkowitych budżetów korzysta z deterministycznego algorytmu zaokrąglania, zachowuje sumy i warunki min/nominal dla obsługiwanych przypadków. Nie deklaruje równoważnej dynamiki restock po rozdzieleniu klas.

Rotacja wybiera wariant dla wydania i cyklu uruchomienia. Ziarno i wybór są utrwalane, aby ponowienie operacji nie zmieniało wyniku. Nie rotujemy przy każdym odświeżeniu GUI.

Poprzednie warianty mogą pozostać w świecie. Wyzerowanie przyszłego spawnu nie kasuje istniejących przedmiotów i nie daje wspólnego limitu wszystkich skórek. Wydanie zachowuje wymagane dane lifetime i pozostałe właściwości nieaktywnych klas.

Podmiany obejmują rozpoznane odwołania w types, spawnabletypes, presetach i dispatch/proxy, zgodnie ze świadomie wybranym zakresem. Nierozpoznane odwołania są raportowane. Wyposażenie i szanse nie są zastępowane gotowymi ustawieniami autora moda bez reguły użytkownika.

## 8. Scheduler i wdrożenia

Harmonogram wskazuje set przez stabilny identyfikator. Zmiana nazwy setu nie zmienia terminów. Dostępne są dni tygodnia, godziny, zakresy dat, strefa IANA i priorytet. Przedziały są lewostronnie domknięte i prawostronnie otwarte. Obsługujemy okna przechodzące przez północ i granicę tygodnia.

Nakładanie reguł z równym priorytetem jest błędem konfiguracji. Luki mają jawnie wybrany set domyślny albo stan bez automatycznego wdrożenia. Usunięcie używanego setu wymaga rozwiązania odwołań.

Polityka zmiany czasu letniego/zimowego musi być jawna, deterministyczna i przetestowana. GUI pokazuje najbliższe rzeczywiste terminy, nie tylko lokalny tekst godziny. Rdzeń przyjmuje zegar jako zależność.

### Cykl wdrożenia

1. Przed planowanym restartem przygotuj wydanie i sprawdź jego kompletność.
2. Otrzymaj wiarygodne potwierdzenie zatrzymania serwera od integracji zarządzającej procesem; brak odpowiedzi RCON sam w sobie nie jest takim potwierdzeniem.
3. Przed startem ponownie wybierz set właściwy dla rzeczywistego czasu uruchomienia. Jeśli restart przesunął się przez granicę terminu, użyj właściwego wydania.
4. Zweryfikuj, że źródłowe pliki celu nie zostały niezależnie zmienione, i utrwal plan oraz kopie przywracania.
5. Zainstaluj pliki konfiguracji, sprawdź wynik i oznacz kompletne wydanie jako wdrożone.
6. Zezwól integracji na uruchomienie serwera dopiero po zakończeniu wdrożenia lub pełnym przywróceniu poprzedniej konfiguracji.

Nie zakładamy atomowej podmiany wielu plików przez zwykłe rename. Dziennik operacji pozwala odzyskać stan po przerwaniu instalacji; częściowe wdrożenie blokuje start zarządzany przez automat. Nie podmieniamy całego folderu misji wraz z persistence. storage_* i niezarządzane dane są wyłączone z operacji.

Każdy cykl ma identyfikator i blokadę pojedynczego wykonawcy. Ponowienie jest idempotentne. Po restarcie komputera automat odzyskuje niedokończoną operację, zamiast zakładać sukces.

GUI może być zamknięte. Automat jest opcjonalnym procesem działającym przy serwerze, instalowanym i konfigurowanym z aplikacji. Integracje restartów mają mały interfejs; pierwsza obsługiwana integracja zostanie wybrana przed jej implementacją. Nie obiecujemy niezawodnej automatyzacji każdego panelu hostingowego bez integracji.

## 9. Trwałość, wydajność i dystrybucja

Projekt przechowuje wersjonowaną bazę SQLite z metadanymi, setami, regułami, harmonogramami, historią wydań i operacji. Niezmienne duże źródła/pakiety są przechowywane jako pliki adresowane hashem. Indeksy przestrzenne i wyniki analizy są odbudowywalnym cache, nie drugim źródłem prawdy.

Eksport projektu jest przenośnym archiwum utworzonym ze spójnej kopii bazy i wskazanych zasobów. Ma własną wersję formatu, walidację zależności i migracje z kopią przywracania. Projekt nie wymaga zachowania liter dysków oryginalnego komputera; cele wdrożenia są konfigurowane oddzielnie. Dane uwierzytelniające nie trafiają do zwykłego eksportu.

Wersjonujemy oddzielnie format projektu, pakiety terenu/modów, reguły semantyki CE i kontrakty komunikacji GUI/automatu. Aktualizacja danych referencyjnych nie zmienia samoczynnie źródeł przypiętych do projektu. Jeden proces zapisuje projekt; współpraca wielu użytkowników nie jest wymaganiem pierwszej wersji.

Ciężkie parsowanie, rastry, indeksowanie i obliczenia pracują poza wątkiem GUI. Zadania mają postęp, anulowanie i numer rewizji; spóźniony wynik nie nadpisuje nowszej edycji. Zmiana nominal nie przebudowuje całej geometrii mapy. Zmiana areaflags unieważnia wyłącznie powiązane dopasowania i wyniki.

Renderer mapy jest oddzielony od semantyki CE. Korzysta z współrzędnych świata i jawnego przekształcenia, a nie założenia Web Mercator. Pakiety terenu opisują wymiary, odniesienie obrazu, dostępne dane, wersję i pochodzenie/licencję zasobów. Bez tła mapy analiza i warstwa współrzędnych pozostają użyteczne.

Instalator dostarcza zależności aplikacji. Aktualizacja aplikacji jest oddzielona od wdrożenia CE. Pakiet Electron i automat mają zgodne kontrakty wersji. Dane z DZPage/MCP są opcjonalnym wzbogaceniem; ich niedostępność nie blokuje importu, analizy ani eksportu.

Odczyt źródeł nie wykonuje skryptów. Import ZIP ma ograniczenia rozpakowania, rozmiaru i ścieżek; XML nie pobiera zewnętrznych encji. Dostęp GUI do dysku odbywa się przez wąski interfejs procesu aplikacji. To zasady implementacji, nie dodatkowe kroki obsługi dla użytkownika.

## 10. Weryfikacja fundamentów

- Bezstratny import/eksport: niezmienione pliki są identyczne bajtowo; nieznane elementy przeżywają kontrolowaną edycję.
- Semantyka ładowania: porównanie z wynikami kontrolowanych misji DayZ dla zastępowania plików, duplikatów i braków.
- areaflags: znane komórki, granice świata, różne rozdzielczości i szerokości bitowe, nieznane bity, zmiana słownika, niekompletne pliki.
- Przestrzeń: referencyjne pozycje, rotacje, proxy i wydarzenia, zweryfikowane eksportem silnika; wykrywanie cykli.
- Metryki: brak podwójnego liczenia, współdzielona pojemność, zera i brak danych, osobne źródła spawnu.
- Reguły: zachowanie budżetów, deterministyczność, jawne konflikty, brak fałszywego wspólnego licznika wariantów.
- Scheduler: północ, tydzień, zmiana czasu, kolizje, brak terminu, opóźniony restart i ponowne wykonanie.
- Wdrożenia: przerwanie po każdym etapie podmiany, odzyskanie lub rollback, ochrona persistence i obcych zmian.
- Wydajność: test na dużej misji i dużym areaflags, pomiar czasu/pamięci, responsywność i anulowanie. Konkretne limity wydajności ustalamy po pierwszym benchmarku na opisanym sprzęcie.

Nie piszemy testów wyglądu kopiujących strukturę komponentów. Priorytet mają zgodność z grą, integralność danych i zachowanie kontraktów modułów.
