# Scenariusze użytkownika do odbioru przepływu

Zapisano 2026-12-15 na podstawie rozmowy. Dokument zachowuje wymagania użytkownika; nie oznacza ich zaimplementowania ani zaliczenia.

## Warunek rozpoczęcia

Użytkownik zastrzegł: **„TYLKO JEŚLI SKOŃCZYŁEŚ WSZYSTKO”**. Dopiero po zakończeniu bieżącej roadmapy należy przejść cały przepływ z perspektywy mało zaawansowanego administratora, ocenić wygodę, zaproponować poprawki i wymyślić dodatkowe use case. Sam zapis scenariuszy jest zlecony już teraz. Do tego czasu kontynuujemy otwarte prace roadmapy.

## 1. Trzy warianty i tygodniowy harmonogram

**Aktualizacja organizacyjna z 2026-12-15:** użytkownik następnie zlecił równoległy audyt tych scenariuszy innemu testerowi. Audyt może odbywać się równocześnie z dalszą implementacją roadmapy przez głównego agenta. Pierwotny warunek powyżej zachowano jako historię ustaleń; wyniki audytu są prowadzone osobno w `USER_SCENARIOS_REVIEW.md`.

Administrator chce bez ręcznego liczenia każdego wpisu utworzyć i przypisać do różnych dni i godzin:

| Wariant | Oczekiwane ustawienie względem pierwszego |
| --- | --- |
| Domyślny | Oryginalne ilości przedmiotów |
| Uboższy | 20% mniej przedmiotów |
| Więcej broni | Tylko broni jest o 10% więcej; pozostałe przedmioty zachowują ustawienia pierwszego wariantu |

Nazwy wariantów i konkretne okna czasu użytkownik wybiera sam. Nie podano godzin ani polityki zaokrąglania — trzeba ocenić ich zrozumiałość podczas późniejszego odbioru, bez dopisywania teraz rzekomych ustaleń.

## 2. Rzadkie bronie i różne tekstury

We wszystkich wariantach ma pozostać tylko 1 sztuka M4A1 oraz AK74, ale każdy wariant ma wybierać losową teksturę. To wyjątek od zbiorczych zmian ilości.

Podczas odbioru trzeba jasno rozróżnić budżet konfiguracji od gwarancji rzeczywistej liczby broni w świecie, ekwipunku i persistence. Nie uznawać nominal=1 za dowód twardego limitu rodziny. Nie ustalono szczegółów losowania ani zachowania istniejących skórek po zmianie wariantu. Źródłowe sformułowanie użytkownika: „tylko 1 sztukę M4A1 oraz AK74”.

Doprecyzowanie użytkownika podczas odbioru 2026-12-15: warianty rodziny mają korzystać ze **wspólnej reguły spawnu pochodzącej z wybranego wariantu bazowego**, np. `M4A1`. Różne ustawienia dróg spawnu skórek nie są powodem odrzucenia tego wymagania; aplikacja ma umożliwić ich ujednolicenie według wskazanej bazy. To uzgodnione zachowanie docelowe, jeszcze niezaimplementowane. Nie uzgodniono w ten sposób twardego limitu broni w persistence.

## 3. Globalne wykluczenie koloru

Po dodaniu około 300 rodzin administrator chce jednym ustawieniem wykluczyć np. sufiks `_White` we wszystkich rodzinach i wariantach. Reguła ma dać się zapisać nawet wtedy, gdy taki kolor aktualnie nie występuje, aby obejmowała również później dodane warianty. Administrator nie chce edytować każdej rodziny osobno.

## 4. Masowe dodawanie rodzin

Ręczne dodanie 300 rodzin przez kolejne kliknięcia było męczące. Późniejszy odbiór ma sprawdzić, czy istnieje zrozumiały sposób pracy zbiorczej oraz kontroli proponowanych i potwierdzonych rodzin, z zachowaniem wyjątków administratora.

## 5. Czytelna mapa miejsc dla przedmiotu

Administrator chce łatwo wskazać przedmiot i zobaczyć, gdzie może się pojawiać. Obecna mapa jest dla niego mało czytelna. Oczekuje podkładu satelitarnego oraz wyraźnych żółtych i czerwonych oznaczeń. Dokładnego znaczenia kolorów nie określono; legenda i rozróżnienie potencjalnego miejsca od pomiaru spawnu wymagają oceny w późniejszym odbiorze. Pochodzenie, licencja i zgodność współrzędnych podkładu muszą być jawne.

## 6. Sterowanie wykresem i porównanie wariantów

W którymś miejscu przepływu administrator chciałby zmieniać ustawienia za pomocą wykresu, np. przy porównaniu setów obok siebie. Nie wskazano konkretnego rodzaju wykresu ani interakcji.

To późniejsze życzenie zmienia wcześniejsze ograniczenie produktu, które wykluczało porównywanie setów. Zmiana jest zachowana jako wymaganie do etapu po spełnieniu powyższego warunku; nie dopisujemy jej wstecz jako zaliczonej funkcji bieżącej roadmapy.

## Kolejny odbiór

Na bezpośrednie polecenie użytkownika 2026-12-15 przeprowadzono wstępny odbiór obecnej wersji, mimo nadal otwartych kryteriów roadmapy. [Wyniki, przeszkody, propozycje poprawek i dodatkowe scenariusze](USER_SCENARIOS_REVIEW.md). Żaden z sześciu scenariuszy nie został zaliczony w całości. Ten przegląd nie oznacza ukończenia roadmapy ani odbioru gotowego produktu; po poprawkach trzeba powtórzyć cały przepływ.
