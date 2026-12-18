/* ============================================================
   LA CUEVA · motor de ajedrez (sin DOM, sin IA, sin red)
   Reglas completas: enroques, captura al paso, coronación, jaque, jaque mate,
   ahogado, tablas por material insuficiente, regla de los 50 movimientos y
   triple repetición. Notación algebraica en español (R, D, T, A, C).
   El rival automático busca con alfa-beta y quiescencia: es un algoritmo
   propio, no llama a la IA ni consume cuota.
   ============================================================ */
const ChessEngine = (() => {
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const isW = p => p && p === p.toUpperCase();
  const colorOf = p => (p ? (isW(p) ? 'w' : 'b') : null);
  const sqName = s => 'abcdefgh'[s & 7] + (8 - (s >> 3));
  const sqIndex = n => (8 - +n[1]) * 8 + 'abcdefgh'.indexOf(n[0]);
  const ES = { K: 'R', Q: 'D', R: 'T', B: 'A', N: 'C', P: '' };

  /* ---------- posición ---------- */
  function fromFEN(fen) {
    const [pos, turn, cas, ep, half, full] = (fen || START).trim().split(/\s+/);
    const b = new Array(64).fill('');
    let s = 0; for (const ch of pos) { if (ch === '/') continue; if (/\d/.test(ch)) s += +ch; else b[s++] = ch; }
    const st = { b, turn: turn || 'w', castle: { K: /K/.test(cas), Q: /Q/.test(cas), k: /k/.test(cas), q: /q/.test(cas) }, ep: ep && ep !== '-' ? sqIndex(ep) : -1, half: +half || 0, full: +full || 1, undo: [], keys: [], moves: [] };
    st.keys.push(key(st));
    return st;
  }
  function toFEN(st) {
    let out = '';
    for (let r = 0; r < 8; r++) { let e = 0; for (let f = 0; f < 8; f++) { const p = st.b[r * 8 + f]; if (!p) e++; else { if (e) out += e; e = 0; out += p; } } if (e) out += e; if (r < 7) out += '/'; }
    const c = (st.castle.K ? 'K' : '') + (st.castle.Q ? 'Q' : '') + (st.castle.k ? 'k' : '') + (st.castle.q ? 'q' : '');
    return out + ' ' + st.turn + ' ' + (c || '-') + ' ' + (st.ep >= 0 ? sqName(st.ep) : '-') + ' ' + st.half + ' ' + st.full;
  }
  function key(st) { return st.b.join(',') + st.turn + (st.castle.K ? 'K' : '') + (st.castle.Q ? 'Q' : '') + (st.castle.k ? 'k' : '') + (st.castle.q ? 'q' : '') + (st.ep >= 0 && epUsable(st) ? st.ep : ''); }
  // la casilla al paso solo cuenta para repetir posición si de verdad se puede capturar
  function epUsable(st) { const r = st.ep >> 3, f = st.ep & 7, dir = st.turn === 'w' ? 1 : -1, pawn = st.turn === 'w' ? 'P' : 'p'; for (const df of [-1, 1]) { const ff = f + df; if (ff >= 0 && ff < 8 && st.b[(r + dir) * 8 + ff] === pawn) return true; } return false; }

  /* ---------- ataques y movimientos ---------- */
  const KN = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  const KG = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]], ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  function attacked(b, s, by) {
    const r = s >> 3, f = s & 7, up = by === 'w';
    // peones: un peón blanco ataca hacia arriba (fila menor)
    const pr = up ? r + 1 : r - 1, pawn = up ? 'P' : 'p';
    if (pr >= 0 && pr < 8) for (const df of [-1, 1]) { const ff = f + df; if (ff >= 0 && ff < 8 && b[pr * 8 + ff] === pawn) return true; }
    const N = up ? 'N' : 'n', K = up ? 'K' : 'k', B = up ? 'B' : 'b', R = up ? 'R' : 'r', Q = up ? 'Q' : 'q';
    for (const [dr, df] of KN) { const rr = r + dr, ff = f + df; if (rr >= 0 && rr < 8 && ff >= 0 && ff < 8 && b[rr * 8 + ff] === N) return true; }
    for (const [dr, df] of KG) { const rr = r + dr, ff = f + df; if (rr >= 0 && rr < 8 && ff >= 0 && ff < 8 && b[rr * 8 + ff] === K) return true; }
    for (const [dr, df] of DIAG) { let rr = r + dr, ff = f + df; while (rr >= 0 && rr < 8 && ff >= 0 && ff < 8) { const p = b[rr * 8 + ff]; if (p) { if (p === B || p === Q) return true; break; } rr += dr; ff += df; } }
    for (const [dr, df] of ORTH) { let rr = r + dr, ff = f + df; while (rr >= 0 && rr < 8 && ff >= 0 && ff < 8) { const p = b[rr * 8 + ff]; if (p) { if (p === R || p === Q) return true; break; } rr += dr; ff += df; } }
    return false;
  }
  const kingSq = (b, c) => b.indexOf(c === 'w' ? 'K' : 'k');
  const inCheck = (st, c) => { const k = kingSq(st.b, c || st.turn); return k >= 0 && attacked(st.b, k, (c || st.turn) === 'w' ? 'b' : 'w'); };

  /* movimientos sin comprobar si dejan al rey en jaque; captures = solo capturas y coronaciones */
  function pseudo(st, captures) {
    const b = st.b, me = st.turn, out = [];
    const add = (from, to, extra) => { const m = { from, to, piece: b[from], cap: b[to] || '' }; if (extra) Object.assign(m, extra); out.push(m); };
    for (let s = 0; s < 64; s++) {
      const p = b[s]; if (!p || colorOf(p) !== me) continue;
      const r = s >> 3, f = s & 7, t = p.toUpperCase();
      if (t === 'P') {
        const dir = me === 'w' ? -1 : 1, start = me === 'w' ? 6 : 1, last = me === 'w' ? 0 : 7, r1 = r + dir;
        if (r1 < 0 || r1 > 7) continue;
        const promo = r1 === last;
        if (!b[r1 * 8 + f] && (!captures || promo)) {
          if (promo) for (const q of 'QRBN') add(s, r1 * 8 + f, { promo: me === 'w' ? q : q.toLowerCase() });
          else { add(s, r1 * 8 + f); if (r === start && !b[(r + 2 * dir) * 8 + f]) add(s, (r + 2 * dir) * 8 + f, { double: true }); }
        }
        for (const df of [-1, 1]) {
          const ff = f + df; if (ff < 0 || ff > 7) continue; const to = r1 * 8 + ff, q = b[to];
          if (q && colorOf(q) !== me) { if (promo) for (const k of 'QRBN') add(s, to, { promo: me === 'w' ? k : k.toLowerCase() }); else add(s, to); }
          else if (to === st.ep) add(s, to, { ep: true, cap: me === 'w' ? 'p' : 'P' });
        }
      } else if (t === 'N' || t === 'K') {
        for (const [dr, df] of (t === 'N' ? KN : KG)) { const rr = r + dr, ff = f + df; if (rr < 0 || rr > 7 || ff < 0 || ff > 7) continue; const q = b[rr * 8 + ff]; if (q && colorOf(q) === me) continue; if (captures && !q) continue; add(s, rr * 8 + ff); }
        if (t === 'K' && !captures) castles(st, s, add);
      } else {
        const dirs = t === 'B' ? DIAG : t === 'R' ? ORTH : DIAG.concat(ORTH);
        for (const [dr, df] of dirs) { let rr = r + dr, ff = f + df; while (rr >= 0 && rr < 8 && ff >= 0 && ff < 8) { const q = b[rr * 8 + ff]; if (q) { if (colorOf(q) !== me) add(s, rr * 8 + ff); break; } if (!captures) add(s, rr * 8 + ff); rr += dr; ff += df; } }
      }
    }
    return out;
  }
  function castles(st, s, add) {
    const b = st.b, me = st.turn, opp = me === 'w' ? 'b' : 'w', home = me === 'w' ? 60 : 4;
    if (s !== home || attacked(b, home, opp)) return;
    const [k, q] = me === 'w' ? ['K', 'Q'] : ['k', 'q'], rook = me === 'w' ? 'R' : 'r';
    if (st.castle[k] && b[home + 3] === rook && !b[home + 1] && !b[home + 2] && !attacked(b, home + 1, opp) && !attacked(b, home + 2, opp)) add(home, home + 2, { castle: 'k' });
    if (st.castle[q] && b[home - 4] === rook && !b[home - 1] && !b[home - 2] && !b[home - 3] && !attacked(b, home - 1, opp) && !attacked(b, home - 2, opp)) add(home, home - 2, { castle: 'q' });
  }

  /* ---------- hacer y deshacer ---------- */
  function make(st, m) {
    const b = st.b;
    st.undo.push({ m, castle: Object.assign({}, st.castle), ep: st.ep, half: st.half, full: st.full });
    b[m.to] = m.promo || m.piece; b[m.from] = '';
    if (m.ep) b[m.to + (st.turn === 'w' ? 8 : -8)] = '';
    if (m.castle) { if (m.castle === 'k') { b[m.from + 1] = b[m.from + 3]; b[m.from + 3] = ''; } else { b[m.from - 1] = b[m.from - 4]; b[m.from - 4] = ''; } }
    // derechos de enroque: se pierden al mover el rey o una torre, o si capturan la torre
    const C = st.castle;
    if (m.piece === 'K') C.K = C.Q = false; if (m.piece === 'k') C.k = C.q = false;
    for (const sq of [m.from, m.to]) { if (sq === 63) C.K = false; if (sq === 56) C.Q = false; if (sq === 7) C.k = false; if (sq === 0) C.q = false; }
    st.ep = m.double ? (m.from + m.to) >> 1 : -1;
    st.half = (m.piece === 'P' || m.piece === 'p' || m.cap) ? 0 : st.half + 1;
    if (st.turn === 'b') st.full++;
    st.turn = st.turn === 'w' ? 'b' : 'w';
  }
  function unmake(st) {
    const u = st.undo.pop(), m = u.m, b = st.b;
    st.turn = st.turn === 'w' ? 'b' : 'w';
    b[m.from] = m.piece; b[m.to] = m.ep ? '' : m.cap;
    if (m.ep) b[m.to + (st.turn === 'w' ? 8 : -8)] = m.cap;
    if (m.castle) { if (m.castle === 'k') { b[m.from + 3] = b[m.from + 1]; b[m.from + 1] = ''; } else { b[m.from - 4] = b[m.from - 1]; b[m.from - 1] = ''; } }
    st.castle = u.castle; st.ep = u.ep; st.half = u.half; st.full = u.full;
  }
  function legal(st) {
    const me = st.turn, out = [];
    for (const m of pseudo(st)) { make(st, m); if (!inCheck(st, me)) out.push(m); unmake(st); }
    return out;
  }

  /* ---------- notación y estado de la partida ---------- */
  function san(st, m, list) {
    list = list || legal(st);
    let s;
    if (m.castle) s = m.castle === 'k' ? 'O-O' : 'O-O-O';
    else {
      const t = m.piece.toUpperCase();
      if (t === 'P') s = (m.cap ? sqName(m.from)[0] + 'x' : '') + sqName(m.to) + (m.promo ? '=' + ES[m.promo.toUpperCase()] : '');
      else {
        const twins = list.filter(o => o !== m && o.piece === m.piece && o.to === m.to && o.from !== m.from);
        let dis = '';
        if (twins.length) { const fileClash = twins.some(o => (o.from & 7) === (m.from & 7)), rankClash = twins.some(o => (o.from >> 3) === (m.from >> 3)); dis = !fileClash ? sqName(m.from)[0] : !rankClash ? sqName(m.from)[1] : sqName(m.from); }
        s = ES[t] + dis + (m.cap ? 'x' : '') + sqName(m.to);
      }
    }
    make(st, m); const chk = inCheck(st), mate = chk && legal(st).length === 0; unmake(st);
    return s + (mate ? '#' : chk ? '+' : '');
  }
  function insufficient(b) {
    const pcs = b.filter(p => p && p.toUpperCase() !== 'K');
    if (!pcs.length) return true;
    if (pcs.length === 1 && /[NBnb]/.test(pcs[0])) return true;
    if (pcs.every(p => p.toUpperCase() === 'B')) { const colors = new Set(); b.forEach((p, s) => { if (p && p.toUpperCase() === 'B') colors.add(((s >> 3) + (s & 7)) % 2); }); return colors.size === 1; }
    return false;
  }
  /* jugar un movimiento de la partida (con notación y control de repeticiones) */
  function play(st, m) {
    const list = legal(st), real = list.find(o => o.from === m.from && o.to === m.to && (!o.promo || (m.promo && o.promo.toUpperCase() === m.promo.toUpperCase())) && (!m.promo || o.promo));
    if (!real) throw new Error('Movimiento no permitido.');
    const notation = san(st, real, list);
    make(st, real); st.keys.push(key(st)); st.moves.push(Object.assign({ san: notation }, real));
    return real;
  }
  function takeBack(st) { if (!st.moves.length) return null; st.moves.pop(); st.keys.pop(); unmake(st); return true; }
  function status(st) {
    const moves = legal(st), check = inCheck(st);
    if (!moves.length) return check ? { over: true, result: st.turn === 'w' ? '0-1' : '1-0', reason: 'mate', winner: st.turn === 'w' ? 'b' : 'w', check } : { over: true, result: '½-½', reason: 'ahogado', check };
    if (insufficient(st.b)) return { over: true, result: '½-½', reason: 'material' };
    if (st.half >= 100) return { over: true, result: '½-½', reason: '50' };
    const k = st.keys[st.keys.length - 1]; if (st.keys.filter(x => x === k).length >= 3) return { over: true, result: '½-½', reason: 'repeticion' };
    return { over: false, check, moves };
  }

  /* ---------- rival automático ---------- */
  const VAL = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 0 };
  // tablas de posición (desde el lado blanco; fila 0 = octava)
  const PST = {
    P: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
    N: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
    B: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
    R: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
    Q: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
    K: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
    KE: [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50]
  };
  /* evaluación desde el bando que mueve */
  function evaluate(st) {
    const b = st.b; let score = 0, mat = 0;
    for (let s = 0; s < 64; s++) { const p = b[s]; if (p && p.toUpperCase() !== 'K' && p.toUpperCase() !== 'P') mat += VAL[p.toUpperCase()]; }
    const end = mat <= 1300;
    for (let s = 0; s < 64; s++) {
      const p = b[s]; if (!p) continue;
      const t = p.toUpperCase(), w = p === t, idx = w ? s : (7 - (s >> 3)) * 8 + (s & 7);
      const v = VAL[t] + (t === 'K' ? (end ? PST.KE : PST.K)[idx] : PST[t][idx]);
      score += w ? v : -v;
    }
    return st.turn === 'w' ? score : -score;
  }
  const MATE = 100000;
  function order(moves) { for (const m of moves) m.o = (m.cap ? 10 * VAL[m.cap.toUpperCase()] - VAL[m.piece.toUpperCase()] / 10 + 1000 : 0) + (m.promo ? 800 : 0); return moves.sort((a, b) => b.o - a.o); }
  /*
   * nivel: 1 fácil, 2 medio, 3 difícil. Devuelve { move, score, depth }.
   * Profundización iterativa con límite de tiempo; rng opcional para variar en el nivel fácil.
   */
  function bestMove(st, level, opts) {
    const o = Object.assign({ rng: Math.random, now: () => Date.now() }, opts || {});
    const lv = level || 2, maxDepth = lv === 1 ? 1 : lv === 2 ? 3 : 6, budget = o.timeMs || (lv === 1 ? 150 : lv === 2 ? 600 : 1600);
    const t0 = o.now(); let nodes = 0, stop = false;
    const me = st.turn;
    function quiesce(alpha, beta, depth) {
      if (++nodes % 2048 === 0 && o.now() - t0 > budget) stop = true;
      const stand = evaluate(st); if (stand >= beta) return beta; if (stand > alpha) alpha = stand;
      if (depth > 6) return alpha;
      const turn = st.turn;
      for (const m of order(pseudo(st, true))) {
        make(st, m); if (inCheck(st, turn)) { unmake(st); continue; }
        const v = -quiesce(-beta, -alpha, depth + 1); unmake(st);
        if (stop) return alpha;
        if (v >= beta) return beta; if (v > alpha) alpha = v;
      }
      return alpha;
    }
    function search(depth, alpha, beta, ply) {
      if (++nodes % 2048 === 0 && o.now() - t0 > budget) stop = true;
      if (stop) return 0;
      if (ply && (st.half >= 100 || insufficient(st.b))) return 0;
      if (depth <= 0) return quiesce(alpha, beta, 0);
      const turn = st.turn; let any = false, best = -Infinity;
      for (const m of order(pseudo(st))) {
        make(st, m); if (inCheck(st, turn)) { unmake(st); continue; }
        any = true;
        const v = -search(depth - 1, -beta, -alpha, ply + 1); unmake(st);
        if (stop) return 0;
        if (v > best) best = v; if (v > alpha) alpha = v; if (alpha >= beta) break;
      }
      if (!any) return inCheck(st, turn) ? -MATE + ply : 0;
      return best;
    }
    const root = order(legal(st)); if (!root.length) return null;
    let bestM = root[0], bestS = -Infinity, reached = 0;
    for (let d = 1; d <= maxDepth; d++) {
      let alpha = -Infinity, curM = null, curS = -Infinity; const scores = [];
      for (const m of root) {
        make(st, m);
        // evitar repetir posición si se va ganando (y buscarla si se va perdiendo)
        const rep = st.keys.filter(k => k === key(st)).length >= 2;
        let v = rep ? 0 : -search(d - 1, -Infinity, -alpha, 1);
        unmake(st);
        if (stop) break;
        scores.push([m, v]);
        if (v > curS) { curS = v; curM = m; } if (v > alpha) alpha = v;
      }
      if (stop && !curM) break;
      if (curM && !stop) { bestM = curM; bestS = curS; reached = d; root.sort((a, b) => (b === curM) - (a === curM)); }
      if (lv === 1 && scores.length) {
        // nivel fácil: elige entre las jugadas razonables, con margen amplio
        const ok = scores.filter(([, v]) => v >= curS - 120); const pick = ok[Math.floor(o.rng() * ok.length)];
        return { move: pick[0], score: pick[1], depth: 1 };
      }
      if (stop || Math.abs(bestS) > MATE - 100) break;
    }
    return { move: bestM, score: bestS, depth: reached, nodes, me };
  }

  /* recuento de nodos (para comprobar el generador de movimientos) */
  function perft(st, depth) { if (!depth) return 1; let n = 0; const me = st.turn; for (const m of pseudo(st)) { make(st, m); if (!inCheck(st, me)) n += perft(st, depth - 1); unmake(st); } return n; }

  return { START, fromFEN, toFEN, legal, play, takeBack, status, san, inCheck, bestMove, perft, sqName, sqIndex, colorOf, evaluate, ES };
})();
