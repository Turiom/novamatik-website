// Scroll-Geschichte «Die Reise eines Briefes» (Remos Wunsch, 04.12.2026, Vorbild peachweb.io):
// ein Bildstapel aus den Higgsfield-Szenen läuft beim Scrollen vor und zurück, die Texte der Kapitel blenden ein.
(function () {
  const root = document.querySelector('[data-story]');
  if (!root) return;
  const canvas = root.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const steps = [...root.querySelectorAll('[data-step]')];
  const seq = JSON.parse(root.dataset.seq); // [["c1",121],["c2",96],...]
  // Handy hochkant: eigener, kleiner Bildsatz (nur die sichtbare Mitte) und kein Video (06.12.2026)
  const phone = matchMedia('(max-width: 767px) and (orientation: portrait)').matches;
  const base = phone ? 'assets/seq-m/' : 'assets/seq-d/';
  const files = [];
  seq.forEach(([p, n]) => { for (let i = 0; i < n; i++) files.push(base + p + '-' + String(i).padStart(4, '0') + '.webp?r=' + (root.dataset.rev || 1)); });
  const N = files.length;
  const imgs = new Array(N);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Alle Bilder gepackt vorladen, entpackt (ImageBitmap) nur rund um die aktuelle Stelle:
  // 511 entpackte Bilder wären rund 3 GB Speicher und das Abspielen stockt (06.12.2026)
  const BACK = 20, AHEAD = 40;
  const bmp = new Array(N), busy = new Array(N);
  let mid = 0;
  const inWin = i => i >= mid - BACK && i <= mid + AHEAD;
  function load(i) { return imgs[i] || (imgs[i] = fetch(files[i]).then(r => { if (!r.ok) throw 0; return r.blob(); }).catch(() => { imgs[i] = null; })); }
  function unpack(i) {
    if (bmp[i] || busy[i]) return;
    busy[i] = true;
    load(i).then(bl => bl && inWin(i) ? createImageBitmap(bl) : null).then(b => {
      if (!b) return;
      if (inWin(i)) { bmp[i] = b; if (Math.abs(i - cur) < 2) paint(cur, true); } else b.close();
    }).catch(() => {}).finally(() => { busy[i] = false; });
  }
  function windowTo(i) {
    mid = i;
    for (let j = 0; j < N; j++) if (bmp[j] && !inWin(j)) { bmp[j].close(); bmp[j] = null; }
    for (let d = 0; d <= AHEAD; d++) { if (i + d < N) unpack(i + d); if (d <= BACK && i - d >= 0) unpack(i - d); }
  }

  let pos = 0, cur = 0, raf2 = 0, filmOn = false, slow = 0;
  function size() {
    const r = canvas.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(r.width * d); canvas.height = Math.round(r.height * d);
    paint(cur, true);
  }
  function near(i) {
    for (let d = 0; d < 60; d++) { if (bmp[i - d]) return i - d; if (bmp[i + d]) return i + d; }
    return -1;
  }
  function cover(b, alpha) {
    const cw = canvas.width, ch = canvas.height, s = Math.max(cw / b.width, ch / b.height);
    const w = b.width * s, h = b.height * s;
    ctx.globalAlpha = alpha;
    ctx.drawImage(b, (cw - w) / 2, (ch - h) / 2, w, h);
    ctx.globalAlpha = 1;
  }
  let lastKey = '';
  function paint(x, force) {
    // zwei Nachbarbilder weich ineinander blenden: wirkt wie ein Film, auch zwischen den Einzelbildern
    const i = Math.floor(x), f = x - i;
    const a = bmp[i] ? i : near(i), bIdx = Math.min(N - 1, i + 1);
    if (a < 0) return;
    const key = a + ':' + (bmp[bIdx] && a === i ? f.toFixed(2) : '0');
    if (!force && key === lastKey) return;
    lastKey = key;
    ctx.imageSmoothingQuality = 'high';
    cover(bmp[a], 1);
    if (a === i && f > 0.02 && bmp[bIdx]) cover(bmp[bIdx], f);
  }
  function loop() {
    // die Anzeige folgt dem Scrollen mit sanfter Verzögerung, so gibt es keine Sprünge
    cur += (pos - cur) * 0.2;
    if (Math.abs(pos - cur) < 0.01) cur = pos;
    paint(cur);
    raf2 = cur === pos ? 0 : requestAnimationFrame(loop);
  }

  function progress() {
    const r = root.getBoundingClientRect(), span = root.offsetHeight - innerHeight;
    return Math.min(1, Math.max(0, -r.top / Math.max(1, span)));
  }
  function tick() {
    const p = progress();
    pos = reduce ? 0 : p * (N - 1);
    const w = Math.round(pos);
    if (!filmOn) windowTo(w);
    if (!raf2 && !filmOn) raf2 = requestAnimationFrame(loop);
    steps.forEach(el => {
      const a = +el.dataset.from, b = +el.dataset.to;
      el.classList.toggle('is-on', p >= a && p < b || (b >= 1 && p >= a));
    });
    root.style.setProperty('--story-p', p.toFixed(4));
    root.classList.toggle('is-moving', p > 0.02);
  }

  // zuerst nur die ersten Bilder; der Rest lädt erst, wenn jemand scrollt, und nie gleichzeitig mit dem Film
  windowTo(0);
  let idx = 0;
  let preOn = false;
  function pre() {
    if (!filmOn && !slow) { const end = Math.min(N, idx + 8); for (; idx < end; idx++) load(idx); }
    if (idx < N) setTimeout(pre, filmOn || slow ? 1000 : 120);
  }
  addEventListener('scroll', () => { if (!preOn && scrollY > 20) { preOn = true; setTimeout(pre, 600); } }, { passive: true });
  (function first() { if (bmp[0]) paint(0, true); else setTimeout(first, 50); })();

  addEventListener('scroll', () => requestAnimationFrame(tick), { passive: true });
  addEventListener('resize', size);
  size(); tick();

  // Play-Knopf: fährt selbst durch Geschichte und Seite, hält bei jedem Text zum Lesen an.
  const btn = document.querySelector('[data-story-play]');
  if (!btn) return;
  const FPS = 15;
  // Lesepause nach Textlänge (Remo 07.12.2026): 1.5 s zum Ankommen, 0.3 s je Wort; ab dem 51. Wort 0.15 s, weil man Karten und Listen überfliegt
  const readTime = n => Math.max(4000, 1500 + 300 * Math.min(n, 50) + 150 * Math.max(0, n - 50));
  let playing = false, raf = 0, holdUntil = 0, held = new Set(), secIdx = -1, secT = 0;
  const label = btn.querySelector('[data-label]');

  // Film: je Szene ein Video, als Blob vorgeladen; ohne Film (lädt noch, Fehler) läuft der Bildstapel wie bisher
  const films = (phone ? '' : root.dataset.film || '').split(' ').filter(Boolean);
  const off = []; seq.reduce((o, [, n], k) => (off[k] = o, o + n), 0);
  const vids = films.map(() => null);
  let scene = -1;
  function prepare(k) {
    if (reduce || k >= films.length || vids[k]) return;
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.className = 'story__film'; v.setAttribute('aria-hidden', 'true');
    vids[k] = v;
    fetch(films[k]).then(r => { if (!r.ok) throw 0; return r.blob(); }).then(bl => { v.src = URL.createObjectURL(bl); v.load(); canvas.after(v); })
      .catch(() => { v.dataset.bad = '1'; });
  }
  const ready = k => vids[k] && !vids[k].dataset.bad && vids[k].readyState >= 3;
  function sceneAt(f) { let k = off.length - 1; while (k > 0 && f < off[k]) k--; return k; }
  function showFilm(k, t, then) {
    const v = vids[k];
    scene = k;
    const go = () => {
      if (scene !== k) return;
      vids.forEach((x, j) => x && x.classList.toggle('is-on', j === k));
      vids.forEach((x, j) => x && j !== k && x.pause());
      filmOn = true; slow = 0; if (then) then();
    };
    if (Math.abs(v.currentTime - t) < 0.03) go();
    else { v.addEventListener('seeked', go, { once: true }); v.currentTime = t; }
    prepare(k + 1);
  }
  function hideFilm() {
    if (scene < 0) return;
    vids.forEach(x => x && x.pause());
    scene = -1; filmOn = false;
    tick(); cur = pos;
    // erst ausblenden, wenn das passende Einzelbild gezeichnet ist, sonst blitzt ein altes Bild auf
    const t0 = performance.now();
    (function wait() {
      if (filmOn) return;
      if (!bmp[Math.round(pos)] && performance.now() - t0 < 1500) { requestAnimationFrame(wait); return; }
      paint(cur, true);
      requestAnimationFrame(() => { if (!filmOn) vids.forEach(x => x && x.classList.remove('is-on')); });
    })();
  }
  if (!reduce && !(navigator.connection && navigator.connection.saveData)) setTimeout(() => prepare(0), 1200);

  function setPlaying(on) {
    playing = on; btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    label.textContent = on ? 'Pause' : (progress() > 0.01 || scrollY > 10 ? 'Weiter abspielen' : 'Geschichte abspielen');
    document.documentElement.classList.toggle('is-autoplay', on);
    if (on) { prepare(sceneAt(pos)); last = performance.now(); raf = requestAnimationFrame(step); }
    else { cancelAnimationFrame(raf); ride = null; slow = 0; readOff(); hideFilm(); }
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
    const span = root.offsetHeight - innerHeight, top = root.offsetTop;
    if (now < holdUntil) { if (scene >= 0 && !vids[scene].paused) vids[scene].pause(); raf = requestAnimationFrame(step); return; }
    if (scrollY < top + span - 2) {
      if (lit.length) readOff();
      // bei jedem Kapiteltext zum Lesen anhalten
      const p = progress();
      for (const el of steps) {
        const k = el.dataset.from;
        if (+k > 0 && p >= +k + 0.03 && !held.has(k)) { held.add(k); const ms = readTime(prime([el])); holdUntil = now + ms; root.style.setProperty('--lesezeit', ms + 'ms'); root.classList.add('is-lesen'); el.classList.add('is-lesen'); readOn(ms); raf = requestAnimationFrame(step); return; }
      }
      const f = p * (N - 1), k = scene >= 0 ? scene : sceneAt(f);
      if (ready(k)) {
        const v = vids[k];
        if (scene < 0) showFilm(k, Math.min(v.duration - 0.05, (f - off[k]) / FPS), () => v.play().catch(() => {}));
        else if (filmOn) {
          const len = seq[k][1];
          if (v.ended || v.currentTime * FPS >= len - 0.5) {
            if (k + 1 < seq.length) {
              if (ready(k + 1)) showFilm(k + 1, 0, () => vids[k + 1].play().catch(() => {}));
              // langsames Netz: ist der nächste Film nach 1 s nicht da, laufen die Einzelbilder weiter, statt dass das Bild steht (07.12.2026)
              else if (!slow) { slow = now; windowTo(off[k + 1]); }
              else if (!vids[k + 1] || vids[k + 1].dataset.bad || (now - slow > 1000 && bmp.slice(off[k + 1], off[k + 1] + 15).filter(Boolean).length === 15)) { scrollTo(0, top + span * (off[k + 1] + 0.5) / (N - 1)); hideFilm(); }
            } else { scrollTo(0, top + span); hideFilm(); }
          } else {
            if (v.paused) v.play().catch(() => {});
            scrollTo(0, top + span * Math.min(N - 1, off[k] + v.currentTime * FPS) / (N - 1));
          }
        }
      } else if (scene < 0) {
        prepare(k);
        const pxPerFrame = span / Math.max(1, N - 1);
        scrollTo(0, Math.min(top + span, scrollY + pxPerFrame * FPS * dt / 1000));
      }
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
