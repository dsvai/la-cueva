/* ============================================================
   LA CUEVA · motor de Texas Hold'em sin límite (sin DOM, sin IA, sin red)
   Reglas reales: ciegas, ronda de apuestas con subida mínima, all-in con botes
   laterales, reparto de botes divididos y mejor mano de 5 entre 7 cartas.
   Los rivales deciden con un cálculo propio (equidad por simulación + pot odds):
   no hacen llamadas de IA. Se juega con fichas ficticias, nunca con dinero.
   ============================================================ */
const PokerEngine = (() => {
  const RANKS = '23456789TJQKA', SUITS = 'shdc';
  const RANK_NAME = ['doses', 'treses', 'cuatros', 'cincos', 'seises', 'sietes', 'ochos', 'nueves', 'dieces', 'jotas', 'reinas', 'reyes', 'ases'];
  const RANK_ONE = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  const CAT = ['Carta alta', 'Pareja', 'Dobles parejas', 'Trío', 'Escalera', 'Color', 'Full', 'Póker', 'Escalera de color'];
  const rankOf = c => c >> 2, suitOf = c => c & 3;
  const cardStr = c => RANKS[rankOf(c)] + SUITS[suitOf(c)];

  /* azar: criptográfico cuando existe (navegador y Node), con semilla en pruebas */
  function makeRng(seed) {
    if (seed != null) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
    const c = typeof crypto !== 'undefined' && crypto.getRandomValues ? crypto : null;
    if (c) { const buf = new Uint32Array(1); return () => (c.getRandomValues(buf), buf[0] / 4294967296); }
    return Math.random;
  }
  function shuffled(rng) { const d = []; for (let i = 0; i < 52; i++) d.push(i); for (let i = 51; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; } return d; }

  /* ---------- evaluación ---------- */
  // puntuación = categoría · 13^5 + desempates (5 rangos en base 13)
  const CNT = new Int8Array(13), SING = new Int8Array(5), K = 371293, K4 = 28561, K3 = 2197, K2 = 169;
  function eval5(c0, c1, c2, c3, c4) {
    CNT.fill(0); CNT[c0 >> 2]++; CNT[c1 >> 2]++; CNT[c2 >> 2]++; CNT[c3 >> 2]++; CNT[c4 >> 2]++;
    const flush = (c0 & 3) === (c1 & 3) && (c1 & 3) === (c2 & 3) && (c2 & 3) === (c3 & 3) && (c3 & 3) === (c4 & 3);
    let quad = -1, trip = -1, p1 = -1, p2 = -1, n = 0;
    for (let r = 12; r >= 0; r--) { const k = CNT[r]; if (!k) continue; if (k === 4) quad = r; else if (k === 3) trip = r; else if (k === 2) { if (p1 < 0) p1 = r; else p2 = r; } else SING[n++] = r; }
    if (n === 5) {
      let hi = -1;
      if (SING[0] - SING[4] === 4) hi = SING[0]; else if (SING[0] === 12 && SING[1] === 3) hi = 3;   // A-2-3-4-5
      if (hi >= 0) return (flush ? 8 : 4) * K + hi * K4;
      const v = SING[0] * K4 + SING[1] * K3 + SING[2] * K2 + SING[3] * 13 + SING[4];
      return (flush ? 5 : 0) * K + v;
    }
    if (quad >= 0) return 7 * K + quad * K4 + SING[0] * K3;
    if (trip >= 0 && p1 >= 0) return 6 * K + trip * K4 + p1 * K3;
    if (trip >= 0) return 3 * K + trip * K4 + SING[0] * K3 + SING[1] * K2;
    if (p2 >= 0) return 2 * K + p1 * K4 + p2 * K3 + SING[0] * K2;
    return 1 * K + p1 * K4 + SING[0] * K3 + SING[1] * K2 + SING[2] * 13;
  }
  const COMBOS = []; for (let a = 0; a < 7; a++) for (let b = a + 1; b < 7; b++) COMBOS.push([a, b]);
  /* puntuación de la mejor mano de 5 entre 5, 6 o 7 cartas (sin reservar memoria: se usa en la simulación) */
  const TMP = [0, 0, 0, 0, 0];
  function bestScore(cards) {
    const n = cards.length;
    if (n === 5) return eval5(cards[0], cards[1], cards[2], cards[3], cards[4]);
    let top = -1;
    const pick = (a, b) => { let k = 0; for (let i = 0; i < n; i++) if (i !== a && i !== b) TMP[k++] = cards[i]; const s = eval5(TMP[0], TMP[1], TMP[2], TMP[3], TMP[4]); if (s > top) top = s; };
    if (n === 6) for (let a = 0; a < 6; a++) pick(a, -1);
    else for (let a = 0; a < 7; a++) for (let b = a + 1; b < 7; b++) pick(a, b);
    return top;
  }
  /* mejor mano con sus cartas: { score, best[5] } */
  function best(cards) {
    const n = cards.length;
    if (n === 5) return { score: eval5(...cards), best: cards.slice() };
    let top = -1, pick = null;
    const drops = n === 7 ? COMBOS : cards.map((_, i) => [i, -1]);
    for (const [a, b] of drops) { const h = cards.filter((_, i) => i !== a && i !== b); const s = eval5(h[0], h[1], h[2], h[3], h[4]); if (s > top) { top = s; pick = h; } }
    return { score: top, best: pick };
  }
  const catOf = score => Math.floor(score / K);   // 13^5
  function describe(score) {
    const cat = catOf(score); let rest = score % 371293; const k = []; for (let i = 0; i < 5; i++) { k.unshift(rest % 13); rest = Math.floor(rest / 13); }
    const R = RANK_NAME, one = RANK_ONE;
    switch (cat) {
      case 8: return k[0] === 12 ? 'Escalera real' : 'Escalera de color al ' + one[k[0]];
      case 7: return 'Póker de ' + R[k[0]];
      case 6: return 'Full de ' + R[k[0]] + ' y ' + R[k[1]];
      case 5: return 'Color al ' + one[k[0]];
      case 4: return 'Escalera al ' + one[k[0]];
      case 3: return 'Trío de ' + R[k[0]];
      case 2: return 'Dobles parejas de ' + R[k[0]] + ' y ' + R[k[1]];
      case 1: return 'Pareja de ' + R[k[0]];
      default: return 'Carta alta: ' + one[k[0]];
    }
  }

  /* equidad por simulación: probabilidad de ganar (los empates cuentan a partes) */
  function equity(hole, board, opponents, iters, rng) {
    rng = rng || Math.random; iters = iters || 300; opponents = Math.max(1, opponents);
    const used = new Set([...hole, ...board]), rest = []; for (let i = 0; i < 52; i++) if (!used.has(i)) rest.push(i);
    let won = 0;
    const need = 5 - board.length, deck = rest.slice();
    for (let it = 0; it < iters; it++) {
      const take = opponents * 2 + need;
      for (let i = 0; i < take; i++) { const j = i + Math.floor(rng() * (deck.length - i)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
      const full = board.concat(deck.slice(opponents * 2, take));
      const mine = bestScore(hole.concat(full));
      let bestOpp = -1, ties = 0;
      for (let o = 0; o < opponents; o++) { const s = bestScore([deck[o * 2], deck[o * 2 + 1]].concat(full)); if (s > bestOpp) { bestOpp = s; ties = 1; } else if (s === bestOpp) ties++; }
      if (mine > bestOpp) won += 1; else if (mine === bestOpp) won += 1 / (ties + 1);
    }
    return won / iters;
  }

  /* ---------- mesa ---------- */
  /*
   * players: [{ id, name, stack, bot?: { tight, aggr, bluff } }]
   * Estados de la mano: 'idle' → 'preflop' → 'flop' → 'turn' → 'river' → 'showdown' | 'done'
   */
  function createTable(opts) {
    const o = Object.assign({ sb: 10, bb: 20, seed: null }, opts || {});
    const rng = makeRng(o.seed);
    const t = { sb: o.sb, bb: o.bb, rng, seats: o.players.map(p => ({ id: p.id, name: p.name, stack: p.stack, bot: p.bot || null, hole: [], folded: true, allIn: false, bet: 0, total: 0, acted: false, raiseOk: true, out: p.stack <= 0, last: '' })), button: -1, board: [], deck: [], street: 'idle', toAct: -1, currentBet: 0, minRaise: o.bb, handNo: 0, results: null, log: [] };
    return t;
  }
  const inHand = s => !s.folded;
  const canAct = s => !s.folded && !s.allIn;
  function nextSeat(t, from, pred) { const n = t.seats.length; for (let k = 1; k <= n; k++) { const i = (from + k) % n; if (pred(t.seats[i], i)) return i; } return -1; }
  const potTotal = t => t.seats.reduce((a, s) => a + s.total, 0);
  function say(t, text) { t.log.push(text); if (t.log.length > 80) t.log.shift(); }

  function post(t, i, amount, label) {
    const s = t.seats[i], a = Math.min(amount, s.stack);
    s.stack -= a; s.bet += a; s.total += a; if (s.stack === 0) s.allIn = true;
    s.last = label; return a;
  }
  function startHand(t) {
    const live = t.seats.filter(s => !s.out && s.stack > 0);
    if (live.length < 2) throw new Error('Hacen falta al menos dos jugadores con fichas.');
    t.handNo++; t.board = []; t.results = null; t.deck = shuffled(t.rng);
    for (const s of t.seats) { s.out = s.stack <= 0; s.hole = []; s.folded = s.out; s.allIn = false; s.bet = 0; s.total = 0; s.acted = false; s.raiseOk = true; s.last = ''; }
    t.button = nextSeat(t, t.button < 0 ? t.seats.length - 1 : t.button, s => !s.out);
    const heads = live.length === 2;
    const sbi = heads ? t.button : nextSeat(t, t.button, s => !s.out);
    const bbi = nextSeat(t, sbi, s => !s.out);
    post(t, sbi, t.sb, 'Ciega pequeña'); post(t, bbi, t.bb, 'Ciega grande');
    t.sbSeat = sbi; t.bbSeat = bbi;
    t.currentBet = t.bb; t.minRaise = t.bb;
    // reparto: una carta a cada uno empezando por la ciega pequeña, dos vueltas
    for (let r = 0; r < 2; r++) { let i = sbi; do { if (!t.seats[i].out) t.seats[i].hole.push(t.deck.pop()); i = nextSeat(t, i, s => !s.out); } while (i !== sbi); }
    t.street = 'preflop';
    say(t, 'Mano #' + t.handNo + ' · ciegas ' + t.sb + '/' + t.bb + ' · reparte ' + t.seats[t.button].name);
    t.toAct = nextSeat(t, bbi, canAct);
    // si nadie puede actuar (todos all-in con las ciegas) o solo uno y ya iguala, se resuelve
    if (t.toAct < 0 || roundDone(t)) advance(t);
    return t;
  }

  /* lo que puede hacer el jugador que tiene el turno */
  function legal(t, i) {
    const s = t.seats[i]; if (i !== t.toAct || !canAct(s)) return null;
    const toCall = Math.min(t.currentBet - s.bet, s.stack);
    const maxTo = s.bet + s.stack;
    const others = t.seats.some((x, j) => j !== i && canAct(x));
    const canRaise = s.raiseOk && others && maxTo > t.currentBet;
    const minTo = Math.min(maxTo, t.currentBet + t.minRaise);
    return { toCall, canCheck: toCall === 0, canRaise, minTo, maxTo, opening: t.currentBet === 0, currentBet: t.currentBet, pot: potTotal(t) };
  }

  /* acción: { type: 'fold'|'check'|'call'|'raise'|'allin', to? } (to = apuesta total en esta calle) */
  function act(t, i, action) {
    const L = legal(t, i); if (!L) throw new Error('No es el turno de ese jugador.');
    const s = t.seats[i]; let type = action.type;
    if (type === 'check' && !L.canCheck) type = 'call';
    if (type === 'call' && L.toCall === 0) type = 'check';
    if (type === 'allin') { if (L.canRaise) { type = 'raise'; action = { to: L.maxTo }; } else type = L.toCall ? 'call' : 'check'; }
    if (type === 'fold') { s.folded = true; s.last = 'No va'; say(t, s.name + ' no va'); }
    else if (type === 'check') { s.last = 'Pasa'; say(t, s.name + ' pasa'); }
    else if (type === 'call') { const a = post(t, i, L.toCall, ''); s.last = s.allIn ? 'All-in' : 'Iguala'; say(t, s.name + (s.allIn ? ' va all-in con ' : ' iguala ') + a); }
    else if (type === 'raise') {
      if (!L.canRaise) throw new Error('No se puede subir ahora.');
      let to = Math.round(+action.to || 0);
      to = Math.max(L.minTo, Math.min(L.maxTo, to));
      const inc = to - t.currentBet, full = inc >= t.minRaise;
      const opened = t.currentBet === 0;
      post(t, i, to - s.bet, '');
      if (full) { t.minRaise = inc; for (const x of t.seats) if (x !== s) x.raiseOk = true; }
      t.currentBet = Math.max(t.currentBet, to);
      for (const x of t.seats) if (x !== s && canAct(x)) x.acted = false;
      s.last = s.allIn ? 'All-in' : opened ? 'Apuesta' : 'Sube'; say(t, s.name + (s.allIn ? ' va all-in: ' : opened ? ' apuesta ' : ' sube a ') + to);
    } else throw new Error('Acción desconocida.');
    s.acted = true; s.raiseOk = false;
    if (t.seats.filter(inHand).length === 1) return finishFold(t);
    if (roundDone(t)) return advance(t);
    t.toAct = nextSeat(t, i, canAct);
    return t;
  }
  function roundDone(t) {
    const act = t.seats.filter(canAct);
    if (!act.length) return true;
    if (act.length === 1 && act[0].bet >= t.currentBet) return true;   // el resto está all-in y él ya iguala
    return act.every(s => s.acted && s.bet === t.currentBet);
  }
  function collect(t) { for (const s of t.seats) { s.bet = 0; s.acted = false; s.raiseOk = true; if (canAct(s)) s.last = ''; } t.currentBet = 0; t.minRaise = t.bb; }
  function advance(t) {
    const runout = t.seats.filter(canAct).length <= 1;
    for (;;) {
      collect(t);
      if (t.street === 'river') return showdown(t);
      t.deck.pop();                                   // carta quemada
      if (t.street === 'preflop') { t.board.push(t.deck.pop(), t.deck.pop(), t.deck.pop()); t.street = 'flop'; }
      else if (t.street === 'flop') { t.board.push(t.deck.pop()); t.street = 'turn'; }
      else if (t.street === 'turn') { t.board.push(t.deck.pop()); t.street = 'river'; }
      say(t, ({ flop: 'Flop', turn: 'Turn', river: 'River' })[t.street] + ': ' + t.board.map(cardStr).join(' '));
      if (!runout) { t.toAct = nextSeat(t, t.button, canAct); return t; }
    }
  }
  /* botes: principal y laterales según lo que aportó cada uno */
  function pots(t) {
    const levels = [...new Set(t.seats.filter(s => s.total > 0 && !s.folded).map(s => s.total))].sort((a, b) => a - b);
    const out = []; let prev = 0;
    for (const lv of levels) {
      let amount = 0; for (const s of t.seats) amount += Math.max(0, Math.min(s.total, lv) - prev);
      const elig = t.seats.map((s, i) => i).filter(i => !t.seats[i].folded && t.seats[i].total >= lv);
      if (amount > 0) out.push({ amount, elig }); prev = lv;
    }
    // lo aportado por quien se retiró por encima del último nivel vivo (no debería ocurrir) va al último bote
    const counted = out.reduce((a, p) => a + p.amount, 0), total = potTotal(t);
    if (out.length && total > counted) out[out.length - 1].amount += total - counted;
    return out;
  }
  function finishFold(t) {
    const w = t.seats.findIndex(inHand), amount = potTotal(t);
    t.seats[w].stack += amount;
    t.results = { showdown: false, pots: [{ amount, winners: [w], share: amount }], hands: {} };
    say(t, t.seats[w].name + ' se lleva ' + amount + ' sin enseñar');
    for (const s of t.seats) s.bet = 0;
    t.street = 'done'; t.toAct = -1; return t;
  }
  function showdown(t) {
    const hands = {};
    for (let i = 0; i < t.seats.length; i++) { const s = t.seats[i]; if (!s.folded) { const b = best(s.hole.concat(t.board)); hands[i] = { score: b.score, best: b.best, name: describe(b.score) }; } }
    const res = [];
    for (const p of pots(t)) {
      let top = -1, win = [];
      for (const i of p.elig) { const sc = hands[i].score; if (sc > top) { top = sc; win = [i]; } else if (sc === top) win.push(i); }
      // reparto: a partes iguales; las fichas sobrantes, al primero a la izquierda del botón
      const share = Math.floor(p.amount / win.length); let odd = p.amount - share * win.length;
      const order = []; let k = t.button; for (let n = 0; n < t.seats.length; n++) { k = (k + 1) % t.seats.length; if (win.includes(k)) order.push(k); }
      for (const i of order) { const extra = odd > 0 ? 1 : 0; odd -= extra; t.seats[i].stack += share + extra; }
      res.push({ amount: p.amount, winners: win, share, returned: p.elig.length === 1 });
      say(t, win.map(i => t.seats[i].name).join(' y ') + (p.elig.length === 1 ? ' recupera ' : ' gana ') + p.amount + (p.elig.length === 1 ? '' : ' con ' + hands[win[0]].name.toLowerCase()));
    }
    t.results = { showdown: true, pots: res, hands };
    t.street = 'showdown'; t.toAct = -1; return t;
  }

  /* ---------- rival automático ---------- */
  const STYLES = {
    roca: { tight: .62, aggr: .35, bluff: .03, label: 'Prudente' },
    calculador: { tight: .5, aggr: .55, bluff: .07, label: 'Calculador' },
    agresivo: { tight: .38, aggr: .8, bluff: .14, label: 'Agresivo' },
    suelto: { tight: .3, aggr: .45, bluff: .1, label: 'Suelto' }
  };
  function decide(t, i, iters) {
    const s = t.seats[i], L = legal(t, i); if (!L) return null;
    const st = s.bot || STYLES.calculador, rng = t.rng;
    const opp = t.seats.filter((x, j) => j !== i && inHand(x)).length;
    let eq = equity(s.hole, t.board, opp, iters || 260, rng);
    const pot = L.pot, toCall = L.toCall, pre = t.street === 'preflop';
    // quien apuesta fuerte suele tener mano: frente a una apuesta grande, la equidad real es menor que contra cartas al azar
    const pressure = toCall / Math.max(t.bb, pot);
    if (toCall > 0 && !(pre && t.currentBet <= t.bb)) eq *= 1 - Math.min(.35, .12 + pressure * .25);
    const odds = toCall / Math.max(1, pot + toCall);
    const fair = 1 / (opp + 1);                    // reparto neutro entre los que siguen
    const strength = eq / fair;                    // >1: mejor que la media de la mesa
    const noise = (rng() - .5) * .2;
    const raiseTo = mult => { const size = Math.max(L.minTo, Math.round((L.currentBet + (pot + toCall) * mult) / t.sb) * t.sb); return Math.min(L.maxTo, size); };
    if (L.canRaise) {
      // abrir la apuesta con buena mano (o proyecto) cuando nadie ha apostado
      if (L.canCheck && strength + noise > 1.5 - st.aggr * .35) {
        if (strength > 2.4 && rng() < .15) return { type: 'check', eq };           // lento con manos enormes
        return { type: 'raise', to: raiseTo(pre ? .9 + rng() * .4 : .45 + rng() * .35 + (strength > 2 ? .2 : 0)), eq };
      }
      // abrir antes del flop subiendo (2,5–3,5 ciegas grandes) en lugar de solo igualar
      if (pre && t.currentBet <= t.bb && strength + noise > 1.4 - st.aggr * .3) return { type: 'raise', to: Math.min(L.maxTo, Math.max(L.minTo, Math.round((2.5 + rng()) * t.bb / t.sb) * t.sb + (t.seats.filter(x => x.bet === t.bb && x.acted).length) * t.bb)), eq };
      // resubir con mano muy fuerte
      if (!L.canCheck && strength + noise > 1.95 - st.aggr * .4 && eq > odds + .1) return { type: 'raise', to: raiseTo(pre ? 1 : .7 + rng() * .4), eq };
      // farol ocasional cuando nadie ha apostado
      if (L.canCheck && !pre && rng() < st.bluff * (opp <= 2 ? 1.8 : .6)) return { type: 'raise', to: raiseTo(.4 + rng() * .3), eq, bluff: true };
    }
    if (L.canCheck) return { type: 'check', eq };
    // pagar si la equidad compensa el precio (los prudentes piden más margen)
    const margin = (st.tight - .45) * .18 + (toCall > s.stack * .5 ? .07 : 0) + (pre ? .03 : 0);
    if (eq + noise * .25 >= odds + margin) return { type: 'call', eq };
    return { type: 'fold', eq };
  }

  return { RANKS, SUITS, CAT, cardStr, rankOf, suitOf, makeRng, eval5, best, bestScore, catOf, describe, equity, createTable, startHand, legal, act, pots, decide, STYLES, potTotal };
})();
