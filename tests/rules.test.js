/* Муушиг — дүрмийн автомат тест. Ажиллуулах: node --test tests/ */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../js/rules.js');
const Bot = require('../js/bot.js');

const PLAYERS = ['a', 'b', 'c', 'd', 'e'];

/**
 * Тодорхой модтой гар бэлдэнэ.
 * hands: суудлын дарааллаар (players[0], players[1], ...) 5, 5 мод.
 * Үлдсэн мод газарт (talon өгвөл тэр дарааллаар эхэлнэ).
 */
function rig(n, o) {
  const players = PLAYERS.slice(0, n).map(id => ({ id, name: id.toUpperCase() }));
  const dealer = o.dealer || 0;
  const used = new Set([].concat(...o.hands, [o.trumpCard], o.talon || []));
  const rest = R.makeDeck(n).filter(c => !used.has(c));
  const talon = (o.talon || []).concat(o.talonRest === false ? [] : rest);
  const deck = [];
  for (let k = 0; k < 5; k++) for (let i = 1; i <= n; i++) deck.push(o.hands[(dealer + i) % n][k]);
  deck.push(o.trumpCard);
  deck.push(...talon);
  return R.newGame({ players, dealer, deck, seed: 1, options: o.options });
}

function act(g, pid, a) {
  const r = R.applyAction(g, pid, a);
  assert.equal(r.ok, true, 'үйлдэл амжилтгүй: ' + JSON.stringify(a) + ' → ' + r.error);
  return r;
}
function bad(g, pid, a) {
  const r = R.applyAction(g, pid, a);
  assert.equal(r.ok, false, 'үйлдэл хориотой байх ёстой: ' + JSON.stringify(a));
  return r;
}
/** Солих үеийн нэг алхмыг алгасна: тараагчийн хөзөр авах алхамд «авахгүй». */
function skipSwap(g) {
  act(g, g.turn, g.trumpStep ? { type: 'trump', card: null } : { type: 'exchange', cards: [] });
}
/** Бүгд орж, хэн ч солихгүйгээр тоглох үе рүү шилжинэ. */
function allInNoSwap(g) {
  while (g.phase === 'bid') act(g, g.turn, { type: 'bid', play: true });
  while (g.phase === 'exchange') skipSwap(g);
}
const t = (card, pid) => ({ pid: pid || 'x', card });

// ------------------------------------------------------------------
test('Хөзрийн тоо: 32 мод, 2 тоглогчтой бол 20 мод (7, 8, 9 хасна)', () => {
  assert.equal(R.makeDeck(3).length, 32);
  assert.equal(R.makeDeck(5).length, 32);
  const d2 = R.makeDeck(2);
  assert.equal(d2.length, 20);
  assert.ok(d2.every(c => !['7', '8', '9'].includes(R.rankOf(c))));
  assert.equal(new Set(R.makeDeck(4)).size, 32);
});

test('Тараалт: 5 мод, нэг сөхсөн хөзөр, үлдсэн нь газар; 15 оноо', () => {
  for (let n = 2; n <= 5; n++) {
    const g = R.newGame({ players: PLAYERS.slice(0, n).map(id => ({ id, name: id })), seed: 7 });
    for (const p of g.players) { assert.equal(g.hands[p.id].length, 5); assert.equal(p.score, 15); }
    assert.equal(g.trump, R.suitOf(g.trumpCard));
    assert.equal(g.talon.length, R.makeDeck(n).length - 5 * n - 1);
    const all = [].concat(...Object.values(g.hands), [g.trumpCard], g.talon);
    assert.equal(new Set(all).size, R.makeDeck(n).length);
  }
});

test('Хүч: 7<8<9<10<J<Q<K<A, хөзөр бусад өнгийг дарна', () => {
  assert.ok(R.beats('8H', '7H', 'S'));
  assert.ok(R.beats('AH', 'KH', 'S'));
  assert.ok(!R.beats('10H', 'JH', 'S'));
  assert.ok(R.beats('7S', 'AH', 'S'), 'хөзрийн 7 өнгийн тамгыг дарна');
  assert.ok(!R.beats('AD', '7H', 'S'), 'өөр өнгө (хөзөр биш) дарахгүй');
});

