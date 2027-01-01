/* Муушиг — UI. Дүрэм rules.js-д, сүлжээ net.js-д. */
(function () {
  'use strict';
  const R = window.MuushigRules;
  const Bot = window.MuushigBot;
  const Net = window.MuushigNet;
  const C = window.MuushigCards;
  const S = window.MuushigSound;
  const FX = window.FX;

  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const SESSION_KEY = 'muushig.session';
  const TOKEN_KEY = 'muushig.token';
  const NAME_KEY = 'muushig.name';
  const BOTS_KEY = 'muushig.bots';
  const params = new URLSearchParams(location.search);
  const AUTOPLAY = params.has('autoplay'); // тестэд: өөрийн ээлжийг бот шиг автоматаар тоглоно
  const HOLD_MS = Net.TRICK_HOLD_MS * Net.SPEED;
  const NEXT_MS = 10000 * Net.SPEED;

  const store = {
    get(k, sess) { try { return (sess ? sessionStorage : localStorage).getItem(k); } catch (e) { return null; } },
    set(k, v, sess) { try { (sess ? sessionStorage : localStorage).setItem(k, v); } catch (e) { /* */ } },
    del(k, sess) { try { (sess ? sessionStorage : localStorage).removeItem(k); } catch (e) { /* */ } },
    json(k, sess) { try { return JSON.parse(this.get(k, sess) || 'null'); } catch (e) { return null; } },
  };

  const ui = {
    session: null,
    role: null,
    view: null,
    status: null,
    sel: [],
    takeTrump: false,
    pick: null,
    selKey: null,
    lastSeq: null,
    lastGameNo: null,
    hold: null, // идсэний дараа ширээг түр харуулах: {cards, winner, timer}
    pendingModal: null,
    handShown: null,
    overShown: null,
    wasMyTurn: false,
    autoTimer: null,
    nextTimer: null,
    dealAnim: false,
    flyFrom: null,
    touched: false,
    deckOpen: false,
  };

  // ------------------------------------------------------------------
  //  Туслахууд
  // ------------------------------------------------------------------
  function esc(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  const minus = n => (n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0');
  const initial = name => esc((String(name).trim()[0] || '?').toUpperCase());

  let toastTimer = null;
  function toast(msg, kind, ms) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    t.className = 'toast' + (kind ? ' ' + kind : '');
    requestAnimationFrame(() => t.classList.add('show'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.classList.remove('show'); setTimeout(() => { t.hidden = true; }, 250); }, ms || 2600);
  }

  function token() {
    let t = store.get(TOKEN_KEY, true);
    if (!t) { t = Net.randToken(); store.set(TOKEN_KEY, t, true); }
    return t;
  }

  function showScreen(id) {
    $$('.screen').forEach(s => s.classList.toggle('active', s.id === id));
    document.body.dataset.screen = id;
  }

  function openModal(id) {
    const m = $(id);
    if (!m.hidden && m.classList.contains('open')) return;
    m.hidden = false;
    requestAnimationFrame(() => m.classList.add('open'));
  }
  function closeModal(id) { const m = $(id); m.classList.remove('open'); m.hidden = true; }
  function isOpen(id) { return !$(id).hidden; }

  function roomLink(code) { return location.origin + location.pathname + '?room=' + code; }
  function setUrlRoom(code) {
    const url = code ? location.pathname + '?room=' + code : location.pathname;
    if (location.pathname + location.search !== url) history.replaceState(null, '', url);
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  function myName() { return Net.cleanName($('#nameIn').value) || ''; }

  // ------------------------------------------------------------------
  //  Сүлжээтэй холбох
  // ------------------------------------------------------------------
  const handlers = {
    onView(v) { onView(v); },
    onStatus(st) { ui.status = st; renderConn(); },
    onError(msg) { toast(msg, 'err'); S.play('error'); },
    onFatal(msg) { fatal(msg); },
  };

  function resetUi() {
    clearTimeout(ui.autoTimer);
    clearInterval(ui.nextTimer);
    if (ui.hold) clearTimeout(ui.hold.timer);
    Object.assign(ui, { view: null, status: null, sel: [], takeTrump: false, pick: null, selKey: null, lastSeq: null, lastGameNo: null, hold: null, pendingModal: null, handShown: null, overShown: null, wasMyTurn: false });
    ['#mHand', '#mOver', '#mScores', '#mLeave'].forEach(closeModal);
  }

  function startHost(opts) {
    resetUi();
    ui.role = 'host';
    ui.session = new Net.Host(Object.assign({ token: token() }, opts), handlers);
    store.set(SESSION_KEY, JSON.stringify({ role: 'host' }), true);
    if (!opts.local && !(opts.restore && opts.restore.local)) showScreen('lobby');
  }

  function startClient(code, name, rejoin) {
    resetUi();
    ui.role = 'client';
    ui.session = new Net.Client({ code, name, token: token(), rejoin }, handlers);
    store.set(SESSION_KEY, JSON.stringify({ role: 'client', code, name }), true);
    setUrlRoom(code);
    showScreen('lobby');
    renderLobbyWaiting(code);
  }

  function leave() {
    if (ui.session) ui.session.leave();
    ui.session = null;
    ui.role = null;
    store.del(SESSION_KEY, true);
    resetUi();
    setUrlRoom(null);
    $('#conn').hidden = true;
    showScreen('home');
  }

  function fatal(msg) {
    if (ui.session) { try { ui.session.leave(true); } catch (e) { /* */ } }
    ui.session = null;
    store.del(SESSION_KEY, true);
    resetUi();
    setUrlRoom(null);
    $('#conn').hidden = true;
    showScreen('home');
    toast(msg, 'err', 5000);
  }

  function renderConn() {
    const st = ui.status;
    const ov = $('#conn');
    if (!st || st.type === 'online' || (st.type === 'server-lost' && ui.role === 'host')) {
      ov.hidden = true;
      if (st && st.type === 'server-lost') toast(st.text, 'err');
      return;
    }
    let text = st.text || 'Холбогдож байна…';
    if (st.type === 'host-left') text = 'Өрөөний эзэн гарлаа.\nЭзэн буцаж орж ирвэл тоглолт үргэлжилнэ. Эсвэл нүүр хуудас руу буцна уу.';
    $('#connText').textContent = text;
    ov.classList.toggle('host-left', st.type === 'host-left');
    ov.hidden = false;
  }

  // ------------------------------------------------------------------
  //  Харагдац ирэх
  // ------------------------------------------------------------------
  function onView(v) {
    const prev = ui.view;
    ui.view = v;
    if (v.room) store.set(SESSION_KEY, JSON.stringify(ui.role === 'host' ? { role: 'host' } : { role: 'client', code: v.room, name: (ui.session && ui.session.name) || '' }), true);
    if (ui.role === 'host' && v.room) setUrlRoom(v.room);
    if (v.phase === 'lobby') {
      ['#mHand', '#mOver'].forEach(closeModal);
      showScreen('lobby');
      if (!prev || prev.players.length < v.players.length) { if (prev) S.play('join'); }
      renderLobby(v);
      return;
    }
    const g = v.game;
    if (!g) return;
    showScreen('game');
    if (v.gameNo !== ui.lastGameNo) {
      ui.lastGameNo = v.gameNo;
      ui.lastSeq = null;
      ui.handShown = null;
      ui.overShown = null;
      if (ui.hold) { clearTimeout(ui.hold.timer); ui.hold = null; }
      ['#mHand', '#mOver'].forEach(closeModal);
    }
    const first = ui.lastSeq === null;
    const fresh = !first && g.seq !== ui.lastSeq;
    ui.flyFrom = null;
    ui.dealAnim = false;
    if (fresh) handleEvents(g);
    else if (first) {
      // Дахин холбогдсон/анх орсон: шууд харуулна
      if (g.phase === 'handEnd' && ui.handShown !== g.handNo) { ui.handShown = g.handNo; openHandModal(); }
      if (g.phase === 'over' && ui.overShown !== v.gameNo) { ui.overShown = v.gameNo; openOverModal(); }
      ui.dealAnim = g.phase === 'bid';
    }
    ui.lastSeq = g.seq;
    if (g.phase !== 'handEnd') { closeModal('#mHand'); clearInterval(ui.nextTimer); }
    const key = g.handNo + ':' + g.phase + ':' + g.turn + ':' + g.trickNo + ':' + g.trick.length + (g.trumpStepBy ? ':t' : '');
    if (key !== ui.selKey) { ui.selKey = key; ui.sel = []; ui.takeTrump = false; ui.pick = null; }
    renderGame();
    flyIn();
    const mine = !g.spectator && g.turn === g.you && (g.phase === 'bid' || g.phase === 'exchange' || g.phase === 'play');
    if (mine && !ui.wasMyTurn) {
      setTimeout(() => S.play('turn'), ui.hold ? HOLD_MS : 120);
      if (ui.touched && navigator.vibrate) try { navigator.vibrate(25); } catch (e) { /* */ }
    }
    ui.wasMyTurn = mine;
    if (isOpen('#mScores')) renderScores();
    maybeAutoplay();
  }

  function handleEvents(g) {
    const me = g.you;
    for (const e of g.events || []) {
      if (e.type === 'deal') { S.play('deal'); ui.dealAnim = true; closeModal('#mHand'); }
      else if (e.type === 'bid') {
        S.play(e.play ? 'bidIn' : 'bidOut');
        if (e.pid !== me) bubble(e.pid, e.skips ? '3 өнжсөн: заавал орлоо' : e.forced ? 'Автоматаар орлоо' : e.play ? 'Орлоо' : 'Өнжлөө', e.play ? 'in' : '');
      } else if (e.type === 'exchange') {
        if (!e.auto) S.play('swap');
        if (e.pid !== me) bubble(e.pid, (e.n ? e.n + ' мод сольлоо' : 'Солисонгүй') + (e.trump ? ' + хөзөр' : ''), e.trump ? 'gold' : '');
      } else if (e.type === 'trumpTake') {
        if (e.take) S.play('swap');
        if (e.pid !== me) bubble(e.pid, e.take ? 'Хөзрийг авлаа' : 'Хөзөр авсангүй', e.take ? 'gold' : '');
      } else if (e.type === 'play') {
        S.play('card');
        ui.flyFrom = { pid: e.pid, card: e.card, rect: e.pid === me ? handRect(e.card) : null };
      } else if (e.type === 'trick') {
        if (ui.hold) clearTimeout(ui.hold.timer);
        const hold = { cards: e.cards, winner: e.winner, no: e.no };
        hold.timer = setTimeout(() => endHold(hold), HOLD_MS);
        ui.hold = hold;
        setTimeout(() => S.play(e.winner === me ? 'myTrick' : 'trick'), 200);
      } else if (e.type === 'handEnd') {
        ui.pendingModal = 'hand';
      } else if (e.type === 'over') {
        ui.pendingModal = 'over';
      }
    }
    // Шинэ тойрог эхэлбэл өмнөх тойргийн харуулгыг зогсооно
    if (ui.hold && g.trick.length) { clearTimeout(ui.hold.timer); ui.hold = null; }
    if (ui.pendingModal && !ui.hold) showPending();
  }

  function endHold(hold) {
    if (ui.hold !== hold) return;
    collectTrick(hold.winner, () => {
      if (ui.hold !== hold) return;
      ui.hold = null;
      renderGame();
      showPending();
    });
  }

  function showPending() {
    const v = ui.view;
    const g = v && v.game;
    const p = ui.pendingModal;
    ui.pendingModal = null;
    if (!g) return;
    if (p === 'hand' && g.phase === 'handEnd' && ui.handShown !== g.handNo) { ui.handShown = g.handNo; openHandModal(); }
    if (p === 'over' && g.phase === 'over' && ui.overShown !== v.gameNo) { ui.overShown = v.gameNo; openOverModal(); }
  }

  function maybeAutoplay() {
    if (!AUTOPLAY) return;
    clearTimeout(ui.autoTimer);
    const v = ui.view;
    const g = v && v.game;
    if (!g || g.spectator || g.turn !== g.you) return;
    const seq = g.seq;
    ui.autoTimer = setTimeout(() => {
      const gv = ui.view && ui.view.game;
      if (!gv || gv.seq !== seq || gv.turn !== gv.you) return;
      const a = Bot.chooseAction(gv);
      if (a) ui.session.sendAction(a);
    }, (ui.hold ? HOLD_MS : 0) + 500 * Net.SPEED + Math.random() * 400 * Net.SPEED);
  }

  // ------------------------------------------------------------------
  //  Хөдөлгөөн
  // ------------------------------------------------------------------
  function chipEl(pid) {
    const v = ui.view;
    if (v && v.game && pid === v.game.you) return $('#me');
    return document.querySelector('.opp[data-pid="' + pid + '"]');
  }
  function handRect(card) {
    const el = document.querySelector('#hand .card[data-cid="' + card + '"]');
    return el ? el.getBoundingClientRect() : null;
  }

  function bubble(pid, text, cls) {
    const el = chipEl(pid);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const b = document.createElement('div');
    b.className = 'bubble' + (cls ? ' ' + cls : '');
    b.textContent = text;
    b.style.left = (r.left + r.width / 2) + 'px';
    b.style.top = (r.bottom + 6 + 26) + 'px';
    $('#fx').appendChild(b);
    setTimeout(() => b.remove(), 2000);
  }

  function flyIn() {
    const f = ui.flyFrom;
    ui.flyFrom = null;
    if (!f) return;
    const el = document.querySelector('#trick .card[data-cid="' + f.card + '"]');
    if (!el) return;
    let from = f.rect;
    if (!from) { const c = chipEl(f.pid); if (c) from = c.getBoundingClientRect(); }
    if (!from) return;
    FX.fly(el, from, f.rect ? {} : { scale: 0.4, fade: true });
  }

  function collectTrick(winner, done) {
    // Хуудас харагдахгүй үед хөдөлгөөн зогсдог тул нөөц таймераар заавал дуусгана
    FX.collect($$('#trick .card'), chipEl(winner), done);
  }

  // ------------------------------------------------------------------
  //  Нүүр, өрөө
  // ------------------------------------------------------------------
  function renderLobbyWaiting(code) {
    $('#lobbyCode').textContent = code;
    $('#seats').innerHTML = '<li class="seat empty">Холбогдож байна…</li>';
    $('#btnStart').hidden = true;
    $('#lobbyHint').textContent = '';
  }

  function renderLobby(v) {
    $('#lobbyCode').textContent = v.room || '·····';
    $('#btnShare').hidden = !navigator.share;
    const host = v.isHost;
    const rows = [];
    const seats = v.seats || R.MAX_PLAYERS;
    for (let i = 0; i < Math.max(seats, v.players.length); i++) {
      const p = v.players[i];
      if (p) {
        const tags = [];
        if (p.isHost) tags.push('<span class="tag-pill">Эзэн</span>');
        if (p.id === v.you) tags.push('<span class="tag-pill me">Та</span>');
        if (p.isBot) tags.push('<span class="tag-pill">Бот</span>');
        if (!p.online) tags.push('<span class="tag-pill off">Тасарсан</span>');
        const av = p.isBot ? '<svg class="ic"><use href="#i-bot"/></svg>' : initial(p.name);
        const mv = host && !p.isHost && !p.isBot ? '<button class="btn ghost" data-towatch="' + p.id + '" title="Үзэгчийн суудал руу шилжүүлэх">Үзэгч</button>' : '';
        const rm = host && !p.isHost ? '<button class="btn ghost" data-rm="' + p.id + '">Хасах</button>' : '';
        rows.push('<li class="seat"><span class="avatar">' + av + '</span><span class="nm">' + esc(p.name) + '</span>' + tags.join('') + mv + rm + '</li>');
      } else {
        rows.push('<li class="seat empty"><span class="avatar" style="opacity:.35">·</span><span class="nm">Хоосон суудал</span>' +
          (host ? '<button class="btn ghost" data-addbot>+ Бот нэмэх</button>' : '') + '</li>');
      }
    }
    const ws = v.watchers || [];
    rows.push('<li class="seat-sub">Үзэгчийн суудал' + (ws.length ? ' (' + ws.length + ')' : '') + '</li>');
    for (const w of ws) {
      rows.push('<li class="seat watch"><span class="avatar">' + initial(w.name) + '</span><span class="nm">' + esc(w.name) + '</span>' +
        '<span class="tag-pill">Үзэгч</span>' + (w.id === v.you ? '<span class="tag-pill me">Та</span>' : '') +
        (host ? '<button class="btn ghost" data-toplay="' + w.id + '">Тоглуулах</button>' : '') + '</li>');
    }
    if (!ws.length) rows.push('<li class="seat empty watch-empty"><span class="nm">Үзэгч алга. Суудал дүүрсэн эсвэл тоглолт эхэлсэн үед орсон хүн энд сууна' + (host ? ', та тоглогчийг энд шилжүүлж болно' : '') + '.</span></li>');
    $('#seats').innerHTML = rows.join('');
    $('#seatCount').innerHTML = '(' + v.players.length + '/' + seats + ')' + (host
      ? '<span class="seat-step"><button class="btn ghost" data-seats="-1" aria-label="Тоглогчийн суудал хасах"' + (seats <= R.MIN_PLAYERS ? ' disabled' : '') + '>−</button>' +
        '<button class="btn ghost" data-seats="1" aria-label="Тоглогчийн суудал нэмэх"' + (seats >= R.MAX_PLAYERS ? ' disabled' : '') + '>+</button></span>'
      : '');
    const opt = $('#optAce');
    opt.checked = !!v.options.aceLead;
    opt.disabled = !host;
    // Хэдэн модоор тоглох (хөзөр хасах)
    const n = v.players.length;
    const removed = R.removedRanks(n, v.options.remove);
    const size = R.deckSize(n, v.options.remove);
    const need = R.minDeck(Math.max(n, R.MIN_PLAYERS));
    const short = n >= R.MIN_PLAYERS && size < need;
    $('#deckSize').textContent = size + ' мод';
    $('#deckNote').textContent = removed.length
      ? '· ' + removed.join(', ') + ' хасагдсан' + (v.options.remove == null ? ' (2 тоглогчид автоматаар)' : '')
      : '· бүх мод';
    $$('#deckOpts input').forEach(i => { i.checked = removed.includes(i.value); i.disabled = !host; });
    const bd = $('#btnDeck');
    bd.hidden = !host;
    bd.classList.toggle('open', !!ui.deckOpen);
    bd.setAttribute('aria-expanded', ui.deckOpen ? 'true' : 'false');
    $('#deckOpts').hidden = !(host && ui.deckOpen);
    const warn = $('#deckWarn');
    warn.hidden = !short;
    warn.textContent = short ? n + ' тоглогчид дор хаяж ' + need + ' мод хэрэгтэй. Хасах модоо цөөлнө үү.' : '';
    const start = $('#btnStart');
    start.hidden = !host;
    start.disabled = n < R.MIN_PLAYERS || short;
    $('#lobbyHint').textContent = host
      ? (n < R.MIN_PLAYERS ? 'Дор хаяж 2 тоглогч хэрэгтэй. Найзаа урих эсвэл бот нэмнэ үү.' : short ? 'Мод хүрэлцэхгүй байна.' : 'Бүгд бэлэн бол «Эхлэх» дарна уу.')
      : v.spectator ? ((ws.find(w => w.id === v.you) || {}).benched
        ? 'Эзэн таныг үзэгчийн суудалд шилжүүллээ. Эзэн дахин тоглогч болгож болно.'
        : 'Та үзэгчийн суудалд байна. Тоглогчийн суудал сулрахад автоматаар суулгана.')
      : 'Эзэн тоглолтыг эхлүүлэхийг хүлээж байна…';
  }

  /** Үзэгчид харагдах нээлттэй мод (жижиг бичгээр). */
  function specHand(cards, trump) {
    const sym = { S: '♠', H: '♥', D: '♦', C: '♣' };
    return '<span class="spec-hand">' + R.sortHand(cards, trump).map(c => {
      const s = R.suitOf(c);
      return '<b class="' + (R.isRed(c) ? 'red' : '') + (s === trump ? ' tr' : '') + '">' + R.RANK_SHORT[R.rankOf(c)] + sym[s] + '</b>';
    }).join('') + '</span>';
  }

  // ------------------------------------------------------------------
  //  Тоглоомын дэлгэц
  // ------------------------------------------------------------------
  function roomPlayer(pid) { return (ui.view.players || []).find(p => p.id === pid) || {}; }
  function gp(pid) { return ui.view.game.players.find(p => p.id === pid); }
  function nm(pid) { const p = gp(pid); return p ? esc(p.name) : '?'; }

  function badgesFor(p, g) {
    const b = [];
    if (p.id === g.dealer) b.push('<span class="bdg dealer">Тараагч</span>');
    if (p.id === g.aman) b.push('<span class="bdg aman">Аман хүзүү</span>');
    if (g.phase === 'bid' || g.phase === 'exchange' || g.phase === 'play' || g.phase === 'handEnd') {
      if (p.status === 'in') b.push('<span class="bdg in">' + (p.forced ? 'Орсон (авто)' : 'Орсон') + '</span>');
      else if (p.status === 'out') b.push('<span class="bdg out">Өнжсөн</span>');
      else if (g.phase === 'bid' && g.turn !== p.id) b.push('<span class="bdg wait">Хүлээж буй</span>');
    }
    if ((g.phase === 'exchange' || g.phase === 'play') && p.status === 'in' && p.exchanged != null) {
      b.push('<span class="bdg swap">' + (p.exchanged ? p.exchanged + ' сольсон' : 'Солиогүй') + (p.tookTrump ? ' +хөзөр' : '') + '</span>');
    }
    const rp = roomPlayer(p.id);
    if (rp.botReplaced) b.push('<span class="bdg bot">Бот тоглож байна</span>');
    else if (rp.online === false) b.push('<span class="bdg off">Тасарсан</span>');
    return b.join('');
  }

  function tricksPill(p, g) {
    if (p.status !== 'in' || g.phase === 'bid') return '';
    return '<span class="tricks-pill' + (p.tricks ? ' has' : '') + '">Идсэн ' + p.tricks + '</span>';
  }

  function renderGame() {
    const v = ui.view;
    const g = v.game;
    const me = g.you;
    const meP = gp(me);
    const spec = !!g.spectator;
    const myTurn = g.turn === me && !spec;

    // Дээд мөр
    $('#tbRoom').innerHTML = v.local ? 'Ботуудтай' : 'Өрөө <b>' + esc(v.room || '') + '</b>';
    $('#trumpChip').innerHTML = C.suitIcon(g.trump) + '<span>Хөзөр: ' + R.SUIT_NAME[g.trump] + '</span>';
    $('#btnSound use').setAttribute('href', S.enabled ? '#i-sound' : '#i-mute');

    // Өрсөлдөгчид (нар зөвөөр, миний дараагийнхаас)
    const n = g.players.length;
    const mi = g.players.findIndex(p => p.id === me);
    const opps = [];
    for (let k = 1; k < n; k++) opps.push(g.players[(mi + k) % n]);
    $('#opps').innerHTML = opps.map(p => {
      const rp = roomPlayer(p.id);
      const cls = ['opp'];
      if (g.turn === p.id && g.phase !== 'handEnd' && g.phase !== 'over') cls.push('turn');
      if (p.status === 'out') cls.push('out');
      if (rp.online === false && !rp.botReplaced) cls.push('offline');
      const av = rp.isBot && !rp.botReplaced ? '<svg class="ic"><use href="#i-bot"/></svg>' : initial(p.name);
      const mini = spec && g.hands ? specHand(g.hands[p.id] || [], g.trump) : '<span class="mini-hand">' + '<i></i>'.repeat(Math.min(p.cards, 5)) + '</span>';
      const rep = v.isHost && rp.online === false && !rp.isBot ? '<button class="rep" data-rep="' + p.id + '">Бот болгох</button>' : '';
      if (spec) cls.push('watchable');
      return '<div class="' + cls.join(' ') + '" data-pid="' + p.id + '"' + (spec ? ' title="Энэ тоглогчийн байрнаас харах"' : '') + '>' + rep +
        '<div class="opp-top"><span class="avatar">' + av + '</span><span class="nm">' + esc(p.name) + '</span></div>' +
        '<div class="score">' + p.score + '<small>оноо</small></div>' +
        '<div class="meta">' + mini + tricksPill(p, g) + '</div>' +
        '<div class="badges">' + badgesFor(p, g) + '</div></div>';
    }).join('');

    // Ширээ
    const trickLabel = g.phase === 'play' ? 'Тойрог <b>' + Math.min(g.trickNo + 1, R.TRICKS) + '/' + R.TRICKS + '</b>' : '';
    $('#tableInfo').innerHTML = '<span>' + g.deckSize + ' мод</span><span>' + g.handNo + '-р гар' + (trickLabel ? ' · ' + trickLabel : '') + '</span>';
    const talon = g.talonCount > 0
      ? '<div class="talon">' + C.back().repeat(Math.min(3, g.talonCount)) + '<div class="cnt">Газар ' + g.talonCount + '</div></div>'
      : '<div class="talon empty"><div class="cnt">Газар 0</div></div>';
    let trumpSlot;
    if (!g.trumpTaken) {
      const lift = g.phase === 'exchange' && g.trumpStepBy ? ' lift' : '';
      trumpSlot = '<div class="trump-slot' + lift + '">' + C.face(g.trumpCard) + '<div class="cnt">Сөхсөн хөзөр</div></div>';
    } else {
      trumpSlot = '<div class="trump-slot taken">' + C.suitIcon(g.trump) + '<div class="cnt">Тараагч авсан</div></div>';
    }
    $('#deckArea').innerHTML = talon + trumpSlot;

    // Ширээн дээрх мод
    let trickHtml;
    if (ui.hold) {
      trickHtml = ui.hold.cards.map(t => tcard(t, t.pid === ui.hold.winner)).join('') +
        '<div class="trick-win-label">' + (ui.hold.winner === me ? 'Та идлээ!' : nm(ui.hold.winner) + ' идлээ') + '</div>';
    } else if (g.trick.length) {
      trickHtml = g.trick.map(t => tcard(t, t.pid === g.best)).join('');
    } else {
      trickHtml = '<div class="trick-empty">' + emptyTableText(g) + '</div>';
    }
    $('#trick').innerHTML = trickHtml;

    // Төлөв
    const st = statusText(g, myTurn, meP);
    if (spec) { st.sub = 'Та үзэгч: ' + esc(meP.name) + '-ийн байрнаас харж байна. Өөр тоглогч дээр дарж сольж болно.'; st.mine = false; }
    const se = $('#status');
    se.className = 'status' + (st.mine ? ' mine' : '');
    se.innerHTML = st.main + (st.sub ? '<span class="sub">' + st.sub + '</span>' : '');

    // Би
    const meCls = ['me'];
    if (myTurn && g.phase !== 'handEnd' && g.phase !== 'over') meCls.push('turn');
    const meEl = $('#me');
    meEl.className = meCls.join(' ');
    meEl.innerHTML = '<span class="avatar">' + initial(meP.name) + '</span>' +
      '<div class="col"><span class="nm">' + esc(meP.name) + ' <span class="muted small">' + (spec ? '(үзэж буй)' : '(та)') + '</span></span><div class="badges">' + badgesFor(meP, g) + '</div></div>' +
      tricksPill(meP, g) + '<div class="score">' + meP.score + '<small>оноо</small></div>';

    renderHand(g, myTurn, meP);
    renderActions(g, myTurn, meP);
  }

  function tcard(t, best) {
    const me = ui.view.game.spectator ? null : ui.view.game.you;
    return '<div class="tcard' + (best ? ' best' : '') + '">' + C.face(t.card) + '<span class="who">' + (t.pid === me ? 'Та' : nm(t.pid)) + '</span></div>';
  }

  function emptyTableText(g) {
    if (g.phase === 'bid') return 'Орох, өнжихийг сонгож байна';
    if (g.phase === 'exchange') return 'Мод сольж байна';
    if (g.phase === 'play') return g.turn === g.you ? 'Гарна уу' : 'Гарахыг хүлээж байна';
    if (g.phase === 'handEnd') return 'Гар дууслаа';
    return 'Тоглолт дууслаа';
  }

  function statusText(g, myTurn, meP) {
    const turnName = g.turn ? nm(g.turn) : '';
    if (g.phase === 'bid') {
      if (myTurn) {
        const left = R.MAX_SKIPS - (meP.skips || 0);
        const sub = left === 1
          ? 'Та ' + meP.skips + ' удаа дараалан өнжсөн: энэ удаа өнжвөл дараагийн гарт заавал орно.'
          : 'Орвол идсэн бүрт −1, нэг ч идэхгүй бол +5. Өнжвөл оноо өөрчлөгдөхгүй.';
        return { main: 'Таны ээлж: орох уу, өнжих үү?', sub, mine: true };
      }
      return { main: turnName + ' бодож байна…', sub: meP.status === 'in' ? 'Та орсон' : meP.status === 'out' ? 'Та өнжсөн' : '' };
    }
    if (g.phase === 'exchange') {
      if (myTurn && g.trumpStep) {
        return { main: 'Сөхсөн хөзрийг авах уу?', sub: 'Хаях нэг модоо товшоод «Хөзрийг авах» дарна уу. Авахгүй бол «Авахгүй».', mine: true };
      }
      if (myTurn) {
        const lim = g.exchangeLimit;
        let sub = 'Хаях модоо товшиж сонгоно уу. Газарт ' + g.talonCount + ' мод бий.';
        if (g.canTakeTrump) sub = 'Та тараагч: газраас сольсны дараа сөхсөн хөзрийг авах эсэхээ сонгоно. ' + sub;
        return { main: 'Мод солих: 0–' + lim + ' мод', sub, mine: true };
      }
      if (g.trumpStepBy) return { main: turnName + ' сөхсөн хөзрийг авах эсэхээ сонгож байна…', sub: meP.status === 'out' ? 'Та энэ гарт өнжсөн' : '' };
      return { main: turnName + ' мод сольж байна…', sub: meP.status === 'out' ? 'Та энэ гарт өнжсөн' : '' };
    }
    if (g.phase === 'play') {
      if (ui.hold) return { main: ui.hold.winner === g.you ? 'Та идлээ' : nm(ui.hold.winner) + ' идлээ', sub: '' };
      if (myTurn) {
        const lead = !g.trick.length;
        const sub = lead && g.legal && g.legal.length === 1 && g.options.aceLead && g.legal[0] === 'A' + g.trump
          ? 'Хөзрийн тамгаараа заавал гарна'
          : 'Тод модноос сонгоод «Тавих» дарна уу (эсвэл дахин товшино)';
        return { main: lead ? 'Таны ээлж: гарна уу' : 'Таны ээлж: мод тавина', sub, mine: true };
      }
      return { main: 'Ээлж: ' + turnName, sub: meP.status === 'out' ? 'Та энэ гарт өнжсөн' : '' };
    }
    if (g.phase === 'handEnd') return { main: g.handNo + '-р гар дууслаа', sub: 'Дараагийн гар удахгүй эхэлнэ' };
    return { main: 'Тоглолт дууслаа', sub: '' };
  }

  function renderHand(g, myTurn, meP) {
    const hand = R.sortHand(g.hand, g.trump);
    const legal = new Set(g.legal || []);
    const animate = ui.dealAnim;
    ui.dealAnim = false;
    const prev = ui.prevHand || [];
    const drawn = !animate && g.phase === 'exchange' && prev.length ? hand.filter(c => !prev.includes(c)) : [];
    ui.prevHand = hand.slice();
    $('#hand').innerHTML = hand.map(c => {
      const cls = [];
      if (g.phase === 'play' && myTurn && !ui.hold) {
        cls.push(legal.has(c) ? 'legal' : 'illegal');
        if (ui.pick === c) cls.push('picked');
      } else if (g.phase === 'exchange' && myTurn) {
        cls.push('selectable');
        if (ui.sel.includes(c)) cls.push('sel');
      } else if (meP.status === 'out') {
        cls.push('dim');
      }
      return C.face(c, { cls: cls.join(' ') });
    }).join('');
    FX.fan($('#hand'));
    const talon = $('#deckArea .talon') || $('#deckArea');
    if (animate) {
      FX.deal($$('#hand .card'), talon);
      FX.flip($('#deckArea .trump-slot .card'), { delay: 200 });
    } else if (drawn.length) {
      drawn.forEach((c, i) => FX.fly(document.querySelector('#hand .card[data-cid="' + c + '"]'), talon, { delay: i * 40, rotate: -8 }));
    }
  }

  function renderActions(g, myTurn, meP) {
    const el = $('#actions');
    const v = ui.view;
    let html = '';
    if (g.spectator && g.phase !== 'over') {
      html = '<div class="note">Та үзэгч</div><button class="btn ghost" data-act="scores">Оноо</button>';
    } else if (g.phase === 'bid' && myTurn) {
      html = '<button class="btn primary" data-act="in">Орох</button><button class="btn ghost" data-act="out">Өнжих</button>';
    } else if (g.phase === 'exchange' && myTurn && g.trumpStep) {
      const one = ui.sel.length === 1;
      html = '<button class="btn primary take" data-act="taketrump"' + (one ? '' : ' disabled') + '>' + (one ? 'Хөзрийг авах' : 'Хаях модоо сонгоно уу') + '</button>' +
        '<button class="btn ghost" data-act="notrump">Авахгүй</button>';
    } else if (g.phase === 'exchange' && myTurn) {
      const n = ui.sel.length;
      const lim = g.exchangeLimit;
      const label = n ? 'Солих (' + n + ')' : 'Солихгүй';
      html += '<button class="btn primary" data-act="swap"' + (n > lim ? ' disabled' : '') + '>' + label + '</button>';
    } else if (g.phase === 'play' && myTurn && !ui.hold) {
      const ok = ui.pick && (g.legal || []).includes(ui.pick);
      html = '<button class="btn primary" data-act="play"' + (ok ? '' : ' disabled') + '>Тавих</button>';
    } else if (g.phase === 'handEnd') {
      html = '<button class="btn primary" data-act="next">Дараагийн гар</button><button class="btn ghost" data-act="scores">Оноо</button>';
    } else if (g.phase === 'over') {
      html = v.isHost ? '<button class="btn primary" data-act="again">Дахин тоглох</button>' : '<div class="note">Эзэн дахин эхлүүлэхийг хүлээж байна…</div>';
      html += '<button class="btn ghost" data-act="result">Үр дүн</button>';
    } else if (meP.status === 'out' && g.phase === 'play') {
      html = '<div class="note">Та энэ гарт өнжсөн. Бусад нь тоглож байна.</div>';
    }
    el.innerHTML = html;
  }

  // ------------------------------------------------------------------
  //  Цонхнууд: гарын дүн, тоглолтын төгсгөл, онооны хүснэгт
  // ------------------------------------------------------------------
  function openHandModal() {
    const g = ui.view.game;
    const row = g.history[g.history.length - 1];
    if (!row) return;
    $('#handTitle').textContent = row.handNo + '-р гар дууслаа';
    const rows = g.players.map(p => {
      const c = row.cells[p.id];
      const cls = c.delta < 0 ? 'neg' : c.delta > 0 ? 'pos' : 'zero';
      const what = c.played ? (c.tricks ? c.tricks + ' идсэн' : 'Идээгүй') : 'Өнжсөн';
      return '<div class="res-row' + (p.id === g.you ? ' me' : '') + '"><span class="nm">' + esc(p.name) + '</span>' +
        '<span class="muted small">' + what + '</span><span class="dl ' + cls + '">' + (c.played ? minus(c.delta) : '·') + '</span>' +
        '<span class="tot">' + c.score + '</span></div>';
    }).join('');
    $('#handResult').innerHTML = '<div class="res-head"><span>Тоглогч</span><span>Идсэн</span><span>Өөрчлөлт</span><span>Оноо</span></div>' +
      '<div class="res-list">' + rows + '</div><div class="next-count" id="nextCount"></div>';
    openModal('#mHand');
    const until = Date.now() + NEXT_MS;
    clearInterval(ui.nextTimer);
    const tick = () => {
      const s = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      const nc = $('#nextCount');
      if (nc) nc.textContent = s ? 'Дараагийн гар ' + s + ' секундийн дараа автоматаар эхэлнэ' : 'Эхэлж байна…';
    };
    tick();
    ui.nextTimer = setInterval(tick, 500);
  }

  function openOverModal() {
    const v = ui.view;
    const g = v.game;
    const winners = g.winners || [];
    const you = g.spectator ? null : g.you;
    const iWon = winners.includes(you);
    const names = winners.map(w => (w === you ? 'Та' : nm(w)));
    const title = iWon ? (winners.length > 1 ? 'Та хамтдаа хожлоо!' : 'Та хожлоо!') : names.join(', ') + ' хожлоо';
    let sub = '';
    const last = g.history[g.history.length - 1];
    const zero = g.players.filter(p => p.score <= 0);
    if (winners.length > 1) sub = 'Оноо болон идсэн тоо тэнцсэн тул хамтдаа хожлоо.';
    else if (zero.length > 1) {
      const scores = zero.map(p => p.score);
      sub = Math.min.apply(null, scores) === Math.max.apply(null, scores)
        ? 'Хэд хэдэн хүн 0-д хүрч оноо тэнцсэн тул энэ гарт олон идсэн нь хожлоо.'
        : 'Хэд хэдэн хүн 0-д хүрсэн тул хамгийн бага оноотой нь хожлоо.';
    } else sub = '0 буюу түүнээс доош оноонд хүрлээ.';
    const sorted = g.players.slice().sort((a, b) => a.score - b.score || (last.cells[b.id].tricks - last.cells[a.id].tricks));
    const rows = sorted.map((p, i) => '<div class="res-row' + (winners.includes(p.id) ? ' win' : '') + '"><span class="place">' + (i + 1) + '</span>' +
      '<span class="nm">' + esc(p.name) + (p.id === g.you ? ' <span class="muted small">(та)</span>' : '') + '</span><span class="tot">' + p.score + '</span></div>').join('');
    $('#overBody').innerHTML = '<svg class="over-crown"><use href="#i-crown"/></svg><div class="over-title">' + title + '</div>' +
      '<p class="over-sub">' + sub + '<br><span class="muted small">' + g.history.length + ' гар тоглосон</span></p><div class="final">' + rows + '</div>';
    $('#btnAgain').hidden = !v.isHost;
    $('#againHint').hidden = v.isHost;
    FX.result($('#mOver .sheet'), iWon);
    openModal('#mOver');
    setTimeout(() => S.play(iWon ? 'win' : 'lose'), 150);
  }

  function renderScores() {
    const v = ui.view;
    const g = v && v.game;
    if (!g) { $('#scoreTable').innerHTML = '<p class="muted">Тоглолт эхлээгүй байна.</p>'; return; }
    const head = '<tr><th>Гар</th>' + g.players.map(p => '<th' + (p.id === g.you ? ' class="me-col"' : '') + '>' + esc(p.name) + '</th>').join('') + '</tr>';
    const start = '<tr><td>Эхлэл</td>' + g.players.map(p => '<td' + (p.id === g.you ? ' class="me-col"' : '') + '><span class="d">' + R.START_SCORE + '</span></td>').join('') + '</tr>';
    const body = g.history.map(row => '<tr><td>' + row.handNo + C.suitIcon(row.trump, 'suit-ic tiny') + '</td>' +
      g.players.map(p => {
        const c = row.cells[p.id];
        const cls = !c.played ? 'skip' : c.delta < 0 ? 'neg' : 'pos';
        const d = !c.played ? 'өнж' : minus(c.delta);
        return '<td class="' + cls + (p.id === g.you ? ' me-col' : '') + '"><span class="d">' + d + '</span><span class="s">' + c.score + '</span></td>';
      }).join('') + '</tr>').join('');
    const winners = g.winners || [];
    const total = '<tr class="total"><td>Оноо</td>' + g.players.map(p => '<td class="' + (winners.includes(p.id) ? 'win' : '') + (p.id === g.you ? ' me-col' : '') + '">' + p.score + '</td>').join('') + '</tr>';
    $('#scoreTable').innerHTML = '<table class="sc"><thead>' + head + '</thead><tbody>' + start + body + total + '</tbody></table>';
  }

  // ------------------------------------------------------------------
  //  Тоглогчийн үйлдэл
  // ------------------------------------------------------------------
  function send(a) { if (ui.session) ui.session.sendAction(a); }

  function onHandClick(e) {
    const el = e.target.closest('.card');
    if (!el || !ui.view || !ui.view.game) return;
    const g = ui.view.game;
    if (g.spectator || g.turn !== g.you) return;
    const c = el.dataset.cid;
    if (g.phase === 'exchange' && g.trumpStep) {
      ui.sel = ui.sel[0] === c ? [] : [c];
      S.play('card');
      renderGame();
    } else if (g.phase === 'exchange') {
      const i = ui.sel.indexOf(c);
      if (i >= 0) ui.sel.splice(i, 1);
      else {
        if (ui.sel.length >= g.exchangeLimit) { toast(g.exchangeLimit < R.MAX_EXCHANGE ? 'Газарт хангалттай мод алга: ' + g.exchangeLimit + ' хүртэл солино' : '5-аас олон мод солихгүй', 'err'); S.play('error'); return; }
        ui.sel.push(c);
      }
      S.play('card');
      renderGame();
    } else if (g.phase === 'play') {
      if (ui.hold) return;
      if (!(g.legal || []).includes(c)) { toast(illegalReason(g, c), 'err'); S.play('error'); return; }
      if (ui.pick === c) { playCard(c); return; }
      ui.pick = c;
      renderGame();
    }
  }

  function illegalReason(g, c) {
    return R.whyIllegal(g.hand, g.trick, g.trump, g.options, c);
  }

  function playCard(c) {
    ui.pick = null;
    send({ type: 'play', card: c });
  }

  function onAction(e) {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const act = b.dataset.act;
    const g = ui.view && ui.view.game;
    if (act === 'in' || act === 'out') send({ type: 'bid', play: act === 'in' });
    else if (act === 'swap') send({ type: 'exchange', cards: ui.sel.slice() });
    else if (act === 'taketrump' && ui.sel.length === 1) send({ type: 'trump', card: ui.sel[0] });
    else if (act === 'notrump') send({ type: 'trump', card: null });
    else if (act === 'play' && ui.pick) playCard(ui.pick);
    else if (act === 'next') { closeModal('#mHand'); send({ type: 'next' }); }
    else if (act === 'scores') { renderScores(); openModal('#mScores'); }
    else if (act === 'again') again();
    else if (act === 'result' && g) openOverModal();
  }

  function again() {
    if (ui.role !== 'host' || !ui.session) return;
    closeModal('#mOver');
    ui.session.restart();
  }

  // ------------------------------------------------------------------
  //  Эхлэл
  // ------------------------------------------------------------------
  function needName() {
    const n = myName();
    if (!n) { toast('Нэрээ бичнэ үү', 'err'); $('#nameIn').focus(); return null; }
    store.set(NAME_KEY, n);
    return n;
  }

  function normCode(s) { return String(s || '').replace(/\D/g, '').slice(0, 5); }

  function bind() {
    document.addEventListener('pointerdown', () => { S.unlock(); ui.touched = true; }, { once: true });
    $('#nameIn').value = params.get('name') || store.get(NAME_KEY) || '';
    $('#nameIn').addEventListener('change', () => { const n = myName(); if (n) store.set(NAME_KEY, n); });

    let bots = parseInt(store.get(BOTS_KEY) || '2', 10) || 2;
    const setBots = n => { bots = n; $$('#botSeg button').forEach(b => { const on = +b.dataset.n === n; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); };
    setBots(bots);
    $('#botSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { setBots(+b.dataset.n); store.set(BOTS_KEY, String(bots)); } });

    $('#btnCreate').addEventListener('click', () => { const n = needName(); if (n) startHost({ name: n }); });
    $('#btnSolo').addEventListener('click', () => { const n = needName(); if (n) startHost({ name: n, local: true, bots }); });
    const join = () => {
      const n = needName(); if (!n) return;
      const code = normCode($('#codeIn').value);
      if (code.length !== 5) { toast('5 оронтой кодоо оруулна уу', 'err'); $('#codeIn').focus(); return; }
      startClient(code, n, false);
    };
    $('#btnJoin').addEventListener('click', join);
    $('#codeIn').addEventListener('input', e => { e.target.value = normCode(e.target.value); });
    $('#codeIn').addEventListener('keydown', e => { if (e.key === 'Enter') join(); });
    $('#nameIn').addEventListener('keydown', e => { if (e.key === 'Enter') { if (normCode($('#codeIn').value).length === 5) join(); else e.target.blur(); } });

    // Өрөө
    $('#btnCopyLink').addEventListener('click', async () => {
      const v = ui.view; if (!v || !v.room) return;
      toast((await copyText(roomLink(v.room))) ? 'Линк хуулагдлаа' : roomLink(v.room), 'ok');
    });
    $('#btnShare').addEventListener('click', () => {
      const v = ui.view; if (!v || !v.room || !navigator.share) return;
      navigator.share({ title: 'Муушиг', text: 'Муушиг тоглоё! Өрөөний код: ' + v.room, url: roomLink(v.room) }).catch(() => {});
    });
    $('#seats').addEventListener('click', e => {
      const s = ui.session; if (!s || !s.isHost) return;
      const rm = e.target.closest('[data-rm]');
      if (rm) s.removePlayer(rm.dataset.rm);
      if (e.target.closest('[data-addbot]')) s.addBot();
      const tw = e.target.closest('[data-towatch]');
      if (tw) s.toWatcher(tw.dataset.towatch);
      const tp = e.target.closest('[data-toplay]');
      if (tp) s.toPlayer(tp.dataset.toplay);
    });
    $('#seatCount').addEventListener('click', e => {
      const s = ui.session; const b = e.target.closest('[data-seats]');
      if (!s || !s.isHost || !b || !ui.view) return;
      s.setSeats((ui.view.seats || R.MAX_PLAYERS) + +b.dataset.seats);
    });
    $('#btnDeck').addEventListener('click', () => { ui.deckOpen = !ui.deckOpen; if (ui.view && ui.view.phase === 'lobby') renderLobby(ui.view); });
    $('#deckOpts').addEventListener('change', () => {
      if (!ui.session || !ui.session.isHost) return;
      ui.session.setOption('remove', $$('#deckOpts input').filter(i => i.checked).map(i => i.value));
    });
    $('#optAce').addEventListener('change', e => { if (ui.session && ui.session.isHost) ui.session.setOption('aceLead', e.target.checked); });
    $('#btnStart').addEventListener('click', () => { if (ui.session && ui.session.isHost) ui.session.start(); });
    $('#btnLeaveLobby').addEventListener('click', leave);

    // Тоглоом
    $('#hand').addEventListener('click', onHandClick);
    $('#actions').addEventListener('click', onAction);
    $('#opps').addEventListener('click', e => {
      const b = e.target.closest('[data-rep]');
      if (b && ui.session && ui.session.isHost) { ui.session.replaceWithBot(b.dataset.rep); return; }
      const o = e.target.closest('.opp.watchable');
      if (o && ui.session && ui.session.follow) { ui.session.follow(o.dataset.pid); S.play('card'); }
    });
    $('#btnSound').addEventListener('click', () => { S.toggle(); $('#btnSound use').setAttribute('href', S.enabled ? '#i-sound' : '#i-mute'); toast(S.enabled ? 'Дуу асаалаа' : 'Дуу унтраалаа'); });
    $('#btnScores').addEventListener('click', () => { renderScores(); openModal('#mScores'); });
    $('#btnLeave').addEventListener('click', () => {
      $('#leaveText').textContent = ui.role === 'host' && !(ui.view && ui.view.local)
        ? 'Та өрөөний эзэн. Гарвал бусдын тоглолт зогсоно. Гарах уу?'
        : 'Тоглолтоос гарах уу? Таны оронд бот тоглоно.';
      openModal('#mLeave');
    });
    $('#btnLeaveYes').addEventListener('click', () => { closeModal('#mLeave'); leave(); });
    $('#btnNext').addEventListener('click', () => { closeModal('#mHand'); send({ type: 'next' }); });
    $('#btnAgain').addEventListener('click', again);
    $('#btnOverScores').addEventListener('click', () => { renderScores(); openModal('#mScores'); });
    $('#btnOverHome').addEventListener('click', leave);
    $('#btnConnHome').addEventListener('click', leave);

    // Цонх нээх, хаах
    document.addEventListener('click', e => {
      const o = e.target.closest('[data-open]');
      if (o) { openModal(o.dataset.open); return; }
      const c = e.target.closest('[data-close]');
      if (c) { closeModal('#' + c.closest('.modal').id); return; }
      if (e.target.classList.contains('modal')) closeModal('#' + e.target.id);
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') ['#mRules', '#mScores', '#mHand', '#mLeave'].forEach(id => { if (isOpen(id)) closeModal(id); });
    });
    // Хуудсаа орхиход (утас) дахин харагдахад ширээг шинэчилнэ
    window.addEventListener('resize', () => { if (ui.view && ui.view.game && document.body.dataset.screen === 'game') renderGame(); });
  }

  function boot() {
    bind();
    const sess = store.json(SESSION_KEY, true);
    const room = normCode(params.get('room'));
    if (sess && sess.role === 'host') {
      const saved = Net.Host.loadSaved();
      if (saved) { startHost({ restore: saved }); return; }
    } else if (sess && sess.role === 'client' && sess.code) {
      startClient(sess.code, sess.name || store.get(NAME_KEY) || 'Тоглогч', true);
      return;
    }
    store.del(SESSION_KEY, true);
    showScreen('home');
    if (room.length === 5) {
      $('#codeIn').value = room;
      const n = myName();
      if (n) { store.set(NAME_KEY, n); startClient(room, n, false); }
      else {
        $('#joinRow').classList.add('focus');
        $('#btnJoin').textContent = 'Нэгдэх';
        toast('Нэрээ бичээд «Нэгдэх» дарна уу', 'ok', 4000);
        setTimeout(() => $('#nameIn').focus(), 200);
      }
    }
  }

  boot();
})();
