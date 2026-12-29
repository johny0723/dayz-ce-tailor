# Wspólny rdzeń dla GUI i automatu

Status: przyjęty kierunek planu, 2026-12-14.

Analiza CE, rozstrzyganie setów i generowanie wydań mają działać w jednym niezależnym od GUI rdzeniu. Aplikacja desktopowa i automat przy serwerze korzystają z tych samych interfejsów oraz wersjonowanych kontraktów. Pozwala to zachować identyczną semantykę w podglądzie i podczas wdrożenia, a później dodać automat dla innego systemu bez odtwarzania logiki ekonomii. Początkowo realizujemy to w jednym projekcie kodu; osobne moduły nie oznaczają osobnych usług sieciowych.

Ciężkie zadania są wykonywane poza wątkiem GUI, a skutki zewnętrzne, zegar i zapis podaje się przez małe interfejsy. Kosztem jest konieczność jawnego wersjonowania komunikacji i serializowalnych wyników. Zyskiem jest testowanie tych samych operacji niezależnie od okien aplikacji i kontrolera restartów.