test('Өнгө дагах: гарсан өнгө байвал заавал тэр өнгөөр', () => {
  const hand = ['7H', 'KH', 'AS', '9C', '10D'];
  const legal = R.legalCards(hand, [t('9H')], 'S', {});
  assert.deepEqual(legal.sort(), ['KH']); // 7H нь 9H-г дарахгүй, KH дарна → заавал KH
  const legal2 = R.legalCards(['7H', '8H', 'AS'], [t('9H')], 'S', {});
  assert.deepEqual(legal2.sort(), ['7H', '8H'], 'дарж чадахгүй бол дурын бунд');
});

test('Заавал дарах: ширээн дээрх хамгийн хүчтэйг дарж чадвал дарна', () => {
  const trick = [t('9D'), t('QD')];
  assert.deepEqual(R.legalCards(['10D', 'KD', 'AD', '7C'], trick, 'H', {}).sort(), ['AD', 'KD']);
  // Хөзрөөр таслагдсан бол гарсан өнгөөр дарж чадахгүй: дурын тэр өнгө
  const cut = [t('9D'), t('7H')];
  assert.deepEqual(R.legalCards(['10D', 'AD', 'KH'], cut, 'H', {}).sort(), ['10D', 'AD']);
});

test('Хөзөр: өнгө байхгүй бол заавал хөзөр, тавьсан бол илүү хөзөр', () => {
  // Өнгө байхгүй → хөзөр л тавина
  assert.deepEqual(R.legalCards(['7H', 'AH', 'KC'], [t('9D')], 'H', {}).sort(), ['7H', 'AH']);
  // Өмнө нь хөзөр тавьсан → илүү хөзөр
  assert.deepEqual(R.legalCards(['7H', 'AH', 'KC'], [t('9D'), t('10H')], 'H', {}), ['AH']);
  // Илүү хөзөр байхгүй бол бага хөзөр ч гэсэн заавал
  assert.deepEqual(R.legalCards(['7H', '8H', 'KC'], [t('9D'), t('10H')], 'H', {}).sort(), ['7H', '8H']);
  // Өнгө ч, хөзөр ч байхгүй → дурын мод
  assert.deepEqual(R.legalCards(['7S', 'KC'], [t('9D')], 'H', {}).sort(), ['7S', 'KC']);
  // Хөзрөөр эхэлбэл хөзрөөр дагаж, дарна
  assert.deepEqual(R.legalCards(['7H', 'QH', 'AS'], [t('JH')], 'H', {}), ['QH']);
});

test('Идэх: хөзөр гарсан бол хамгийн хүчтэй хөзөр, үгүй бол гарсан өнгийн хамгийн хүчтэй', () => {
  assert.equal(R.trickWinner([t('9D', 'a'), t('AD', 'b'), t('AC', 'c')], 'H'), 'b');
  assert.equal(R.trickWinner([t('9D', 'a'), t('AD', 'b'), t('7H', 'c')], 'H'), 'c');
  assert.equal(R.trickWinner([t('9D', 'a'), t('8H', 'b'), t('QH', 'c'), t('AD', 'd')], 'H'), 'c');
  assert.equal(R.trickWinner([t('KS', 'a'), t('AC', 'b')], 'H'), 'a', 'өөр өнгийн тамга авахгүй');
});

test('Хөзрийн тамгаар заавал эхлэх (асаах/унтраах)', () => {
  assert.deepEqual(R.legalCards(['AH', 'KS', '7D'], [], 'H', { aceLead: true }), ['AH']);
  assert.deepEqual(R.legalCards(['AH', 'KS', '7D'], [], 'H', { aceLead: false }).sort(), ['7D', 'AH', 'KS']);
  assert.deepEqual(R.legalCards(['KH', 'KS'], [], 'H', { aceLead: true }).sort(), ['KH', 'KS']);
  const g = rig(3, {
    hands: [['7S', '8S', '9S', '10S', 'JS'], ['AH', '7C', '8C', '9C', '10C'], ['7D', '8D', '9D', '10D', 'JD']],
    trumpCard: 'KH', dealer: 0,
  });
  assert.equal(g.options.aceLead, true, 'анхнаасаа асаалттай');
  allInNoSwap(g);
  assert.equal(g.turn, 'b');
  bad(g, 'b', { type: 'play', card: '7C' });
  act(g, 'b', { type: 'play', card: 'AH' });
});

