# Pakiety terenu i katalogi klas

Pakiet to folder lub ZIP z `atlas-package.json` w katalogu głównym. ZIP może mieć jeden katalog nadrzędny. Wszystkie bajty pakietu są zapisywane w projekcie, a jego hash zależy od uporządkowanych ścieżek i zawartości. Aktualizacja wymaga jawnego ponownego dołączenia pakietu o tym samym `id`.

## Teren

```json
{
  "format": 1,
  "id": "my-terrain",
  "kind": "terrain",
  "name": "Mój teren",
  "revision": "commit-or-content-hash",
  "gameVersion": "wersja źródłowej instalacji",
  "terrain": "world-name",
  "source": "pochodzenie i wersja danych",
  "license": "warunki użycia zasobów",
  "entries": [
    { "path": "ce/mapgroupproto.xml", "logicalPath": "mapgroupproto.xml" },
    { "path": "ce/cfglimitsdefinition.xml", "logicalPath": "cfglimitsdefinition.xml" },
    { "path": "ce/areaflags.map", "logicalPath": "areaflags.map" }
  ]
}
```

`entries` mapuje plik pakietu na nazwę dokumentu używaną przez misję. Jeśli misja ma taki dokument, cały lokalny dokument ma pierwszeństwo. Nie łączymy na ślepo dwóch list prototypów ani definicji. W projekcie może być jeden aktywny pakiet terenu. Źródła pakietu są tylko do odczytu i nie są dopisywane do eksportu misji; edytowanie dziedziczonego dokumentu wymaga najpierw świadomego dodania jego wersji do misji i ponownego importu.

Przygotowanie pakietu z własnych plików CE:

```powershell
npm run package:terrain -- 'X:\world\ce' 'X:\nowy-pakiet' 'world-name' 'wersja-gry' 'pochodzenie' 'licencja'
```

Skrypt nie zmienia źródła, zapisuje nowy katalog, liczy rewizję z zawartości i wymaga jawnego pochodzenia/licencji. Wersja „local-installed-version-not-recorded” może opisywać nieustaloną instalację testową, ale nie jest potwierdzeniem zgodności z konkretnym buildem gry. Zasobów gry nie redystrybuujemy automatycznie z aplikacją.

## Katalog klas

Manifest:

```json
{
  "format": 1,
  "id": "my-mod-classes",
  "kind": "catalog",
  "name": "Klasy mojego moda",
  "revision": "v1",
  "gameVersion": "wersja danych",
  "source": "eksport katalogu moda",
  "license": "warunki autora",
  "entries": [],
  "catalog": "classes.json"
}
```

`classes.json`:

```json
[
  { "name": "Item_Black", "parent": "Item_Base", "equivalence": "reviewed-item-family-v1" },
  { "name": "Item_Green", "parent": "Item_Base", "equivalence": "reviewed-item-family-v1" }
]
```

Katalog nie włącza wpisów CE ani nominal. `parent` jest metadaną dziedziczenia, a nie dowodem mechanicznej równoważności. `equivalence` jest deklaracją katalogu pokazywaną jako propozycja do przyjęcia przez użytkownika. Samo rozpoznanie nowej skórki nie zwiększa puli. Ręczne wykluczenia zachowują pierwszeństwo; wykrywanie członków rodziny i automatyczne włączanie ich do konkretnej puli mają oddzielne przełączniki.

## Projekt i migracja

Format projektu v2 przechowuje źródła misji i pakietów w magazynie SHA-256. Starszy v1 otwierany jest bez zmiany bazy. Przy pierwszym zapisie powstaje `project.v1.backup.sqlite`, a transakcja aktualizuje format do v2. Bloby nie są usuwane podczas migracji. Starsza aplikacja 0.1 odrzuci bazę v2 zamiast omyłkowo wyeksportować zasoby pakietu jako pliki misji.

Archiwum projektu zawiera spójną kopię `project.sqlite` i wymagane `objects/<sha256>`. Otwieranie odbywa się w prywatnym katalogu tymczasowym z walidacją ścieżek, rozmiarów i hashy. Lokalne cele wdrożeń, polecenia zamknięcia i dane dostępowe nie są częścią tego archiwum.
