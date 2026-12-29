# Odbiór scenariuszy użytkownika — 2026-12-15

Wersja 0.2.1, bieżące drzewo robocze z niezapisanymi zmianami. Wstępny przegląd wykonano na bezpośrednie polecenie użytkownika, przed pełnym zamknięciem roadmapy. **0/6 scenariuszy zaliczonych w całości: 3 częściowe i 3 nieobsługiwane.** Działający importer i eksport nie oznaczają spełnienia całego zadania administratora.

## Wczytywanie zmian z misji 0.2.7 — 2026-12-22

Dodano przycisk **Wczytaj zmiany z misji** w górnym pasku. Po ręcznej edycji XML ponownie odczytuje on źródła i diagnostykę bez tworzenia nowego projektu. Zachowuje rodziny i wykluczenia, sety, reguły, pule z cyklami, harmonogram, wybór terenu oraz dołączone pakiety. Zachowane są również niezapisane zmiany. Wynik pokazuje liczbę zmienionych, nowych i usuniętych plików; nową wersję źródeł należy następnie zapisać w projekcie.

Folder jest zapamiętywany lokalnie na komputerze i powiązany z zapisanym projektem. Otwarcie starszego projektu wymaga wskazania folderu raz; kolejne odświeżenia i ponowne otwarcia korzystają z lokalnego powiązania. Ścieżka nie trafia do przenośnego archiwum. Zniknięcie zapamiętanego folderu ponownie otwiera wybór źródła. Nie dodano automatycznego obserwowania plików — odczyt uruchamia administrator przyciskiem.

Reguły przypisane do konkretnych klas są uzgadniane po nazwie i źródle, a nie po pozycji XML. Wstawienie wcześniejszego wpisu nie może przenieść ustawień na inną klasę. Jednoznaczne przeniesienie klasy do innego aktywnego pliku zachowuje regułę. Brak lub niejednoznaczność wskazanej klasy, wariantu puli albo aktywnego źródła selektora blokuje całe odświeżenie z listą konfliktów. Dotychczasowy widok i ustawienia pozostają używalne; nic nie jest po cichu usuwane. Anulowanie również pozostawia poprzedni snapshot. Odświeżanie nie nadpisuje plików misji.

Walidacja: **106/106** testów, TypeScript/Vite i rzeczywista próba GUI. Próba odtworzyła zdublowany `lifetime`, poprawiła XML poza aplikacją i potwierdziła usunięcie błędu po kliknięciu przycisku. Przestawiła kolejność klas, zachowała niezapisaną regułę lifetime=9000 dla właściwego przedmiotu i rodzinę, zapisała i ponownie otworzyła projekt oraz odświeżyła go bez kolejnego dialogu. Usunięcie klasy objętej regułą poprawnie zatrzymało odświeżenie, pozostawiając wcześniejsze dane. [Wynik](../.artifacts/refresh-1797980088377/result.json), [interfejs](../.artifacts/refresh-1797980088377/refresh-desktop.png). Powtórzenie: `electron scripts/smoke-refresh.cjs` po buildzie. Próby wykorzystywały izolowaną misję; plików produkcyjnych użytkownika nie zmieniano. Potwierdzono również regresję niezależnego automatu rotacji po ponownym zbudowaniu aplikacji: [wynik](../.artifacts/rotation-1797980092795/result.json).

## Automatyczna rotacja rodzin 0.2.6 — 2026-12-22

Dodano tryb rotacji przed kilkoma planowanymi restartami każdego dnia. Administrator ustawia rodzinę raz, wybiera set, podaje godziny restartów, strefę czasową i wyprzedzenie. Oddzielny proces automatu przygotowuje XML w tle, również po zamknięciu GUI, bez wymagania EXE serwera ani programu restartującego. Stan pokazuje przygotowanie konfiguracji; nie udaje potwierdzenia rzeczywistego restartu.

- Nowa polityka `random-split`: rodzina z 10 wariantami i nominal=2 otrzymuje dwa wylosowane różne warianty po 1. Min jest dzielone w tej samej kolejności, z zachowaniem łącznych budżetów i `min <= nominal`. Nowe pule z edytora ekonomii używają tej polityki domyślnie. Istniejące `split` zachowują poprzedni wynik; jeden przycisk pozwala przełączyć wszystkie takie pule w secie.
- Każdy termin restartu ma oddzielny identyfikator UTC. Losowanie i wybrany set są zapisywane przed podmianą XML. Odświeżenie, restart automatu i ponowienie po błędzie nie zmieniają składu tego samego terminu. Nowy termin losuje ponownie; powtórzenie poprzednich wariantów jest możliwe.
- Kilka godzin dziennie, przejście przez północ i zmiana czasu są obsługiwane. Nieistniejące godziny są pomijane, powtórzone mają oddzielne terminy. Pominiętych okien automat nie nadrabia po restarcie. Ostatnie 10 sekund przed terminem zamyka okno zapisu.
- Zachowano dziennik, kopie plików i kontrolę cudzych zmian. Persistence i nieznane zasoby nie są podmieniane. Rotacja konfiguracji nie usuwa już istniejących przedmiotów i nie daje wspólnego twardego limitu rodziny w świecie. Podmiana jest atomowa dla pliku, nie całej misji; zewnętrzny restart musi odpowiadać podanym godzinom. [Sposób użycia i granice trybu](DEPLOYMENT.md).