test('Орох/өнжих: аман хүзүүнээс нар зөв, тараагч хамгийн сүүлд; өнжсөн хүний оноо өөрчлөгдөхгүй', () => {
  const g = R.newGame({ players: PLAYERS.slice(0, 4).map(id => ({ id, name: id })), dealer: 1, seed: 3 });
  assert.equal(R.dealerId(g), 'b');
  assert.equal(R.amanId(g), 'c');
  assert.deepEqual(g.order, ['c', 'd', 'a', 'b']);
  assert.equal(g.turn, 'c');
  bad(g, 'd', { type: 'bid', play: true });
  act(g, 'c', { type: 'bid', play: false });
  assert.equal(g.turn, 'd');
  act(g, 'd', { type: 'bid', play: true });
  act(g, 'a', { type: 'bid', play: true });
  assert.equal(g.turn, 'b');
  act(g, 'b', { type: 'bid', play: false });
  assert.equal(g.phase, 'exchange');
  assert.equal(g.turn, 'd', 'мод солихыг аман хүзүүнээс нар зөв дараагийн орсон хүн эхэлнэ');
  while (g.phase === 'exchange') skipSwap(g);
  assert.equal(g.turn, 'd', 'аман хүзүү өнжсөн тул нар зөв дараагийн орсон хүн эхэлнэ');
  while (g.phase === 'play') {
    const v = R.viewFor(g, g.turn);
    act(g, g.turn, { type: 'play', card: v.legal[0] });
  }
  const c = g.players.find(p => p.id === 'c');
  const b = g.players.find(p => p.id === 'b');
  assert.equal(c.score, 15);
  assert.equal(b.score, 15);
  assert.equal(g.history[0].cells.c.played, false);
});

test('Бүгд өнжих: өмнөх нь бүгд өнжвөл сүүлийн 2 хүн автоматаар орно', () => {
  const g = R.newGame({ players: PLAYERS.map(id => ({ id, name: id })), dealer: 0, seed: 5 });
  assert.deepEqual(g.order, ['b', 'c', 'd', 'e', 'a']);
  act(g, 'b', { type: 'bid', play: false });
  act(g, 'c', { type: 'bid', play: false });
  act(g, 'd', { type: 'bid', play: false });
  assert.equal(g.status.e, 'in');
  assert.equal(g.status.a, 'in');
  assert.ok(g.forced.e && g.forced.a);
  assert.equal(g.phase, 'exchange');
  assert.equal(g.turn, 'e');
});

test('Нэг хүн орж, бусад нь өнжвөл тараагч автоматаар орно; 2 тоглогч бол хоёулаа', () => {
  const g = R.newGame({ players: PLAYERS.slice(0, 4).map(id => ({ id, name: id })), dealer: 0, seed: 9 });
  act(g, 'b', { type: 'bid', play: true });
  act(g, 'c', { type: 'bid', play: false });
  act(g, 'd', { type: 'bid', play: false });
  assert.equal(g.status.a, 'in');
  assert.ok(g.forced.a);
  assert.equal(g.phase, 'exchange');

  const g2 = R.newGame({ players: [{ id: 'a', name: 'a' }, { id: 'b', name: 'b' }], seed: 2 });
  assert.equal(g2.phase, 'exchange', '2 тоглогч автоматаар орно');
  assert.ok(g2.forced.a && g2.forced.b);
});

