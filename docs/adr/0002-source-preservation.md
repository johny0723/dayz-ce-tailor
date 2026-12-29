# Zachowanie źródeł obok modelu domeny

Status: przyjęty kierunek planu, 2026-12-14.

Przechowujemy niezmienne bajty źródeł oraz reprezentację dokumentów z pochodzeniem danych, równolegle do modelu domeny używanego w obliczeniach. Sam model domeny nie jest podstawą pełnej ponownej serializacji misji: nie zna wszystkich przyszłych rozszerzeń XML i konfiguracji modów, a utrata komentarzy albo nieznanych pól byłaby trudna do wykrycia przez użytkownika.

Niezmienione pliki zachowujemy bajtowo, a edytowane dokumenty modyfikujemy kontrolowanymi poprawkami. Koszt to bardziej złożony import i zapis oraz przechowywanie źródeł. W zamian otrzymujemy możliwość wyjaśnienia każdego wyniku, zachowania nieobsługiwanych danych i sprawdzenia, czy zewnętrzna misja zmieniła się przed wdrożeniem. Jeśli bezpieczna edycja dokumentu nie jest obsługiwana, zachowujemy go i zgłaszamy ograniczenie zamiast przepisywać stratnie.