Walidacja: pełna regresja **102/102**, następnie **7/7** prób rotacji po końcowym uzupełnieniu obsługi DST i raportowania pominiętego zapisu, TypeScript/Vite oraz rzeczywisty test desktopowy. Próba GUI ustawiła rodzinę 10 wariantów, budżet 2, wykonała zbiorczą migrację starej puli, zapisała projekt i harmonogram, uruchomiła niezależny automat bez EXE serwera i potwierdziła dwa warianty po jednej sztuce w docelowym XML. Źródła pozostały identyczne; automat zatrzymano normalną kolejką poleceń. Brak błędów renderera. [Wynik](../.artifacts/rotation-1797978248838/result.json), [interfejs](../.artifacts/rotation-1797978248838/rotation-desktop.png). Powtórzenie: `electron scripts/smoke-rotation.cjs` po buildzie. Dodatkowo przeszła regresja GUI edycji 350 rodzin: [wynik](../.artifacts/economy-families-1797978260706/result.json). Próby działały na izolowanych misjach testowych, bez modyfikacji produkcyjnego serwera użytkownika.

## Mapy wyłącznie z CETool 0.2.5 — 2026-12-15

Na polecenie użytkownika usunięto cały komponent „Podkład satelitarny / własna mapa”, wybór pliku PNG/JPEG, pola pochodzenia/licencji i ręczną kalibrację. Usunięto również import satelity z lokalnych plików PAA oraz odpowiadające mu IPC; mapy nie wymagają DayZ Tools ani rozpakowanej instalacji gry.