test('Мод солих хязгаар: 0-5 мод, газрын мод дуусвал солихгүй, хаясан мод дахин гарахгүй', () => {
  const g = R.newGame({ players: PLAYERS.map(id => ({ id, name: id })), dealer: 0, seed: 11 });
  assert.equal(g.talon.length, 6);
  while (g.phase === 'bid') act(g, g.turn, { type: 'bid', play: true });
  assert.equal(g.turn, 'b');
  const hb = g.hands.b.slice();
  bad(g, 'b', { type: 'exchange', cards: hb.concat(hb[0]) });
  bad(g, 'b', { type: 'exchange', cards: ['ZZ'] });
  bad(g, 'b', { type: 'exchange', cards: hb.slice(0, 1), takeTrump: true }); // зөвхөн тараагч
  act(g, 'b', { type: 'exchange', cards: hb.slice(0, 5) });
  assert.equal(g.hands.b.length, 5);
  assert.ok(hb.every(c => !g.hands.b.includes(c)), 'хаясан мод буцаж ирэхгүй');
  assert.equal(g.talon.length, 1);
  assert.equal(R.viewFor(g, 'c').exchangeLimit, 1);
  const hc = g.hands.c.slice();
  const r = bad(g, 'c', { type: 'exchange', cards: hc.slice(0, 2) });
  assert.match(r.error, /1 мод/);
  act(g, 'c', { type: 'exchange', cards: hc.slice(0, 1) });
  assert.equal(g.talon.length, 0);
  // Газар хоосон: d, e автоматаар алгасна, тараагч (a) шууд хөзөр авах алхамд орно
  assert.equal(g.turn, 'a');
  assert.equal(g.exchanged.d, 0);
  assert.equal(g.exchanged.e, 0);
  const v = R.viewFor(g, 'a');
  assert.equal(v.trumpStep, true);
  assert.equal(v.canTakeTrump, true);
  assert.equal(R.viewFor(g, 'b').trumpStepBy, 'a');
  bad(g, 'a', { type: 'exchange', cards: g.hands.a.slice(0, 1), takeTrump: true });
  bad(g, 'a', { type: 'trump', card: 'ZZ' });
  bad(g, 'b', { type: 'trump', card: null });
  const drop = g.hands.a[0];
  act(g, 'a', { type: 'trump', card: drop });
  assert.ok(g.hands.a.includes(g.trumpCard));
  assert.ok(!g.hands.a.includes(drop));
  assert.ok(g.discards.includes(drop));
  assert.equal(g.phase, 'play');
  // Бусдад зөвхөн тоо харагдана
  const vb = R.viewFor(g, 'b');
  assert.equal(vb.players.find(p => p.id === 'a').exchanged, 1);
  assert.equal(vb.hand.length, 5);
  assert.equal(JSON.stringify(vb).includes(g.discards[0]), false, 'хаясан мод харагдахгүй');
});

