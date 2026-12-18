// Analiza ruchu → tryb „Solo: ocena techniki z klatek” (przeniesione z Mapy napięć).
// Nagranie → poza w każdej klatce (MediaPipe, lokalnie) → kąty, symetria, stabilność, kluczowe klatki → ocena techniki przez Claude (własny klucz API).
const MP = new URL('vendor/mediapipe', location.href).href;
let landmarker = null, loading = null;
async function getLandmarker() {
  if (landmarker) return landmarker;
  loading ||= (async () => {
    const m = await import(MP + '/vision_bundle.mjs'), fs = await m.FilesetResolver.forVisionTasks(MP + '/wasm');
    const mk = (d) => m.PoseLandmarker.createFromOptions(fs, { baseOptions: { modelAssetPath: MP + '/pose_landmarker_full.task', delegate: d }, runningMode: 'IMAGE', numPoses: 1 });
    try { return await mk('GPU'); } catch { return await mk('CPU'); }
  })();
  try { landmarker = await loading; } catch (e) { loading = null; throw e; }
  return landmarker;
}
const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [27, 29], [29, 31], [27, 31], [24, 26], [26, 28], [28, 30], [30, 32], [28, 32], [0, 11], [0, 12]];
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ang = (a, b, c) => { if (!a || !b || !c) return null; const ux = a[0] - b[0], uy = a[1] - b[1], vx = c[0] - b[0], vy = c[1] - b[1]; const d = Math.hypot(ux, uy) * Math.hypot(vx, vy); return d ? Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / d))) * 180 / Math.PI : null; };
const mid = (a, b) => a && b ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : null;
const r0 = (x) => x == null ? null : Math.round(x);
const tfmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const STYLES = ['taniec towarzyski — standard', 'taniec towarzyski — latino', 'balet', 'jazz', 'taniec współczesny', 'hip-hop', 'heels / commercial', 'inny'];
const HIST = 'tancoteka.klatki';
const toB64 = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(blob); });
function parseJSON(t) { const m = String(t || '').match(/\{[\s\S]*\}/); if (!m) throw new Error('Brak JSON w odpowiedzi'); return JSON.parse(m[0]); }
// Kąty liczone w każdej klatce: [klucz, nazwa, para L/R].
const ANG = [
  ['knee', 'Kolano (wyprost = 180°)'], ['hip', 'Biodro: tułów–udo (wyprost = 180°)'], ['shoulder', 'Bark: ramię–tułów'], ['elbow', 'Łokieć (wyprost = 180°)'], ['ankle', 'Stopa: goleń–palce'],
];
const SOLO = [['split', 'Rozwarcie nóg (udo–udo)'], ['lean', 'Pochylenie tułowia od pionu']];

