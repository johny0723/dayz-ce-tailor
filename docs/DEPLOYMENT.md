# Lokalny automat wdrożeń

Automat jest oddzielnym procesem tej samej aplikacji Electron. GUI może zostać zamknięte. Konfiguracja komputera jest zapisywana poza projektem w katalogu danych aplikacji; nie trafia do przenośnego ZIP ani do eksportu misji.

## Konfiguracja

### Rotacja przed restartami zewnętrznego serwera (0.2.6)

To domyślny tryb nowej konfiguracji. Nie wymaga EXE, RCON ani dostępu do programu restartującego serwer.

1. W ekonomii ustaw rodzinie łączny `nominal` i `min` oraz politykę **Losowy podział między warianty na restart**. Nowa pula otrzymuje ją domyślnie. Istniejące pule `split` możesz przełączyć zbiorczo przyciskiem w „Przedmioty i reguły”; wartości budżetów pozostają takie same.
2. Zapisz projekt. W „Wdrożenia lokalne” wskaż jego katalog, misję serwera i oddzielny katalog dziennika/kopii. Cel początkowo musi odpowiadać zaimportowanym źródłom.
3. Wybierz set bezpośrednio albo „Według harmonogramu setów”. W drugim przypadku rozstrzygany jest set na godzinę restartu, a nie wcześniejszego przygotowania.
4. Wpisz codzienne godziny, np. `00:00, 06:00, 12:00, 18:00`, strefę `Europe/Warsaw` oraz wyprzedzenie, np. 5 minut. W tym przykładzie przygotowanie nastąpi o 23:55 poprzedniego dnia, 05:55, 11:55 i 17:55. Sprawdzanie planu: co 5–30 sekund.
5. Zapisz harmonogram i uruchom automat rotacji. GUI można zamknąć. Przycisk zatrzymania w tym trybie kończy sam automat, bez zamykania serwera. Opcjonalny autostart Windows działa po zalogowaniu.

Każdy termin ma identyfikator z datą i godziną UTC. Losowanie i wybrany set są utrwalane przed zapisem XML. Odświeżenie, ponowienie po błędzie lub ponowny start automatu w tym samym oknie nie tworzą nowego losowania. Zmiany ustawień rodziny po utrwaleniu losowania obowiązują od następnego terminu. Przedziały przygotowania nie mogą na siebie nachodzić; wyprzedzenie wynosi 1–120 minut.

Budżet 2 przy 10 wariantach daje dwa różne warianty z `nominal=1`, a pozostałe osiem z `nominal=0`. `min` jest dzielone w tej samej kolejności, aby zachować `min <= nominal`. Przy budżecie większym od liczby wariantów każdy otrzymuje część całkowitą, a reszta trafia do wylosowanych wariantów. Polityka **Losowy wariant na cykl** przydziela natomiast cały budżet jednemu wariantowi. Losowanie może powtórzyć poprzedni skład. `fixed` i dotychczasowe `split` pozostają stałe.

W XML nadal występują osobne elementy `<type>` dla wszystkich klas; rodzina jest ustawieniem Atlasa, nie nowym formatem DayZ. Aktualizowane są aktywne pliki konfiguracji CE. Persistence, skrypty i nieznane zasoby pozostają nietknięte. Istniejące przedmioty nie znikają po rotacji: nominal 2 nie stanowi twardego wspólnego limitu rodziny w zapisanym świecie.

**Granice trybu:** konfiguracja jest podmieniana przed planowaną godziną, także podczas działania serwera. Atlas nie wykrywa faktycznego restartu ani nie potwierdza wczytania plików przez grę. Harmonogram zewnętrzny musi odpowiadać wpisanym godzinom. Podmiana jest atomowa dla pojedynczego pliku, nie dla całej misji; przedwczesny restart podczas zapisu wielu plików może odczytać niepełne wydanie. Do ścisłego powiązania zapisu ze startem służy kontroler zatrzymanego serwera opisany poniżej. Ostatnie 10 sekund przed terminem jest rezerwą: automat nie rozpoczyna wtedy kolejnych zapisów. Komputer i proces automatu muszą działać w oknie przygotowania; pominiętych terminów nie nadrabia się po restarcie.