test('Тараагчийн эрх: газраас сольсны дараа сөхсөн хөзрийг тусад нь авна; орсон тараагч л авна', () => {
  const g = R.newGame({ players: PLAYERS.slice(0, 3).map(id => ({ id, name: id })), dealer: 2, seed: 13 });
  // order: a, b, c(тараагч)
  act(g, 'a', { type: 'bid', play: true });
  act(g, 'b', { type: 'bid', play: true });
  act(g, 'c', { type: 'bid', play: true });
  act(g, 'a', { type: 'exchange', cards: [] });
  act(g, 'b', { type: 'exchange', cards: [] });
  assert.equal(g.turn, 'c');
  const v = R.viewFor(g, 'c');
  assert.equal(v.exchangeLimit, 5);
  assert.equal(v.canTakeTrump, true);
  assert.equal(v.trumpStep, false);
  bad(g, 'c', { type: 'trump', card: null }); // эхлээд газраас солино
  const talonBefore = g.talon.length;
  const dropped = g.hands.c.slice(0, 3);
  act(g, 'c', { type: 'exchange', cards: dropped });
  assert.equal(g.talon.length, talonBefore - 3);
  assert.equal(g.phase, 'exchange', 'газраас сольсны дараа тоглолт шууд эхлэхгүй');
  assert.equal(g.turn, 'c');
  assert.equal(g.trumpStep, 'c');
  assert.equal(R.viewFor(g, 'c').trumpStep, true);
  bad(g, 'c', { type: 'exchange', cards: [] });
  const drop2 = g.hands.c.find(c => !dropped.includes(c));
  act(g, 'c', { type: 'trump', card: drop2 });
  assert.equal(g.hands.c.length, 5);
  assert.ok(g.hands.c.includes(g.trumpCard));
  assert.ok(!g.hands.c.includes(drop2));
  assert.equal(g.exchanged.c, 4, 'газраас 3 + хөзөр 1');
  assert.equal(g.tookTrump.c, true);
  assert.equal(g.phase, 'play');

  // Тараагч хөзрийг авахгүй гэж сонгож болно
  const g3 = R.newGame({ players: PLAYERS.slice(0, 3).map(id => ({ id, name: id })), dealer: 2, seed: 13 });
  allInNoSwap(g3);
  assert.equal(g3.trumpTaken, false);
  assert.equal(g3.phase, 'play');

  // Нэг алхамд (хуучин арга) хөзөр авах нь хэвээр: нийт 5-аас ихгүй
  const g4 = R.newGame({ players: PLAYERS.slice(0, 3).map(id => ({ id, name: id })), dealer: 2, seed: 13 });
  while (g4.phase === 'bid') act(g4, g4.turn, { type: 'bid', play: true });
  act(g4, 'a', { type: 'exchange', cards: [] });
  act(g4, 'b', { type: 'exchange', cards: [] });
  bad(g4, 'c', { type: 'exchange', cards: [], takeTrump: true });
  const t4 = g4.talon.length;
  act(g4, 'c', { type: 'exchange', cards: g4.hands.c.slice(0, 5), takeTrump: true });
  assert.ok(g4.hands.c.includes(g4.trumpCard));
  assert.equal(g4.talon.length, t4 - 4, 'хөзөр + газраас 4 = 5');
  assert.equal(g4.phase, 'play');

  // Тараагч өнжсөн бол хөзрийг хэн ч авахгүй
  const g2 = R.newGame({ players: PLAYERS.slice(0, 3).map(id => ({ id, name: id })), dealer: 2, seed: 14 });
  act(g2, 'a', { type: 'bid', play: true });
  act(g2, 'b', { type: 'bid', play: true });
  act(g2, 'c', { type: 'bid', play: false });
  bad(g2, 'a', { type: 'exchange', cards: g2.hands.a.slice(0, 1), takeTrump: true });
  act(g2, 'a', { type: 'exchange', cards: [] });
  bad(g2, 'b', { type: 'exchange', cards: g2.hands.b.slice(0, 1), takeTrump: true });
});

test('Идсэн хүн дараа нь гарна; гар бүрт тараагч нар зөв шилжинэ', () => {
  const g = rig(3, {
    dealer: 0,
    hands: [['7S', '8S', '9S', '10S', 'JS'], ['AC', 'KC', 'QC', 'JC', '10C'], ['7C', '8C', '9C', '7D', '8D']],
    trumpCard: 'AH',
  });
  allInNoSwap(g);
  assert.equal(g.turn, 'b');
  act(g, 'b', { type: 'play', card: '10C' });
  assert.equal(g.turn, 'c');
  bad(g, 'c', { type: 'play', card: '7D' }); // цэцэг байгаа
  act(g, 'c', { type: 'play', card: '7C' }); // дарж чадахгүй тул дурын цэцэг
  act(g, 'a', { type: 'play', card: '7S' });
  assert.equal(g.tricks.b, 1);
  assert.equal(g.turn, 'b', 'идсэн хүн дараа нь гарна');
  playOut(g);
  assert.equal(g.phase, 'handEnd');
  act(g, 'c', { type: 'next' });
  assert.equal(R.dealerId(g), 'b', 'тараагч нар зөв шилжинэ');
  assert.equal(R.amanId(g), 'c');
  assert.equal(g.turn, 'c');
});

