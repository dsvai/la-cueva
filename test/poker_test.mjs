// Motor de póker: clasificación de manos, botes laterales, reglas de apuesta y
// conservación de fichas en miles de manos jugadas por los rivales automáticos.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const src = fs.readFileSync(new URL('../src/87_poker.js', import.meta.url), 'utf8');
const ctx = { crypto: globalThis.crypto, Math, console };
vm.createContext(ctx);
vm.runInContext(src + '\nthis.PokerEngine = PokerEngine;', ctx);
const P = ctx.PokerEngine;
const C = s => { const r = P.RANKS.indexOf(s[0]), u = P.SUITS.indexOf(s[1]); assert.ok(r >= 0 && u >= 0, s); return r * 4 + u; };
const H = s => s.split(' ').map(C);
const score = s => P.best(H(s)).score;
const name = s => P.describe(score(s));

// 1) categorías y desempates
assert.equal(name('As Ks Qs Js Ts 2d 3c'), 'Escalera real');
assert.equal(name('5h 4h 3h 2h Ah Kd Kc'), 'Escalera de color al 5');
assert.equal(name('9c 9d 9h 9s 2c 3d Kh'), 'Póker de nueves');
assert.equal(name('Kc Kd Kh 2s 2c 3d 4h'), 'Full de reyes y doses');
assert.equal(name('Ah 9h 7h 4h 2h Ks Kd'), 'Color al A');
assert.equal(name('Ad 2c 3h 4s 5d Kc Qh'), 'Escalera al 5');
assert.equal(name('7c 7d 7h Ks 2c 4d 9h'), 'Trío de sietes');
assert.equal(name('Jc Jd 4h 4s Ac 2d 9h'), 'Dobles parejas de jotas y cuatros');
assert.equal(name('Qc Qd 4h 8s Ac 2d 9h'), 'Pareja de reinas');
assert.equal(name('Ac Jd 4h 8s 3c 2d 9h'), 'Carta alta: A');
assert.ok(score('Ac Ad Kh Qs 2c 3d 7h') > score('Ac Ad Kh Js 2c 3d 7h'), 'kicker decide');
assert.ok(score('6c 5d 4h 3s 2c 9d Kh') > score('Ad 2c 3h 4s 5d 9c Kh'), 'la rueda es la escalera más baja');
assert.ok(score('Kc Kd Kh 2s 2c') > score('Qc Qd Qh As Ac'), 'full por el trío');
assert.ok(score('2c 2d 3h 3s Ac') > score('Ac Ad Kh Qs Jc'), 'dobles > pareja');
assert.equal(score('As Ks Qd Jh 9c'), score('Ac Kd Qs Jc 9h'), 'mismo valor sin color');
assert.equal(P.best(H('As Ks Qs Js Ts 2d 3c')).best.length, 5);
{ // la evaluación rápida coincide con la de las cartas mostradas
  const r = P.makeRng(9);
  for (let k = 0; k < 400; k++) { const d = []; while (d.length < 7) { const c = Math.floor(r() * 52); if (!d.includes(c)) d.push(c); } assert.equal(P.bestScore(d), P.best(d).score); assert.equal(P.bestScore(d.slice(0, 6)), P.best(d.slice(0, 6)).score); }
}

// 2) equidad aproximada
const rng = P.makeRng(7);
const aa = P.equity(H('Ac Ad'), [], 1, 3000, rng);
assert.ok(aa > .8 && aa < .89, 'AA contra una mano aleatoria ~85%: ' + aa);
const low = P.equity(H('7c 2d'), [], 1, 3000, rng);
assert.ok(low > .27 && low < .4, '72o ~35%: ' + low);

