> **AI slop** 🤖

# CE Tailor

CE Tailor pozwala administratorom serwerów DayZ zmieniać warianty lootu przed restartami bez ręcznego edytowania XML. Ustalasz wspólną pulę przedmiotów, a aplikacja rozdziela ją między wybrane warianty.

**Windows x64** · [Pobierz najnowszą wersję](https://github.com/johny0723/dayz-ce-tailor/releases/latest) · [Poradnik](docs/GUIDE.md)

## Możliwości

- **Rodziny przedmiotów** — wyszukuj klasy, korzystaj z proponowanych grup lub twórz własne.
- **Rotacja** — rozdzielaj `nominal` i `min` równo lub losowo. Możesz też wybrać jeden wariant na stałe albo losować go przed restartem.
- **Podgląd** — wykluczaj warianty i sprawdzaj wyniki kolejnych losowań bez zapisywania zmian w misji.
- **Harmonogram** — zaplanuj zapis XML przed restartami, przeglądaj historię rotacji i kopie zapasowe.

## Instalacja i pierwszy start

1. Pobierz instalator EXE z [GitHub Releases](https://github.com/johny0723/dayz-ce-tailor/releases/latest) i zainstaluj aplikację na komputerze z dostępem do misji.
2. Wybierz **Projekt → Nowy projekt z misji**, wskaż folder misji i ustaw reguły rotacji.
3. Sprawdź podgląd. W **Harmonogramie rotacji** ustaw godziny restartów, strefę czasową i wyprzedzenie zapisu.
4. Kliknij **Uruchom rotację**. Możesz zamknąć okno aplikacji. Komputer i proces rotacji muszą działać w chwili zapisu.

**Aktualizacje** sprawdzisz ręcznie przyciskiem **Check updates** obok numeru wersji. Po zatwierdzeniu aplikacja pobierze i zainstaluje aktualizację, a następnie uruchomi się ponownie.

## Uruchomienie ze źródeł

Na Windows x64 z Node.js 24 i npm wykonaj w katalogu projektu:

```powershell
npm ci
npm run build
npm start
```

## Kontakt i licencja

Projekt rozwija [johny0723](https://github.com/johny0723). Błędy i propozycje zmian zgłaszaj w [GitHub Issues](https://github.com/johny0723/dayz-ce-tailor/issues).

### 🤖 AI Slop License

Kod na [licencji MIT](LICENSE). Możesz go używać, przerabiać i sprzedawać, zachowując informację o prawach autorskich i treść licencji w kopiach lub istotnych częściach kodu.

> Jeśli po restarcie cały serwer znajdzie tylko lewe kalosze, AI twierdzi, że u niego działa.

Mapy referencyjne Bohemia Interactive są objęte [licencją ADPL-SA](public/cetool/ATTRIBUTION.txt).