test('Дарж чадахгүй үед дурын өнгийн мод; идсэн хүн гарна', () => {
  const g = rig(3, {
    dealer: 0,
    hands: [['7S', '8S', '9S', '10S', 'JS'], ['7C', 'KD', 'QD', 'JD', '10D'], ['AC', 'KC', 'QC', '7D', '8D']],
    trumpCard: 'AH',
  });
  allInNoSwap(g);
  act(g, 'b', { type: 'play', card: '7C' });
  bad(g, 'c', { type: 'play', card: '7D' });
  act(g, 'c', { type: 'play', card: 'QC' }); // дарах мод бүгд тул аль нэг нь
  assert.equal(g.turn, 'a');
  act(g, 'a', { type: 'play', card: '7S' }); // цэцэг ч, бунд ч байхгүй
  assert.equal(g.tricks.c, 1);
  assert.equal(g.turn, 'c', 'идсэн хүн гарна');
});

function playOut(g) {
  while (g.phase === 'play') {
    const v = R.viewFor(g, g.turn);
    act(g, g.turn, Bot.chooseAction(v));
  }
}

test('Оноо: идсэн бүрт −1, нэг ч идээгүй бол +5', () => {
  const g = rig(2, {
    dealer: 0,
    // b (аман хүзүү) бундаар эхэлнэ; a-д бунд ч, хөзөр ч байхгүй тул b бүгдийг иднэ
    hands: [['10S', 'JS', 'QS', 'KS', 'AS'], ['10H', 'JH', 'QH', 'KH', 'AH']],
    trumpCard: '10D', options: { aceLead: true },
  });
  allInNoSwap(g);
  playOut(g);
  assert.equal(g.tricks.b, 5);
  const a = g.players.find(p => p.id === 'a');
  const b = g.players.find(p => p.id === 'b');
  assert.equal(b.score, 10);
  assert.equal(a.score, 20, 'идээгүй → +5');
  assert.equal(g.history[0].cells.a.delta, 5);
  assert.equal(g.history[0].cells.b.delta, -5);
  assert.equal(g.phase, 'handEnd');
  act(g, 'a', { type: 'next' });
  assert.equal(R.dealerId(g), 'b');
  assert.equal(g.handNo, 2);
});

test('Хожил: 0 буюу түүнээс доош хүрсэн хүн хожно, хамгийн бага оноотой нь', () => {
  const pl = (id, score) => ({ id, score });
  assert.deepEqual(R.findWinners([pl('a', 1), pl('b', 3)], {}), []);
  assert.deepEqual(R.findWinners([pl('a', 0), pl('b', 3)], { a: 2 }), ['a']);
  assert.deepEqual(R.findWinners([pl('a', 0), pl('b', -2), pl('c', 4)], { a: 3, b: 2 }), ['b']);

  // Бүтэн тоглолтоор: a 2 оноотой, бүгдийг иднэ
  const g = rig(2, {
    dealer: 1,
    hands: [['10H', 'JH', 'QH', 'KH', 'AH'], ['10S', 'JS', 'QS', 'KS', 'AS']],
    trumpCard: '10D',
  });
  g.players[0].score = 2;
  allInNoSwap(g);
  playOut(g);
  assert.equal(g.phase, 'over');
  assert.deepEqual(g.winners, ['a']);
  assert.equal(g.players[0].score, -3);
  bad(g, 'a', { type: 'next' });
});

test('Тэнцэх: оноо тэнцвэл олон гэр авсан нь, тэгсэн ч тэнцвэл хамтдаа хожно', () => {
  const pl = (id, score) => ({ id, score });
  assert.deepEqual(R.findWinners([pl('a', -1), pl('b', -1), pl('c', 5)], { a: 2, b: 3, c: 0 }), ['b']);
  assert.deepEqual(R.findWinners([pl('a', 0), pl('b', 0), pl('c', 0)], { a: 2, b: 2, c: 1 }).sort(), ['a', 'b']);
  assert.deepEqual(R.findWinners([pl('a', 0), pl('b', 0)], { a: 1, b: 1 }).sort(), ['a', 'b']);
});

