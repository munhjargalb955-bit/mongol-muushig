/*
 * Муушиг — бот. Зөвхөн өөрийн харагдацыг (viewFor) ашиглана: бусдын модыг харахгүй.
 */
(function (root, factory) {
  const B = factory(root.MuushigRules || (typeof require === 'function' ? require('./rules.js') : null));
  if (typeof module === 'object' && module.exports) module.exports = B;
  else root.MuushigBot = B;
})(typeof self !== 'undefined' ? self : this, function (R) {
  'use strict';

  // Нэг модоор идэх магадлалын барагцаа
  const TRUMP_W = { '7': 0.3, '8': 0.35, '9': 0.42, '10': 0.5, J: 0.6, Q: 0.72, K: 0.85, A: 1 };
  const SIDE_W = { '7': 0, '8': 0, '9': 0, '10': 0.05, J: 0.1, Q: 0.2, K: 0.4, A: 0.75 };

  function cardWeight(c, trump, players) {
    const w = R.suitOf(c) === trump ? TRUMP_W[R.rankOf(c)] : SIDE_W[R.rankOf(c)];
    // Олон хүн тоглох тусам өнгөт мод тасрах нь их
    return R.suitOf(c) === trump ? w : w * (players <= 2 ? 1.25 : players >= 4 ? 0.8 : 1);
  }

  function estimate(hand, trump, players) {
    return hand.reduce((s, c) => s + cardWeight(c, trump, players), 0);
  }

  function chooseBid(v) {
    const me = v.players.find(p => p.id === v.you);
    const n = v.players.length;
    let est = estimate(v.hand, v.trump, n);
    // Тараагч сөхсөн хөзрийг авч чадна
    if (v.you === v.dealer && !v.trumpTaken) est += cardWeight(v.trumpCard, v.trump, n) * 0.8;
    // Солих боломж байгаа тул бага зэрэг нэмнэ
    est += Math.min(v.talonCount, 3) * 0.08;
    const already = v.players.filter(p => p.status === 'in').length;
    let need = 1.45 + already * 0.08;
    // Хожих дөхсөн бол болгоомжтой, оноо их бол зоримог
    if (me.score <= 3) need += 0.25;
    if (me.score >= 12) need -= 0.1;
    return { type: 'bid', play: est >= need };
  }

  function chooseExchange(v) {
    const n = v.players.length;
    const limit = v.exchangeLimit || 0;
    const sorted = v.hand.slice().sort((a, b) => cardWeight(a, v.trump, n) - cardWeight(b, v.trump, n));
    const keepW = n <= 2 ? 0.2 : 0.35;
    // Тараагч сөхсөн хөзрийг газраас сольсны дараа тусад нь авна (chooseTrump)
    const drop = sorted.filter(c => cardWeight(c, v.trump, n) < keepW).slice(0, limit);
    return { type: 'exchange', cards: drop };
  }

  /** Газраас сольсны дараах алхам: сөхсөн хөзөр гарын хамгийн сул модноос илүү бол авна. */
  function chooseTrump(v) {
    const n = v.players.length;
    const sorted = v.hand.slice().sort((a, b) => cardWeight(a, v.trump, n) - cardWeight(b, v.trump, n));
    const take = sorted.length && cardWeight(v.trumpCard, v.trump, n) > cardWeight(sorted[0], v.trump, n);
    return { type: 'trump', card: take ? sorted[0] : null };
  }

  function choosePlay(v) {
    const legal = v.legal && v.legal.length ? v.legal : v.hand;
    const trump = v.trump;
    const byVal = cs => cs.slice().sort((a, b) => R.rankValue(a) - R.rankValue(b));
    if (!v.trick.length) {
      // Эхлэх: өнгөт тамга, олон хөзөртэй бол том хөзөр, бусад үед хамгийн сул мод
      const sideAces = legal.filter(c => R.rankOf(c) === 'A' && R.suitOf(c) !== trump);
      if (sideAces.length) return { type: 'play', card: sideAces[0] };
      const trumps = byVal(legal.filter(c => R.suitOf(c) === trump));
      if (trumps.length >= 2) return { type: 'play', card: trumps[trumps.length - 1] };
      const side = byVal(legal.filter(c => R.suitOf(c) !== trump));
      if (side.length) return { type: 'play', card: side[0] };
      return { type: 'play', card: byVal(legal)[0] };
    }
    const best = R.bestOf(v.trick, trump).card;
    const winners = legal.filter(c => R.beats(c, best, trump));
    if (winners.length) {
      // Хамгийн бага хүчтэйгээр иднэ
      const sideW = byVal(winners.filter(c => R.suitOf(c) !== trump));
      if (sideW.length) return { type: 'play', card: sideW[0] };
      return { type: 'play', card: byVal(winners)[0] };
    }
    // Авч чадахгүй: хамгийн сул модоо хаяна (хөзрөө хэмнэнэ)
    const nonTrump = byVal(legal.filter(c => R.suitOf(c) !== trump));
    if (nonTrump.length) return { type: 'play', card: nonTrump[0] };
    return { type: 'play', card: byVal(legal)[0] };
  }

  /** Тухайн харагдацад ботын хийх үйлдэл, ээлж нь биш бол null. */
  function chooseAction(v) {
    if (!v || v.turn !== v.you) return null;
    if (v.phase === 'bid') return chooseBid(v);
    if (v.phase === 'exchange') return v.trumpStep ? chooseTrump(v) : chooseExchange(v);
    if (v.phase === 'play') return choosePlay(v);
    return null;
  }

  return { chooseAction, estimate };
});
