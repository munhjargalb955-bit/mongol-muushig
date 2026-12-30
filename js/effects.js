/* =====================================================================
   Монгол хөзөр цуврал — хөдөлгөөн, дуу, баярын эффект (design-v2)
   Энэ файл Хөзөр, Муушиг, 108, 13 тоглоомд яг ижил байна.
   Хэрэглэх сан: Anime.js 3.2.2 (MIT), canvas-confetti 1.9.3 (ISC),
   Kenney Casino Audio (CC0). Дэлгэрэнгүй: CREDITS.md
   Тоглоомын дүрэм, сүлжээнд огт хамаарахгүй — зөвхөн харагдац, дуу.
   ===================================================================== */
(function () {
  'use strict';

  const MAX_MS = 400;          // нэг хөдөлгөөн үүнээс урт байхгүй
  const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const reduced = () => !!(mq && mq.matches);
  const canAnimate = () => !reduced() && !document.hidden && typeof window.anime === 'function';

  function rectOf(x) {
    if (!x) return null;
    if (typeof x === 'string') x = document.querySelector(x);
    if (!x) return null;
    if (x.getBoundingClientRect) {
      const r = x.getBoundingClientRect();
      return r.width || r.height ? r : null;
    }
    return x.width != null ? x : null;
  }
  const center = r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

  function reset(el) { el.style.transform = ''; el.style.opacity = ''; el.style.willChange = ''; }

  /** Нэг элементийг хөдөлгөнө. keep=true бол төгсгөлийн байдлыг үлдээнэ (жишээ нь алга болох үед). */
  function run(el, props, dur, delay, keep) {
    return new Promise(resolve => {
      let done = false;
      const d = Math.min(MAX_MS, dur || 300);
      const w = delay || 0;
      const finish = () => {
        if (done) return;
        done = true;
        if (!keep) reset(el);
        resolve();
      };
      el.style.willChange = 'transform, opacity';
      try {
        window.anime(Object.assign({ targets: el, duration: d, delay: w, easing: 'easeOutCubic', complete: finish }, props));
      } catch (e) { finish(); return; }
      // Таб нуугдсан үед хөдөлгөөн зогсож болох тул заавал дуусгана
      setTimeout(finish, d + w + 150);
    });
  }

  /** Мод нэг газраас нөгөө рүү нисэж ирнэ (el нь очих газартаа аль хэдийн зурагдсан). */
  function fly(el, from, opts) {
    opts = opts || {};
    if (!el || !canAnimate()) return Promise.resolve();
    const fr = rectOf(from);
    const to = el.getBoundingClientRect();
    if (!fr || !to.width) return Promise.resolve();
    const a = center(fr), b = center(to);
    const s = opts.scale != null ? opts.scale : Math.max(0.35, Math.min(1.4, fr.width / to.width));
    const rot = opts.rotate != null ? opts.rotate : (a.x < b.x ? -12 : 12);
    return run(el, {
      translateX: [a.x - b.x, 0],
      translateY: [a.y - b.y, 0],
      scale: [s, 1],
      rotate: [rot, 0],
      opacity: [opts.fade ? 0.15 : 1, 1],
    }, opts.duration || 300, opts.delay || 0);
  }

  /** Мод тараах: хөзрийн овооноос гарт нэг нэгээр. Бүх дараалал 0.4 сек-д багтана. */
  function deal(cards, from) {
    const list = Array.prototype.filter.call(cards || [], Boolean);
    if (!list.length || !canAnimate()) return Promise.resolve();
    const fr = rectOf(from) || { left: window.innerWidth / 2 - 24, top: window.innerHeight * 0.3, width: 48, height: 68 };
    const dur = 260;
    const step = list.length > 1 ? Math.min(45, (MAX_MS - dur) / (list.length - 1)) : 0;
    const a = center(fr);
    const items = list.map(el => ({ el, r: el.getBoundingClientRect() }));
    return Promise.all(items.map((it, i) => {
      if (!it.r.width) return null;
      const b = center(it.r);
      it.el.style.opacity = '0';
      return run(it.el, {
        translateX: [a.x - b.x, 0],
        translateY: [a.y - b.y, 0],
        scale: [Math.max(0.3, Math.min(1, fr.width / it.r.width)), 1],
        rotate: [-14 + (i % 3) * 7, 0],
        opacity: [0, 1],
      }, dur, i * step);
    }));
  }

  /** Мод эргүүлж нүүрийг нь харуулна. */
  function flip(el, opts) {
    if (!el || !canAnimate()) return Promise.resolve();
    return run(el, { rotateY: [90, 0], scale: [0.94, 1] }, 300, (opts && opts.delay) || 0);
  }

  /** Ширээн дээрх модыг идсэн хүн рүү цуглуулна. done заавал дуудагдана. */
  function collect(els, to, done) {
    const list = Array.prototype.slice.call(els || []);
    let called = false;
    const fin = () => { if (!called) { called = true; if (done) done(); } };
    const tr = rectOf(to);
    if (!list.length || !tr || !canAnimate()) { fin(); return; }
    const t = center(tr);
    Promise.all(list.map((el, i) => {
      const c = center(el.getBoundingClientRect());
      return run(el, { translateX: t.x - c.x, translateY: t.y - c.y, scale: 0.3, rotate: 8, opacity: 0, easing: 'easeInCubic' }, 320, i * 20, true);
    })).then(fin);
    setTimeout(fin, 560);
  }

  /** Ар талтай "сүүдэр" мод нэг газраас нөгөө рүү нисээд алга болно (овооноос мод татах г.м.). */
  function ghost(html, from, to, opts) {
    opts = opts || {};
    const fr = rectOf(from), tr = rectOf(to);
    if (!fr || !tr || !canAnimate()) return Promise.resolve();
    const g = document.createElement('div');
    g.className = 'fx-ghost';
    g.setAttribute('aria-hidden', 'true');
    g.style.cssText = 'position:fixed;left:' + fr.left + 'px;top:' + fr.top + 'px;width:' + fr.width + 'px;z-index:45;pointer-events:none;';
    g.innerHTML = html;
    document.body.appendChild(g);
    const a = center(fr), b = center(tr);
    return run(g, {
      translateX: [0, b.x - a.x],
      translateY: [0, b.y - a.y],
      scale: [1, opts.scale != null ? opts.scale : 0.6],
      opacity: [1, opts.fadeTo != null ? opts.fadeTo : 0.2],
      easing: 'easeInOutCubic',
    }, opts.duration || 320, opts.delay || 0, true).then(() => g.remove());
  }

  /** Жижиг "цохилт" — анхаарал татах. */
  function pop(el) {
    if (!el || !canAnimate()) return Promise.resolve();
    return run(el, { scale: [{ value: 1.08, duration: 120 }, { value: 1, duration: 150 }] }, 270);
  }

  /** Гарын модыг сэнс хэлбэрээр дэлгэнэ (мөр бүрийг тусад нь). */
  function fan(hand) {
    if (!hand) return;
    const cards = Array.prototype.filter.call(hand.children, c => c.classList && c.classList.contains('card'));
    if (!cards.length) return;
    hand.classList.add('fx-still');
    const rows = [];
    let key = null;
    for (const c of cards) {
      const k = Math.round(c.offsetTop / 10);
      if (k !== key) { rows.push([]); key = k; }
      rows[rows.length - 1].push(c);
    }
    // Хамгийн захын мод 8° (олон мөртэй бол 4°) хүртэл хазайна — дэлгэцээс гарахгүй
    const outer = rows.length > 1 ? 4 : 8;
    for (const row of rows) {
      const n = row.length;
      const step = n <= 1 ? 0 : Math.min(4.2, (2 * outer) / (n - 1));
      row.forEach((c, i) => {
        const o = i - (n - 1) / 2;
        c.style.setProperty('--fr', (o * step).toFixed(2) + 'deg');
        c.style.setProperty('--fy', (o * o * step * 0.2).toFixed(1) + 'px');
      });
    }
    void hand.offsetWidth;
    requestAnimationFrame(() => hand.classList.remove('fx-still'));
  }

  /** Гар өөрчлөгдөх бүрт автоматаар сэнсэлнэ. */
  function watchHand(sel) {
    const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
    if (!el || el.__fxFan) return;
    el.__fxFan = true;
    const go = () => fan(el);
    if (window.MutationObserver) new MutationObserver(go).observe(el, { childList: true });
    let rt = 0;
    window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(go, 80); });
    go();
  }

  // ------------------------------------------------------------------
  //  Дуу: Kenney Casino Audio (mp3 — iPhone дээр ажиллана)
  // ------------------------------------------------------------------
  const FILES = {
    deal: ['deal-1', 'deal-2', 'deal-3'],
    place: ['place-1', 'place-2', 'place-3'],
    take: ['take-1', 'take-2'],
    flip: ['flip'],
    fan: ['fan'],
    shuffle: ['shuffle'],
  };
  const buffers = {};
  let actx = null;
  let loading = null;

  function audio() {
    if (!actx) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      try { actx = new C(); } catch (e) { return null; }
    }
    if (actx.state === 'suspended') { try { actx.resume(); } catch (e) { /* */ } }
    return actx;
  }

  function load() {
    if (loading) return loading;
    const c = audio();
    if (!c || !window.fetch) { loading = Promise.resolve(); return loading; }
    const names = [];
    Object.keys(FILES).forEach(k => FILES[k].forEach(n => names.push(n)));
    loading = Promise.all(names.map(n => fetch('sounds/' + n + '.mp3')
      .then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then(b => new Promise((res, rej) => c.decodeAudioData(b, res, rej)))
      .then(buf => { buffers[n] = buf; })
      .catch(() => { /* дуу гарахгүй — синтез дуу ажиллана */ })));
    return loading;
  }

  // iPhone: дууг заавал хэрэглэгчийн анхны хүрэлтээр нээнэ
  function unlock() {
    const c = audio();
    if (!c) return;
    try {
      const b = c.createBuffer(1, 1, 22050);
      const s = c.createBufferSource();
      s.buffer = b; s.connect(c.destination); s.start(0);
    } catch (e) { /* */ }
    load();
  }
  ['pointerdown', 'touchend', 'keydown'].forEach(ev =>
    window.addEventListener(ev, unlock, { capture: true, passive: true }));

  /** Бичлэгтэй дуу тоглуулна. Ачаалаагүй бол false буцаана (тэгвэл тоглоом өөрийн дууг гаргана). */
  function sample(kind, opts) {
    opts = opts || {};
    const names = FILES[kind];
    if (!names || !actx) return false;
    if (actx.state !== 'running') { try { actx.resume(); } catch (e) { /* */ } return false; }
    const count = Math.max(1, opts.count || 1);
    let played = false;
    for (let i = 0; i < count; i++) {
      const buf = buffers[names[(Math.random() * names.length) | 0]];
      if (!buf) continue;
      const src = actx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = 0.94 + Math.random() * 0.12;
      const g = actx.createGain();
      g.gain.value = opts.gain != null ? opts.gain : 0.85;
      src.connect(g); g.connect(actx.destination);
      src.start(actx.currentTime + (opts.when || 0) + i * (opts.gap || 0.07));
      played = true;
    }
    return played;
  }

  // ------------------------------------------------------------------
  //  Ялалт: зөвхөн тоглолтод хожсон үед конфетти
  // ------------------------------------------------------------------
  function cssVar(name, fb) {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name);
    return (v && v.trim()) || fb;
  }

  function celebrate() {
    if (reduced() || typeof window.confetti !== 'function') return;
    const colors = [cssVar('--gold', '#e8b53e'), cssVar('--gold-l', '#f8dc8c'), cssVar('--acc', '#e04452'), '#fdf8ee'];
    const base = { particleCount: 70, spread: 68, startVelocity: 50, ticks: 190, scalar: 0.95, colors, zIndex: 120, disableForReducedMotion: true };
    try {
      window.confetti(Object.assign({}, base, { angle: 60, origin: { x: 0, y: 0.82 } }));
      window.confetti(Object.assign({}, base, { angle: 120, origin: { x: 1, y: 0.82 } }));
      setTimeout(() => window.confetti(Object.assign({}, base, { particleCount: 55, angle: 90, spread: 110, startVelocity: 38, origin: { x: 0.5, y: 0.55 } })), 260);
    } catch (e) { /* */ }
  }

  /** Тоглолтын төгсгөлийн цонхыг хожил/хожигдлоор ялгаж харуулна. */
  function result(sheet, won) {
    if (!sheet) return;
    sheet.classList.toggle('is-win', !!won);
    sheet.classList.toggle('is-lose', !won);
    if (won) setTimeout(celebrate, 140);
  }

  window.FX = { MAX_MS, reduced, fly, deal, flip, collect, ghost, pop, fan, watchHand, sample, unlock, celebrate, result };
})();