Każda podmiana zachowuje dziennik, kopie przed/po i kontrolę hashy. Obca zmiana celu blokuje zapis. Przerwany zapis jest odzyskiwany tylko wewnątrz kolejnego dozwolonego okna; nieznana zawartość pliku pozostaje nietknięta. Stan `blocked` wymaga sprawdzenia przyczyny. Nie traktuj go jako potwierdzenia przygotowania konfiguracji. Po ręcznej zmianie celu przyjęcie nowej bazy wymaga reimportu i jawnego przyjęcia bazy w kontrolerze przy zatrzymanym serwerze.

Lokalny `agent.json` zachowuje wersję 1. Nowe pola: `rotationOnly: true`, opcjonalne `rotationSetId` (puste lub brak = harmonogram setów), `restartPlan: { timezone, times: ["00:00", "06:00"], leadMinutes: 5 }`. W tym trybie `process` nie jest wykonywany, a `restartOnSetChange` i `startOnLaunch` są ignorowane. Zmiana czasu: nieistniejąca godzina jest pomijana, powtórzona godzina daje dwa terminy o różnych identyfikatorach UTC.

Jeśli zmiana czasu skróci rzeczywisty odstęp między restartami poniżej podanego wyprzedzenia, początek następnej rotacji zostaje przesunięty co najmniej o minutę po poprzednim terminie. Nie podmienia się konfiguracji kolejnego cyklu w minucie poprzedniego restartu.

### Kontroler zatrzymanego serwera

1. Zapisz projekt i popraw błędy z diagnostyki. Automatyczne wdrożenie odrzuca źródła z błędami.
2. W „Wdrożenia lokalne” wskaż zapisany katalog projektu, istniejącą misję docelową zgodną z zaimportowaną wersją oraz oddzielny katalog dziennika/kopii.
3. Wskaż program serwera, katalog roboczy i argumenty jako tablicę JSON. Nie jest to pole komendy powłoki.
4. Wskaż program łagodnego zamknięcia i jego argumenty, np. własnego klienta RCON. Dobierz je do używanego kontrolera. Hasła pozostają w lokalnej konfiguracji, nie w projekcie.
5. Zapisz konfigurację i uruchom automat. Oddzielnie możesz zlecić wybrany set albo wybór z harmonogramu.

Kontroler zarządza procesem, który sam uruchomił. Do zapisu potrzebuje zakończenia tego procesu i potwierdzenia przez systemowy spis procesów, że nie działa wskazany program serwera. Błąd spisu, brak odpowiedzi RCON lub przekroczenie czasu zamknięcia blokuje zapis i kolejny start. Nie ma wymuszonego zabijania procesu produkcyjnego.

Pierwsza integracja wymaga wyłącznego zarządzania danym plikiem EXE: inne uruchomienie tego samego programu blokuje zapis, także gdy jest to inna instancja. Po awarii automatu działający proces nie jest automatycznie przejmowany. Trzeba doprowadzić do potwierdzonego zatrzymania i odzyskać stan. To świadome ograniczenie adaptera, nie gwarancja obsługi każdego panelu hostingowego.

## Cykl

Start jest potwierdzany dopiero po minimalnym czasie działania i pozytywnym sprawdzeniu PID w systemie. Domyślna próba wymaga przetrwania jednej sekundy, z limitem 30 sekund; nie jest dowodem gotowości sesji gry. W rozwijanej sekcji „Potwierdzenie gotowości serwera” można wskazać program sprawdzający rzeczywistą gotowość wybranej instancji, np. własne zapytanie RCON. Kod 0 oznacza gotowość, inne wyniki są ponawiane do limitu czasu. Program musi wykonywać sprawdzenie, nie uruchamiać kolejnego serwera. Błąd lub przekroczenie limitu nie zapisuje potwierdzenia zakończonego restartu; działający proces pozostaje do łagodnego zatrzymania.

Opcjonalne `process.startup` zawiera `timeoutMs` (1000–600000), `minUptimeMs` (100–timeoutMs) i `probe` (`executable`, `args`). Zmiana tych ustawień nie trafia do przenośnego projektu.

