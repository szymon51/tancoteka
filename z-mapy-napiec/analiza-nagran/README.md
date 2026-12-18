# Analiza nagrań tańca — przeniesiona z „Mapy napięć”

Zakładka „7 Analiza” z aplikacji Mapa napięć (repo `mapa-napiec`), przeniesiona tutaj w całości. **Nie jest jeszcze podłączona do `index.html` Tańcoteki** — to kod źródłowy do integracji (Tańcoteka ma już własną „Analizę ruchu”, więc trzeba zdecydować, co połączyć).

## Co robi
- Wczytuje nagranie (plik / nagranie z telefonu), wybiera klatki kluczowe, wykrywa sylwetkę (MediaPipe Pose Landmarker) i rysuje szkielet.
- Liczy kąty w czasie (kolana, biodra, barki, tułów), wykres przebiegu, asymetrię L/P (wyłączana przy ujęciu z boku).
- Ocena techniki przez Claude: klatki + liczby → błędy z numerem klatki, dlaczego, jak poprawić, sugerowane ćwiczenie.
- Historia analiz (localStorage `mapa-analizy`, w artefakcie baza `data/users/<uid>/lists/analizy`).

## Pliki
- `analyze.js` — moduł `createAnalysis({ KB, getV, rerender, note })` zwraca `{ html, after, click, handle, change, input }`.
- `pose.js` — ładowanie MediaPipe (`getLandmarker`) i pary punktów szkieletu (`BONES`). Ścieżki do wasm/modelu trzeba podmienić na `vendor/mediapipe/...` Tańcoteki.
- `analiza.css` — style zakładki (korzysta też z ogólnych klas: `.chip`, `.mini`, `.go`, `.row`, `.small`, `.warn`, `.stage`, `.filebtn`, `.dsum`, `.bar`, `.ai`).

## Zależności z Mapy napięć (do zastąpienia przy integracji)
- `KB.dance.ex`, `KB.exByName`, `KB.mistakes` — nazwy ćwiczeń i częstych błędów (dance.js, exercises.js, mistakes.js w `mapa-napiec`); używane do podpowiedzi „Ćwiczenie” / „Częsty błąd”.
- `getV()` — przeglądarka modelu 3D (pokazywanie błędu na modelu); bez niej przyciski ćwiczeń można ukryć.
- `window.claude.use('sample' | 'db' | 'user')` — runtime artefaktu claude.ai. W Tańcotece odpowiednikiem jest własny klucz API (vendor/anthropic).
- Film webm z MediaRecorder ma czas trwania Infinity — kod przewija do 1e7, żeby go odczytać.