// 3) botes laterales: A all-in 100, B all-in 300, C cubre
{
  const t = P.createTable({ sb: 5, bb: 10, seed: 3, players: [{ id: 'a', name: 'A', stack: 100 }, { id: 'b', name: 'B', stack: 300 }, { id: 'c', name: 'C', stack: 1000 }] });
  P.startHand(t);
  // forzamos las cartas: A gana con la peor pila, B segundo, C pierde
  t.seats[0].hole = H('Ac Ad'); t.seats[1].hole = H('Kc Kd'); t.seats[2].hole = H('7h 2s');
  const order = H('5c 9c 4h Js 5d 8d 5h 3c');            // quemada, flop, quemada, turn, quemada, river
  t.deck = t.deck.filter(c => !H('Ac Ad Kc Kd 7h 2s').includes(c) && !order.includes(c)).concat(order.slice().reverse());
  // reparte: botón A (asiento 0), ciegas B y C; habla A
  assert.equal(t.toAct, 0);
  P.act(t, 0, { type: 'allin' });
  P.act(t, 1, { type: 'allin' });
  P.act(t, 2, { type: 'call' });
  assert.equal(t.street, 'showdown');
  const pots = [...t.results.pots].map(p => p.amount);
  assert.deepEqual(pots, [300, 400], 'principal 3×100, lateral 2×200');
  assert.equal(t.seats[0].stack, 300); assert.equal(t.seats[1].stack, 400); assert.equal(t.seats[2].stack, 700);
}

// 4) reglas: subida mínima, sin subir tras un all-in incompleto, ciegas heads-up
{
  const t = P.createTable({ sb: 10, bb: 20, seed: 11, players: [{ id: 'a', name: 'A', stack: 1000 }, { id: 'b', name: 'B', stack: 1000 }] });
  P.startHand(t);
  assert.equal(t.sbSeat, t.button, 'en heads-up el botón pone la ciega pequeña');
  assert.equal(t.toAct, t.button, 'y habla primero antes del flop');
  const L = P.legal(t, t.toAct); assert.equal(L.toCall, 10); assert.equal(L.minTo, 40);
  P.act(t, t.toAct, { type: 'raise', to: 25 });          // por debajo del mínimo: se ajusta a 40
  assert.equal(t.currentBet, 40);
  const L2 = P.legal(t, t.toAct); assert.equal(L2.minTo, 60, 'la siguiente subida mínima es +20');
}
{
  const t = P.createTable({ sb: 10, bb: 20, seed: 5, players: [{ id: 'a', name: 'A', stack: 1000 }, { id: 'b', name: 'B', stack: 1000 }, { id: 'c', name: 'C', stack: 130 }] });
  P.startHand(t);                                        // botón A, SB B, BB C; habla A
  P.act(t, 0, { type: 'raise', to: 100 });
  P.act(t, 1, { type: 'call' });
  P.act(t, 2, { type: 'allin' });                        // C a 130: subida incompleta (+30 < 80)
  const L = P.legal(t, 0);
  assert.equal(L.toCall, 30); assert.equal(L.canRaise, false, 'un all-in incompleto no reabre la subida');
}

// 5) miles de manos entre rivales automáticos: las fichas se conservan y nunca hay acciones ilegales
{
  const players = ['Ana', 'Bea', 'Ciro', 'Dani', 'Eva', 'Fede'].map((n, i) => ({ id: 'p' + i, name: n, stack: 2000, bot: Object.values(P.STYLES)[i % 4] }));
  const t = P.createTable({ sb: 10, bb: 20, seed: 42, players });
  const total = 12000; let hands = 0, showdowns = 0, sidepots = 0;
  for (let h = 0; h < 800; h++) {
    for (const s of t.seats) if (s.stack <= 0) s.stack = 2000;   // recompra para seguir
    const expected = t.seats.reduce((a, s) => a + s.stack, 0);
    P.startHand(t); hands++;
    let guard = 0;
    while (t.toAct >= 0) {
      const d = P.decide(t, t.toAct, 40); assert.ok(d, 'decisión');
      P.act(t, t.toAct, d);
      assert.ok(++guard < 200, 'la mano termina');
    }
    assert.ok(['showdown', 'done'].includes(t.street));
    if (t.street === 'showdown') { showdowns++; if (t.results.pots.length > 1) sidepots++; assert.equal(t.board.length, 5); }
    const now = t.seats.reduce((a, s) => a + s.stack, 0);
    assert.equal(now, expected, 'fichas conservadas en la mano ' + t.handNo);
    for (const s of t.seats) assert.ok(s.stack >= 0 && Number.isInteger(s.stack));
  }
  assert.ok(showdowns > 50 && sidepots > 0, 'hay enfrentamientos y botes laterales: ' + showdowns + '/' + sidepots);
  console.log('póker: ' + hands + ' manos, ' + showdowns + ' enfrentamientos, ' + sidepots + ' con botes laterales');
}
console.log('poker_test OK');
