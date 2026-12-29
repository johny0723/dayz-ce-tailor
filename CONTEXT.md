# dayz-ce-tailor — słownik domeny

Wspólne znaczenie pojęć używanych w planie i przyszłej aplikacji.

## Konfiguracja

**Projekt**:
Zbiór danych i ustawień służących zarządzaniu ekonomią wybranej misji, jej setami i miejscami wdrożenia.

**Misja**:
Konfiguracja rozgrywki serwera DayZ, powiązana z terenem i mogąca korzystać z danych terenu oraz modów.

**Źródło**:
Dokument lub pakiet danych zawierający definicje używane do odtworzenia ekonomii misji.

**Wersja źródeł**:
Utrwalony stan źródeł będący podstawą konkretnej analizy lub wygenerowanej konfiguracji.

**Definicja**:
Zapis ustawień lub właściwości obiektu w jednym określonym źródle.

**Konfiguracja efektywna**:
Rozstrzygnięte ustawienia, które wynikają ze źródeł oraz reguł wybranego setu przy przyjętej wersji semantyki DayZ.

**Set**:
Nazwany przez użytkownika zestaw reguł i ustawień ekonomii, oparty na określonej wersji źródeł.
_Unikaj_: nazw setów narzuconych przez aplikację, używania nazwy setu jako reguły harmonogramu.

**Reguła**:
Deklaracja określająca, jakie przedmioty lub grupy obejmuje zmiana i jakie ustawienia mają otrzymać.

**Rodzina wariantów**:
Przedmioty uznane za warianty tego samego odpowiednika bazowego; pokrewieństwo nie oznacza wspólnego licznika w silniku DayZ.

**Pula**:
Budżet i polityka generowania spawnu dla wybranego zbioru przedmiotów.
_Unikaj_: utożsamiania puli narzędzia ze wspólnym licznikiem CE w grze.

## Przestrzeń i analiza

**Instancja grupy**:
Konkretne umieszczenie grupy obiektów w świecie, opisane pozycją, obrotem i kontekstem spawnu.

**Prototyp grupy**:
Definicja struktury grupy, jej kontenerów, punktów i ograniczeń spawnu.

**Punkt spawnu**:
Zdefiniowane lokalne miejsce lub przestrzeń dopuszczająca umieszczenie lootu zgodnie z ograniczeniami prototypu.

**Pojemność konfiguracyjna**:
Liczba przedmiotów dopuszczana przez rozpoznane limity grup i kontenerów; nie jest gwarancją fizycznego umieszczenia tylu przedmiotów przez silnik.

**Dopuszczone miejsce spawnu**:
Miejsce spełniające rozpoznane warunki danego sposobu spawnu przedmiotu.

**Droga spawnu**:
Łańcuch zależności prowadzący do pojawienia się przedmiotu, np. zwykły loot, wydarzenie, dispatch, wyposażenie, zawartość lub klaster.

**Zapełnienie zmierzone**:
Zajętość zdefiniowanej pojemności ustalona z danych serwera dla określonej chwili i zakresu obserwacji.

**Zapełnienie oszacowane**:
Wynik modelu zajętości przy jawnych założeniach, bez gwarancji zgodności z aktualnym stanem serwera.

**Prawdopodobieństwo**:
Szansa precyzyjnie określonego zdarzenia w danym kontekście i przedziale czasu lub losowania.
_Unikaj_: pojedynczej, niezdefiniowanej „szansy spawnu”.

**Pokrycie analizy**:
Zakres źródeł i dróg spawnu, które zostały rozpoznane i uwzględnione w wyniku.

**Problem**:
Wykryta nieprawidłowość, niejednoznaczność lub brak danych wraz z opisem wpływu na analizę albo wdrożenie.

## Harmonogram i serwer

**Harmonogram**:
Deklaracja dni, godzin, zakresów dat i priorytetów określających obowiązywanie setów w wybranej strefie czasowej.

**Wydanie**:
Utrwalony komplet wygenerowanych plików konfiguracji wraz z informacją, z jakich źródeł i reguł powstał.

**Wdrożenie**:
Zainstalowanie określonego wydania w docelowej misji podczas uzgodnionego cyklu zatrzymania i uruchomienia serwera.

**Obserwacja serwera**:
Pomiar stanu lub zdarzenia z działającej gry wraz z czasem i zakresem zbierania danych.