test('Харагдац: бусдын модыг илгээхгүй, зөвхөн тоо', () => {
  const g = R.newGame({ players: PLAYERS.slice(0, 3).map(id => ({ id, name: id })), seed: 21 });
  const v = R.viewFor(g, 'a');
  const json = JSON.stringify(v);
  for (const c of g.hands.b.concat(g.hands.c, g.talon)) {
    assert.equal(new RegExp('"' + c + '"').test(json), false, c + ' мод харагдаж байна');
  }
  assert.deepEqual(v.hand, g.hands.a);
  assert.equal(v.players.find(p => p.id === 'b').cards, 5);
  assert.equal(v.talonCount, g.talon.length);
});

test('Ботуудтай бүтэн тоглолт 2-5 тоглогчтой дуусна, мод алдагдахгүй', () => {
  for (let n = 2; n <= 5; n++) {
    for (let seed = 1; seed <= 40; seed++) {
      const g = R.newGame({ players: PLAYERS.slice(0, n).map(id => ({ id, name: id })), seed: seed * 101 + n });
      let steps = 0;
      while (g.phase !== 'over') {
        assert.ok(++steps < 5000, 'тоглолт дуусахгүй байна');
        if (g.phase === 'handEnd') { act(g, 'a', { type: 'next' }); continue; }
        if (g.phase === 'play') {
          const inn = R.inPlayers(g);
          assert.ok(inn.length >= 2);
          const sizes = new Set(inn.map(p => g.hands[p].length + (g.trick.some(x => x.pid === p) ? 1 : 0)));
          assert.equal(sizes.size, 1, 'орсон хүмүүсийн модны тоо тэнцүү');
        }
        const all = [].concat(...Object.values(g.hands), g.talon, g.discards, g.trick.map(x => x.card),
          g.trumpTaken ? [] : [g.trumpCard]);
        if (g.phase === 'bid' || g.phase === 'exchange') assert.equal(new Set(all).size, R.makeDeck(n).length);
        const v = R.viewFor(g, g.turn);
        const a = Bot.chooseAction(v);
        act(g, g.turn, a);
      }
      assert.ok(g.winners.length >= 1);
      for (const w of g.winners) assert.ok(g.players.find(p => p.id === w).score <= 0);
      for (const row of g.history) {
        const tr = Object.values(row.cells).filter(c => c.played).reduce((s, c) => s + c.tricks, 0);
        assert.equal(tr, 5, 'гар бүрт 5 тойрог');
      }
    }
  }
});

test('Хөзөр хасах: сонгосон зэргийн 4 өнгийн мод бүгд хасагдана', () => {
  const d7 = R.makeDeck(5, ['7']);
  assert.equal(d7.length, 28);
  assert.ok(d7.every(c => R.rankOf(c) !== '7'), '7 үлдсэн байна');
  const d79 = R.makeDeck(4, ['7', '9']);
  assert.equal(d79.length, 24);
  assert.ok(d79.every(c => !['7', '9'].includes(R.rankOf(c))));
  assert.equal(R.makeDeck(3, ['7', '8', '9']).length, 20);
  // Эзэн сонгосон бол 2 тоглогчийн автомат хасалтыг дарна
  assert.equal(R.makeDeck(2, []).length, 32);
  assert.equal(R.makeDeck(2, ['8']).length, 28);
  // Сонголт хийгээгүй (null) бол: 2 тоглогч → 20, бусад → 32
  assert.equal(R.makeDeck(2, null).length, 20);
  assert.equal(R.makeDeck(4, null).length, 32);
  // Зөвхөн 7, 8, 9-ийг хасна
  assert.equal(R.makeDeck(3, ['10', 'A', '7']).length, 28);
  assert.equal(R.deckSize(5, ['7']), 28);
  assert.equal(R.minDeck(5), 26);
});