- Materializacja i walidacja wydania przed żądaniem zatrzymania.
- Potwierdzenie zatrzymania, potem ponowny wybór setu właściwego dla rzeczywistego czasu przed startem.
- Weryfikacja hashy celu względem źródeł lub ostatniego wdrożenia.
- Trwałe kopie bajtów przed/po i plan zapisany przed pierwszą podmianą.
- Podmiany plików przez lokalne pliki tymczasowe z weryfikacją. Blokada obejmuje cały zarządzany cykl aż do startu.
- Zatwierdzenie konfiguracji i dopiero wtedy start procesu. Ten sam zakończony identyfikator cyklu nie wykonuje ponownie zatrzymania i startu.

Wybór setu jest sprawdzany również po instalacji, tuż przed przekazaniem startu kontrolerowi. Jeżeli w czasie zapisu minęła granica harmonogramu, serwer pozostaje zatrzymany, a cykl zgłasza błąd zamiast uruchomić stary set. Rozpocznij nowy cykl dla aktualnego wyboru; automat z włączonym restartem przy zmianie setu ponownie ocenia plan w następnej iteracji.

Zarządzane są rozpoznane aktywne pliki CE z misji. Pozostałe zasoby, skrypty i `storage_*` nie są podmieniane. Pełny eksport wydania jest osobną operacją do nowego katalogu.

## Odzyskiwanie i obce zmiany

Niekompletny dziennik przy zatrzymanym serwerze odtwarza bajty sprzed operacji. Po przerwaniu procesu stan każdego pliku jest rozpoznawany po hashu, nie wyłącznie po ostatnio zapisanym liczniku. Jeśli plik ma trzecią, obcą zawartość, odzyskiwanie jest blokowane zamiast ją kasować. Ręczna zmiana celu wymaga ponownego importu do projektu. Przycisk „Przyjmij ponownie zaimportowaną konfigurację celu” ustawia nową bazę wyłącznie wtedy, gdy wszystkie zarządzane pliki odpowiadają nowemu snapshotowi i nie ma niedokończonej operacji. Nie nadpisuje plików CE.

Zatwierdzony dziennik potrafi odtworzyć brakującą metadaną ostatniego wydania. Rzadki przypadek awarii po uruchomieniu procesu, ale przed zapisaniem potwierdzenia startu, może wymagać ręcznej kontroli: nowy automat nie uzna obcego procesu za bezpiecznie przejęty. Nie deklarujemy pełnego, bezobsługowego odzyskiwania stanu procesu przy każdej awarii.

## Harmonogram, autostart i CLI

Opcja restartu przy zmianie setu jest oddzielna od uruchamiania serwera po starcie automatu. Luki i konflikty nie wybierają losowego setu. Po błędzie automat pokazuje stan blokady; nie raportuje wdrożenia jako udanego.

Zainstalowana wersja Windows może dodać skrót automatu do autostartu bieżącego użytkownika. Uruchomienie następuje po zalogowaniu; to nie usługa uruchamiana przed logowaniem.

```powershell
# Zainstalowana aplikacja, bez GUI:
& 'X:\CE Tailor\CE Tailor.exe' --agent 'X:\lokalne-ustawienia\agent.json'

# Środowisko developerskie / pojedyncza iteracja:
npm run analyze -- agent 'X:\lokalne-ustawienia\agent.json' --once
```

Konfiguracja `agent.json` ma wersję 1, pola `project`, `target`, `workspace`, `restartOnSetChange`, `startOnLaunch`, `pollSeconds` oraz `process`: `executable`, `args`, `cwd`, `stopTimeoutMs` i opcjonalne `shutdown` (`executable`, `args`). Ścieżki są bezwzględne. Nie umieszczaj tej konfiguracji w publicznym repozytorium, jeżeli argumenty programu zamknięcia zawierają dane dostępowe.

## Aktualizacja aplikacji

Opcjonalny aktualizator odczytuje manifest HTTPS dopiero po naciśnięciu przycisku. Manifest zawiera `product: "dayz-ce-tailor"`, `platform: "win32-x64"`, stabilną `version`, URL HTTPS instalatora, `size` w bajtach i `sha256`. Pobieranie sprawdza długość i hash przed publikacją pliku cache; przed uruchomieniem wykonywana jest kolejna kontrola. Uruchomienie instalatora jest osobną jawną operacją i jest blokowane podczas działania automatu.

Nie skonfigurowano publicznego kanału ani certyfikatu podpisu. Hash potwierdza zgodność z manifestem wybranego źródła, nie zastępuje podpisu wydawcy.
