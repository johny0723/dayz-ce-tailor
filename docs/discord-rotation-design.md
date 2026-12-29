# Raporty rotacji na Discordzie

Propozycja dla dayz-ce-tailor. Administrator włącza raporty w Harmonogramie rotacji osobno dla każdej misji. Domyślnie po podłączeniu kanału raportujemy zmiany planu. Drugim przełącznikiem można włączyć raporty wdrożeń XML. Przycisk „Wyślij test” publikuje oznaczony komunikat po świadomym kliknięciu.

## Co zobaczy kanał

> **Chernarus · Zmieniono plan rotacji**
> Sobota, niedziela · 18:00–22:00 → 19:00–23:00 (Europe/Warsaw)
> Zestaw Leśny → Wojskowy · Priorytet 2
> Plan zapisany. Wdrożenie XML oczekuje.

Ostatnie zdanie o oczekiwaniu pokazujemy tylko wtedy, gdy automat rzeczywiście zaplanował zapis. W pozostałych przypadkach wystarczy „Plan zapisany”.

> **Chernarus · Zapisano XML**
> Zestaw Wojskowy · 19:00 · wydanie 42
> Tryb automatyczny

Raport wdrożenia potwierdza zakończony zapis plików. Uruchomienie konfiguracji przez serwer wymaga osobnego potwierdzenia.

## Kiedy powstaje raport

- Przy podłączeniu zapisz bieżący plan jako punkt odniesienia. Pierwsze podłączenie nie wysyła historii.
- Po udanym zapisie projektu porównaj utrwalony ProjectState.schedule z poprzednim zapisem. Obsłuż też zapis z innego widoku. Pomiń edycję formularza, podgląd i anulowanie. Grupuj zmiany jednego zapisu w jednym raporcie.
- Dopasuj ScheduleWindow po id. Pokaż dodanie, usunięcie lub różnice pól setId, days, start, end, priority, dateFrom i dateTo. Porównaj także timezone i fallback. Sortuj dni, zachowaj kolejność okien do oceny wpływu na wybór zestawu. Nazwy usuniętych zestawów odczytaj ze starego stanu. Przy zmianie strefy pokaż obie strefy.
- Po potwierdzonym wdrożeniu ręcznym lub automatycznym zgłoś wydanie, czas i zestaw. Pomiń heartbeat, powtórne sprawdzenie tego samego wydania i wycofany zapis.

## Integracja

Dodaj moduł lokalny z operacjami recordPlan(missionId, revision, state) oraz recordDeployment(missionId, release, mode). Proces zapisujący przekazuje dane po sukcesie. Osobny proces wysyłający pobiera wiadomości z trwałej kolejki poza misją. Dzięki temu niedostępność Discorda nie opóźnia rotacji.

Dla planu nadaj kolejny numer rewizji pod blokadą zapisu projektu. W jednej transakcji lokalnej zapisz punkt odniesienia i wiadomość. Klucz unikalny obejmuje misję, rodzaj i rewizję lub identyfikator wydania. Powrót A → B → A daje dwa raporty. Po awarii między zapisem projektu a aktualizacją kolejki porównaj aktualny stan z punktem odniesienia przy otwarciu. Można wtedy odzyskać łączną różnicę. Dla wdrożeń wykorzystaj potwierdzone wpisy z events.jsonl i jego poprzedniej części.

Proces desktopowy i automat współdzielą kolejkę. Tylko jeden nadawca przejmuje wiadomość na ograniczony czas. Zachowaj kolejność dla misji. Po odpowiedzi 2xx oznacz dostarczenie. Przy 429 odczekaj czas wskazany przez Discord, przy błędzie sieci lub 5xx ponawiaj z rosnącym odstępem do godziny. Po pięciu nieudanych próbach udostępnij ręczne ponowienie. Przy 401, 403 lub 404 wstrzymaj kanał i pokaż błąd w ustawieniach. Utrata odpowiedzi po przyjęciu wiadomości może spowodować duplikat. Umieść numer rewizji w raporcie.

## Ustawienia i prywatność

Przechowuj URL w magazynie poświadczeń Windows użytkownika uruchamiającego automat. W ustawieniach pokazuj stan połączenia i czas ostatniej wysyłki. Wyklucz URL z projektu, logów, eksportu i treści błędów. Akceptuj wyłącznie HTTPS na discord.com ze ścieżką /api/webhooks/{id}/{token}, bez przekierowań. Wyłącz wzmianki przez allowed_mentions.parse = []. Ogranicz treść do 1900 znaków, podając liczbę pominiętych zmian. Pomiń lokalne ścieżki. Po zmianie kanału wstrzymaj zaległe raporty do decyzji operatora.

## Kryteria odbioru

1. Zmiana dwóch okien i fallback w jednym zapisie daje jeden raport. Ponowny zapis bez zmian daje zero.
2. Zablokowany zapis XML daje zero potwierdzeń wdrożenia. Udana ponowna próba daje jedno.
3. Dwa procesy konkurujące o to samo wydanie tworzą jeden wpis. Restart podczas oczekiwania na 429 zachowuje termin ponowienia.
4. Test z atrapą Discorda sprawdza wzmianki, długie nazwy, brak sekretu w logach i działanie rotacji podczas awarii sieci.