test('Хөзөр хасах: тоглолтод хасагдсан мод гарахгүй, мод хүрэлцэхгүй бол эхлэхгүй', () => {
  const pl = n => PLAYERS.slice(0, n).map(id => ({ id, name: id }));
  const g = R.newGame({ players: pl(5), options: { remove: ['7'] }, seed: 4 });
  const all = [].concat(...Object.values(g.hands), [g.trumpCard], g.talon);
  assert.equal(all.length, 28);
  assert.ok(all.every(c => R.rankOf(c) !== '7'));
  assert.equal(g.talon.length, 2);
  assert.deepEqual(R.viewFor(g, 'a').options.remove, ['7']);
  assert.equal(R.viewFor(g, 'a').deckSize, 28);
  // 5 тоглогчид 26 мод хэрэгтэй: 7, 8 хасвал 24 → болохгүй
  assert.throws(() => R.newGame({ players: pl(5), options: { remove: ['7', '8'] } }), /26 мод/);
  assert.throws(() => R.newGame({ players: pl(4), options: { remove: ['7', '8', '9'] } }), /21 мод/);
  // 3 тоглогч 20 модоор тоглож болно
  const g3 = R.newGame({ players: pl(3), options: { remove: ['7', '8', '9'] }, seed: 8 });
  assert.equal(g3.talon.length, 20 - 16);
});

test('Хөзөр хассан тоглолтууд ботуудтай дуусна', () => {
  const sets = [['7'], ['8'], ['9'], ['7', '8'], ['7', '9'], ['8', '9'], ['7', '8', '9'], []];
  for (let n = 2; n <= 5; n++) {
    for (const remove of sets) {
      if (R.deckSize(n, remove) < R.minDeck(n)) continue;
      for (let seed = 1; seed <= 6; seed++) {
        const g = R.newGame({ players: PLAYERS.slice(0, n).map(id => ({ id, name: id })), options: { remove }, seed: seed * 13 + n });
        let steps = 0;
        while (g.phase !== 'over') {
          assert.ok(++steps < 5000, 'тоглолт дуусахгүй байна');
          if (g.phase === 'handEnd') { act(g, 'a', { type: 'next' }); continue; }
          if (g.phase === 'bid' && g.trickNo === 0 && g.bidIdx === 0) {
            const all = [].concat(...Object.values(g.hands), [g.trumpCard], g.talon);
            assert.equal(all.length, R.deckSize(n, remove));
            assert.ok(all.every(c => !remove.includes(R.rankOf(c))));
          }
          act(g, g.turn, Bot.chooseAction(R.viewFor(g, g.turn)));
        }
      }
    }
  }
});

test('Дараалан 3 удаа өнжсөн хүн 4 дэх гартаа заавал орно', () => {
  const g = R.newGame({ players: PLAYERS.slice(0, 3).map(id => ({ id, name: id })), dealer: 0, seed: 21 });
  // order: b, c, a(тараагч). b өнжинө, бусад нь орно.
  for (let hand = 1; hand <= 3; hand++) {
    while (g.phase === 'bid') act(g, g.turn, { type: 'bid', play: g.turn !== 'b' });
    assert.equal(g.status.b, 'out');
    assert.equal(g.skipRun.b, hand);
    // Гарыг дуусгана (хэн ч солихгүй, хууль ёсны эхний модоор)
    while (g.phase === 'exchange') skipSwap(g);
    while (g.phase === 'play') act(g, g.turn, { type: 'play', card: R.viewFor(g, g.turn).legal[0] });
    if (g.phase === 'over') return; // санамсаргүйгээр хожигч гарвал шалгах зүйлгүй
    act(g, 'a', { type: 'next' });
  }
  assert.equal(g.phase, 'bid');
  assert.equal(g.status.b, 'in', '3 удаа өнжсөн тул автоматаар орно');
  assert.ok(g.forced.b);
  assert.equal(g.skipRun.b, 0);
  assert.notEqual(g.turn, 'b', 'b-ээс асуухгүй');
  assert.equal(R.viewFor(g, 'c').players.find(p => p.id === 'b').skips, 0);
  // Орсон бол тоолуур тэглэгдэнэ; өнжихийг хориглосон алдаа
  const g2 = R.newGame({ players: PLAYERS.slice(0, 3).map(id => ({ id, name: id })), dealer: 0, seed: 22 });
  g2.skipRun.b = 3;
  const r = bad(g2, 'b', { type: 'bid', play: false });
  assert.match(r.error, /заавал орно/);
});

test('Өнгөний нэр: ♥ нь «бунд»', () => {
  assert.equal(R.SUIT_NAME.H, 'бунд');
  assert.equal(R.cardName('10H'), 'Бунд 10');
});
