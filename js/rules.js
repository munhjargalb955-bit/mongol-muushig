/*
 * Муушиг — дүрмийн логик. UI-аас тусдаа, цэвэр функцууд.
 * Хөтөч дээр window.MuushigRules, Node дээр module.exports.
 *
 * Мод: зэрэг + өнгө, жишээ нь '7H', '10S', 'AD'.
 * Өнгө: S гил ♠, H бунд ♥, D дөрвөлжин ♦, C цэцэг ♣.
 * Тоглогчдын дараалал (players массив) = нар зөв.
 */
(function (root, factory) {
  const R = factory();
  if (typeof module === 'object' && module.exports) module.exports = R;
  else root.MuushigRules = R;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SUITS = ['S', 'H', 'D', 'C'];
  const RANKS = ['7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  const REMOVABLE = ['7', '8', '9']; // өрөөний эзэн «Хөзөр хасах»-аар хасаж болох зэрэг
  const SUIT_NAME = { S: 'гил', H: 'бунд', D: 'дөрвөлжин', C: 'цэцэг' };
  const RANK_NAME = { '7': '7', '8': '8', '9': '9', '10': '10', J: 'боол', Q: 'хатан', K: 'ноён', A: 'тамга' };
  const RANK_SHORT = { '7': '7', '8': '8', '9': '9', '10': '10', J: 'J', Q: 'Q', K: 'K', A: 'A' };
  const MIN_PLAYERS = 2;
  const MAX_PLAYERS = 5;
  const MAX_SKIPS = 3; // нэг хүн дараалан 3-аас олон удаа өнжихгүй
  const HAND_SIZE = 5;
  const TRICKS = 5;
  const START_SCORE = 15;
  const MAX_EXCHANGE = 5;
  const ZERO_PENALTY = 5;

  // ------------------------------------------------------------------
  //  Модны туслахууд
  // ------------------------------------------------------------------
  const rankOf = c => c.slice(0, -1);
  const suitOf = c => c.slice(-1);
  const rankValue = c => RANKS.indexOf(rankOf(c));
  const isRed = c => suitOf(c) === 'H' || suitOf(c) === 'D';
  function cardName(c) {
    const s = SUIT_NAME[suitOf(c)];
    return s.charAt(0).toUpperCase() + s.slice(1) + ' ' + RANK_NAME[rankOf(c)];
  }

  /**
   * Хасагдах зэрэг. remove — эзний сонголт (['7', '8'] г.м.); null бол автомат:
   * 2 тоглогчтой үед 7, 8, 9-ийг хасна, бусад үед юу ч хасахгүй.
   */
  function removedRanks(nPlayers, remove) {
    if (Array.isArray(remove)) return REMOVABLE.filter(r => remove.includes(r));
    return nPlayers === 2 ? REMOVABLE.slice() : [];
  }
  const deckSize = (nPlayers, remove) => SUITS.length * (RANKS.length - removedRanks(nPlayers, remove).length);
  /** Хүн бүрт 5 мод + сөхөх 1 мод хэрэгтэй. */
  const minDeck = nPlayers => nPlayers * HAND_SIZE + 1;

  function makeDeck(nPlayers, remove) {
    const out = removedRanks(nPlayers, remove);
    const ranks = RANKS.filter(r => !out.includes(r));
    const d = [];
    for (const s of SUITS) for (const r of ranks) d.push(r + s);
    return d;
  }

  /** a мод b-г (ширээн дээрх хамгийн хүчтэйг) дарах уу. led — гарсан өнгө. */
  function beats(a, b, trump) {
    const sa = suitOf(a), sb = suitOf(b);
    if (sa === sb) return rankValue(a) > rankValue(b);
    return sa === trump;
  }

  /** Ширээн дээрх (тойргийн) одоогийн хамгийн хүчтэй мод. trick: [{pid, card}] */
  function bestOf(trick, trump) {
    if (!trick.length) return null;
    let best = trick[0];
    for (let i = 1; i < trick.length; i++) if (beats(trick[i].card, best.card, trump)) best = trick[i];
    return best;
  }

  /**
   * Гарт байгаа модноос аль нь тавигдаж болох вэ.
   * opts: { aceLead: bool } — хөзрийн тамгатай хүн гарахдаа түүгээрээ заавал гарна.
   */
  function legalCards(hand, trick, trump, opts) {
    opts = opts || {};
    if (!trick.length) {
      const ace = 'A' + trump;
      if (opts.aceLead && hand.includes(ace)) return [ace];
      return hand.slice();
    }
    const led = suitOf(trick[0].card);
    const best = bestOf(trick, trump).card;
    const follow = hand.filter(c => suitOf(c) === led);
    if (follow.length) {
      // Өнгө дагана; ширээн дээрх хамгийн хүчтэйг дарж чадвал заавал дарна
      if (suitOf(best) === led) {
        const higher = follow.filter(c => rankValue(c) > rankValue(best));
        if (higher.length) return higher;
      }
      return follow;
    }
    const trumps = hand.filter(c => suitOf(c) === trump);
    if (trumps.length) {
      // Өнгө байхгүй: заавал хөзөр. Өмнө нь хөзөр тавьсан бол чадвал илүүг тавина
      if (suitOf(best) === trump) {
        const higher = trumps.filter(c => rankValue(c) > rankValue(best));
        if (higher.length) return higher;
      }
      return trumps;
    }
    return hand.slice();
  }

  /** Тойргийг хэн идсэн бэ: хөзөр гарсан бол хамгийн хүчтэй хөзөр, үгүй бол гарсан өнгийн хамгийн хүчтэй. */
  function trickWinner(trick, trump) {
    return bestOf(trick, trump).pid;
  }

  /** Гарт хэрэглэх эрэмбэ: өнгөөр бүлэглэж, хөзрийг хамгийн баруун талд, хүчээр нь. */
  function sortHand(hand, trump) {
    const order = SUITS.filter(s => s !== trump).concat(trump ? [trump] : []);
    return hand.slice().sort((a, b) => {
      const d = order.indexOf(suitOf(a)) - order.indexOf(suitOf(b));
      return d || rankValue(a) - rankValue(b);
    });
  }

  // ------------------------------------------------------------------
  //  Санамсаргүй (хадгалж болох төлөвтэй, mulberry32)
  // ------------------------------------------------------------------
  function rand(g) {
    g.rng = (g.rng + 0x6D2B79F5) >>> 0;
    let t = g.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function shuffle(g, arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rand(g) * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  // ------------------------------------------------------------------
  //  Тоглоомын төлөв
  // ------------------------------------------------------------------
  const ids = g => g.players.map(p => p.id);
  const idxOf = (g, pid) => g.players.findIndex(p => p.id === pid);
  const getPlayer = (g, pid) => g.players.find(p => p.id === pid) || null;
  const nameOf = (g, pid) => (getPlayer(g, pid) || {}).name || '?';
  const seatAfter = (g, i, k) => (i + (k || 1)) % g.players.length;
  const dealerId = g => g.players[g.dealer].id;
  const amanId = g => g.players[seatAfter(g, g.dealer)].id;
  const inPlayers = g => g.order.filter(pid => g.status[pid] === 'in');

  function log(g, msg) {
    g.log.push(msg);
    if (g.log.length > 80) g.log.shift();
  }
  function ev(g, e) { g.events.push(e); }

  /**
   * Шинэ тоглолт. opts: { players: [{id, name}], options: {aceLead}, seed, dealer }
   */
  function newGame(opts) {
    const players = (opts.players || []).map(p => ({ id: String(p.id), name: String(p.name), score: START_SCORE }));
    if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) throw new Error('2-5 тоглогч хэрэгтэй');
    const g = {
      players,
      options: { aceLead: true },
      rng: (opts.seed == null ? Math.floor(Math.random() * 4294967296) : opts.seed) >>> 0,
      handNo: 0,
      dealer: 0,
      phase: 'bid',
      seq: 0,
      log: [],
      events: [],
      history: [],
      winners: null,
      skipRun: {},
    };
    for (const p of players) g.skipRun[p.id] = 0;
    g.options.remove = null;
    if (opts.options && typeof opts.options.aceLead === 'boolean') g.options.aceLead = opts.options.aceLead;
    if (opts.options && Array.isArray(opts.options.remove)) g.options.remove = removedRanks(players.length, opts.options.remove);
    const size = deckSize(players.length, g.options.remove);
    if (!opts.deck && size < minDeck(players.length)) {
      throw new Error(players.length + ' тоглогчид дор хаяж ' + minDeck(players.length) + ' мод хэрэгтэй (одоо ' + size + ')');
    }
    g.dealer = opts.dealer != null ? opts.dealer % players.length : Math.floor(rand(g) * players.length);
    startHand(g, opts.deck);
    return g;
  }

  /** Шинэ гар тараана. deck — тестэд зориулж модны дарааллыг өгч болно. */
  function startHand(g, deck) {
    const n = g.players.length;
    g.handNo++;
    g.deck = deck ? deck.slice() : shuffle(g, makeDeck(n, g.options.remove));
    g.hands = {};
    for (const p of g.players) g.hands[p.id] = [];
    // Аман хүзүүнээс эхлэн нар зөв нэг нэгээр тарааж 5 болгоно
    for (let k = 0; k < HAND_SIZE; k++) {
      for (let i = 1; i <= n; i++) g.hands[g.players[seatAfter(g, g.dealer, i)].id].push(g.deck.shift());
    }
    g.trumpCard = g.deck.shift();
    g.trump = suitOf(g.trumpCard);
    g.trumpTaken = false;
    g.trumpStep = null;
    g.talon = g.deck;
    delete g.deck;
    g.discards = [];
    g.order = [];
    for (let i = 1; i <= n; i++) g.order.push(g.players[seatAfter(g, g.dealer, i)].id);
    g.status = {};
    g.forced = {};
    g.exchanged = {};
    g.tookTrump = {};
    g.tricks = {};
    for (const p of g.players) { g.status[p.id] = 'pending'; g.tricks[p.id] = 0; g.exchanged[p.id] = null; }
    g.trick = [];
    g.trickNo = 0;
    g.lastTrick = null;
    g.leader = null;
    g.phase = 'bid';
    g.bidIdx = 0;
    g.exIdx = 0;
    g.turn = null;
    g.events = [{ type: 'deal', handNo: g.handNo }];
    log(g, g.handNo + '-р гар. Тараагч: ' + nameOf(g, dealerId(g)) + ', хөзөр: ' + SUIT_NAME[g.trump]);
    advanceBid(g);
    return g;
  }

  // ---------- Орох / өнжих ----------
  function advanceBid(g) {
    while (g.bidIdx < g.order.length) {
      const pid = g.order[g.bidIdx];
      const inCount = g.order.filter(q => g.status[q] === 'in').length;
      const remaining = g.order.length - g.bidIdx;
      if (skipsOf(g, pid) >= MAX_SKIPS) {
        // Дараалан 3 удаа өнжсөн: энэ гарт заавал орно
        g.status[pid] = 'in';
        g.forced[pid] = true;
        g.skipRun[pid] = 0;
        ev(g, { type: 'bid', pid, play: true, forced: true, skips: true });
        log(g, nameOf(g, pid) + ' ' + MAX_SKIPS + ' удаа дараалан өнжсөн тул заавал орлоо');
        g.bidIdx++;
        continue;
      }
      if (inCount + remaining <= MIN_PLAYERS) {
        // Дор хаяж 2 хүн тоглох ёстой: үлдсэн хүмүүс автоматаар орно
        g.status[pid] = 'in';
        g.forced[pid] = true;
        g.skipRun[pid] = 0;
        ev(g, { type: 'bid', pid, play: true, forced: true });
        log(g, nameOf(g, pid) + ' автоматаар орлоо');
        g.bidIdx++;
        continue;
      }
      g.turn = pid;
      return;
    }
    startExchange(g);
  }

  // ---------- Мод солих ----------
  function startExchange(g) {
    g.phase = 'exchange';
    g.exIdx = 0;
    g.exOrder = inPlayers(g); // аман хүзүүнээс нар зөв, тараагч хамгийн сүүлд
    advanceExchange(g);
  }

  function canExchange(g, pid) {
    if (g.talon.length > 0) return true;
    return pid === dealerId(g) && !g.trumpTaken;
  }

  function advanceExchange(g) {
    while (g.exIdx < g.exOrder.length) {
      const pid = g.exOrder[g.exIdx];
      if (g.talon.length === 0 && pid === dealerId(g) && !g.trumpTaken) {
        // Газар хоосон: тараагч зөвхөн сөхсөн хөзрийг авах эсэхээ сонгоно
        if (g.exchanged[pid] == null) g.exchanged[pid] = 0;
        g.trumpStep = pid;
        g.turn = pid;
        return;
      }
      if (!canExchange(g, pid)) {
        // Газрын мод дууссан тул солихгүй
        g.exchanged[pid] = 0;
        ev(g, { type: 'exchange', pid, n: 0, auto: true });
        g.exIdx++;
        continue;
      }
      g.turn = pid;
      return;
    }
    startPlay(g);
  }

  // ---------- Идэх (тойрог) ----------
  function startPlay(g) {
    g.phase = 'play';
    g.trick = [];
    g.trickNo = 0;
    // Эхлээд аман хүзүү гарна; өнжсөн бол нар зөв дараагийн орсон хүн
    g.leader = inPlayers(g)[0];
    g.turn = g.leader;
    ev(g, { type: 'playStart', leader: g.leader });
  }

  function nextInPlayer(g, pid) {
    const n = g.players.length;
    const i = idxOf(g, pid);
    for (let k = 1; k <= n; k++) {
      const q = g.players[seatAfter(g, i, k)].id;
      if (g.status[q] === 'in') return q;
    }
    return pid;
  }

  function endHand(g) {
    const row = { handNo: g.handNo, dealer: dealerId(g), trump: g.trump, cells: {} };
    for (const p of g.players) {
      const st = g.status[p.id];
      const t = g.tricks[p.id];
      let delta = 0;
      if (st === 'in') delta = t > 0 ? -t : ZERO_PENALTY;
      p.score += delta;
      row.cells[p.id] = { played: st === 'in', tricks: t, delta, score: p.score };
    }
    g.history.push(row);
    g.turn = null;
    const winners = findWinners(g.players, g.tricks);
    if (winners.length) {
      g.phase = 'over';
      g.winners = winners;
      ev(g, { type: 'over', winners });
      log(g, 'Хожсон: ' + winners.map(w => nameOf(g, w)).join(', '));
    } else {
      g.phase = 'handEnd';
      ev(g, { type: 'handEnd' });
    }
  }

  /**
   * 0 буюу түүнээс доош хүрсэн хүн хожно. Хэд хэдэн бол хамгийн бага оноотой нь;
   * тэнцвэл энэ гарт олон идсэн нь; тэгсэн ч тэнцвэл хамтдаа.
   */
  function findWinners(players, tricks) {
    let c = players.filter(p => p.score <= 0);
    if (!c.length) return [];
    const minScore = Math.min.apply(null, c.map(p => p.score));
    c = c.filter(p => p.score === minScore);
    const maxT = Math.max.apply(null, c.map(p => tricks[p.id] || 0));
    c = c.filter(p => (tricks[p.id] || 0) === maxT);
    return c.map(p => p.id);
  }

  // ------------------------------------------------------------------
  //  Үйлдэл
  // ------------------------------------------------------------------
  const fail = error => ({ ok: false, error });

  /**
   * action: {type:'bid', play}, {type:'exchange', cards, takeTrump}, {type:'trump', card|null}, {type:'play', card}, {type:'next'}
   * Амжилттай бол game-ийг өөрчилж {ok:true}, үгүй бол {ok:false, error}.
   */
  function applyAction(g, pid, action) {
    if (!action || typeof action !== 'object') return fail('Буруу үйлдэл');
    if (!getPlayer(g, pid)) return fail('Та энэ тоглолтод байхгүй');
    const t = action.type;
    let res;
    g.events = [];
    if (t === 'next') res = doNext(g);
    else if (g.turn !== pid) res = fail('Таны ээлж биш байна');
    else if (t === 'bid') res = doBid(g, pid, action);
    else if (t === 'exchange') res = doExchange(g, pid, action);
    else if (t === 'trump') res = doTrump(g, pid, action);
    else if (t === 'play') res = doPlay(g, pid, action);
    else res = fail('Буруу үйлдэл');
    if (res.ok) g.seq++;
    return res;
  }

  function doBid(g, pid, a) {
    if (g.phase !== 'bid') return fail('Одоо орох, өнжихийг сонгох үе биш');
    const play = !!a.play;
    if (!play && skipsOf(g, pid) >= MAX_SKIPS) return fail(MAX_SKIPS + ' удаа дараалан өнжсөн тул энэ гарт заавал орно');
    g.status[pid] = play ? 'in' : 'out';
    g.skipRun[pid] = play ? 0 : skipsOf(g, pid) + 1;
    ev(g, { type: 'bid', pid, play });
    log(g, nameOf(g, pid) + (play ? ' орлоо' : ' өнжлөө'));
    g.bidIdx++;
    advanceBid(g);
    return { ok: true };
  }

  /** Тухайн хүн хэдэн мод хүртэл сольж болох вэ. */
  function exchangeLimit(g) {
    return Math.min(MAX_EXCHANGE, g.talon.length);
  }

  function skipsOf(g, pid) {
    if (!g.skipRun) g.skipRun = {};
    return g.skipRun[pid] || 0;
  }

  function doExchange(g, pid, a) {
    if (g.phase !== 'exchange') return fail('Одоо мод солих үе биш');
    if (g.trumpStep) return fail('Одоо сөхсөн хөзрийг авах эсэхээ сонгоно');
    const cards = Array.isArray(a.cards) ? a.cards.map(String) : [];
    const hand = g.hands[pid];
    if (new Set(cards).size !== cards.length) return fail('Нэг модыг хоёр удаа сонгосон байна');
    if (!cards.every(c => hand.includes(c))) return fail('Гарт байхгүй мод байна');
    const takeTrump = !!a.takeTrump;
    const isDealer = pid === dealerId(g);
    if (takeTrump && !isDealer) return fail('Сөхсөн хөзрийг зөвхөн тараагч авна');
    if (takeTrump && g.trumpTaken) return fail('Хөзрийг аль хэдийн авсан');
    if (takeTrump && !cards.length) return fail('Хөзөр авахын тулд нэг модоо хаяна');
    if (cards.length > MAX_EXCHANGE) return fail('5-аас олон мод солихгүй');
    const need = cards.length - (takeTrump ? 1 : 0);
    if (need > g.talon.length) return fail('Газарт ердөө ' + g.talon.length + ' мод үлдсэн');
    g.hands[pid] = hand.filter(c => !cards.includes(c));
    g.discards.push.apply(g.discards, cards);
    if (takeTrump) { g.hands[pid].push(g.trumpCard); g.trumpTaken = true; g.tookTrump[pid] = true; }
    for (let i = 0; i < need; i++) g.hands[pid].push(g.talon.shift());
    g.exchanged[pid] = cards.length;
    ev(g, { type: 'exchange', pid, n: cards.length, trump: takeTrump });
    log(g, nameOf(g, pid) + ' ' + (cards.length ? cards.length + ' мод сольлоо' : 'мод солисонгүй') + (takeTrump ? ' (хөзрийг авав)' : ''));
    if (isDealer && !g.trumpTaken) {
      // Газраас сольсны дараа тараагч сөхсөн хөзрийг авах эсэхээ тусад нь сонгоно
      g.trumpStep = pid;
      return { ok: true };
    }
    g.exIdx++;
    advanceExchange(g);
    return { ok: true };
  }

  /** Тараагч сөхсөн хөзрийг авах (нэг модоо хаяна) эсвэл авахгүй. action: {type:'trump', card|null} */
  function doTrump(g, pid, a) {
    if (g.phase !== 'exchange' || g.trumpStep !== pid) return fail('Одоо сөхсөн хөзөр авах үе биш');
    const card = a.card == null ? null : String(a.card);
    if (card !== null && !g.hands[pid].includes(card)) return fail('Гарт байхгүй мод байна');
    if (card !== null) {
      g.hands[pid] = g.hands[pid].filter(c => c !== card);
      g.discards.push(card);
      g.hands[pid].push(g.trumpCard);
      g.trumpTaken = true;
      g.tookTrump[pid] = true;
      g.exchanged[pid] = (g.exchanged[pid] || 0) + 1;
      ev(g, { type: 'trumpTake', pid, take: true });
      log(g, nameOf(g, pid) + ' сөхсөн хөзрийг авлаа');
    } else {
      ev(g, { type: 'trumpTake', pid, take: false });
      log(g, nameOf(g, pid) + ' сөхсөн хөзрийг авсангүй');
    }
    g.trumpStep = null;
    g.exIdx++;
    advanceExchange(g);
    return { ok: true };
  }

  function doPlay(g, pid, a) {
    if (g.phase !== 'play') return fail('Одоо мод тавих үе биш');
    const card = String(a.card || '');
    const hand = g.hands[pid];
    if (!hand.includes(card)) return fail('Гарт байхгүй мод');
    const legal = legalCards(hand, g.trick, g.trump, g.options);
    if (!legal.includes(card)) return fail(whyIllegal(hand, g.trick, g.trump, g.options));
    g.hands[pid] = hand.filter(c => c !== card);
    g.trick.push({ pid, card });
    ev(g, { type: 'play', pid, card });
    const need = inPlayers(g).length;
    if (g.trick.length < need) {
      g.turn = nextInPlayer(g, pid);
      return { ok: true };
    }
    const winner = trickWinner(g.trick, g.trump);
    g.tricks[winner]++;
    g.trickNo++;
    g.lastTrick = { cards: g.trick.slice(), winner, no: g.trickNo };
    g.trick = [];
    ev(g, { type: 'trick', winner, cards: g.lastTrick.cards, no: g.trickNo });
    log(g, nameOf(g, winner) + ' идлээ (' + g.trickNo + '-р тойрог)');
    if (g.trickNo >= TRICKS) endHand(g);
    else { g.leader = winner; g.turn = winner; }
    return { ok: true };
  }

  function whyIllegal(hand, trick, trump, opts) {
    if (!trick.length) return opts && opts.aceLead && hand.includes('A' + trump) ? 'Хөзрийн тамгаараа заавал гарна' : 'Энэ модыг тавьж болохгүй';
    const led = suitOf(trick[0].card);
    const best = bestOf(trick, trump).card;
    const canBeat = cs => cs.some(c => suitOf(c) === suitOf(best) && rankValue(c) > rankValue(best));
    const follow = hand.filter(c => suitOf(c) === led);
    if (follow.length) {
      if (suitOf(best) === led && canBeat(follow)) return 'Дарж чадах мод байгаа тул заавал дарна';
      return 'Гарсан өнгө (' + SUIT_NAME[led] + ') байгаа тул тэр өнгөөрөө явна';
    }
    const trumps = hand.filter(c => suitOf(c) === trump);
    if (trumps.length) {
      if (suitOf(best) === trump && canBeat(trumps)) return 'Илүү хөзөр байгаа тул заавал дарна';
      return 'Гарсан өнгө байхгүй тул заавал хөзөр тавина';
    }
    return 'Энэ модыг тавьж болохгүй';
  }

  function doNext(g) {
    if (g.phase !== 'handEnd') return fail('Гар дуусаагүй байна');
    g.dealer = seatAfter(g, g.dealer);
    startHand(g);
    return { ok: true };
  }

  // ------------------------------------------------------------------
  //  Тоглогч бүрт илгээх харагдац (зөвхөн өөрийн мод + бусдын тоо)
  // ------------------------------------------------------------------
  function viewFor(g, pid) {
    const me = getPlayer(g, pid);
    const dealer = dealerId(g);
    const myTurn = g.turn === pid;
    const v = {
      phase: g.phase,
      seq: g.seq,
      handNo: g.handNo,
      dealer,
      aman: amanId(g),
      turn: g.turn,
      trump: g.trump,
      trumpCard: g.trumpCard,
      trumpTaken: g.trumpTaken,
      talonCount: g.talon.length,
      options: Object.assign({}, g.options),
      deckSize: deckSize(g.players.length, g.options.remove),
      players: g.players.map(p => ({
        id: p.id,
        name: p.name,
        score: p.score,
        cards: g.hands[p.id].length,
        status: g.status[p.id],
        forced: !!g.forced[p.id],
        exchanged: g.exchanged[p.id],
        tookTrump: !!g.tookTrump[p.id],
        skips: g.skipRun ? g.skipRun[p.id] || 0 : 0,
        tricks: g.tricks[p.id],
      })),
      you: me ? pid : null,
      hand: me ? g.hands[pid].slice() : [],
      trick: g.trick.slice(),
      trickNo: g.trickNo,
      leader: g.leader,
      lastTrick: g.lastTrick,
      history: g.history,
      winners: g.winners,
      events: g.events.slice(),
      log: g.log.slice(-30),
    };
    if (me && myTurn && g.phase === 'play') v.legal = legalCards(g.hands[pid], g.trick, g.trump, g.options);
    if (me && myTurn && g.phase === 'exchange') {
      v.exchangeLimit = exchangeLimit(g);
      v.canTakeTrump = pid === dealer && !g.trumpTaken;
      v.trumpStep = g.trumpStep === pid;
    }
    v.trumpStepBy = g.phase === 'exchange' ? g.trumpStep || null : null;
    if (g.phase === 'play' || g.phase === 'exchange') v.best = g.trick.length ? bestOf(g.trick, g.trump).pid : null;
    return v;
  }

  return {
    SUITS, RANKS, REMOVABLE, SUIT_NAME, RANK_NAME, RANK_SHORT,
    MIN_PLAYERS, MAX_PLAYERS, MAX_SKIPS, HAND_SIZE, TRICKS, START_SCORE, MAX_EXCHANGE, ZERO_PENALTY,
    rankOf, suitOf, rankValue, isRed, cardName, makeDeck, removedRanks, deckSize, minDeck, beats, bestOf, legalCards, whyIllegal, trickWinner, sortHand,
    newGame, startHand, applyAction, viewFor, exchangeLimit, findWinners, getPlayer, nameOf, dealerId, amanId, inPlayers,
  };
});
