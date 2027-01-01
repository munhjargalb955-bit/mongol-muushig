/*
 * Муушиг — сүлжээ. PeerJS (WebRTC) + үнэгүй cloud signaling.
 * Өрөө үүсгэсэн хүн (эзэн, host) бүх дүрмийг шалгаж, тоглогч бүрт зөвхөн
 * түүний харагдацыг (өөрийн мод + бусдын модны тоо) илгээнэ.
 */
(function () {
  'use strict';
  const R = window.MuushigRules;
  const Bot = window.MuushigBot;
  const PREFIX = 'mongol-muushig-v1-';
  const PING_MS = 3000;
  const TIMEOUT_MS = 13000;
  const OFFLINE_BOT_MS = 45000; // тасарсан хүний ээлж ирээд ийм удаан хүлээвэл бот орлоно
  const HOST_KEY = 'muushig.host';
  const BOT_NAMES = ['Болд', 'Сараа', 'Тэмүүжин', 'Наран', 'Дулмаа', 'Ганзориг', 'Оюун', 'Бат-Эрдэнэ'];
  const params = new URLSearchParams(location.search);
  const SPEED = params.has('fast') ? 0.25 : 1; // тестэд зориулсан хурдасгал
  const TRICK_HOLD_MS = 1500; // идсэний дараа ширээг харуулах хугацаа (app.js-тэй ижил)
  const NEXT_HAND_MS = 10000; // гар дууссаны дараа дараагийн гар автоматаар эхлэх

  function randCode() { return String(10000 + Math.floor(Math.random() * 90000)); }
  function randToken() {
    const a = new Uint8Array(12);
    (window.crypto || window.msCrypto).getRandomValues(a);
    return Array.from(a, b => b.toString(16).padStart(2, '0')).join('');
  }
  function cleanName(n) {
    return String(n || '').replace(/[<>&"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);
  }
  function peerOk() { return typeof window.Peer === 'function'; }
  function peerOptions() {
    const cfg = window.MUUSHIG_CONFIG || {};
    const ice = Array.isArray(cfg.iceServers) && cfg.iceServers.length ? cfg.iceServers : [{ urls: 'stun:stun.l.google.com:19302' }];
    return { debug: 1, config: { iceServers: ice } };
  }
  const WAIT_HOST_TEXT = 'Өрөөний эзэн одоогоор холбогдоогүй байна. Хүлээж байна…\n\n' +
    'Эзэн линк илгээхээр өөр апп руу шилжсэн бол тоглоомын хуудас руугаа буцаж ормогц та автоматаар нэгдэнэ. ' +
    'Код буруу бол «Нүүр хуудас» дарж дахин оруулна уу.';
  const WAIT_HOST_TRIES = 20;
  const STUCK_TEXT = 'Өрөөний эзэнтэй холбогдож чадахгүй байна. Дахин оролдож байна…\n\n' +
    'Өрөө нээсэн хүний тоглоомын цонх нээлттэй байх ёстой (утсаар өөр апп руу шилжвэл холболт зогсдог). ' +
    'Өөр өөр сүлжээнд байвал нэг Wi-Fi-д холбогдоод үзээрэй.';
  const MAX_WATCHERS = 12;
  const NET_ERRORS = ['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected'];

  // =====================================================================
  //  HOST
  // =====================================================================
  class Host {
    /**
     * opts: { name, token, local?: bool, bots?: number, restore?: object }
     * h: { onView(view), onStatus({type, text}), onError(msg), onFatal(msg) }
     */
    constructor(opts, h) {
      this.h = h;
      this.conns = new Map();
      this.botTimer = null;
      this.nextTimer = null;
      this.closed = false;
      this.watchers = [];
      if (opts.restore) {
        Object.assign(this, opts.restore);
        this.watchers = [];
        this.restored = true;
        for (const p of this.players) if (!p.isHost && !p.isBot) { p.online = false; p.offSince = Date.now(); }
      } else {
        this.local = !!opts.local;
        this.code = this.local ? null : randCode();
        this.players = [{ id: 'p1', token: opts.token, name: cleanName(opts.name) || 'Эзэн', isBot: false, isHost: true, online: true }];
        this.nextId = 2;
        this.options = { aceLead: true, remove: null };
        this.phase = 'lobby';
        this.game = null;
        this.gameNo = 0;
        this.restored = false;
        if (this.local) for (let i = 0; i < Math.max(1, Math.min(4, opts.bots || 2)); i++) this.addBot(true);
      }
      this.myId = this.players.find(p => p.isHost).id;
      if (this.local) {
        setTimeout(() => {
          this.h.onStatus({ type: 'online' });
          if (this.phase === 'lobby' && !this.restored) this.start(); else this.changed();
        }, 0);
      } else {
        if (!peerOk()) { setTimeout(() => this.h.onFatal('Сүлжээний сан (PeerJS) ачаалагдсангүй. Интернэтээ шалгаад дахин оролдоно уу.'), 0); return; }
        this.openPeer(0);
      }
      this.hb = setInterval(() => this.heartbeat(), PING_MS);
      this.onHide = () => this.notifyLeaving();
      window.addEventListener('pagehide', this.onHide);
      this.onVis = () => {
        const p = this.peer;
        if (document.visibilityState === 'visible' && p && !this.closed && !p.destroyed && p.disconnected) {
          try { p.reconnect(); } catch (e) { /* */ }
        }
      };
      document.addEventListener('visibilitychange', this.onVis);
    }

    get isHost() { return true; }

    // ---------- PeerJS ----------
    openPeer(attempt) {
      if (this.closed) return;
      this.h.onStatus({ type: 'connecting', text: attempt ? 'Өрөөг сэргээж байна…' : 'Өрөө нээж байна…' });
      const peer = new window.Peer(PREFIX + this.code, peerOptions());
      this.peer = peer;
      peer.on('open', () => {
        if (this.closed) return;
        this.everOpened = true;
        this.h.onStatus({ type: 'online' });
        this.changed();
      });
      peer.on('connection', conn => this.onConn(conn));
      peer.on('disconnected', () => {
        if (this.closed || peer.destroyed) return;
        setTimeout(() => { if (!this.closed && !peer.destroyed && peer.disconnected) try { peer.reconnect(); } catch (e) { /* */ } }, 1500);
      });
      peer.on('error', err => {
        if (this.closed) return;
        const type = err && err.type;
        if (type === 'unavailable-id') {
          try { peer.destroy(); } catch (e) { /* */ }
          // Код нэгэнт харагдсан (линк илгээгдсэн байж болох) бол солихгүй
          const fresh = !this.everOpened && !this.restored && this.phase === 'lobby' && this.players.length === 1;
          if (fresh && attempt < 5) { this.code = randCode(); this.openPeer(attempt + 1); }
          else if (attempt < 40) setTimeout(() => this.openPeer(attempt + 1), 2500);
          else this.h.onFatal('Өрөөг дахин нээж чадсангүй.');
        } else if (type === 'browser-incompatible') {
          this.h.onFatal('Энэ хөтөч WebRTC дэмжихгүй байна. Chrome, Safari эсвэл Firefox ашиглана уу.');
        } else if (NET_ERRORS.includes(type)) {
          this.h.onStatus({ type: 'server-lost', text: 'Серверийн холболт тасарлаа. Дахин холбогдож байна…' });
          if (peer.destroyed) setTimeout(() => this.openPeer(attempt + 1), 3000);
        } else {
          console.warn('PeerJS:', type, err);
        }
      });
    }

    onConn(conn) {
      conn.on('data', msg => this.onMsg(conn, msg));
      conn.on('close', () => this.onClose(conn));
      conn.on('error', () => this.onClose(conn));
    }

    send(conn, msg) {
      try { if (conn && conn.open) conn.send(msg); } catch (e) { /* */ }
    }

    playerByConn(conn) {
      for (const p of this.players) if (this.conns.get(p.id) === conn) return p;
      return null;
    }

    watcherByConn(conn) {
      for (const w of this.watchers) if (this.conns.get(w.id) === conn) return w;
      return null;
    }

    /** Үзэгчийн мессеж: ping, гарах, өөр тоглогчийг харах. */
    onWatcherMsg(w, msg) {
      w.lastSeen = Date.now();
      if (msg.t === 'ping') this.send(this.conns.get(w.id), { t: 'pong' });
      else if (msg.t === 'leave') this.dropWatcher(w);
      else if (msg.t === 'follow') {
        w.follow = String(msg.pid || '');
        const c = this.conns.get(w.id);
        if (c) this.send(c, { t: 'state', view: this.watchView(w) });
      }
    }

    dropWatcher(w) {
      const c = this.conns.get(w.id);
      this.conns.delete(w.id);
      if (c) { c._replaced = true; setTimeout(() => { try { c.close(); } catch (e) { /* */ } }, 300); }
      this.watchers = this.watchers.filter(q => q !== w);
      this.changed();
    }

    /** Лобби дээр сул суудал гарвал хүлээж буй үзэгчдийг дарааллаар нь суулгана. */
    seatWatchers(force) {
      if (!force && this.phase !== 'lobby') return;
      for (const w of this.watchers.slice()) {
        if (this.players.length >= this.seatCap()) break;
        if (w.benched) continue; // эзэн үзэгч болгосон хүнийг автоматаар суулгахгүй
        this.watchers = this.watchers.filter(q => q !== w);
        if (!this.conns.get(w.id)) continue;
        this.players.push(this.seatOf(w));
      }
    }

    seatOf(w) {
      return { id: w.id, token: w.token, name: w.name, isBot: false, isHost: false, online: true, lastSeen: Date.now() };
    }

    /** Эзний тохируулсан тоглогчийн суудлын тоо. */
    seatCap() {
      return Math.max(R.MIN_PLAYERS, Math.min(R.MAX_PLAYERS, this.seats || R.MAX_PLAYERS));
    }

    /** Эзэн тоглогчийн тоог өөрчилнө: илүү гарсан ботыг хасаж, хүнийг үзэгч болгоно. */
    setSeats(n) {
      if (this.phase !== 'lobby') return;
      this.seats = Math.max(R.MIN_PLAYERS, Math.min(R.MAX_PLAYERS, parseInt(n, 10) || R.MAX_PLAYERS));
      while (this.players.length > this.seats) {
        const rev = this.players.slice().reverse();
        const p = rev.find(q => !q.isHost && q.isBot) || rev.find(q => !q.isHost);
        if (!p) break;
        this.players = this.players.filter(q => q !== p);
        if (!p.isBot && this.conns.get(p.id)) this.watchers.unshift({ id: p.id, token: p.token, name: p.name, follow: null, lastSeen: Date.now() });
      }
      this.seatWatchers();
      this.changed();
    }

    /** Эзэн тоглогчийг үзэгчийн суудал руу шилжүүлнэ (бот бол хасна). */
    toWatcher(id) {
      if (this.phase !== 'lobby') return;
      const p = this.players.find(q => q.id === id);
      if (!p || p.isHost) return;
      this.players = this.players.filter(q => q !== p);
      if (!p.isBot && this.conns.get(p.id)) this.watchers.push({ id: p.id, token: p.token, name: p.name, follow: null, benched: true, lastSeen: Date.now() });
      this.seatWatchers();
      this.changed();
    }

    /** Эзэн үзэгчийг тоглогч болгоно. */
    toPlayer(id) {
      if (this.phase !== 'lobby') return;
      const w = this.watchers.find(q => q.id === id);
      if (!w) return;
      if (this.players.length >= this.seatCap()) {
        this.h.onError('Тоглогчийн суудал дүүрсэн: тоглогчийн тоог нэмэх эсвэл нэг тоглогчийг үзэгч болгоно уу');
        return;
      }
      this.watchers = this.watchers.filter(q => q !== w);
      this.players.push(this.seatOf(w));
      this.changed();
    }

    onMsg(conn, msg) {
      if (!msg || typeof msg !== 'object' || this.closed) return;
      if (msg.t === 'hello') return this.onHello(conn, msg);
      const p = this.playerByConn(conn);
      if (!p) { const w = this.watcherByConn(conn); if (w) this.onWatcherMsg(w, msg); return; }
      p.lastSeen = Date.now();
      if (msg.t === 'ping') this.send(conn, { t: 'pong' });
      else if (msg.t === 'action') this.act(p.id, msg.action);
      else if (msg.t === 'leave') this.playerLeft(p);
    }

    onHello(conn, msg) {
      const token = String(msg.token || '').slice(0, 64);
      const name = cleanName(msg.name) || 'Тоглогч';
      let p = token ? this.players.find(q => q.token === token && !q.isHost) : null;
      if (p) {
        // Дахин холбогдсон: суудал, мод нь хэвээрээ
        const old = this.conns.get(p.id);
        if (old && old !== conn) { old._replaced = true; try { old.close(); } catch (e) { /* */ } }
        this.conns.set(p.id, conn);
        p.online = true;
        p.offSince = null;
        p.lastSeen = Date.now();
        if (p.botReplaced) { p.isBot = false; p.botReplaced = false; }
        if (this.phase === 'lobby') p.name = this.uniqueName(name, p);
        this.gameLog(p.name + ' дахин холбогдлоо');
      } else {
        let w = token ? this.watchers.find(q => q.token === token) : null;
        if (w || this.phase !== 'lobby' || this.players.length >= this.seatCap()) {
          // Тоглолт эхэлсэн эсвэл суудал дүүрсэн: үзэгчээр орно
          if (w) {
            const old = this.conns.get(w.id);
            if (old && old !== conn) { old._replaced = true; try { old.close(); } catch (e) { /* */ } }
          } else {
            if (this.watchers.length >= MAX_WATCHERS) return this.reject(conn, 'full');
            w = { id: 'p' + this.nextId++, token, name: this.uniqueName(name), follow: null };
            this.watchers.push(w);
          }
          w.lastSeen = Date.now();
          this.conns.set(w.id, conn);
          this.send(conn, { t: 'welcome', id: w.id, code: this.code, spectator: true });
          this.seatWatchers();
          this.changed();
          return;
        }
        p = { id: 'p' + this.nextId++, token, name: this.uniqueName(name), isBot: false, isHost: false, online: true, lastSeen: Date.now() };
        this.players.push(p);
        this.conns.set(p.id, conn);
      }
      this.send(conn, { t: 'welcome', id: p.id, code: this.code });
      this.changed();
    }

    reject(conn, reason) {
      this.send(conn, { t: 'reject', reason });
      setTimeout(() => { try { conn.close(); } catch (e) { /* */ } }, 600);
    }

    uniqueName(name, self) {
      let n = name, i = 2;
      const taken = q => q !== self && q.name === n;
      while (this.players.some(taken) || this.watchers.some(taken)) n = name.slice(0, 11) + ' ' + i++;
      return n;
    }

    onClose(conn) {
      if (conn._replaced || this.closed) return;
      const p = this.playerByConn(conn);
      if (!p) {
        const w = this.watcherByConn(conn);
        if (w) { this.conns.delete(w.id); this.watchers = this.watchers.filter(q => q !== w); this.changed(); }
        return;
      }
      this.conns.delete(p.id);
      if (this.phase === 'lobby') {
        this.players = this.players.filter(q => q !== p);
        this.seatWatchers();
      } else {
        p.online = false;
        p.offSince = Date.now();
        this.gameLog(p.name + ' холболт тасарлаа');
      }
      this.changed();
    }

    heartbeat() {
      const now = Date.now();
      const pr = this.peer;
      if (pr && !this.closed && !pr.destroyed && pr.disconnected) {
        try { pr.reconnect(); } catch (e) { /* */ }
      }
      for (const p of this.players.concat(this.watchers)) {
        const c = this.conns.get(p.id);
        if (c && p.lastSeen && now - p.lastSeen > TIMEOUT_MS) {
          try { c.close(); } catch (e) { /* */ }
          this.onClose(c);
        }
      }
      // Тасарсан хүний ээлж удаан хүлээгдвэл бот түр орлоно (буцаж холбогдвол өөрөө үргэлжлүүлнэ)
      const g = this.game;
      if (g && this.phase === 'playing' && g.turn) {
        const p = this.players.find(q => q.id === g.turn);
        if (p && !p.isHost && !p.isBot && !p.online && p.offSince && now - p.offSince > OFFLINE_BOT_MS) {
          p.isBot = true; p.botReplaced = true;
          this.gameLog(p.name + '-ийн оронд бот тоглож байна');
          this.changed();
        }
      }
    }

    notifyLeaving() {
      for (const c of this.conns.values()) this.send(c, { t: 'host_left' });
    }

    // ---------- Тоглогчийн үйлдэл ----------
    playerLeft(p) {
      const c = this.conns.get(p.id);
      this.conns.delete(p.id);
      if (c) { c._replaced = true; setTimeout(() => { try { c.close(); } catch (e) { /* */ } }, 300); }
      if (this.phase === 'lobby') {
        this.players = this.players.filter(q => q !== p);
        this.seatWatchers();
      } else {
        p.online = false;
        if (!p.isBot) { p.isBot = true; p.botReplaced = true; }
        this.gameLog(p.name + ' гарсан тул бот орлоо');
      }
      this.changed();
    }

    gameLog(msg) {
      if (!this.game) return;
      this.game.log.push(msg);
      if (this.game.log.length > 80) this.game.log.shift();
    }

    /** UI-аас (эзний өөрийнх) эсвэл холболтоор ирсэн тоглоомын үйлдэл. */
    act(pid, action) {
      if (this.phase !== 'playing' || !this.game) return;
      const res = R.applyAction(this.game, pid, action);
      if (!res.ok) {
        if (pid === this.myId) this.h.onError(res.error);
        else { const p = this.players.find(q => q.id === pid); if (p && !p.isBot) this.send(this.conns.get(pid), { t: 'error', msg: res.error }); }
        return;
      }
      if (this.game.phase === 'over') this.phase = 'over';
      this.changed();
    }

    sendAction(action) { this.act(this.myId, action); }

    follow() { /* эзэн үзэгч байдаггүй */ }

    // ---------- Эзний удирдлага ----------
    setOption(key, value) {
      if (this.phase !== 'lobby') return;
      if (key === 'aceLead') this.options.aceLead = !!value;
      if (key === 'remove') this.options.remove = Array.isArray(value) ? R.REMOVABLE.filter(r => value.includes(r)) : null;
      this.changed();
    }

    addBot(silent) {
      if (this.phase !== 'lobby' || this.players.length >= this.seatCap()) return;
      const used = new Set(this.players.map(p => p.name));
      const name = BOT_NAMES.find(n => !used.has(n)) || ('Бот ' + this.nextId);
      this.players.push({ id: 'p' + this.nextId++, token: null, name, isBot: true, isHost: false, online: true });
      if (!silent) this.changed();
    }

    removePlayer(id) {
      if (this.phase !== 'lobby') return;
      const p = this.players.find(q => q.id === id);
      if (!p || p.isHost) return;
      if (!p.isBot) { const c = this.conns.get(id); if (c) { c._replaced = true; this.reject(c, 'kicked'); } this.conns.delete(id); }
      this.players = this.players.filter(q => q !== p);
      this.seatWatchers();
      this.changed();
    }

    replaceWithBot(id) {
      const p = this.players.find(q => q.id === id);
      if (!p || p.isHost || p.isBot || p.online) return;
      p.isBot = true; p.botReplaced = true;
      this.gameLog(p.name + '-ийн оронд бот тоглоно');
      this.changed();
    }

    start() {
      if (this.players.length < R.MIN_PLAYERS) { this.h.onError('Дор хаяж 2 тоглогч хэрэгтэй'); return; }
      const n = this.players.length;
      if (R.deckSize(n, this.options.remove) < R.minDeck(n)) {
        this.h.onError(n + ' тоглогчид дор хаяж ' + R.minDeck(n) + ' мод хэрэгтэй. «Хөзөр хасах»-аас цөөн мод хасна уу.');
        return;
      }
      this.game = R.newGame({ players: this.players.map(p => ({ id: p.id, name: p.name })), options: this.options });
      this.phase = 'playing';
      this.gameNo = (this.gameNo || 0) + 1;
      this.changed();
    }

    /** Дахин тоглох: ижил хүмүүсээр, оноог 15-аас. Гарсан хүмүүсийг хасна. */
    restart() {
      if (this.phase === 'playing') return;
      this.players = this.players.filter(p => p.isHost || (p.isBot && !p.botReplaced) || p.online);
      for (const p of this.players) if (p.botReplaced) { p.isBot = false; p.botReplaced = false; }
      this.seatWatchers(true);
      if (this.players.length < R.MIN_PLAYERS) { this.toLobby(); return; }
      this.start();
    }

    toLobby() {
      if (this.phase === 'playing') return;
      this.players = this.players.filter(p => p.isHost || (p.isBot && !p.botReplaced) || p.online);
      for (const p of this.players) if (p.botReplaced) { p.isBot = false; p.botReplaced = false; }
      this.phase = 'lobby';
      this.game = null;
      this.seatWatchers();
      this.changed();
    }

    // ---------- Илгээх ----------
    roomView(p) {
      return {
        room: this.code,
        local: !!this.local,
        phase: this.phase,
        options: Object.assign({}, this.options),
        players: this.players.map(q => ({
          id: q.id, name: q.name, isBot: !!q.isBot, isHost: !!q.isHost,
          online: !!(q.isHost || (q.isBot && !q.botReplaced) || q.online),
          botReplaced: !!q.botReplaced,
        })),
        watchers: this.watchers.map(w => ({ id: w.id, name: w.name, benched: !!w.benched })),
        seats: this.seatCap(),
        you: p.id,
        isHost: !!p.isHost,
        gameNo: this.gameNo || 0,
        game: this.game && R.getPlayer(this.game, p.id) ? R.viewFor(this.game, p.id) : null,
      };
    }

    /** Үзэгчийн харагдац: сонгосон тоглогчийн байрнаас, бүх тоглогчийн мод нээлттэй. */
    watchView(w) {
      const v = this.roomView({ id: w.id, isHost: false });
      v.spectator = true;
      v.game = null;
      const g = this.game;
      if (g) {
        const ids = g.players.map(q => q.id);
        const live = ids.filter(id => (g.hands[id] || []).length);
        const follow = ids.includes(w.follow) ? w.follow : live[0] || ids[0];
        const gv = R.viewFor(g, follow);
        gv.spectator = true;
        gv.hands = {};
        for (const id of ids) gv.hands[id] = (g.hands[id] || []).slice();
        v.game = gv;
      }
      return v;
    }

    changed() {
      if (this.closed) return;
      this.persist();
      for (const p of this.players) {
        if (p.isHost) this.h.onView(this.roomView(p));
        else if (!p.isBot || p.botReplaced) {
          const c = this.conns.get(p.id);
          if (c) this.send(c, { t: 'state', view: this.roomView(p) });
        }
      }
      for (const w of this.watchers) {
        const c = this.conns.get(w.id);
        if (c) this.send(c, { t: 'state', view: this.watchView(w) });
      }
      this.schedule();
    }

    schedule() {
      clearTimeout(this.botTimer);
      clearTimeout(this.nextTimer);
      const g = this.game;
      if (this.phase !== 'playing' || !g) return;
      const seq = g.seq;
      if (g.phase === 'handEnd') {
        // Гар дууссан: хэн нэг нь «Дараагийн гар» дарахгүй бол автоматаар үргэлжилнэ
        this.nextTimer = setTimeout(() => {
          if (this.game && this.game.seq === seq && this.game.phase === 'handEnd') this.act(this.myId, { type: 'next' });
        }, (TRICK_HOLD_MS + NEXT_HAND_MS) * SPEED);
        return;
      }
      const p = this.players.find(q => q.id === g.turn);
      if (!p || !p.isBot) return;
      const trickDone = (g.events || []).some(e => e.type === 'trick');
      const dealt = (g.events || []).some(e => e.type === 'deal');
      const base = g.phase === 'play' ? 700 : 900;
      const extra = (trickDone ? TRICK_HOLD_MS : 0) + (dealt ? 900 : 0);
      this.botTimer = setTimeout(() => {
        if (!this.game || this.game.seq !== seq || this.game.turn !== p.id) return;
        const a = Bot.chooseAction(R.viewFor(this.game, p.id));
        if (a) this.act(p.id, a);
      }, (extra + base + Math.random() * 600) * SPEED);
    }

    persist() {
      try {
        const data = {
          local: this.local, code: this.code, nextId: this.nextId, seats: this.seats, options: this.options, phase: this.phase, game: this.game, gameNo: this.gameNo,
          players: this.players.map(p => ({ id: p.id, token: p.token, name: p.name, isBot: p.isBot, isHost: p.isHost, botReplaced: !!p.botReplaced, online: !!p.online })),
        };
        sessionStorage.setItem(HOST_KEY, JSON.stringify(data));
      } catch (e) { /* */ }
    }

    leave() {
      this.notifyLeaving();
      this.closed = true;
      clearTimeout(this.botTimer);
      clearTimeout(this.nextTimer);
      clearInterval(this.hb);
      window.removeEventListener('pagehide', this.onHide);
      document.removeEventListener('visibilitychange', this.onVis);
      try { sessionStorage.removeItem(HOST_KEY); } catch (e) { /* */ }
      const peer = this.peer;
      setTimeout(() => { try { if (peer) peer.destroy(); } catch (e) { /* */ } }, 400);
    }

    static loadSaved() {
      try {
        const s = JSON.parse(sessionStorage.getItem(HOST_KEY) || 'null');
        return s && s.players && s.players.length ? s : null;
      } catch (e) { return null; }
    }
  }

  // =====================================================================
  //  CLIENT
  // =====================================================================
  class Client {
    /** opts: { code, name, token, rejoin } */
    constructor(opts, h) {
      this.h = h;
      this.code = opts.code;
      this.name = cleanName(opts.name) || 'Тоглогч';
      this.token = opts.token;
      this.everConnected = !!opts.rejoin;
      this.closed = false;
      this.attempt = 0;
      this.hostLeft = false;
      this.reconnTimer = null;
      this.fails = 0;
      this.unavail = 0;
      this.hostMissing = false;
      if (!peerOk()) { setTimeout(() => this.h.onFatal('Сүлжээний сан (PeerJS) ачаалагдсангүй. Интернэтээ шалгаад дахин оролдоно уу.'), 0); return; }
      this.h.onStatus({ type: 'connecting', text: 'Өрөөнд холбогдож байна…' });
      this.createPeer();
      this.pinger = setInterval(() => this.tick(), PING_MS);
    }

    get isHost() { return false; }

    createPeer() {
      if (this.closed) return;
      if (this.peer && !this.peer.destroyed) try { this.peer.destroy(); } catch (e) { /* */ }
      const peer = new window.Peer(peerOptions());
      this.peer = peer;
      peer.on('open', () => { if (this.peer === peer) this.connect(); });
      peer.on('disconnected', () => {
        if (this.closed || peer.destroyed || this.peer !== peer) return;
        setTimeout(() => { if (!this.closed && !peer.destroyed && peer.disconnected) try { peer.reconnect(); } catch (e) { /* */ } }, 1500);
      });
      peer.on('error', err => {
        if (this.closed || this.peer !== peer) return;
        const type = err && err.type;
        if (type === 'peer-unavailable') {
          if (!this.everConnected) {
            this.hostMissing = true;
            if (++this.unavail >= WAIT_HOST_TRIES) { this.h.onFatal('Ийм кодтой өрөө олдсонгүй. Кодоо шалгана уу.'); this.leave(true); return; }
            this.h.onStatus({ type: 'connecting', text: WAIT_HOST_TEXT });
            this.scheduleReconnect();
          } else {
            // Эзний ID сервер дээр алга: эзэн хуудсаа хаасан эсвэл интернэт нь тасарсан
            this.hostLeft = true;
            this.h.onStatus({ type: 'host-left' });
            this.scheduleReconnect();
          }
        } else if (type === 'browser-incompatible') {
          this.h.onFatal('Энэ хөтөч WebRTC дэмжихгүй байна. Chrome, Safari эсвэл Firefox ашиглана уу.');
        } else if (NET_ERRORS.includes(type)) {
          this.h.onStatus({ type: 'reconnecting', text: 'Интернэтийн холболт тасарлаа. Дахин холбогдож байна…' });
          if (peer.destroyed) this.scheduleReconnect(true);
        } else {
          console.warn('PeerJS:', type, err);
          this.scheduleReconnect();
        }
      });
    }

    connect() {
      if (this.closed) return;
      if (this.conn) { this.conn._dead = true; try { this.conn.close(); } catch (e) { /* */ } }
      const conn = this.peer.connect(PREFIX + this.code, { reliable: true, serialization: 'json' });
      this.conn = conn;
      const openTimer = setTimeout(() => {
        if (this.conn === conn && !conn.open) this.failAttempt(conn);
      }, 9000);
      conn.on('open', () => {
        clearTimeout(openTimer);
        if (this.conn !== conn) return;
        conn._opened = true;
        this.hostMissing = false;
        this.unavail = 0;
        this.lastMsg = Date.now();
        this.send({ t: 'hello', token: this.token, name: this.name });
      });
      conn.on('data', msg => this.onMsg(conn, msg));
      const onEnd = () => {
        if (this.conn !== conn || conn._dead) return;
        clearTimeout(openTimer);
        if (conn._opened) this.lost(); else this.failAttempt(conn);
      };
      conn.on('close', onEnd);
      conn.on('error', onEnd);
    }

    failAttempt(conn) {
      conn._dead = true;
      try { conn.close(); } catch (e) { /* */ }
      if (this.closed) return;
      this.fails++;
      if (this.fails >= 2 && !this.hostLeft && !this.hostMissing) this.h.onStatus({ type: this.everConnected ? 'reconnecting' : 'connecting', text: STUCK_TEXT });
      this.scheduleReconnect();
    }

    send(msg) {
      try { if (this.conn && this.conn.open) { this.conn.send(msg); return true; } } catch (e) { /* */ }
      return false;
    }

    onMsg(conn, msg) {
      if (conn !== this.conn || !msg || typeof msg !== 'object') return;
      this.lastMsg = Date.now();
      switch (msg.t) {
        case 'welcome':
          this.everConnected = true; this.attempt = 0; this.fails = 0; this.hostLeft = false; this.id = msg.id;
          this.h.onStatus({ type: 'online' });
          break;
        case 'state': this.h.onView(msg.view); break;
        case 'error': this.h.onError(msg.msg); break;
        case 'reject':
          this.h.onFatal(msg.reason === 'full' ? 'Өрөө дүүрсэн байна: тоглогч, үзэгчийн суудал бүгд эзэлсэн.' :
            msg.reason === 'kicked' ? 'Эзэн таныг өрөөнөөс хаслаа.' : 'Энэ өрөөнд тоглолт аль хэдийн эхэлсэн байна.');
          this.leave(true);
          break;
        case 'host_left':
          this.hostLeft = true;
          this.h.onStatus({ type: 'host-left' });
          break;
        default: break;
      }
    }

    tick() {
      if (this.closed) return;
      if (this.conn && this.conn.open) {
        this.send({ t: 'ping' });
        if (this.lastMsg && Date.now() - this.lastMsg > TIMEOUT_MS) {
          this.conn._dead = true;
          try { this.conn.close(); } catch (e) { /* */ }
          this.lost();
        }
      }
    }

    lost() {
      if (this.closed) return;
      this.h.onStatus(this.hostLeft ? { type: 'host-left' } : { type: 'reconnecting', text: 'Холболт тасарлаа. Дахин холбогдож байна…' });
      this.scheduleReconnect();
    }

    scheduleReconnect(newPeer) {
      if (this.closed || this.reconnTimer) return;
      const delay = Math.min(800 * Math.pow(1.4, this.attempt++), 5000);
      this.reconnTimer = setTimeout(() => {
        this.reconnTimer = null;
        if (this.closed) return;
        const p = this.peer;
        if (newPeer || !p || p.destroyed) return this.createPeer();
        if (p.disconnected) { try { p.reconnect(); } catch (e) { this.createPeer(); } return; }
        this.connect();
      }, delay);
    }

    sendAction(action) {
      if (!this.send({ t: 'action', action })) this.h.onError('Холболт тасарсан байна. Түр хүлээнэ үү.');
    }

    /** Үзэгч: өөр тоглогчийн байрнаас харах. */
    follow(pid) { this.send({ t: 'follow', pid }); }

    leave(silent) {
      if (!silent) this.send({ t: 'leave' });
      this.closed = true;
      clearInterval(this.pinger);
      clearTimeout(this.reconnTimer);
      const peer = this.peer;
      setTimeout(() => { try { if (peer) peer.destroy(); } catch (e) { /* */ } }, 400);
    }
  }

  window.MuushigNet = { Host, Client, randToken, cleanName, PREFIX, TRICK_HOLD_MS, SPEED };
})();
