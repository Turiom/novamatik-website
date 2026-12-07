// Scroll-Geschichte «Die Reise eines Briefes» (Remos Wunsch, 04.12.2026, Vorbild peachweb.io):
// ein Bildstapel aus den Higgsfield-Szenen läuft beim Scrollen vor und zurück, die Texte der Kapitel blenden ein.
(function () {
  const root = document.querySelector('[data-story]');
  if (!root) return;
  const canvas = root.querySelector('canvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  const steps = [...root.querySelectorAll('[data-step]')];
  const seq = JSON.parse(root.dataset.seq); // [["c1",151],["c2",120],...]
  // Handy hochkant: eigener, kleiner Bildsatz
  const phone = matchMedia('(max-width: 767px) and (orientation: portrait)').matches;
  const net = navigator.connection || {};
  let weak = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4 || !!net.saveData || /2g|3g/.test(net.effectiveType || '');
  const names = [];
  seq.forEach(([p, n]) => { for (let i = 0; i < n; i++) names.push(p + '-' + String(i).padStart(4, '0') + '.webp?r=' + (root.dataset.rev || 1)); });
  const N = names.length;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Die Leinwand hat immer die feste Grösse der Bilder, das Einpassen macht CSS (07.12.2026)
  if (phone) { canvas.width = 800; canvas.height = 600; } else { canvas.width = weak ? 960 : 1440; canvas.height = weak ? 720 : 1080; }

  // Beim Scrollen laufen kleine Bilder (960 x 720). Laden und Entpacken sind getrennt: bis 16 gleichzeitig laden (der Weg zum Server braucht Zeit),
  // höchstens 4 gleichzeitig entpacken (das kostet Rechenleistung), das nächstliegende zuerst.
  // Dazu ein grobes Raster über die ganze Geschichte (jedes 16., 8., 4. Bild), damit schnelles Scrollen nie leer läuft.
  const base = phone ? 'assets/seq-m/' : 'assets/seq-s/', BACK = 10, AHEAD = 24, MAX = 4, NETZ = 16;
  const blobs = new Array(N), bmp = new Array(N), busy = new Array(N), asked = new Array(N);
  const grid = [...new Set([16, 8, 4, 2, 1].flatMap(g => names.map((_, i) => i).filter(i => i % g === 0)))];
  let mid = 0, dir = 1, active = 0, loads = 0, gi = 0, moved = false;
  let p0 = 0, pos = 0, cur = 0, raf2 = 0, filmOn = false, wantFilm = false;
  const keep = i => i % 16 === 0 || Math.abs(i - mid) <= AHEAD + 8;
  // nächstes Bild rund um die aktuelle Stelle: zuerst grob in Laufrichtung, dann die Lücken
  function around(ok, far) {
    if (ok(mid)) return mid;
    for (const g of [4, 2, 1]) for (let d = g; d <= far; d += g) { if (ok(mid + dir * d)) return mid + dir * d; if (d <= BACK && ok(mid - dir * d)) return mid - dir * d; }
    return -1;
  }
  // Alle Bilder in einer Datei, grobes Raster zuerst: 4 Byte Länge je Bild, dann die Bilder in der Reihenfolge von grid.
  // Läuft der Film, wird nicht weitergelesen. Klappt es nicht, kommen die Bilder einzeln.
  let pack = 0; // 0 = noch nicht, 1 = läuft, 2 = fertig, 3 = Fehler
  async function unpackAll() {
    pack = 1;
    try {
      const r = await fetch('assets/video/bilder-' + (phone ? 'm' : 's') + '.bin?r=' + (root.dataset.rev || 1));
      if (!r.ok) throw 0;
      const rd = r.body.getReader();
      let parts = [], have = 0;
      const take = async n => {
        while (have < n) {
          while (filmOn || wantFilm) await new Promise(f => setTimeout(f, 300));
          const { done, value } = await rd.read();
          if (done) throw 0;
          parts.push(value); have += value.length;
        }
        const out = new Uint8Array(n); let o = 0;
        while (o < n) { const p = parts[0], k = Math.min(p.length, n - o); out.set(p.subarray(0, k), o); o += k; if (k === p.length) parts.shift(); else parts[0] = p.subarray(k); }
        have -= n;
        return out;
      };
      const len = new Uint32Array((await take(4 * N)).buffer);
      for (let k = 0; k < N; k++) { const d = await take(len[k]), i = grid[k]; if (!blobs[i]) blobs[i] = new Blob([d], { type: 'image/webp' }); asked[i] = true; if (active < MAX) pump(); }
      pack = 2;
    } catch (e) { pack = 3; pump(); }
  }
  function wish() {
    const ok = i => i >= 0 && i < N && !asked[i];
    if (!moved) { if (ok(mid)) return mid; for (let i = 1; i < 6; i++) if (ok(i)) return i; return -1; }
    if (!pack) unpackAll();
    if (pack < 3) return -1;
    while (gi < 33 && asked[grid[gi]]) gi++;
    if (gi < 33 && loads % 2) return grid[gi];
    const i = around(ok, 48);
    if (i >= 0) return i;
    while (gi < N && asked[grid[gi]]) gi++;
    return gi < N ? grid[gi] : -1;
  }
  function pump() {
    if (filmOn || wantFilm) return;
    while (loads < NETZ) {
      const i = wish();
      if (i < 0) break;
      asked[i] = true; loads++;
      fetch(base + names[i]).then(r => { if (!r.ok) throw 0; return r.blob(); }).then(b => { blobs[i] = b; }).catch(() => {}).finally(() => { loads--; pump(); });
    }
    while (active < MAX) {
      const i = around(i => i >= 0 && i < N && blobs[i] && !bmp[i] && !busy[i], AHEAD), j = i >= 0 ? i : grid.slice(0, 32).find(k => blobs[k] && !bmp[k] && !busy[k]);
      if (j === undefined) break;
      busy[j] = true; active++;
      createImageBitmap(blobs[j]).then(b => { if (keep(j)) { bmp[j] = b; if (Math.abs(j - cur) < 60) paint(cur); } else b.close(); })
        .catch(() => { blobs[j] = null; }).finally(() => { busy[j] = false; active--; pump(); });
    }
  }
  function windowTo(i) {
    if (i !== mid) dir = i > mid ? 1 : -1;
    mid = i;
    for (let j = 0; j < N; j++) if (bmp[j] && !keep(j)) { bmp[j].close(); bmp[j] = null; }
    pump();
  }
  function near(i) {
    for (let d = 0; d < 60; d++) { if (bmp[i - d]) return i - d; if (bmp[i + d]) return i + d; }
    return -1;
  }
  let lastKey = '', hdT = 0;
  const draw = (b, alpha) => { ctx.globalAlpha = alpha; ctx.drawImage(b, 0, 0, canvas.width, canvas.height); ctx.globalAlpha = 1; };
  function paint(x) {
    // zwei Nachbarbilder weich ineinander blenden: wirkt wie ein Film, auch zwischen den Einzelbildern
    const i = Math.floor(x), f = Math.round((x - i) * 8) / 8, a = bmp[i] ? i : near(i), b = a === i && f && bmp[i + 1];
    if (a < 0) return;
    const key = a + ':' + (b ? f : 0);
    if (key === lastKey) return;
    lastKey = key;
    draw(bmp[a], 1);
    if (b) draw(b, f);
    sharp();
  }
  // steht das Bild still, kommt es einmal in voller Schärfe
  function sharp() {
    clearTimeout(hdT);
    if (phone || weak) return;
    hdT = setTimeout(() => {
      const k = lastKey, i = Math.round(cur);
      if (filmOn || wantFilm || raf2) return;
      fetch('assets/seq-d/' + names[i]).then(r => { if (!r.ok) throw 0; return r.blob(); }).then(createImageBitmap)
        .then(b => { if (k === lastKey && i === Math.round(cur) && !raf2) draw(b, 1); b.close(); }).catch(() => {});
    }, 220);
  }
  // kommt das Gerät beim Scrollen nicht nach, wird die Leinwand kleiner
  let lt = 0, ms = 16;
  function pace(now) {
    if (lt && now - lt < 400) ms += (now - lt - ms) * 0.08;
    lt = now;
    if (ms > 26 && !weak && !phone) { weak = true; canvas.width = 960; canvas.height = 720; lastKey = ''; }
  }
  function loop(now) {
    pace(now);
    // die Anzeige folgt dem Scrollen mit sanfter Verzögerung, so gibt es keine Sprünge
    cur += (pos - cur) * 0.2;
    if (Math.abs(pos - cur) < 0.05) cur = pos;
    raf2 = cur === pos ? 0 : requestAnimationFrame(loop);
    if (!raf2) lt = 0;
    paint(cur);
  }

  const span = () => Math.max(1, root.offsetHeight - innerHeight);
  const progress = () => Math.min(1, Math.max(0, (scrollY - root.offsetTop) / span()));
  // Texte zum Stand p (0 bis 1) ein- und ausblenden; nur anfassen, was sich ändert
  function texts(p) {
    p0 = p;
    steps.forEach(el => {
      const a = +el.dataset.from, b = +el.dataset.to, on = p >= a && p < b || (b >= 1 && p >= a);
      if (el.classList.contains('is-on') !== on) el.classList.toggle('is-on', on);
    });
    if (root.classList.contains('is-moving') !== p > 0.02) root.classList.toggle('is-moving', p > 0.02);
  }
  let queued = false;
  function tick() {
    queued = false;
    if (filmOn) return; // solange der Film läuft, gibt er den Takt an
    const p = progress();
    texts(p);
    pos = reduce ? 0 : p * (N - 1);
    const w = Math.round(pos);
    if (w !== mid) windowTo(w);
    if (!raf2 && cur !== pos) raf2 = requestAnimationFrame(loop);
  }
  addEventListener('scroll', () => {
    if (!moved && scrollY > 20) { moved = true; pump(); }
    if (!queued) { queued = true; requestAnimationFrame(tick); }
  }, { passive: true });
  addEventListener('resize', tick);
  tick(); cur = pos; pump();

  // Play-Knopf: fährt selbst durch Geschichte und Seite, hält bei jedem Text zum Lesen an.
  const btn = document.querySelector('[data-story-play]');
  if (!btn) return;
  const FPS = 15;
  // Lesepause nach Textlänge (Remo 07.12.2026): 1.5 s zum Ankommen, 0.3 s je Wort; ab dem 51. Wort 0.15 s, weil man Karten und Listen überfliegt
  const readTime = n => Math.max(4000, 1500 + 300 * Math.min(n, 50) + 150 * Math.max(0, n - 50));
  let playing = false, raf = 0, holdUntil = 0, held = new Set(), secIdx = -1, secT = 0;
  const label = btn.querySelector('[data-label]');

  // Film: ein einziges Video für die ganze Geschichte, läuft schon während des Ladens (07.12.2026).
  // Während es läuft, scrollt die Seite nicht mit, nur zweimal pro Sekunde wird die Stelle nachgeführt: das hält schwache Laptops flüssig.
  const DUR = N / FPS;
  let film = null, level = phone ? 'handy' : weak || innerHeight * (devicePixelRatio || 1) <= 760 ? 'klein' : 'gross';
  let tries = 0, stuck = 0, synced = 0, seen = { n: 0, d: 0, t: 0 };
  function make() {
    if (film || reduce) return film;
    const v = film = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.className = 'story__film'; v.setAttribute('aria-hidden', 'true'); v.disablePictureInPicture = true;
    v.src = 'assets/video/brief-' + level + '.mp4';
    v.addEventListener('error', () => { if (film === v) { v.dataset.bad = '1'; if (wantFilm) dropFilm(); } });
    canvas.after(v);
    return v;
  }
  // zu viele verlorene Bilder oder stockendes Netz: an derselben Stelle mit dem kleinen Film weiter
  function smaller() {
    if (level !== 'gross') return false;
    level = 'klein';
    const t = film.currentTime, old = film, v = (film = null, make());
    v.currentTime = t; stuck = 0; seen.t = 0;
    v.addEventListener('playing', () => { v.classList.add('is-on'); old.remove(); old.removeAttribute('src'); old.load(); }, { once: true });
    v.play().catch(() => {});
    return true;
  }
  const filmP = () => Math.min(1, film.currentTime / DUR);
  const sync = () => scrollTo(0, root.offsetTop + span() * p0);
  function startFilm() {
    const v = make();
    if (!v || v.dataset.bad || tries > 1) return;
    wantFilm = true; stuck = 0; seen.t = 0;
    const t = Math.min(DUR - 0.1, progress() * DUR);
    const go = () => {
      if (!playing || !wantFilm || film !== v) return;
      filmOn = true; v.classList.add('is-on');
    };
    if (Math.abs(v.currentTime - t) > 0.03) v.currentTime = t;
    v.addEventListener('playing', () => v.requestVideoFrameCallback ? v.requestVideoFrameCallback(go) : go(), { once: true });
    v.play().catch(() => {});
  }
  function dropFilm() {
    if (!wantFilm && !filmOn) return;
    const was = filmOn;
    if (film) film.pause();
    if (was) sync();
    wantFilm = filmOn = false;
    tick(); cur = pos; lastKey = ''; windowTo(Math.round(pos)); paint(cur);
    // erst ausblenden, wenn das passende Einzelbild gezeichnet ist, sonst blitzt ein altes Bild auf
    const t0 = performance.now();
    (function wait() {
      if (filmOn) return;
      if (!bmp[Math.round(pos)] && performance.now() - t0 < 1500) { requestAnimationFrame(wait); return; }
      lastKey = ''; paint(cur);
      requestAnimationFrame(() => { if (!filmOn) root.querySelectorAll('.story__film').forEach(x => x.classList.remove('is-on')); });
    })();
  }
  if (!net.saveData) setTimeout(make, phone ? 2500 : 800);

  function setPlaying(on) {
    playing = on; btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    label.textContent = on ? 'Pause' : (p0 > 0.01 || scrollY > 10 ? 'Weiter abspielen' : 'Geschichte abspielen');
    document.documentElement.classList.toggle('is-autoplay', on);
    if (on) { tries = 0; moved = true; if (progress() < 1) startFilm(); last = performance.now(); raf = requestAnimationFrame(step); }
    else { cancelAnimationFrame(raf); ride = null; readOff(); dropFilm(); }
  }
  let last = 0, ride = null;
  // Lesezeichen (06.12.2026): In der Lesepause tritt der Film zurück und der Text leuchtet der Reihe nach auf.
  // Kurze Texte Wort für Wort, lange Abschnitte Zeile für Zeile.
  function words(el) {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), nodes = [];
    while (w.nextNode()) if (w.currentNode.data.trim() && !w.currentNode.parentElement.closest('.lw, .btn-row, svg')) nodes.push(w.currentNode);
    nodes.forEach(n => {
      const f = document.createDocumentFragment();
      n.data.split(/(\s+)/).forEach(t => {
        if (!t.trim()) { f.append(t); return; }
        const s = document.createElement('span'); s.className = 'lw'; s.textContent = t; f.append(s);
      });
      n.replaceWith(f);
    });
    return [...el.querySelectorAll('.lw')];
  }
  let lit = [];
  function prime(els) {
    readOff();
    const blocks = els.flatMap(el => el.matches('.story__step, .section-head') ? [...el.children].filter(c => c.matches('p, h2'))
      : el.matches('.card, .faq__item') ? [...el.querySelectorAll(':scope > h3, :scope > p, :scope > .get > li')]
      : el.matches('.mo-wh__text, .wahl__tile') ? [el] : []);
    const count = blocks.reduce((n, b) => n + b.textContent.trim().split(/\s+/).length, 0);
    lit = count <= 48 ? blocks.flatMap(words) : blocks;
    lit.forEach(u => u.classList.add('is-vor'));
    return count;
  }
  function readOn(ms) {
    const len = lit.map(u => u.textContent.length + 3), sum = len.reduce((a, b) => a + b, 0);
    let t = 250;
    lit.forEach((u, i) => { u.style.setProperty('--lw', Math.round(t) + 'ms'); u.classList.add('is-dran'); t += len[i] / sum * ms * 0.74; });
  }
  function readOff() {
    lit.forEach(u => u.classList.remove('is-vor', 'is-dran')); lit = [];
    root.classList.remove('is-lesen');
    steps.forEach(el => { if (el.classList.contains('is-lesen')) el.classList.add('is-gelesen'); el.classList.remove('is-lesen'); });
  }
  // Lesepausen nach der Geschichte: ein Halt je Bildschirm, nie mitten durch eine Karte.
  // Passt ein Abschnitt nicht auf einen Bildschirm, werden ganze Blöcke zusammengefasst und in die Mitte gestellt.
  function stops() {
    const out = [], nav = document.querySelector('.nav'), top = nav ? nav.offsetHeight : 0, air = 8, room = innerHeight - top - 2 * air;
    const max = document.documentElement.scrollHeight - innerHeight;
    for (const s of document.querySelectorAll('main > section:not(.story)')) {
      const els = [...s.querySelectorAll('.section-head, .card, .frame, .faq__item, .wahl__tile, .wahl__felder, .mo-wh__text')];
      const y0 = s.getBoundingClientRect().top + scrollY;
      if (s.offsetHeight <= innerHeight + 8 || !els.length) { out.push({ y: y0, els }); continue; }
      const rows = [];
      els.map(el => { const r = el.getBoundingClientRect(); return { a: r.top + scrollY, b: r.bottom + scrollY, els: [el] }; })
        .filter(r => r.b > r.a).sort((p, q) => p.a - q.a)
        .forEach(r => { const l = rows[rows.length - 1]; if (l && r.a < l.b - 4) { l.b = Math.max(l.b, r.b); l.els.push(...r.els); } else rows.push(r); });
      const groups = [];
      rows.forEach(r => { const g = groups[groups.length - 1]; if (g && r.b - g.a <= room) { g.b = r.b; g.els.push(...r.els); } else groups.push(r); });
      groups.forEach(g => {
        const h = g.b - g.a, y = g.a - top - air;
        if (h <= room) out.push({ y: y - (room - h) / 2, els: g.els });
        else { const two = h > room + 40, part = two ? .5 : 1; out.push({ y, els: g.els, part }); if (two) out.push({ y: g.b - innerHeight + air, els: g.els, part }); }
      });
    }
    return out.map(o => ({ y: Math.round(Math.min(max, Math.max(0, o.y))), els: o.els, part: o.part || 1 }));
  }
  function focus(list, on) {
    list.forEach(o => o.els.forEach(el => { el.dataset.lese = 'aus'; }));
    (on ? [on] : list).forEach(o => o.els.forEach(el => { el.dataset.lese = 'an'; }));
  }
  function step(now) {
    if (!playing) return;
    const dt = Math.min(64, now - last); last = now;
    if (now < holdUntil) { raf = requestAnimationFrame(step); return; }
    if (filmOn || scrollY < root.offsetTop + span() - 2) {
      if (lit.length) readOff();
      if (filmOn) texts(filmP());
      // bei jedem Kapiteltext zum Lesen anhalten
      for (const el of steps) {
        const k = el.dataset.from;
        if (+k > 0 && p0 >= +k + 0.03 && !held.has(k)) {
          held.add(k);
          if (filmOn) { film.pause(); sync(); }
          const ms = readTime(prime([el])); holdUntil = now + ms; stuck = 0; seen.t = 0;
          root.style.setProperty('--lesezeit', ms + 'ms'); root.classList.add('is-lesen'); el.classList.add('is-lesen'); readOn(ms);
          raf = requestAnimationFrame(step); return;
        }
      }
      if (filmOn) {
        if (film.ended || film.currentTime >= DUR - 0.08) { p0 = 1; texts(1); dropFilm(); scrollTo(0, root.offsetTop + span()); }
        else {
          if (film.paused) film.play().catch(() => {});
          if (now - synced > 500) { synced = now; sync(); }
          if (film.readyState < 3) { stuck = stuck || now; if (now - stuck > 1200) smaller(); } else stuck = 0;
          const q = film.getVideoPlaybackQuality && film.getVideoPlaybackQuality();
          if (q && now - seen.t > 2000) {
            if (seen.t && q.totalVideoFrames - seen.n > 20 && (q.droppedVideoFrames - seen.d) / (q.totalVideoFrames - seen.n) > 0.12) smaller();
            else seen = { n: q.totalVideoFrames, d: q.droppedVideoFrames, t: now };
          }
        }
      } else if (wantFilm) {
        // der Film braucht noch einen Moment; kommt er nicht, zuerst den kleinen versuchen, dann laufen die Einzelbilder
        stuck = stuck || now;
        if (now - stuck > 2500) {
          tries++; stuck = 0;
          if (tries > 1) dropFilm();
          else if (level === 'gross') { level = 'klein'; film.remove(); film = null; startFilm(); }
        }
      } else scrollTo(0, Math.min(root.offsetTop + span(), scrollY + span() / (N - 1) * FPS * dt / 1000));
    } else {
      // danach Abschnitt für Abschnitt, mit Lesezeit
      if (!ride) {
        const list = stops(), next = list.find(o => o.y > scrollY + 8);
        if (!next) { focus(list); setPlaying(false); return; }
        // das Neue wird beim Losfahren hell, das Alte erst nach der Ankunft dunkel
        next.els.forEach(el => { el.dataset.lese = 'an'; });
        const ms = readTime(prime(next.els) * next.part);
        ride = { ms, from: scrollY, to: next.y, t: now, done: () => focus(list, next) };
      }
      const q = Math.min(1, (now - ride.t) / 1500), e = q < .5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2;
      scrollTo(0, ride.from + (ride.to - ride.from) * e);
      if (q >= 1) { const ms = ride.ms; ride.done(); ride = null; readOn(ms); holdUntil = now + ms; }
    }
    raf = requestAnimationFrame(step);
  }
  btn.addEventListener('click', () => {
    const rest = stops().some(o => o.y > scrollY + 8);
    if (!playing && (scrollY >= document.documentElement.scrollHeight - innerHeight - 4 || (scrollY > root.offsetTop + root.offsetHeight && !rest))) { scrollTo(0, 0); held.clear(); }
    if (!playing && progress() < 0.01) held.clear();
    // schon gelesene Kapitel nicht nochmals anhalten (sonst steht der Film nach dem Weiterspielen sekundenlang still)
    if (!playing) { const p = progress(); steps.forEach(el => { const k = el.dataset.from; if (+k > 0 && p >= +k + 0.03) held.add(k); el.classList.toggle('is-gelesen', held.has(k)); }); holdUntil = 0; }
    setPlaying(!playing);
  });
  // wer selbst scrollt oder eine Taste drückt, übernimmt
  ['wheel', 'touchstart', 'keydown'].forEach(ev => addEventListener(ev, e => {
    if (playing && !(ev === 'keydown' && e.target === btn)) setPlaying(false);
  }, { passive: true }));
  setPlaying(false);
})();

// Faden über die ganze Seite und Auswahlmenü (04.12.2026)
(function () {
  const f = document.querySelector('.faden');
  if (f) {
    const upd = () => { const h = document.documentElement.scrollHeight - innerHeight; f.style.setProperty('--faden', h > 0 ? (scrollY / h).toFixed(4) : 0); };
    addEventListener('scroll', upd, { passive: true }); addEventListener('resize', upd); upd();
  }
  const btn = document.querySelector('[data-wahl-btn]');
  document.querySelectorAll('.wahl__tile input').forEach(r => r.addEventListener('change', () => {
    if (btn && r.checked) btn.textContent = r.dataset.btn;
    const t = document.getElementById('f-thema');
    if (t && !t.value && r.value !== 'anderes' && r.value !== 'erstgespraech') t.placeholder = r.closest('label').querySelector('span:last-child').textContent;
  }));
})();