Aplikacja ma wbudowane mapy Chernarusa, Livonii i Sakhali z [oficjalnego CETool Bohemia Interactive](https://github.com/BohemiaInteractive/DayZ-Central-Economy/tree/master/CETool). Źródła przypięto do rewizji `7d5a0298ed1382d36e1d95c86f4b88b981961a5f`. Skala świata pochodzi z odpowiedniego projektu XML: 15360 m, 12800 m i 15360 m. Zachowano rozdzielczość i orientację źródłowych `map.png`, stosując wyłącznie konwersję do JPEG. Manifest zawiera oryginalne SHA-256, wersję, autorstwo i ADPL-SA; atrybucja jest dołączona do paczki. [Pochodzenie i odtworzenie zasobów](../resources/cetool/README.md).

Teren jest rozpoznawany z nazwy misji lub jawnego pakietu terenu. Dla nierozpoznanej nazwy można wybrać jeden z trzech terenów CETool. Niezgodność rozmiarów z danymi misji blokuje nałożenie obrazu. Nie są importowane referencyjne warstwy TGA jako ustawienia bieżącej misji. Stare obrazy projektów pozostają czytelne jako dane starszego formatu, ale nie są wykorzystywane do rysowania mapy. Wyszukiwarka listy miejsc opisuje dostępny zakres: budynek lub siatkę; CETool nie dostarcza osobnego indeksu nazw miejscowości.

Walidacja: `npm test` **95/95**, build TypeScript/Vite, test desktopowy oraz regresja wcześniejszych scenariuszy GUI. Próba map objęła automatyczny wybór wszystkich trzech terenów przy zablokowanym HTTP/HTTPS, brak edytora i API lokalnego importu, otwarcie starszego projektu z własnym obrazem, zapis/otwarcie wyboru CETool oraz widoki 1440/768/390 px. [Wynik](../.artifacts/cetool-maps-1797373904988/result.json), [starszy projekt z oficjalną mapą](../.artifacts/cetool-maps-1797373904988/legacy-project-official-map.png). Powtórzenie: `electron scripts/smoke-cetool-maps.cjs [starszy-projekt-Chernarusa]` po buildzie.

## Edycja ekonomii przez rodziny 0.2.4 — 2026-12-15

Widok „Przedmioty i reguły” rozpoznaje przyjęte rodziny i zastępuje osobne wiersze skórek jednym wierszem rodziny. Klasy bez przypisania pozostają pojedynczymi pozycjami. Wyszukanie wariantu albo dopasowanie filtra do jednej skórki pokazuje całą rodzinę, a nie jej przypadkowy podzbiór. Pod nazwą można rozwinąć listę wariantów z wartościami i pochodzeniem.

- `nominal` i `min` są łącznymi budżetami rodziny. Pierwsza edycja tworzy pulę z domyślnym podziałem budżetu; edycja istniejącej puli zachowuje jej identyfikator, cykl i wybraną politykę. Nie trzeba jej usuwać i tworzyć ponownie.
- `lifetime`, `restock` i pozostałe liczbowe pola zbiorcze otrzymują wspólną wartość dla wszystkich wariantów. Dotychczasowe różnice są oznaczone jako „Różne”. Brak pola w którymkolwiek wariancie blokuje jego wspólną edycję.
- Po rozwinięciu rodziny można wybrać podział, rotację lub stały wariant, wspólną bazę spawnu i ochronę budżetu. Pule tworzone w tym widoku domyślnie pozwalają na operacje zbiorcze; dotychczasowe pule pozostają chronione. Bezpośrednia edycja pojedynczego wiersza rodziny pozwala zmienić również jej chroniony budżet.
- Operacje zbiorcze i podgląd procentów operują na pozycjach tabeli: jeden budżet rodziny jest przeliczany raz. Globalnie wykluczone warianty pozostają wyzerowane i nie zwiększają źródłowej bazy procentów. Konflikty przypisań, duplikaty oraz niezgodny zakres istniejącej puli są jawne i nie powodują cichego przepisania danych.

Próba rzeczywistego GUI obejmowała 350 rodzin, klasę bez rodziny, wyszukiwanie po skórce, edycję wspólnego budżetu i lifecycle, ustawienie rotacji/bazy/ochrony, procenty, powtarzalny eksport XML, zapis/otwarcie oraz widoki 1440/768/390 px. Na misji TLA ustawiono M4A1 przez jeden wiersz rodziny: min=0, nominal=1, lifetime=7200, rotacja i baza M4A1. Wyeksportowane trzy warianty miały łącznie nominal=1; hash źródłowego `db/types.xml` nie zmienił się. [Wynik próby](../.artifacts/economy-families-1797372960172/result.json), [wiersz rodziny](../.artifacts/economy-families-1797372960172/economy-1440.png), [M4A1 na misji TLA](../.artifacts/economy-families-1797372960172/real-m4-family.png).

Walidacja: `npm test` **91/91**, w tym 7 testów semantyki w `tests/economy-rows.test.ts`; build TypeScript/Vite, test desktopowy oraz regresja wcześniejszych scenariuszy GUI. Po dodatkowym zabezpieczeniu domyślnej ochrony pul starszych projektów powtórzono wszystkie 7 testów nowego modułu. Powtórzenie GUI: `electron scripts/smoke-economy-families.cjs [katalog-misji-TLA]` po buildzie, z usuniętym `ELECTRON_RUN_AS_NODE` wyłącznie w procesie testowym, jeśli zmienna jest ustawiona.

## Korekta użyteczności 0.2.3 — 2026-12-15

Po uwadze użytkownika, że przyjmowanie około 350 rodzin nadal jest uciążliwe, a geometria mapy nie pomaga rozpoznać miejsc, przebudowano oba przepływy:

- Ekran rodzin zaczyna się od **„Przyjmij wszystkie (350)”**. Wszystkie propozycje są włączone; administrator odznacza wyłącznie wyjątki. Operacja obejmuje wszystkie strony, ma cofnięcie i nie zmienia ilości lootu. Usunięto zdublowane karty propozycji. Lista przyjętych rodzin jest zwinięta, wyszukiwalna i stronicowana po 25 pozycji. Ręczne przypisania i wykluczenia mają pierwszeństwo, również wobec konkurujących propozycji katalogowych i nazwowych.
- Atlas ma przycisk **„Wczytaj satelitę z plików DayZ”**. Po wskazaniu rozpakowanego katalogu terenu, np. `P:\DZ\worlds\chernarusplus`, składa lokalne kafle `s_*_lco.paa` narzędziem ImageToPAA z DayZ Tools. Wymiary pochodzą z `areaflags.map`, marginesy kafli i orientacja z materiału terenu. Import wykrywa niepełną siatkę i niezgodne dane kalibracyjne. Nie używa pliku `middle_sat_mco.paa`, który jest teksturą szczegółu, a nie mapą terenu.
- Nazwy miejsc pochodzą z lokalnego `world/config.cpp`. Lista miejsc wyszukuje miejscowość, typ budynku i siatkę gry; wybór miejsca przybliża je na satelicie i pokazuje przyczynę wyniku. Na oddaleniu kółka z liczbami grupują lokalizacje zamiast nakładać tysiące punktów. Surowe warstwy i ręczny import obrazu przeniesiono pod mapę. Podkład i nazwy są zapisywane w projekcie, więc ponowne otwarcie działa bez konwersji.

Próba rzeczywistego GUI obejmowała 350 rodzin, trzy pominięte wyjątki, cofnięcie, ponowne przyjęcie, zapis/otwarcie oraz widoki 1440/768/390 px. Na misji TLA wczytano rzeczywistą satelitę Chernarusa, wyszukano Chernogorsk, wybrano obiekt i sprawdzono przybliżenie oraz odtworzenie obrazu/nazw po zapisie SQLite. Hash źródłowego `db/types.xml` pozostał bez zmian. [Próba importu satelity](../.artifacts/family-map-ux-1797371583212/result.json), [końcowa próba interfejsu](../.artifacts/family-map-ux-1797371905838/result.json), [rodziny](../.artifacts/family-map-ux-1797371905838/families-1440.png), [mapa i wybrane miejsce](../.artifacts/family-map-ux-1797371905838/chernogorsk-building.png).

Walidacja: `npm test` **84/84**, build TypeScript/Vite, dotychczasowy test desktopowy oraz [regresja poprzednich scenariuszy](../.artifacts/scenario-fixes-1797371897433/result.json). Powtórzenie: po buildzie `electron scripts/smoke-family-map-ux.cjs <misja> <rozpakowany-teren>`. Opcjonalny czwarty argument wskazuje wcześniej zapisany projekt z mapą do sprawdzenia samego interfejsu bez ponownej konwersji.

To poprawia orientację w terenie; ograniczenia modelu spawnu nadal obowiązują. W szczególności `deloot` dla M4A1 wymaga osobnego kontekstu wydarzenia. Czerwone lokalizacje mają jawne wyjaśnienie braków, a nie deklarację potwierdzonego spawnu. Obrazy gry nie są dołączane do instalatora — są odczytywane z lokalnych plików użytkownika.

## Wcześniejsza aktualizacja implementacji — 2026-12-15

Wynik **0/6** powyżej dotyczy pierwotnego odbioru opisanego w dalszej części dokumentu. Po nim wdrożono poniższe poprawki. Nie zmieniono historycznych obserwacji w zaliczenie pełnego przepływu na serwerze.

| Obszar | Wdrożone zachowanie | Zakres potwierdzenia |
| --- | --- | --- |
| Ilości i sety | Kopiowanie wybranego setu pod własną nazwą; operacja procentowa od oryginalnych źródeł albo innego setu. Podgląd pokazuje bazę, wartości przed/po i przyczynę pominięcia każdej klasy. Administrator wybiera zaokrąglanie oraz przeliczanie min. | GUI: −20% dla 900 klas oraz +10% dla 450 klas kategorii weapons. Testy: małe liczby, ponowienie względem tej samej bazy, ochrona pul i blokada min > nominal. Operacja zapisuje pokazane wartości; późniejsza edycja bazy wymaga ponownego przeliczenia. |
| Rzadkie rodziny | Pula może powstać jednocześnie we wszystkich setach. Jej budżet zastępuje wcześniejsze reguły nominal/min jej członków. Operacje zbiorcze oraz wykres chronią pule. Każda pula ma wybieraną wspólną bazę spawnu. | GUI: budżet 1 w każdym z trzech setów. Testy: deterministyczność eksportu i zgodność profilu eksportu z analizą mapy; brakująca lub niejednoznaczna baza blokuje operację. |
| Globalne wykluczenia | Zapis sufiksów, np. `_White`, bez bieżących dopasowań. Obowiązują we wszystkich setach, także po aktualizacji katalogu i dla przyszłych klas, bez rozróżniania wielkości liter. Wykluczone klasy mają nominal/min = 0, a pula rozdziela budżet między pozostałe. | GUI i SQLite: zapis i odtworzenie `_White`, gdy nie ma takich klas. Test: przyszła klasa i zachowanie budżetu puli. Wykluczenie wszystkich członków albo stałego wybranego wariantu jest blokowane z komunikatem. |
| Praca zbiorcza | Wyszukiwanie propozycji, zaznaczanie wyników, podgląd liczby rodzin/przypisań i przyjęcie zaznaczonych jedną operacją. Istniejące rodziny i ich ręczne wykluczenia nie są zastępowane. | GUI: przyjęcie 300 rodzin jedną operacją i odtworzenie 300 po otwarciu projektu. |
| Mapa | Wyszukiwarka przedmiotu; żółte koła oznaczają potencjalne miejsca według modelu, czerwone trójkąty — nierozstrzygnięcia, szary — odrzucenia. Wyjaśnienie braków pojawia się przed licznikami. Import lokalnego PNG/JPEG z pochodzeniem, prawami do użycia i kalibracją x/z; podkład jest zachowany w projekcie offline. | GUI: import obrazu testowego, zapis/otwarcie oraz widoki 1440/768/390 px. Nie dołączono gotowej mapy satelitarnej ani nie potwierdzono kalibracji rzeczywistego podkładu Chernarusa. |
| Harmonogram i porównanie | Plan tygodniowy, edycja zapisanego okna i rzeczywisty podgląd najbliższych 7 dni z lukami/konfliktami. Porównanie dwóch setów z paskami ilości, suwakiem i polem nominal zapisującymi te same reguły. Prawy edytowany set jest również aktywnym setem eksportu. | GUI: edycja okna bez tworzenia duplikatu, zmiana suwakiem i liczbą, eksport wskazanego setu. Testy schedulera zachowują północ, DST, kolizje i luki. |

Kontrakt wspólnego profilu obejmuje elementy `category`, `tag`, `usage`, `value` (także odwołania do grup użytkownika w ich atrybutach) oraz wszystkie atrybuty `flags`, w tym `deloot` i flagi count. Eksport kopiuje je z wybranej definicji bazowej, a mapa korzysta z tych samych pól. `nominal/min` wyznacza pula. `lifetime`, `restock`, `quantmin/quantmax`, `cost`, wyposażenie i pozostałe elementy zachowują ustawienia wariantu. Rozpoznane podmiany cargo/attachments/event/dispatch/proxy nadal mają osobne jawne reguły; sam wybór bazy ich nie przepisuje.

Pozostają otwarte: rzeczywisty limit rodziny w świecie/persistence, pełna analiza specjalnego lootu wydarzeń oraz odbiór rzeczywistej mapy satelitarnej z potwierdzoną kalibracją i prawami. Wybór nowego cyklu nadal jest jawny; różne sety mogą wylosować tę samą skórkę. Nie zadeklarowano zaliczenia wszystkich sześciu scenariuszy.

Nowa próba: `npm run build`, następnie `electron scripts/smoke-scenario-fixes.cjs`. W powłoce z `ELECTRON_RUN_AS_NODE` trzeba usunąć tę zmienną wyłącznie z procesu testowego. Skrypt tworzy syntetyczną misję w `.artifacts/`, przechodzi przez rzeczywisty GUI/worker/SQLite/eksporter i sprawdza niezmieniony hash źródła. Wynik: [result.json](../.artifacts/scenario-fixes-1797344319668/result.json), [procenty](../.artifacts/scenario-fixes-1797344185354/percentage.png), [porównanie](../.artifacts/scenario-fixes-1797344185354/compare.png), [rodziny](../.artifacts/scenario-fixes-1797344185354/families.png). Dotychczasowy test desktopowy przeszedł na próbce oraz wskazanej misji TLA: [próbka](../.artifacts/gui-smoke-1797344178537/result.json), [TLA](../.artifacts/gui-smoke-1797344231667/result.json). Te próby nie wdrażają nic na serwerze. Końcowa pełna regresja: 78/78 testów, w tym 4 nowe w `tests/scenario-operations.test.ts`; wynik obejmuje również równoległe zmiany obecne w drzewie w chwili uruchomienia.

`scripts/accept-user-scenarios.cjs` i dalsze dowody opisują pierwotny audyt. Ten skrypt ma historyczne selektory oraz wpisane obserwacje braków; po zmianach interfejsu nie jest bieżącym testem akceptacyjnym.

## Dane i metoda pierwotnego odbioru

- Misja wskazana przez użytkownika: `E:\Projects\DayZLabsProjects\servers\TLA\mpmissions\thelastalive.chernarusplus`.
- Automatyzacja rzeczywistego GUI Electron, jego workera, eksportera i SQLite; dialogi wyboru katalogu podstawiono tylko w procesach testowych. Przegląd kodu uzupełnił sprawdzenie niedostępnych operacji. Oceniono także zrzuty ekranów. To ocena ekspercka wygody, nie badanie z udziałem początkujących administratorów.
- Próbka skali: osobna syntetyczna misja z 600 klasami, tworzącymi dokładnie 300 propozycji rodzin, po dwa warianty `_Black` i `_Green`, bez `_White`. Nie podmieniano rzeczywistych danych misji.
- Wszystkie projekty i wydania powstały w `.artifacts/`. Porównanie SHA-256 plików źródłowej misji przed i po szczegółowym odbiorze potwierdziło brak zmian; persistence i repozytoria pominięto. Nie wdrażano konfiguracji ani nie sterowano serwerem użytkownika.
- Nazwy trzech setów i okna Pn–Pt 00:00–08:00, 08:00–16:00, 16:00–24:00 w `Europe/Warsaw` są wyłącznie danymi testowymi. Nie stanowią ustalonego harmonogramu użytkownika. Poza tymi dniami pozostaje luka bez fallbacku.

## Wyniki

| Scenariusz | Wynik | Co faktycznie sprawdzono i co blokuje odbiór |
| --- | --- | --- |
| 1. Trzy warianty i tydzień | Częściowy | Utworzono trzy dowolnie nazwane sety, zapisano trzy okna i odtworzono je po otwarciu projektu. Brak operacji −20% i +10% tylko dla broni. Edycja zbiorcza wpisuje tę samą liczbę do wszystkich zaznaczonych definicji. |
| 2. M4A1 i AK74, po 1, losowe skórki | Częściowy | W każdym secie utworzono dwie pule `rotation`, każda z nominal=1/min=0 i trzema klasami. Suma nominal każdej puli wynosiła 1; ponowny eksport zachował identyczne bajty. Brakuje wspólnej reguły spawnu z wariantu bazowego i wygodnej ochrony wyjątków przed zmianami zbiorczymi. Twardego limitu rodziny w świecie nie potwierdzono. |
| 3. Globalnie wyklucz `_White` | Nieobsługiwany | Są ręczne wykluczenia pełnych nazw klas w pojedynczej rodzinie. Brak zapisywalnego globalnego predykatu sufiksu, obejmującego wszystkie sety i przyszłe klasy, również gdy obecnie nic nie pasuje. |
| 4. Masowe dodanie 300 rodzin | Nieobsługiwany | GUI rozpoznało i wyświetliło wszystkie 300 propozycji. Potwierdzono trzy pojedynczymi przyciskami. Nie ma zaznaczania propozycji i zbiorczego przyjmowania; przyjęcie 300 wymaga 300 osobnych operacji. Nie wykonano pomiaru czasu ręcznej akceptacji wszystkich 300. |
| 5. Czytelna mapa przedmiotu | Częściowy | Wybrano M4A1 i uruchomiono analizę: 0 dopuszczonych, 12 415 nierozstrzygniętych grup, pokrycie 0/12 415. Brak satelity oraz żądanych wyraźnych żółtych/czerwonych oznaczeń. Wynik nie odpowiada praktycznie na pytanie o miejsca M4A1. |
| 6. Edycja wykresem i porównanie | Nieobsługiwany | Brak porównania setów obok siebie oraz wykresu sterującego regułami. Obecne heatmapy służą wizualizacji, nie edycji ilości. |

**Uwaga do scenariusza 1:** nazwanie setów „mniej 20%” i „broń +10%” nie zmienia ekonomii. W próbie pozostawiono je bez nieistniejących reguł procentowych; eksporty sprawdzały pule i powtarzalność. Nie zaliczono procentów przez ręczne przeliczenie w skrypcie ani przez samo utworzenie nazw.

## Przejście administratora przez aplikację

### Import i orientacja

Wybór folderu misji jest czytelny, postęp i diagnostyka pomagają sprawdzić wynik. Dalsza praca wymaga jednak rozumienia pojęć „set”, „nominal”, „min”, „usage”, „value”, „pula” i „cykl”. Brakuje prowadzenia od intencji „chcę mniej lootu” do właściwej operacji.

W rzeczywistej misji GUI pokazało dwa błędy konfiguracji. Eksport jest dostępny, ale kontroler restartu blokuje wdrożenie przy błędach raportu (`restartAndDeploy`). Sam eksport nie jest więc potwierdzeniem gotowości do wdrożenia. Podczas tej próby otwarto ekran wdrożeń, nie wykonano cyklu na serwerze.

### Sety i zmiany ilości

Można utworzyć oryginalny set bez reguł i filtrować kategorię broni. Nie ma kopiowania setu ani „zmniejsz o procent względem bazy”. Zaznaczenie wszystkich wyników i wpisanie `80` oznacza nominal=80 dla każdej klasy, a nie 80% jej dotychczasowej wartości. To istotna pułapka dla początkującego.

Przywrócenie wyjątków wymaga planowania zaznaczenia. Resolver zgłasza konflikt, jeżeli nominal/min tej samej klasy ustala jednocześnie reguła oraz pula; większy priorytet reguły nie rozwiązuje tego konfliktu. Chroni to przed cichym zwiększeniem budżetu, lecz administrator nie ma prostego „te rodziny zawsze pozostają po jednej”.

Nie uzgodniono zaokrąglania ani tego, czy procent ma zmieniać również min. Te decyzje muszą być jawne w podglądzie przyszłej operacji; nie należy przypisywać użytkownikowi wybranej przez implementację polityki.

### Rodziny i rzadkie bronie

Wskazanie M4A1 i AK74 w propozycjach działa, ale trzeba osobno zaakceptować rodzinę i w każdym z trzech setów utworzyć pulę. Dwie rodziny i trzy sety to sześć konfiguracji pul. Wybór polityki „Rotacja dla cyklu wydania” wymaga wiedzy, czym jest cykl.

Powtórne wydanie tego samego cyklu nie zmienia skórki. Dwa różne sety mogą wybrać tę samą skórkę; próba również to pokazała. Obecny generator nie zapewnia unikalnej tekstury dla każdego setu. Sam upływ tygodnia nie tworzy nowego `pool.cycleId`; w GUI istnieje przycisk „Nowy cykl rotacji”. Wymaganie nowego losowania przy każdym powrocie harmonogramu nie zostało ustalone.

W źródłach M4A1 i M4A1_Black mają `deloot=1` oraz usage związane z helikopterami/samolotem; M4A1_Green ma `deloot=0` i inne filtry. Przy samej zmianie nominal/min rotacja zmienia więc także efektywną drogę pojawienia się broni, przez pozostawienie różnych ustawień klas.

**Doprecyzowanie zaakceptowane przez użytkownika:** rodzina ma mieć wspólną regułę spawnu, pobieraną z wybranego wariantu bazowego, np. M4A1. To wymaganie do implementacji, a nie przesłanka do odrzucenia rodziny. Generator oraz analiza mapy muszą korzystać z tej samej reguły. Obecny produkt tego nie realizuje. Szczegółowy zakres kopiowanych pól i rozpoznanych odwołań trzeba opisać w kontrakcie implementacji; samo ujednolicenie filtrów nie potwierdzi twardego limitu persistence.

### Wykluczenia i praca zbiorcza

Propozycje i potwierdzone rodziny są rozdzielone, a heurystyka nazwy jest opisana jako niepotwierdzona. To przydatne. „Pokaż wszystkie” jedynie rozwija listę; nie przyjmuje wszystkich rodzin.

Brakuje tabeli z wyszukiwaniem, zaznaczeniem wielu propozycji i podglądem wyjątków. Ręczne pole wykluczeń oczekuje pełnych nazw klas, nie wzorca `_White`. Wpisanie samego sufiksu nie stanowi globalnej reguły. Obecne reguły zaznaczonych identyfikatorów również nie obejmują automatycznie przyszłych klas.

### Mapa

Oznaczenia są drobne: dopuszczone niebieskozielone, nierozstrzygnięte ochrowe, odrzucone szare. Nie ma satelity, nazw miejscowości ani czerwonych oznaczeń oczekiwanych w scenariuszu. Wybór przedmiotu to długa lista, osobna od wyszukiwarki budynków.

Dla M4A1 wszystkie grupy są nierozstrzygnięte. „0 dopuszczonych” nie znaczy „broń nigdzie nie spawnuje”; dane dotyczą też specjalnej drogi spawnu i niepełnego modelu. Najpierw należy wskazać tę przyczynę, a dopiero później pokazywać liczniki. Liczby 0 dla punktów i pojemności dotyczą pustego rozstrzygniętego podzbioru, nie rzeczywistego świata.

Propozycja legendy do dalszego projektu: żółty — potencjalne miejsce dopuszczone przez model, czerwony — lokalizacja z problemem wymagającym sprawdzenia; nierozstrzygnięcia rozróżniać też symbolem. To propozycja, nie ustalone znaczenie kolorów. Podkład musi mieć jawne pochodzenie, prawa do użycia i kalibrację współrzędnych; nie wybierano ani nie pobierano obcej mapy w tym odbiorze.

### Harmonogram, zapis i wydanie

Harmonogram przechowuje identyfikatory setów, nazwy są dowolne. Trzy testowe okna przetrwały zapis i otwarcie SQLite. Interfejs wyjaśnia okna przez północ i priorytety, ale pokazuje tylko najbliższe 48 godzin zamiast oczekiwanego czytelnego tygodnia. Zapisane okno można usunąć, nie ma edycji w miejscu.

Zapis projektu i eksport do nowego katalogu działają. Przyda się końcowy podgląd: co zmieniono, co zablokowano, jaki set obowiązuje w wybranym terminie i czy wydanie nadaje się do wdrożenia. Wspólny profil spawnu i wyjątki powinny być widoczne w tym podsumowaniu.

## Proponowana kolejność poprawek

1. Operacje procentowe względem jawnie wskazanej bazy, podgląd wartości przed/po, liczba objętych klas oraz jawna polityka zaokrąglania i min.
2. Wspólna reguła spawnu rodziny z wybranego wariantu bazowego; zgodność podglądu, mapy i eksportu. Ochrona budżetu rzadkich rodzin przed operacjami zbiorczymi.
3. Globalne wykluczenia sufiksów, zapisywalne bez bieżących dopasowań, oraz zbiorcza akceptacja wybranych propozycji z zachowaniem wyjątków.
4. Wyszukiwarka przedmiotu na mapie, czytelne stany i wyjaśnienie braków, a następnie skalibrowany podkład satelitarny z prawami do dystrybucji.
5. Widok tygodnia z edycją okien i kontrolą luk/kolizji; porównanie setów oraz wykres zmieniający te same reguły co formularz liczbowy.

Punkty są propozycją kolejności prac. Odbiór nie implementował tych funkcji ani nie zamknął otwartych kryteriów roadmapy.

## Dodatkowe scenariusze do następnego odbioru

| Próba | Oczekiwany wynik docelowy |
| --- | --- |
| Procent od małych nominal, np. 1, 2 i 7 | Jawny podgląd zaokrąglenia, możliwość zachowania rzadkiej rodziny; brak przypadkowego wyzerowania przez niewidoczną politykę. |
| −20% dla wszystkich i +10% wyłącznie broni | Obie operacje odnoszą się do wskazanej bazy; nie kumulują się przypadkowo między setami. |
| Wykluczenie `_White`, gdy nie ma białych klas, następnie nowy katalog | Reguła pozostaje zapisana i blokuje przyszłe dopasowania we wszystkich setach bez edycji 300 rodzin. |
| Przyjęcie 300 propozycji z trzema ręcznymi wyjątkami | Podgląd zakresu, jedna operacja zbiorcza, wyjątki zachowane także po odświeżeniu katalogu. |
| Rotacja M4A1_Green przy bazie M4A1 | Wydanie zachowuje wspólną regułę spawnu z bazy i łączny budżet 1; mapa używa tej samej konfiguracji. |
| Usunięta klasa bazowa albo duplikat bazy | Jawna blokada ujednolicenia/eksportu; brak cichego wyboru innego wariantu. |
| Zmiana setu, gdy poprzednia skórka jest już w świecie lub u gracza | Czytelne wyjaśnienie persistence; brak obietnicy, że eksport usuwa istniejącą broń lub wymusza limit rodziny. |
| Wznowienie tego samego cyklu po błędzie | Identyczna skórka i wydanie; kolejna próba nie losuje ponownie. |
| Niedziela 22:00–poniedziałek 02:00, DST, kolizja i luka | Widok tygodnia pokazuje faktyczny wybór z nazwą strefy i wyjaśnieniem konfliktu. |
| Przeniesienie projektu na inny komputer bez dostępu do sieci | Baza, reguły rodzin i wykluczenia zachowane; brak podkładu mapy ma jasny komunikat. |
| Zmiana wartości wykresem, potem klawiaturą | Jeden spójny wynik reguł, podglądu i eksportu, z obsługą bez myszy. |

To nowe propozycje, nie dodatkowe testy uznane za wykonane w tej sesji.

## Dowody i powtórzenie

- `npm test`: **67/67**, zero błędów. Wynik dotyczy stanu roboczego z chwili uruchomienia; równoległe zmiany innych prac nie są automatycznie objęte tym wynikiem.
- `npm run test:desktop`: build/TypeScript oraz próbka syntetyczna zaliczone, bez błędów renderera. Artefakt `.artifacts/gui-smoke-1797342818093/result.json`.
- Ten sam podstawowy przepływ na misji użytkownika zaliczony, wraz z widokami 1440/768/390: `.artifacts/gui-smoke-1797342932644/result.json`.
- Szczegółowy skrypt: `scripts/accept-user-scenarios.cjs`. Raport `result.json` oddziela `auditCompleted: true` od `allUserRequirementsPassed: false`. Zawiera przydziały sześciu pul, wynik M4A1 na mapie, 300 propozycji i potwierdzenie niezmienionych źródeł. Zrzuty są pomocnicze; liczby i wynik kontroli pochodzą z asercji oraz JSON.
- Końcowe szczegółowe uruchomienie: [result.json](../.artifacts/user-scenarios-1797343234352/result.json), [mapa M4A1](../.artifacts/user-scenarios-1797343234352/m4-map.png), [300 propozycji](../.artifacts/user-scenarios-1797343234352/300-proposed-families.png), [harmonogram](../.artifacts/user-scenarios-1797343234352/three-set-schedule.png). Artefakty są lokalne i ignorowane przez Git.
- Powtórzenie po buildzie: `electron scripts/accept-user-scenarios.cjs <katalog-misji>` z katalogu repozytorium. W powłoce narzędziowej trzeba usunąć `ELECTRON_RUN_AS_NODE` wyłącznie z procesu testowego, jeżeli jest ustawione; inaczej Electron uruchamia skrypt jak Node i `app` jest niedostępne.

Skrypt jest audytem bieżącego interfejsu. Po dodaniu brakujących funkcji trzeba zmienić jego obserwacje i kryteria zamiast traktować obecne opisy braków jako automatyczne wykrywanie przyszłych możliwości.
