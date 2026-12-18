// Motor de ajedrez: generador de movimientos (perft), jaque mate, ahogado,
// tablas, notación y rival automático.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const src = fs.readFileSync(new URL('../src/89_chess.js', import.meta.url), 'utf8');
const ctx = { Math, Date, console };
vm.createContext(ctx);
vm.runInContext(src + '\nthis.ChessEngine = ChessEngine;', ctx);
const C = ctx.ChessEngine;
const sq = C.sqIndex;
const mv = (st, from, to, promo) => C.play(st, { from: sq(from), to: sq(to), promo });
const line = (st, list) => { for (const s of list.split(' ')) mv(st, s.slice(0, 2), s.slice(2, 4), s[4]); return st; };

// 1) perft: recuentos de referencia publicados
const perft = (fen, d) => C.perft(C.fromFEN(fen), d);
assert.equal(perft(C.START, 1), 20);
assert.equal(perft(C.START, 2), 400);
assert.equal(perft(C.START, 3), 8902);
assert.equal(perft(C.START, 4), 197281);
const KIWI = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1';
assert.equal(perft(KIWI, 1), 48);
assert.equal(perft(KIWI, 2), 2039);
assert.equal(perft(KIWI, 3), 97862);
const P3 = '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1';
assert.equal(perft(P3, 4), 43238);
const P4 = 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1';
assert.equal(perft(P4, 3), 9467);
const P5 = 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8';
assert.equal(perft(P5, 3), 62379);

// 2) FEN ida y vuelta
assert.equal(C.toFEN(C.fromFEN(C.START)), C.START);
assert.equal(C.toFEN(C.fromFEN(KIWI)), KIWI);

// 3) mate del pastor y del loco
{
  const st = line(C.fromFEN(), 'f2f3 e7e5 g2g4 d8h4');
  const s = C.status(st);
  assert.ok(s.over && s.reason === 'mate' && s.result === '0-1');
  assert.equal(st.moves[3].san, 'Dh4#');
}
{
  const st = line(C.fromFEN(), 'e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 h5f7');
  assert.equal(C.status(st).reason, 'mate');
  assert.equal(st.moves.map(m => m.san).join(' '), 'e4 e5 Ac4 Cc6 Dh5 Cf6 Dxf7#');
}

// 4) ahogado y material insuficiente
assert.equal(C.status(C.fromFEN('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).reason, 'ahogado');
assert.equal(C.status(C.fromFEN('8/8/4k3/8/8/2B5/4K3/8 w - - 0 1')).reason, 'material');
assert.equal(C.status(C.fromFEN('8/8/4k3/8/8/2N5/4K3/8 w - - 0 1')).reason, 'material');
assert.equal(C.status(C.fromFEN('8/8/4k3/8/8/2R5/4K3/8 w - - 0 1')).over, false);
assert.equal(C.status(C.fromFEN('8/8/4k3/8/8/8/4K3/8 w - - 99 80')).reason, 'material');
assert.equal(C.status(C.fromFEN('8/8/4k3/8/8/2R5/4K3/8 w - - 100 80')).reason, '50');

// 5) triple repetición
{
  const st = line(C.fromFEN(), 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8');
  assert.equal(C.status(st).reason, 'repeticion');
}

// 6) enroques, al paso, coronación y notación
{
  const st = C.fromFEN('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  const sans = C.legal(st).map(m => C.san(st, m));
  assert.ok(sans.includes('O-O') && sans.includes('O-O-O'));
  mv(st, 'e1', 'g1');
  assert.equal(C.toFEN(st), 'r3k2r/8/8/8/8/8/8/R4RK1 b kq - 1 1');
  mv(st, 'e8', 'c8');
  assert.equal(C.toFEN(st).split(' ')[0], '2kr3r/8/8/8/8/8/8/R4RK1');
  C.takeBack(st); C.takeBack(st);
  assert.equal(C.toFEN(st), 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
}
{ // no se enroca a través de una casilla atacada
  const st = C.fromFEN('r3k2r/8/8/8/8/8/5r2/R3K2R w KQkq - 0 1');
  assert.ok(!C.legal(st).some(m => m.castle === 'k'));
}
{
  const st = line(C.fromFEN(), 'e2e4 a7a6 e4e5 d7d5');
  const ep = C.legal(st).find(m => m.ep);
  assert.ok(ep && C.sqName(ep.to) === 'd6');
  mv(st, 'e5', 'd6');
  assert.equal(st.moves[4].san, 'exd6');
  assert.equal(st.b[sq('d5')], '');
}
{
  const st = C.fromFEN('8/P6k/8/8/8/8/8/K7 w - - 0 1');
  assert.equal(C.legal(st).filter(m => m.promo).length, 4);
  mv(st, 'a7', 'a8', 'N');
  assert.equal(st.b[sq('a8')], 'N');
  assert.equal(st.moves[0].san, 'a8=C');
}
{ // desambiguación
  const st = C.fromFEN('k7/8/8/8/8/8/8/KN3N2 w - - 0 1');
  mv(st, 'b1', 'd2');
  assert.equal(st.moves[0].san, 'Cbd2');
}
assert.throws(() => mv(C.fromFEN(), 'e2', 'e5'), /no permitido/);

// 7) rival automático: ve el mate en una, no regala la dama y siempre devuelve una jugada legal
{
  const st = C.fromFEN('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1');
  const r = C.bestMove(st, 2);
  assert.equal(C.sqName(r.move.to), 'd8');
}
{
  const st = C.fromFEN('rnb1kbnr/pppp1ppp/8/4p3/4P2q/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 3');
  const r = C.bestMove(st, 2);
  assert.notEqual(C.sqName(r.move.from) + C.sqName(r.move.to), 'h4h5');
  assert.ok(C.sqName(r.move.from) === 'h4', 'la dama atacada se aparta');
}
{ // partida corta entre niveles sin errores de reglas
  let seed = 3; const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const st = C.fromFEN();
  for (let i = 0; i < 60; i++) {
    const s = C.status(st); if (s.over) break;
    const r = C.bestMove(st, i % 2 ? 1 : 2, { rng, timeMs: 120 });
    C.play(st, r.move);
  }
  assert.ok(st.moves.length > 10);
  // deshacer toda la partida vuelve a la posición inicial
  while (C.takeBack(st));
  assert.equal(C.toFEN(st), C.START);
}

console.log('chess_test: todo correcto');
