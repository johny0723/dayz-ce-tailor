# Moduł rotacji — aktualny zakres interfejsu

CE Tailor (`dayz-ce-tailor`) zachowuje architekturę modułową. Interfejs na obecnym etapie ma dwa miejsca pracy:

- **Rodziny i klasy:** wyszukiwanie, edycja nominal/min, polityka podziału, tworzenie rodzin, włączanie wariantów i podgląd rozdziału.
- **Harmonogram rotacji:** jedna misja, codzienne godziny, wyprzedzenie, następny zapis, start/stop i ostatni stan automatu.

Mapy, analizy przestrzenne, pakiety, porównania, zaawansowane harmonogramy setów, kontroler procesu i aktualizator nie są importowane przez nowy interfejs. Kod rdzenia i wcześniejsze widoki pozostają dostępne do późniejszej rozbudowy. Nie usuwamy danych ani konfiguracji zapisanych we wcześniejszych projektach.

## Odpowiedzialności

`App.tsx` zarządza otwieraniem projektu, lokalizacją, stanem zapisu i dwoma widokami. `RotationEditor` odpowiada za listę i szczegóły. `RotationSchedule` korzysta z istniejącego automatu, bez uruchamiania procesu serwera. Operacje tworzenia rodzin i wykluczania wariantów są w `core/rotation-workspace.ts`; wykorzystują ten sam mechanizm budżetów co eksporter.

Proces desktopowy pamięta katalog otwartego projektu. `saveProject(state)` używa tego katalogu; `saveProject(state,true)` zawsze otwiera „Zapisz jako”. Ostatni projekt i lokalne powiązanie ze źródłową misją są zapisane w profilu komputera. Renderer nie otrzymuje dowolnego dostępu do systemu plików.

Nowy projekt tworzy jedną konfigurację „Rotacja”. Wiele konfiguracji istniejącego projektu pozostaje zachowanych i można je wybrać przy nazwie projektu. Automat otrzymuje identyfikator wybranej konfiguracji.

## Zachowanie budżetów

- Łączenie pozycji sumuje ich aktualne nominal/min osobno w każdej konfiguracji.
- Wykluczenie lub przywrócenie wariantu zachowuje budżet i cykl rodziny. Wykluczone klasy mają 0/0.
- Podgląd losowania jest lokalny dla widoku. Zmiana podglądu nie zapisuje nowego cyklu.
- Sumy podglądu są liczone z tej samej alokacji, która zasila jego tabelę.

## Kierunek wizualny

Achromatic ledger, seed 1983428116. Zachowano IBM Plex Sans. Chłodna, neutralna powierzchnia i jeden kolor liczb aktywnych wariantów. Dwie zakładki zastępują szeroką nawigację boczną, ponieważ obecny produkt udostępnia tylko jeden moduł. Główny element charakterystyczny to rodzina z zachowanym budżetem i tabela rozdziału na rzeczywiste klasy DayZ.

Pierwszy ekran odpowiada na pytanie „jaki budżet ma rodzina i jak rozdzieli się na klasy?”. Drugi: „kiedy XML zostanie zapisany i czy automat działa?”. Do prób użyto izolowanej misji Rifle/Canteen; kontrola wizualna używa też rzeczywistych danych projektu TLA bez ich edycji.

## Weryfikacja przebudowy

- 113/113 testów rdzenia; TypeScript i build produkcyjny bez błędów.
- Rzeczywista próba Electron: pierwszy zapis wybiera katalog raz; autosave i Ctrl+S nie otwierają dialogu; „Zapisz jako” zapisuje kopię; projekt wraca po pełnym przeładowaniu, także na podstawie wcześniejszej konfiguracji automatu.
- Tworzenie rodziny, edycja budżetu, wykluczenie wariantu i podgląd zachowują sumy. Automat wykonał zapis na izolowanej misji testowej i został zatrzymany. Źródłowa misja testowa zachowała identyczne bajty.
- Widok rzeczywistego TLA sprawdzono przy 1440, 768 i 390 px, bez poziomego przepełnienia strony i bez błędów renderera. Lint interfejsu: 0 FAIL, 0 WARN.
- [Wynik próby](../.artifacts/rotation-workspace-1797984485364/result.json), [edytor 1440 px](../.artifacts/rotation-workspace-1797984485364/editor-1440.png), [edytor 390 px](../.artifacts/rotation-workspace-1797984485364/editor-390.png), [harmonogram](../.artifacts/rotation-workspace-1797984485364/schedule.png).

Nazwa produktu i okna: CE Tailor. Pakiet: `dayz-ce-tailor`, appId: `org.dayzce.tailor`. Nowe instalacje używają profilu `dayz-ce-tailor`; istniejące profile `DayZ CE Atlas` i `dayz-ce-atlas` są wykorzystywane przy aktualizacji.

Projekt można zapisać w `.dayz-ce-tailor/` wewnątrz misji. Wskazanie folderu misji przy zapisie wybiera ten podkatalog; przy otwieraniu odnajduje istniejący projekt. Powiązanie misji jest wyprowadzane z katalogu nadrzędnego przed lokalnymi ustawieniami komputera. Import i eksport pomijają katalog projektu oraz katalogi tymczasowego zapisu. Odświeżanie i automat akceptują ten układ; katalog roboczy automatu nadal musi być poza misją.
