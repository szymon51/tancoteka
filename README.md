# Tańcoteka

Biblioteka materiałów tanecznych z YouTube + śledzenie postępów i plan treningów.

- **Biblioteka** – filmy i wycinki, własne tytuły, opisy, style, instruktorzy, kolekcje, komentarze z czasem, tempo 0.25–1×, lustro.
- **Figury PTT** – repertuar BASIC klas F, E, D (Młodzież + Dorośli 16+) z oficjalnego [wykazu figur PTT](https://taniec.pl/wp-content/uploads/2024/12/wykaz_figur_-obowiazujacy_od_01.09.2015r.pdf); widok zwiniętych kafelków Standard / Latin, status nauki, notatki, podpięte filmy.
- **Import zakładek Safari** – podgląd z automatycznym wyborem filmów tanecznych, przypisaniem stylów i figur; odrzucone są zapamiętywane.
- **Start** – przegląd: najbliższe treningi i turnieje, propozycje filmów, postęp figur, ostatnie notatki.
- **Analiza ruchu (beta)** – MediaPipe Pose (lokalnie, w vendor/mediapipe, licencja Apache 2.0): szkielet 3D z nagrania pary zawodowej, objaśnienia techniki dopasowane do tańca („dlaczego to wygląda dobrze”), kluczowe momenty, tempo muzyki, porównanie z własnym nagraniem (plan poprawy, strzałki korekt, przejście Ty → Wzorzec), postęp w figurach. Opcjonalny trener AI (Claude, własny klucz API, wysyłane tylko liczby; SDK w vendor/anthropic, Apache 2.0). Przycisk „🦴 Analizuj” przy filmie w bibliotece. Drugi tryb **„Solo: ocena techniki z klatek”** (`analiza-klatek.js`, przeniesiony z projektu Mapa napięć): Twoje nagranie solo → kąty w czasie, symetria L/P, stabilność w zatrzymaniach, kluczowe klatki; Claude ocenia technikę na wybranych klatkach (wysyłane są te klatki ze szkieletem i liczby, ten sam klucz API co trener). Historia ocen lokalnie (`tancoteka.klatki`).
- **Eksport i import** – Ustawienia → „Eksportuj wszystko (.zip)”: katalogi biblioteka (CSV, Markdown wg stylu, zakładki HTML), figury, plan (CSV + kalendarz .ics), notatki (Markdown wg stylu), wyniki, wzorce 3D i pełna kopia JSON. Import przyjmuje ten ZIP, kopię JSON, CSV z filmami albo dowolny plik z linkami YouTube (dane się łączą, nic nie jest kasowane).
- **Moje wyniki turniejowe** – wczytaj plik wyników PTT (Skating System / „Dokumentacja zbiorcza”); aplikacja lokalnie wyciąga tylko Twoje wyniki: miejsca, rundy, krzyżyki i noty każdego sędziego, statystyki sędziów. Pliku nie wysyła ani nie zapisuje, dane innych par są pomijane.
- **Notatki** – dziennik treningów (powiązany z kalendarzem po dacie) i zasady dla każdego stylu, z filtrami.
- **Plan treningów** – kalendarz miesięczny z turniejami PTT (baza.taniec.pl; aktualizacja: Ustawienia → wklej tabelę z bazy),  figury do pracy, ocena i notatki po treningu, statystyki.

Dane są w przeglądarce (localStorage). Kopia: „Import / kopia” → „Pobierz kopię”.
`figures.txt` – źródłowa lista figur (wbudowana w `index.html`).

## Telefon i synchronizacja
- iPhone: Safari → Udostępnij → Do ekranu początkowego (działa jak aplikacja, także offline).
- Synchronizacja: Ustawienia → podłącz prywatne repozytorium GitHub (np. `tancoteka-dane`) tokenem z uprawnieniem *Contents: read & write* tylko do tego repozytorium. Dane trafiają do pliku `tancoteka.json`; zmiany z obu urządzeń są łączone.
- Bez synchronizacji: kopia `.json` w iCloud Drive (Ustawienia → Pobierz / Wczytaj kopię).