function createFrames({ ask, getKey, setKey, note, rerender }) {
  const A = { file: null, vid: null, url: '', w: 0, h: 0, dur: 0, from: 0, to: 0, frames: [], i: 0, busy: '', prog: 0, err: '', stats: null, keys: [], picked: new Set(), name: '', style: STYLES[0], focus: '', side: '', fb: null, aiBusy: false, aiErr: '', chart: 'hip', hist: [], playing: false };

  // ---------- historia analiz (tylko na tym urządzeniu) ----------
  try { A.hist = JSON.parse(localStorage.getItem(HIST)) || []; } catch {}
  async function store(x) {
    const i = A.hist.findIndex(y => y.at === x.at); i >= 0 ? A.hist[i] = x : A.hist.push(x);
    try { localStorage.setItem(HIST, JSON.stringify(A.hist.slice(-50))); } catch {}
  }

  // ---------- wczytanie i analiza ----------
  async function load(f) {
    if (A.url) URL.revokeObjectURL(A.url);
    Object.assign(A, { file: f, frames: [], stats: null, keys: [], picked: new Set(), fb: null, err: '', aiErr: '', i: 0 });
    A.url = URL.createObjectURL(f);
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = A.url;
    try { await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = no; }); } catch { A.err = 'Nie udało się otworzyć nagrania. Spróbuj pliku MP4 (H.264).'; return rerender(); }
    if (!isFinite(v.duration)) { await new Promise(ok => { v.ondurationchange = () => isFinite(v.duration) && ok(); v.currentTime = 1e7; setTimeout(ok, 4000); }); }
    if (!isFinite(v.duration) || !v.videoWidth) { A.err = 'Nie udało się odczytać długości nagrania. Spróbuj pliku MP4.'; return rerender(); }
    const sc = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
    Object.assign(A, { vid: v, w: Math.round(v.videoWidth * sc), h: Math.round(v.videoHeight * sc), dur: v.duration, from: 0, to: Math.min(v.duration, 20) });
    if (!A.name) A.name = f.name.replace(/\.[^.]+$/, '').slice(0, 60);
    await seek(0); rerender();
  }
  const seek = (t) => new Promise(ok => { const v = A.vid; if (Math.abs(v.currentTime - t) < 0.001) return ok(); v.onseeked = () => ok(); v.currentTime = t; });
  async function run() {
    if (!A.vid || A.busy) return;
    A.err = ''; A.busy = 'Wczytuję rozpoznawanie pozy…'; A.prog = 0; rerender();
    let lm; try { lm = await getLandmarker(); } catch (e) { console.warn(e); A.busy = ''; A.err = 'Rozpoznawanie pozy nie działa w tej przeglądarce. Spróbuj Chrome lub Safari na komputerze.'; return rerender(); }
    const len = Math.max(0.5, A.to - A.from), fps = Math.min(12, Math.max(4, 180 / len)), n = Math.floor(len * fps) + 1;
    const cv = document.createElement('canvas'); cv.width = A.w; cv.height = A.h; const g = cv.getContext('2d', { willReadFrequently: true });
    const frames = [];
    for (let k = 0; k < n; k++) {
      const t = A.from + k / fps; await seek(Math.min(t, A.dur - 0.01)); g.drawImage(A.vid, 0, 0, A.w, A.h);
      let L = null; try { L = lm.detect(cv).landmarks?.[0] || null; } catch {}
      frames.push(measure(t, L));
      A.prog = (k + 1) / n; A.busy = `Analizuję klatki: ${k + 1} z ${n}`;
      const st = document.getElementById('kBusy'); if (st) st.textContent = A.busy; const pb = document.getElementById('kProg'); if (pb) pb.style.width = (A.prog * 100) + '%';
    }
    A.frames = frames; A.fps = fps; A.busy = ''; A.i = 0;
    if (frames.filter(f => f.ok).length < 3) { A.err = 'Na nagraniu nie udało się znaleźć sylwetki. Całe ciało musi być w kadrze, przy dobrym świetle.'; return rerender(); }
    A.stats = stats(frames); A.keys = keyFrames(frames); A.picked = new Set(A.keys.map(k => k.i));
    await store(entry());
    rerender(); show(A.keys[0]?.i ?? 0);
  }
  // Pomiar jednej klatki (współrzędne w pikselach, więc proporcje obrazu są zachowane).
  function measure(t, L) {
    if (!L) return { t, ok: false };
    const P = (i) => (L[i].visibility ?? 1) > 0.45 ? [L[i].x * A.w, L[i].y * A.h] : null;
    const p = {}; for (const i of [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]) p[i] = P(i);
    const sh = mid(p[11], p[12]), hp = mid(p[23], p[24]), an = mid(p[27], p[28]);
    const f = { t, ok: true, L: L.map(l => [l.x, l.y, l.visibility ?? 1]) };
    for (const [s, o] of [['L', 0], ['R', 1]]) {
      const S = 11 + o, E = 13 + o, W = 15 + o, H = 23 + o, K = 25 + o, An = 27 + o, T = 31 + o;
      f['knee' + s] = r0(ang(p[H], p[K], p[An])); f['hip' + s] = r0(ang(p[S], p[H], p[K])); f['shoulder' + s] = r0(ang(p[E], p[S], p[H]));
      f['elbow' + s] = r0(ang(p[S], p[E], p[W])); f['ankle' + s] = r0(ang(p[K], p[An], p[T]));
    }
    f.split = r0(ang(p[25], hp, p[26]));
    f.lean = sh && hp ? r0(Math.abs(Math.atan2(sh[0] - hp[0], hp[1] - sh[1])) * 180 / Math.PI) : null;
    f.hipX = hp?.[0] ?? null; f.hipY = hp?.[1] ?? null;
    f.size = sh && an ? Math.hypot(sh[0] - an[0], sh[1] - an[1]) : null;
    f.shW = p[11] && p[12] ? Math.abs(p[11][0] - p[12][0]) : null;
    return f;
  }
  function stats(F) {
    const ok = F.filter(f => f.ok), med = (a) => { const s = a.filter(x => x != null).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
    const size = med(ok.map(f => f.size)) || 1;
    const rng = (k) => { const v = ok.map(f => f[k]).filter(x => x != null); return v.length ? { min: Math.min(...v), max: Math.max(...v) } : null; };
    const pairs = Object.fromEntries(ANG.map(([k]) => [k, { L: rng(k + 'L'), R: rng(k + 'R') }]));
    const solo = Object.fromEntries(SOLO.map(([k]) => [k, rng(k)]));
    // Symetria: największy zakres (różnica od pozycji neutralnej) lewa vs prawa.
    const asym = ANG.map(([k, pl]) => { const a = pairs[k]; if (!a.L || !a.R) return null; const dL = a.L.max - a.L.min, dR = a.R.max - a.R.min; return { k, pl, L: dL, R: dR, diff: Math.abs(dL - dR) }; }).filter(Boolean).sort((a, b) => b.diff - a.diff);
    // Zatrzymania: odcinki ≥ 0,6 s z małym ruchem bioder; dla nich chwianie się (odchylenie standardowe pozycji bioder w % wysokości sylwetki).
    const holds = []; let s = 0;
    const speed = ok.map((f, j) => j ? Math.hypot((f.hipX - ok[j - 1].hipX) || 0, (f.hipY - ok[j - 1].hipY) || 0) / size / Math.max(0.02, f.t - ok[j - 1].t) : 0);
    for (let j = 1; j <= ok.length; j++) {
      if (j < ok.length && speed[j] < 0.25) continue;
      const seg = ok.slice(s, j);
      if (seg.length > 2 && seg.at(-1).t - seg[0].t >= 0.6) {
        const sd = (a) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
        holds.push({ from: seg[0].t, to: seg.at(-1).t, sway: +(100 * Math.hypot(sd(seg.map(f => f.hipX)), sd(seg.map(f => f.hipY))) / size).toFixed(1), lean: +sd(seg.map(f => f.lean ?? 0)).toFixed(1) });
      }
      s = j;
    }
    // Wyskok: najwyższe położenie bioder ponad typowe (w % wysokości sylwetki).
    const baseY = med(ok.map(f => f.hipY)), topY = Math.min(...ok.map(f => f.hipY ?? Infinity));
    const jump = baseY && isFinite(topY) ? Math.max(0, Math.round(100 * (baseY - topY) / size)) : 0;
    const side = (med(ok.map(f => f.shW)) ?? size) / size < 0.14;
    return { side, pairs, solo, asym, holds: holds.sort((a, b) => b.to - b.from - (a.to - a.from)).slice(0, 4), jump, frames: F.length, found: ok.length };
  }
  function keyFrames(F) {
    const ok = F.map((f, i) => ({ ...f, i })).filter(f => f.ok);
    const pick = [], add = (f, why) => { if (f && !pick.some(p => Math.abs(p.t - f.t) < 0.35)) pick.push({ i: f.i, t: f.t, why }); };
    const best = (fn) => ok.reduce((a, b) => (fn(b) ?? -1) > (fn(a) ?? -1) ? b : a, ok[0]);
    add(best(f => f.split), 'największe rozwarcie nóg');
    add(best(f => f.hipL == null ? null : 180 - f.hipL), 'największe zgięcie lewego biodra');
    add(best(f => f.hipR == null ? null : 180 - f.hipR), 'największe zgięcie prawego biodra');
    add(best(f => f.lean), 'największe pochylenie tułowia');
    add(best(f => -(f.hipY ?? 1e9)), 'najwyższy punkt (wyskok/relevé)');
    add(best(f => f.kneeL == null || f.kneeR == null ? null : Math.abs(f.kneeL - f.kneeR) + Math.abs((f.hipL ?? 0) - (f.hipR ?? 0))), 'największa różnica lewa–prawa');
    add(ok[0], 'początek'); add(ok.at(-1), 'koniec');
    return pick.sort((a, b) => a.t - b.t).slice(0, 8);
  }
  function entry(fb) {
    const s = A.stats;
    return { at: A.at ||= new Date().toISOString(), name: A.name.slice(0, 80), style: A.style, dur: +(A.to - A.from).toFixed(1),
      split: s.solo.split?.max ?? null, hipFlexL: s.pairs.hip.L ? 180 - s.pairs.hip.L.min : null, hipFlexR: s.pairs.hip.R ? 180 - s.pairs.hip.R.min : null,
      asym: s.asym[0] && !s.side ? { k: s.asym[0].k, diff: s.asym[0].diff } : null, sway: s.holds[0]?.sway ?? null, jump: s.jump,
      fb: fb ?? A.fb ?? null };
  }

  // ---------- rysowanie ----------
  function drawFrame(cv, f, scale = 1) {
    const g = cv.getContext('2d'); g.drawImage(A.vid, 0, 0, cv.width, cv.height);
    if (!f?.ok) return;
    const X = (i) => [f.L[i][0] * cv.width, f.L[i][1] * cv.height], vis = (i) => f.L[i][2] > 0.45, k = cv.width / 640 * scale;
    g.lineWidth = 3 * k; g.lineCap = 'round';
    for (const [a, b] of BONES) { if (!vis(a) || !vis(b)) continue; const side = a % 2 && b % 2 ? '#3fd6e3' : !(a % 2) && !(b % 2) && a > 10 ? '#ffb21e' : '#ffffff'; g.strokeStyle = side; g.beginPath(); g.moveTo(...X(a)); g.lineTo(...X(b)); g.stroke(); }
    g.font = `600 ${13 * k}px Inter, sans-serif`;
    for (const [i, key] of [[25, 'kneeL'], [26, 'kneeR'], [23, 'hipL'], [24, 'hipR'], [13, 'elbowL'], [14, 'elbowR']]) {
      if (f[key] == null || !vis(i)) continue; const [x, y] = X(i), txt = f[key] + '°';
      g.lineWidth = 4 * k; g.strokeStyle = 'rgba(0,0,0,.8)'; g.strokeText(txt, x + 8 * k, y - 6 * k); g.fillStyle = '#fff'; g.fillText(txt, x + 8 * k, y - 6 * k);
    }
  }
  async function show(i) {
    A.i = Math.max(0, Math.min(A.frames.length - 1, i)); const f = A.frames[A.i]; if (!f) return;
    await seek(f.t); const cv = document.getElementById('kCv'); if (cv) { cv.width = A.w; cv.height = A.h; drawFrame(cv, f); }
    const sl = document.getElementById('kSeek'); if (sl) sl.value = A.i;
    const info = document.getElementById('kInfo'); if (info) info.innerHTML = frameInfo(f);
    const cur = document.getElementById('kCur'); if (cur) cur.setAttribute('x1', xOf(f.t)), cur.setAttribute('x2', xOf(f.t));
  }
  const frameInfo = (f) => !f.ok ? `${tfmt(f.t)} · brak sylwetki w tej klatce` : `${tfmt(f.t)} · kolana ${f.kneeL ?? '–'}° / ${f.kneeR ?? '–'}° · biodra ${f.hipL ?? '–'}° / ${f.hipR ?? '–'}° · rozwarcie nóg ${f.split ?? '–'}° · tułów ${f.lean ?? '–'}° od pionu`;
  let chartW = 600;
  const xOf = (t) => 30 + (t - A.from) / Math.max(0.1, A.to - A.from) * (chartW - 40);
  function chart() {
    const F = A.frames.filter(f => f.ok); if (!F.length) return '';
    const solo = SOLO.find(([k]) => k === A.chart), keys = solo ? [A.chart] : [A.chart + 'L', A.chart + 'R'];
    const vals = F.flatMap(f => keys.map(k => f[k])).filter(x => x != null), lo = Math.max(0, Math.min(...vals) - 10), hi = Math.min(200, Math.max(...vals) + 10), H = 160;
    const Y = (v) => 10 + (hi - v) / (hi - lo || 1) * (H - 30);
    const line = (k) => { let d = '', pen = false; for (const f of F) { if (f[k] == null) { pen = false; continue; } d += (pen ? 'L' : 'M') + xOf(f.t).toFixed(1) + ' ' + Y(f[k]).toFixed(1); pen = true; } return d; };
    const ticks = [lo, (lo + hi) / 2, hi].map(v => Math.round(v));
    const cur = A.frames[A.i];
    return `<svg id="kChart" viewBox="0 0 ${chartW} ${H}" width="100%" height="${H}" role="img" aria-label="Wykres kąta w czasie">
      ${ticks.map(v => `<line x1="30" x2="${chartW - 10}" y1="${Y(v)}" y2="${Y(v)}" class="gl"/><text x="2" y="${Y(v) + 4}" class="tl">${v}°</text>`).join('')}
      ${keys.map((k, j) => `<path d="${line(k)}" class="ln ${solo ? 's' : j ? 'r' : 'l'}"/>`).join('')}
      ${A.keys.map(kf => `<circle cx="${xOf(kf.t)}" cy="${H - 12}" r="4" class="kf"/>`).join('')}
      <line id="kCur" x1="${xOf(cur?.t ?? A.from)}" x2="${xOf(cur?.t ?? A.from)}" y1="6" y2="${H - 18}" class="cur"/>
      <text x="${chartW - 10}" y="${H - 2}" class="tl" text-anchor="end">${tfmt(A.to)}</text><text x="30" y="${H - 2}" class="tl">${tfmt(A.from)}</text>
    </svg>${solo ? '' : '<p class="small"><span class="sw l"></span>lewa strona <span class="sw r"></span>prawa strona · kropki = kluczowe klatki</p>'}`;
  }

  // ---------- Claude ----------
  async function askClaude() {
    if (!getKey() || A.aiBusy) return;
    A.aiBusy = true; A.aiErr = ''; rerender();
    try {
      const keys = A.keys.filter(k => A.picked.has(k.i)).slice(0, 6);
      const cv = document.createElement('canvas'); cv.width = A.w; cv.height = A.h;
      const images = [];
      for (const k of keys) { await seek(A.frames[k.i].t); drawFrame(cv, A.frames[k.i]); images.push(await new Promise(ok => cv.toBlob(ok, 'image/jpeg', 0.82))); }
      const s = A.stats;
      const prompt = `Jesteś doświadczonym trenerem tańca (${A.style}; dla tańca towarzyskiego — technika i terminologia PTT/WDSF) i fizjoterapeutą tańca. Oceniasz krótki fragment nagrania tancerza amatora. Masz ${images.length} kluczowych klatek (w kolejności czasu) z narysowanym szkieletem z automatycznego rozpoznawania pozy (niebieski = lewa strona ciała, pomarańczowy = prawa) oraz liczby z analizy wszystkich klatek. Kąty liczone są w płaszczyźnie obrazu, więc zależą od ustawienia kamery — traktuj je jako przybliżenie i weryfikuj na zdjęciach.

Nazwa fragmentu: «${A.name || 'bez nazwy'}». Styl: ${A.style}. ${A.side ? 'Noga/strona wiodąca: ' + A.side + '. ' : ''}Tancerz prosi o uwagę na: «${A.focus || 'ogólna technika'}».

KLATKI:
${keys.map((k, j) => `${j + 1}. ${tfmt(k.t)} — ${k.why}. ${frameInfo(A.frames[k.i])}`).join('\n')}

DANE Z CAŁEGO FRAGMENTU (${s.side ? 'ujęcie z boku — dalsza strona ciała zasłonięta, różnice L/P niewiarygodne; ' : 'ujęcie z przodu/tyłu; '}${(A.to - A.from).toFixed(1)} s, sylwetka znaleziona w ${s.found} z ${s.frames} klatek):
- zakresy kątów (min–max) lewa / prawa: ${ANG.map(([k, pl]) => `${pl}: ${s.pairs[k].L ? s.pairs[k].L.min + '–' + s.pairs[k].L.max : '–'} / ${s.pairs[k].R ? s.pairs[k].R.min + '–' + s.pairs[k].R.max : '–'}`).join('; ')}
- największe rozwarcie nóg: ${s.solo.split?.max ?? '–'}°; pochylenie tułowia: ${s.solo.lean ? s.solo.lean.min + '–' + s.solo.lean.max : '–'}°
- asymetria zakresu ruchu L/P: ${s.asym.slice(0, 3).map(a => `${a.pl}: ${a.L}° vs ${a.R}°`).join('; ') || 'brak danych'}
- zatrzymania (balans): ${s.holds.map(h => `${tfmt(h.from)}–${tfmt(h.to)} chwianie ${h.sway}% wysokości, wahanie tułowia ${h.lean}°`).join('; ') || 'brak'}
- wyskok/uniesienie bioder: ok. ${s.jump}% wysokości sylwetki

Odpowiedz wyłącznie JSON:
{"summary": "3–5 zdań po polsku: co jest dobre, co najważniejsze do poprawy", "strengths": ["krótko"], "errors": [{"frame": numer klatki 1-${images.length} albo null, "body": "część ciała", "issue": "co jest nie tak", "why": "dlaczego to ważne (technika lub ryzyko urazu)", "fix": "konkretna wskazówka korekcyjna", "exercise": "jedno konkretne ćwiczenie (na salę albo do domu), krótko, albo null"}], "drills": ["ćwiczenie techniczne do sali, prosto opisane"], "camera": "jak lepiej nagrać następnym razem albo null", "risk": "ostrzeżenie o ryzyku urazu albo null"}
Maksymalnie 6 błędów, od najważniejszego. Pisz konkretnie i życzliwie, bez ocen liczbowych. Nie wymyślaj błędów, których nie widać na klatkach ani w danych.`;
      const r = parseJSON(await ask(prompt, await Promise.all(images.map(toB64))));
      const arr = (x, n) => Array.isArray(x) ? x.slice(0, n) : [];
      A.fb = { summary: String(r?.summary || '').slice(0, 1500), strengths: arr(r?.strengths, 5).map(String), drills: arr(r?.drills, 5).map(String), camera: r?.camera ? String(r.camera).slice(0, 400) : null, risk: r?.risk ? String(r.risk).slice(0, 400) : null,
        errors: arr(r?.errors, 6).map(e => ({ frame: Number.isInteger(e?.frame) && e.frame >= 1 && e.frame <= keys.length ? keys[e.frame - 1].i : null, body: String(e?.body || '').slice(0, 60), issue: String(e?.issue || '').slice(0, 300), why: String(e?.why || '').slice(0, 300), fix: String(e?.fix || '').slice(0, 300), exercise: e?.exercise ? String(e.exercise).slice(0, 200) : null })) };
      await store(entry(A.fb));
    } catch (e) {
      console.warn(e);
      A.aiErr = e?.status === 401 ? 'Nieprawidłowy klucz API — sprawdź go poniżej.' : e?.status === 429 ? 'Limit zapytań — spróbuj za chwilę.' : e?.status ? `Błąd API (${e.status}): ${e.message || ''}` : e?.message?.includes('JSON') ? 'Odpowiedź Claude była nieczytelna — spróbuj ponownie.' : 'Brak połączenia z API Claude — sprawdź internet.';
    }
    A.aiBusy = false; rerender();
  }

  // ---------- widok ----------
  function fbHtml() {
    const f = A.fb; if (!f) return '';
    return `<section class="afb"><h3>Ocena techniki — Claude</h3><p>${esc(f.summary)}</p>
      ${f.risk ? `<p class="warn">${esc(f.risk)}</p>` : ''}
      ${f.strengths.length ? `<h4>Co jest dobre</h4><ul>${f.strengths.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${f.errors.length ? `<h4>Do poprawy</h4><ol class="aerr">${f.errors.map(e => `<li><b>${esc(e.body)}:</b> ${esc(e.issue)}<br><span class="small">${esc(e.why)}</span><br><b>Poprawka:</b> ${esc(e.fix)}
        <div class="row">${e.frame != null && A.frames.length ? `<button class="mini" data-kframe="${e.frame}">Pokaż klatkę ${tfmt(A.frames[e.frame].t)}</button>` : ''}</div>${e.exercise ? `<span class="small"><b>Ćwiczenie:</b> ${esc(e.exercise)}</span>` : ''}</li>`).join('')}</ol>` : ''}
      ${f.drills.length ? `<h4>Na salę</h4><ul>${f.drills.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${f.camera ? `<p class="small"><b>Nagrywanie:</b> ${esc(f.camera)}</p>` : ''}</section>`;
  }
  function statsHtml() {
    const s = A.stats; if (!s) return '';
    const flag = !s.side && s.asym[0] && s.asym[0].diff >= 15;
    return `<div class="dsum"><div><strong>${s.solo.split?.max ?? '–'}°</strong><span>największe rozwarcie nóg</span></div><div><strong>${s.asym[0] && !s.side ? s.asym[0].diff + '°' : '–'}</strong><span>${s.side ? 'różnica L/P — nagraj z przodu' : 'największa różnica L/P'}${s.asym[0] && !s.side ? ' (' + esc(s.asym[0].pl.split(' ')[0].toLowerCase()) + ')' : ''}</span></div><div><strong>${s.holds[0] ? s.holds[0].sway + '%' : '–'}</strong><span>chwianie w najdłuższym zatrzymaniu</span></div></div>
      ${s.side ? '<p class="small"><b>Ujęcie z boku:</b> dalsza strona ciała jest częściowo zasłonięta, więc różnice lewa/prawa są niepewne. Kąty bliższej strony (biodro, kolano, pochylenie) są dokładne. Do oceny symetrii nagraj z przodu.</p>' : ''}
      ${flag ? `<p class="warn">Duża asymetria: ${esc(s.asym[0].pl)} — lewa ${s.asym[0].L}°, prawa ${s.asym[0].R}° zakresu. Ćwicz słabszą stronę osobno i porównaj nagranie za 2–3 tygodnie.</p>` : ''}
      <table class="atab"><thead><tr><th>Kąt</th><th>Lewa min–max</th><th>Prawa min–max</th></tr></thead><tbody>${ANG.map(([k, pl]) => `<tr><td>${esc(pl)}</td><td>${s.pairs[k].L ? s.pairs[k].L.min + '–' + s.pairs[k].L.max + '°' : '–'}</td><td>${s.pairs[k].R ? s.pairs[k].R.min + '–' + s.pairs[k].R.max + '°' : '–'}</td></tr>`).join('')}</tbody></table>
      ${s.holds.length ? `<p class="small"><b>Zatrzymania:</b> ${s.holds.map(h => `${tfmt(h.from)}–${tfmt(h.to)}: chwianie ${h.sway}% wysokości, wahanie tułowia ${h.lean}°`).join(' · ')}. Poniżej 2% to stabilny balans, powyżej 5% — wyraźne chwianie.</p>` : ''}
      ${s.jump > 4 ? `<p class="small"><b>Wyskok:</b> biodra wznoszą się o ok. ${s.jump}% wysokości sylwetki.</p>` : ''}`;
  }
  function html() {
    const has = A.frames.length > 0;
    return `<details><summary>Jak nagrać, żeby analiza była dokładna</summary><ol><li>Telefon nieruchomo (statyw lub stos książek), poziomo, na wysokości bioder, 3–4 m od Ciebie.</li><li>Całe ciało w kadrze przez cały fragment — także stopy i ręce w górze.</li><li>Kamera prostopadle do głównego kierunku ruchu: kroki w przód/tył, wysokość i opadanie — z boku; praca bioder, ruchy w bok, obroty — z przodu.</li><li>Jasne światło z przodu, tło jednolite, obcisły strój odcinający się od tła.</li><li>Jedna osoba w kadrze. Zwolnione tempo (slow motion) jest w porządku.</li></ol></details>
    <div class="row"><label class="filebtn">Wybierz lub nagraj film<input type="file" id="kFile" accept="video/*" capture="environment"></label>${A.file ? `<span class="small">${esc(A.file.name)} · ${A.dur.toFixed(1)} s</span>` : ''}</div>
    <p class="small">Film jest analizowany w Twojej przeglądarce. Do Claude trafiają tylko wybrane klatki (po kliknięciu „Oceń technikę”), a na tym urządzeniu zapisuje się samo podsumowanie, bez obrazu.</p>
    ${A.err ? `<p class="warn">${esc(A.err)}</p>` : ''}
    ${A.vid ? `<div class="aform">
      <label>Fragment / figura <input id="kName" value="${esc(A.name)}" maxlength="80" placeholder="np. rumba — alemana, solo"></label>
      <label>Styl <select id="kStyle">${STYLES.map(s => `<option ${s === A.style ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
      <label>Strona wiodąca <select id="kSide"><option value="">—</option>${['lewa noga', 'prawa noga', 'obie'].map(s => `<option ${s === A.side ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
      <label class="wide">Na co zwrócić uwagę <textarea id="kFocus" rows="2" placeholder="np. czy kolano prostuje się na czas, czy tułów nie ucieka w tył">${esc(A.focus)}</textarea></label>
      ${A.dur > 20.5 ? `<label>Od (s) <input type="number" id="kFrom" min="0" max="${A.dur.toFixed(1)}" step="0.5" value="${A.from}"></label><label>Do (s) <input type="number" id="kTo" min="0.5" max="${A.dur.toFixed(1)}" step="0.5" value="${A.to.toFixed(1)}"></label><p class="small wide">Film ma ${A.dur.toFixed(1)} s — wybierz do 20 s.</p>` : ''}
    </div>
    <div class="row"><button class="go" id="kRun" ${A.busy ? 'disabled' : ''}>${has ? 'Analizuj ponownie' : 'Analizuj nagranie'}</button></div>
    ${A.busy ? `<p class="small" id="kBusy" aria-live="polite">${esc(A.busy)}</p><div class="bar"><span id="kProg" style="width:${A.prog * 100}%"></span></div>` : ''}` : ''}
    ${has ? `<div class="stage"><canvas id="kCv" width="${A.w}" height="${A.h}"></canvas>
      <div class="row"><button class="mini" id="kPrev" aria-label="Poprzednia klatka">⟨</button><button class="mini" id="kPlay">${A.playing ? 'Stop' : 'Odtwórz'}</button><button class="mini" id="kNext" aria-label="Następna klatka">⟩</button><input type="range" id="kSeek" min="0" max="${A.frames.length - 1}" value="${A.i}" aria-label="Klatka" style="flex:1"></div>
      <p class="small" id="kInfo">${A.frames[A.i] ? frameInfo(A.frames[A.i]) : ''}</p></div>
      <h3>Kąty w czasie</h3>
      <div class="chips" role="group" aria-label="Wykres">${[...ANG, ...SOLO].map(([k, pl]) => `<button class="chip" data-kchart="${k}" aria-pressed="${A.chart === k}">${esc(pl.split(' (')[0].split(':')[0])}</button>`).join('')}</div>
      <div id="kChartBox">${chart()}</div>
      <h3>Wyniki</h3>${statsHtml()}
      <h3>Kluczowe klatki</h3><p class="small">Zaznaczone (maks. 6) trafią do oceny. Kliknij miniaturę, aby ją obejrzeć.</p>
      <div class="akeys">${A.keys.map(k => `<label class="akey"><canvas data-kthumb="${k.i}" width="160" height="${Math.round(160 * A.h / A.w)}"></canvas><span><input type="checkbox" data-kpick="${k.i}" ${A.picked.has(k.i) ? 'checked' : ''}> ${tfmt(k.t)}</span><small>${esc(k.why)}</small></label>`).join('')}</div>
      <div class="ai">${getKey() ? `<div class="row"><button class="ai-go" id="kAsk" ${A.aiBusy || !A.picked.size ? 'disabled' : ''}>${A.aiBusy ? 'Claude ogląda klatki…' : A.fb ? 'Oceń ponownie' : 'Oceń technikę z Claude'}</button><button class="mini" data-kkey="del">Usuń klucz</button></div><p class="small">Do Claude (Anthropic) trafiają zaznaczone klatki z narysowanym szkieletem i liczby z analizy — bez całego nagrania. Ten sam klucz API co w Trenerze AI.</p>` : `<p class="small">Ocena techniki wymaga Twojego klucza API Claude z console.anthropic.com (płatny wg cennika API). Wysyłane są tylko zaznaczone klatki ze szkieletem i liczby. Klucz zostaje na tym urządzeniu i nie jest synchronizowany.</p><div class="row"><input type="password" id="kKKey" placeholder="sk-ant-…" autocomplete="off" style="flex:1;min-width:200px"><button class="mini" data-kkey="save">Zapisz klucz</button></div>`}${A.aiErr ? `<p class="warn">${esc(A.aiErr)}</p>` : ''}</div>
      ${fbHtml()}` : ''}
    ${A.hist.length ? `<h3>Poprzednie analizy</h3><table class="atab"><thead><tr><th>Data</th><th>Fragment</th><th>Rozwarcie</th><th>Różnica L/P</th><th>Chwianie</th></tr></thead><tbody>${A.hist.slice().reverse().slice(0, 12).map(h => `<tr><td>${new Date(h.at).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' })}</td><td>${esc(h.name || '—')}<br><small>${esc(h.style || '')}${h.fb ? ' · z oceną' : ''}</small></td><td>${h.split ?? '–'}°</td><td>${h.asym ? h.asym.diff + '°' : '–'}</td><td>${h.sway != null ? h.sway + '%' : '–'}</td></tr>`).join('')}</tbody></table>` : ''}`;
  }
  let playT = null;
  async function thumbs() {
    for (const c of document.querySelectorAll('[data-kthumb]')) { const i = +c.dataset.kthumb; await seek(A.frames[i].t); drawFrame(c, A.frames[i], 0.5); }
    show(A.i);
  }
  function after() {
    const box = document.getElementById('kChartBox'); if (box) { chartW = Math.max(320, Math.round(box.clientWidth)); box.innerHTML = chart(); }
    if (A.frames.length && !A.busy) thumbs();
  }
  function handle(t) {
    if (t.id === 'kRun') { A.at = null; A.fb = null; run(); return true; }
    if (t.id === 'kAsk') { askClaude(); return true; }
    if (t.dataset.kkey === 'save') { const v = document.getElementById('kKKey')?.value.trim() || ''; if (!/^sk-ant-/.test(v)) { note('To nie wygląda na klucz API Anthropic (sk-ant-…)'); return true; } setKey(v); rerender(); return true; }
    if (t.dataset.kkey === 'del') { if (confirm('Usunąć klucz API z tego urządzenia?')) { setKey(null); rerender(); } return true; }
    if (t.id === 'kPrev') { show(A.i - 1); return true; }
    if (t.id === 'kNext') { show(A.i + 1); return true; }
    if (t.id === 'kPlay') {
      A.playing = !A.playing; t.textContent = A.playing ? 'Stop' : 'Odtwórz'; clearTimeout(playT);
      const step = async () => { if (!A.playing) return; if (A.i >= A.frames.length - 1) { A.playing = false; const b = document.getElementById('kPlay'); if (b) b.textContent = 'Odtwórz'; return; } await show(A.i + 1); playT = setTimeout(step, 1000 / A.fps); };
      if (A.playing) { if (A.i >= A.frames.length - 1) A.i = 0; step(); } return true;
    }
    if (t.dataset.kchart) { A.chart = t.dataset.kchart; document.querySelectorAll('[data-kchart]').forEach(b => b.setAttribute('aria-pressed', b === t)); document.getElementById('kChartBox').innerHTML = chart(); return true; }
    if (t.dataset.kframe) { show(+t.dataset.kframe); document.getElementById('kCv')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return true; }
    return false;
  }
  function change(t) {
    if (t.id === 'kFile' && t.files?.[0]) { load(t.files[0]); return true; }
    if (t.dataset?.kpick) { const i = +t.dataset.kpick; if (t.checked) { if (A.picked.size >= 6) { t.checked = false; note('Do oceny wybierz najwyżej 6 klatek.'); } else A.picked.add(i); } else A.picked.delete(i); const b = document.getElementById('kAsk'); if (b) b.disabled = !A.picked.size; return true; }
    if (t.id === 'kStyle') { A.style = t.value; return true; }
    if (t.id === 'kSide') { A.side = t.value; return true; }
    if (t.id === 'kFrom' || t.id === 'kTo') { const v = +t.value; if (t.id === 'kFrom') { A.from = Math.max(0, Math.min(v, A.dur - 0.5)); A.to = Math.min(A.dur, Math.max(A.to, A.from + 0.5), A.from + 20); } else { A.to = Math.min(A.dur, Math.max(v, A.from + 0.5)); A.from = Math.max(A.from, A.to - 20); } rerender(); return true; }
    return false;
  }
  function input(t) {
    if (t.id === 'kName') { A.name = t.value; return true; }
    if (t.id === 'kFocus') { A.focus = t.value; return true; }
    return false;
  }
  function seekInput(t) { if (t.id === 'kSeek') { show(+t.value); return true; } return false; }
  function click(e) { const c = e.target.closest('[data-kthumb]'); if (c) { e.preventDefault(); show(+c.dataset.kthumb); return true; } const svg = e.target.closest('#kChart'); if (svg) { const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) * chartW / r.width, t = A.from + (x - 30) / (chartW - 40) * (A.to - A.from); let best = 0; A.frames.forEach((f, j) => { if (Math.abs(f.t - t) < Math.abs(A.frames[best].t - t)) best = j; }); show(best); return true; } return false; }
  return { A, html, handle, change, input: (t) => input(t) || seekInput(t), after, click };
}

// Montowanie w kontenerze (stan zostaje między przełączeniami trybów).
let inst = null, host = null;
export function mountFrames(el, opts) {
  host = el;
  const draw = () => { if (!host?.isConnected) return; host.innerHTML = inst.html(); inst.after(); };
  inst ||= createFrames({ ...opts, rerender: draw });
  if (!el._k) {
    el._k = 1;
    el.addEventListener('click', (e) => { if (inst.click(e)) return; const t = e.target.closest('button'); if (t && el.contains(t)) inst.handle(t); });
    el.addEventListener('change', (e) => inst.change(e.target));
    el.addEventListener('input', (e) => inst.input(e.target));
  }
  draw();
}
