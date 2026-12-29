> **AI slop** 🤖 — projekt powstał z dużym udziałem AI.

# CE Tailor

**Edytor rotacji lootu dla administratorów serwerów DayZ** · Windows x64

[Pobierz instalator](https://github.com/johny0723/dayz-ce-tailor/releases/latest) · [Historia wydań](https://github.com/johny0723/dayz-ce-tailor/releases) · [Dokumentacja rotacji](docs/ROTATION_WORKSPACE.md)

Chcesz, żeby po każdym restarcie na serwerze pojawiały się inne warianty tego samego przedmiotu? W CE Tailor łączysz klasy z `types.xml` w rodzinę, ustalasz wspólne wartości **nominal** i **min**, a potem wybierasz sposób ich podziału.

### Przykład rotacji

Trzy kolory jednej kurtki mają razem **nominal 12** i **min 6**. Każda para w tabeli oznacza nominal / min dla jednego cyklu.

| Tryb | Zielona | Czarna | Beżowa |
| --- | ---: | ---: | ---: |
| Równy podział | 4 / 2 | 4 / 2 | 4 / 2 |
| Losowy podział | 7 / 3 | 3 / 2 | 2 / 1 |
| Jeden losowy wariant | 0 / 0 | 12 / 6 | 0 / 0 |

W edytorze możesz przelosować podgląd, wykluczyć wybrane kolory lub na stałe wskazać jeden wariant. Automat zapisuje XML według harmonogramu przed restartem serwera.

## Instalacja i aktualizacje

Pobierz instalator EXE z [najnowszego wydania](https://github.com/johny0723/dayz-ce-tailor/releases/latest). Od wersji 0.2.9 wybierz **Projekt → Check updates**, aby sprawdzić dostępność nowej wersji. Kliknij **Pobierz**, a po zapisaniu pracy wybierz **Zainstaluj i uruchom ponownie**. Aplikacja sama nie sprawdza aktualizacji przy starcie.

## Uruchomienie

Do rozwijania i budowania: Node.js 24+ z npm, Windows x64.

```powershell
npm ci
npm run build
npm start
```

Instalator Windows: `npm run dist`. Wersja bez instalacji: `npm run pack`. Build nie wymaga uruchamiania serwera ani dostępu do misji.

## Rodziny i klasy

1. Otwórz istniejący projekt albo wybierz folder misji, aby utworzyć nowy. Aplikacja tworzy konfigurację rotacji automatycznie.
2. Wyszukaj rodzinę lub klasę. **Nominal i min przy rodzinie oznaczają sumę wszystkich dopuszczonych wariantów.** Przy pojedynczej klasie to jej własne wartości.
3. Wybierz sposób podziału: losowy podział, jeden losowy wariant, równy podział albo stały wariant.
4. Panel po prawej pokazuje przykładowy rozdział wartości. Przelosowanie podglądu nie zmienia projektu ani plików misji.
5. Odznacz warianty, które nie powinny brać udziału w rotacji. Dostaną 0/0, a łączny budżet rodziny pozostanie ten sam.
6. „Znajdź rodziny” proponuje grupy na podstawie nazw. Zaznaczenie kilku pozycji i „Połącz w rodzinę” pozwala utworzyć własne grupowanie. Sumy nominal/min są zachowywane w każdej zapisanej konfiguracji.

Lifetime, restock, ilość zawartości, koszt, baza spawnu i flagi są dostępne po rozwinięciu „Wspólny setup i parametry”. Dla rodzin wspólna baza kopiuje category/tag/usage/value/flags. Zmiana liczb poza nominal/min ustawia wspólną wartość dla wariantów rodziny.

## Zapis projektu

Katalog wybierasz **raz, przy pierwszym zapisie nowego projektu**. Późniejsze zmiany zapisują się automatycznie do tego samego katalogu. `Ctrl+S` zapisuje od razu; `Ctrl+Shift+S` lub **Projekt → Zapisz jako…** zapisuje kopię w innym katalogu. Aplikacja otwiera ostatni zapisany projekt przy kolejnym uruchomieniu.

Zapis projektu nie aktualizuje XML misji. To osobna czynność automatu rotacji. Źródła projektu są zachowane jako niezmienny snapshot.

### Projekt razem z misją w Git

Przy pierwszym zapisie lub przez **Projekt → Zapisz jako…** wskaż folder misji. Aplikacja zapisze projekt w podkatalogu `.dayz-ce-tailor/`:

```text
thelastalive.chernarusplus/
  db/types.xml
  cfgeconomycore.xml
  .dayz-ce-tailor/
    .gitattributes
    project.sqlite
    objects/
```

Dodaj do Git **cały katalog `.dayz-ce-tailor/`**, razem z `objects/` i `.gitattributes` (chroni bajty źródeł przed konwersją końców linii przez Git). Po sklonowaniu lub przeniesieniu misji wybierz **Otwórz projekt** i wskaż folder misji albo jej `.dayz-ce-tailor/`. Powiązanie ze źródłową misją jest rozpoznawane z położenia katalogu, także na innym komputerze. Ponowny import i odświeżanie pomijają dane projektu; nie trafiają one do XML ani eksportu misji.

Możesz nadal zapisywać projekty w osobnych katalogach. Wewnątrz misji obsługiwany jest wyłącznie dedykowany `.dayz-ce-tailor/`. Kopie i dzienniki działającego automatu pozostają poza misją. Po przeniesieniu na inny komputer uruchom harmonogram w aplikacji na tym komputerze.

## Harmonogram rotacji

1. Otwórz **Harmonogram rotacji**. Projekt jest już wybrany; folder misji jest uzupełniany z powiązania projektu albo wcześniejszej konfiguracji.
2. Podaj codzienne godziny restartów, strefę czasową i wyprzedzenie zapisu.
3. Sprawdź najbliższy termin zapisu XML i restart, na który zostanie przygotowany.
4. Kliknij **Uruchom rotację**. Ustawienia harmonogramu oraz niezapisany projekt zostaną wcześniej zapisane. Katalog kopii i dziennika jest dobierany automatycznie.
5. Okno można zamknąć. Komputer i proces automatu muszą działać przed restartem.

**Zastosuj teraz** w sekcji misji docelowej zapisuje wybraną konfigurację do XML od razu, bez ustawiania godzin restartów. Najpierw zapisuje niezapisany projekt. Każde zastosowanie tworzy nowy cykl losowania dla trybów losowych; tryby stałe zachowują podział. Budżety i wykluczenia są respektowane. Automat musi być zatrzymany. Operacja korzysta z tych samych kopii, dziennika i kontroli hashy; nie uruchamia ani nie zatrzymuje serwera. Zmiany zostaną wczytane przy następnym uruchomieniu serwera.

Przycisk „Wstaw dwa bliskie terminy testowe” ustawia godziny w formularzu; sam nie uruchamia automatu. Są to codzienne terminy — po teście zatrzymaj automat lub ustaw właściwe godziny serwera.

CE Tailor przygotowuje XML, a serwer restartuje obecny program administratora. Nie potwierdza faktycznego restartu ani wczytania plików przez grę. Podział zachowuje sumy konfiguracji, ale nie tworzy wspólnego licznika CE ani twardego limitu rodziny w świecie. Istniejące przedmioty pozostają w persistence. Losowanie może powtórzyć poprzedni skład.

Każdy zapis korzysta z kopii, dziennika i kontroli hashy. Obca zmiana plików blokuje nadpisanie. Szczegóły mechanizmu: [DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Plik rotacji i Git

W misji z lokalnym `cfgeconomycore.xml` pierwsze **Zastosuj teraz** lub pierwsza rotacja dodaje ostatni wpis CE dla pliku `ce-tailor-runtime/types.xml` i regułę `/ce-tailor-runtime/` w lokalnym `.gitignore`. Zatwierdź jednorazowe zmiany konfiguracji. Bieżące wartości w bazowych types są zachowywane również przy pierwszym zapisie.

Każdy cykl zastępuje cały plik wynikowy. Zawiera pola liczbowe reguł i budżety klas, także zera. Filtry, usage i flagi pochodzą z aktualnych źródeł każdej klasy, również w rodzinach ze wspólnym profilem. Po klonowaniu repozytorium kliknij **Zastosuj teraz** przed pierwszym startem serwera, aby odtworzyć ignorowany plik. Import Tailora pokazuje bazę bez ostatniego losowania. W projektach bez lokalnego core działa dotychczasowy zapis bezpośredni.

## Stan i historia rotacji

Kliknij ołówek przy nazwie projektu. Enter zatwierdza nazwę, Esc anuluje. Po pierwszym zapisie projektu zmiany zapisują się automatycznie.

Na Windows zamknięcie okna ukrywa je w zasobniku. Kliknięcie zegara otwiera okno, prawy przycisk pokazuje stan i polecenie zatrzymania rotacji. Automat działa jako oddzielny proces. Aby zakończyć wszystko, zatrzymaj rotację, poczekaj na stan „Zatrzymany” i zamknij CE Tailor z menu zasobnika.

W **Harmonogramie rotacji** porównaj ostatni sygnał automatu, faktyczny zapis XML i godzinę restartu. „Brak sygnału” oznacza, że proces jest obecny, ale od ostatniego raportu upłynęło ponad 30 sekund lub trzy okresy sprawdzania, zależnie od tego, co trwa dłużej. „Zapis zablokowany” pokazuje komunikat błędu. Historia zawiera do 50 ostatnich wpisów. Pełne wpisy zapisują się w folderze kopii jako `events.jsonl` i jedna starsza część `events.jsonl.1` po przekroczeniu 1 MiB. Szczegóły zapisu zawierają folder misji, cykl i identyfikator wydania XML.

## Sprawdzenie

```powershell
npm test
npm run check
npm run test:desktop
```

Test desktopowy uruchamia ukryty Electron z osobnym profilem. Sprawdza pierwszy zapis, autosave i Ctrl+S bez kolejnych dialogów, jawny „Zapisz jako”, przywracanie projektu, tworzenie rodzin, budżety, wykluczenia oraz rzeczywisty zapis automatu na izolowanej misji. Do kontroli gęstości interfejsu może otworzyć `projects/TLA` tylko do odczytu. Artefakty: `.artifacts/rotation-workspace-*`.

Format projektu SQLite v2 i istniejące konfiguracje są zachowane. Podstawowe operacje CLI oraz wcześniejsza dokumentacja architektury pozostają w repozytorium. Aktualny zakres UX opisuje [ROTATION_WORKSPACE.md](docs/ROTATION_WORKSPACE.md).

## Publikacja wydania

Na Windows z zalogowanym GitHub CLI i prawami zapisu do repozytorium wykonaj po testach:

```powershell
npm version patch --no-git-tag-version
npm run release
```

Skrypt buduje instalator z lokalnych plików i publikuje EXE, mapę bloków oraz `latest.yml`. Zmiany kodu i numeru wersji wymagają osobnego commita.

## Autorzy zasobów

Mapy referencyjne Chernarus, Enoch i Sakhal pochodzą z DayZ Central Economy firmy Bohemia Interactive. [Źródło i warunki licencji ADPL-SA](public/cetool/ATTRIBUTION.txt).
