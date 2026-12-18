/* ============================================================
   LA CUEVA · Sala de ajedrez (interfaz)
   Tablero a pantalla completa: contra el rival automático (tres niveles)
   o dos personas en el mismo equipo. La partida se guarda en este
   navegador. No llama a la IA ni escribe en la base de datos.
   ============================================================ */
const ChessUI = (() => {
  const E = ChessEngine;
  const KEY = 'lc_chess_v1';
  const LEVELS = [[1, 'Fácil'], [2, 'Medio'], [3, 'Difícil']];
  const NAMES = { K: 'rey', Q: 'dama', R: 'torre', B: 'alfil', N: 'caballo', P: 'peón' };
  const el = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  let root = null, st = null, game = null, sel = -1, flipped = false, botTimer = null, thinking = false, drag = null, promo = null, endInfo = null, resignArmed = false, muted = false, animFrom = null;
  let data = load();

  function load() {
    try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d && d.stats) return d; } catch (e) { }
    return { stats: { w: 0, l: 0, d: 0 }, prefs: { mode: 'bot', level: 2, color: 'w' }, game: null };
  }
  function save() {
    if (game) data.game = { mode: game.mode, level: game.level, human: game.human, rival: game.rival, moves: st.moves.map(m => [m.from, m.to, m.promo || '']), end: game.end || null };
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { }
  }

  /* ---------- piezas (dibujo propio en SVG) ---------- */
  const BASE = '<path d="M14 33h17l1.2 3.5H12.8z"/><path d="M11.2 36.5h22.6c.7 0 1.2.5 1.2 1.2V39.5H10v-1.8c0-.7.5-1.2 1.2-1.2z"/>';
  const SHAPES = {
    P: '<circle cx="22.5" cy="12.6" r="5"/><path d="M17 18.2h11a1.2 1.2 0 0 1 0 2.4H17a1.2 1.2 0 0 1 0-2.4z"/><path d="M19.2 20.6C17 23.5 15.5 27.5 15.5 33h14c0-5.5-1.5-9.5-3.7-12.4z"/>',
    R: '<path d="M13 9.5h4v3h3.2v-3h4.6v3H28v-3h4V16H13z"/><path d="M14.5 16h16l-1 3h-14z"/><path d="M15.5 19h14l1 14h-16z"/><path class="d" d="M16 23h13M15.6 28.5h13.8" fill="none"/>',
    B: '<circle cx="22.5" cy="8" r="2.3"/><path d="M22.5 10.3c-5 3.6-7.3 7.6-7.3 11.4 0 2.9 1.7 4.8 3.8 5.8l-.8 5.5h8.6l-.8-5.5c2.1-1 3.8-2.9 3.8-5.8 0-3.8-2.3-7.8-7.3-11.4z"/><path class="d" d="M25.3 14.6l-4.6 5.8M19.4 27.4h6.2" fill="none"/>',
    N: '<path d="M15 33c0-4.5 1.8-7.2 4.2-9.6 1.2-1.2 1.6-2.4 1.4-3.4-1.6 1.4-3.8 2.2-5.9 2.1-1.9-.1-3-1.9-2-3.4 2.2-3.2 4.5-5.4 5.8-8.4l-.3-3.3 2.3 2 1.6-2.8 1.5 3.2c6.3.6 10.4 5.7 10.4 13.4 0 4.4-.9 8.4-1.8 12.2z"/><circle class="e" cx="19.6" cy="14.2" r="1.1"/><path class="d" d="M25 11.8c3.1 2 4.6 5.6 4.6 10.2" fill="none"/>',
    Q: '<path d="M13 31.5L10 15.5l5.6 8.3.9-11.3 4.3 10.4 1.7-12 1.7 12 4.3-10.4.9 11.3 5.6-8.3-3 16z"/><circle cx="10" cy="14.5" r="2"/><circle cx="16.5" cy="11.3" r="2"/><circle cx="22.5" cy="9.4" r="2"/><circle cx="28.5" cy="11.3" r="2"/><circle cx="35" cy="14.5" r="2"/><path d="M13 31.5h19V33H13z"/><path class="d" d="M13.6 28.5c6-1.4 11.8-1.4 17.8 0" fill="none"/>',
    K: '<path d="M21.4 4.5h2.2v2.6h2.6v2.2h-2.6v3.2h-2.2V9.3h-2.6V7.1h2.6z"/><path d="M22.5 12.5c-1.8 1.6-2.4 3.6-1.8 6.2h3.6c.6-2.6 0-4.6-1.8-6.2z"/><path d="M13.2 32c-2.6-5.6-2.4-11.6 2.8-13.2 3-.9 5.4.4 6.5 2.6 1.1-2.2 3.5-3.5 6.5-2.6 5.2 1.6 5.4 7.6 2.8 13.2z"/><path d="M13.2 32h18.6V33H13.2z"/><path class="d" d="M15 27.5c5-1.6 10-1.6 15 0M22.5 21.4V31" fill="none"/>'
  };
  const pieceCache = {};
  function pieceSVG(p) {
    if (pieceCache[p]) return pieceCache[p];
    const w = p === p.toUpperCase(), t = p.toUpperCase();
    const fill = w ? '#f8f1e5' : '#2b231e', stroke = w ? '#3a2c22' : '#0f0b09', detail = w ? '#3a2c22' : '#d9c4a0';
    const body = SHAPES[t].replace(/class="d"/g, 'stroke="' + detail + '" stroke-width="1.3"').replace(/class="e"/g, 'fill="' + detail + '" stroke="none"');
    return (pieceCache[p] = '<svg viewBox="0 0 45 45" aria-hidden="true"><g fill="' + fill + '" stroke="' + stroke + '" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">' + body + BASE + '</g></svg>');
  }

  /* ---------- sonido ---------- */
  let actx = null;
  function sfx(kind) {
    if (muted) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const t = actx.currentTime, g = actx.createGain(); g.connect(actx.destination);
      const tone = (f, at, len, type, vol) => { const o = actx.createOscillator(); o.type = type || 'sine'; o.frequency.setValueAtTime(f, t + at); const gg = actx.createGain(); gg.gain.setValueAtTime(vol || .08, t + at); gg.gain.exponentialRampToValueAtTime(.0008, t + at + len); o.connect(gg); gg.connect(actx.destination); o.start(t + at); o.stop(t + at + len + .02); };
      if (kind === 'move') tone(420, 0, .07, 'triangle', .09);
      else if (kind === 'capture') { tone(240, 0, .09, 'square', .05); tone(160, .03, .12, 'triangle', .08); }
      else if (kind === 'check') { tone(660, 0, .1, 'sine', .07); tone(880, .1, .14, 'sine', .07); }
      else if (kind === 'end') [523, 659, 784].forEach((f, i) => tone(f, i * .1, .3, 'sine', .06));
    } catch (e) { }
  }

  /* ---------- estilos ---------- */
  const CSS = `
#chess{position:fixed;inset:0;z-index:80;display:none;flex-direction:column;color:#efe5d5;font-family:var(--f-body);background:radial-gradient(ellipse at 40% 30%,#3d2e24 0%,#1f1712 60%,#130d0a 100%);height:var(--app-height,100vh);top:var(--viewport-top,0px);padding:env(safe-area-inset-top,0) env(safe-area-inset-right,0) env(safe-area-inset-bottom,0) env(safe-area-inset-left,0)}
#chess.open{display:flex}
#chess *{box-sizing:border-box}
#chess button{font:inherit;cursor:pointer}
.ch-top{display:flex;align-items:center;gap:10px;padding:10px 14px;background:linear-gradient(#2a1d16,#1e1511);border-bottom:2px solid #8f6e3e;box-shadow:0 4px 18px rgba(0,0,0,.5)}
.ch-title{display:flex;flex-direction:column;line-height:1.1;margin-right:auto;min-width:0}
.ch-title b{font-family:var(--f-display);font-size:18px;color:#f1d9a0}
.ch-title small{color:#bfa98a;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ch-stat{background:rgba(0,0,0,.35);border:1px solid rgba(201,169,106,.35);border-radius:999px;padding:5px 11px;font-size:13px;color:#e9dcc6;white-space:nowrap}
.ch-stat b{color:#f1d9a0}
.ch-ib{width:38px;height:38px;border-radius:10px;border:1px solid rgba(201,169,106,.35);background:rgba(0,0,0,.35);color:#efe5d5;display:grid;place-items:center;font-size:17px;flex:none}
.ch-ib:hover{background:#344c3d}
.ch-main{flex:1;display:flex;min-height:0;gap:18px;padding:16px 18px;justify-content:center}
.ch-stage{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;min-width:0;flex:0 1 auto}
.ch-player{display:flex;align-items:center;gap:10px;width:var(--bs);min-height:40px}
.ch-player .av{width:34px!important;height:34px!important;border-radius:50%;border:2px solid #c9a96a;background:#3d3028;image-rendering:pixelated;flex:none;display:grid;place-items:center;font-weight:700}
.ch-player .nm{font-weight:600;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ch-player .sub{font-size:12px;color:#bfa98a}
.ch-player .who{display:flex;flex-direction:column;min-width:0}
.ch-capt{margin-left:auto;display:flex;align-items:center;gap:0;flex-wrap:wrap;justify-content:flex-end;max-width:55%;padding:2px 8px 2px 10px;border-radius:999px;background:rgba(239,229,213,.16)}
.ch-capt:empty{display:none}
.ch-capt svg{width:20px;height:20px;margin-left:-5px}
.ch-capt em{font-style:normal;font-size:12px;color:#f1d9a0;margin-left:5px;font-weight:700}
.ch-player.turn .av{box-shadow:0 0 0 3px rgba(241,210,122,.55),0 0 16px rgba(241,210,122,.6)}
.ch-player .think{font-size:12px;color:#f1d27a}
.ch-boardwrap{position:relative;width:var(--bs);height:var(--bs);border-radius:6px;padding:0;box-shadow:0 0 0 6px #3d3028,0 0 0 8px #8f6e3e,0 24px 60px rgba(0,0,0,.6);touch-action:none;user-select:none;-webkit-user-select:none}
.ch-board{position:absolute;inset:0;display:grid;grid-template-columns:repeat(8,1fr);grid-template-rows:repeat(8,1fr);border-radius:4px;overflow:hidden}
.ch-sq{position:relative;background:#ecdcbf}
.ch-sq.dk{background:#a67b56}
.ch-sq.last::before{content:"";position:absolute;inset:0;background:rgba(232,196,88,.42)}
.ch-sq.sel::before{content:"";position:absolute;inset:0;background:rgba(241,210,122,.62)}
.ch-sq.chk::before{content:"";position:absolute;inset:0;background:radial-gradient(circle,rgba(220,40,30,.85) 0%,rgba(220,40,30,.45) 45%,transparent 72%)}
.ch-sq.mv::after{content:"";position:absolute;left:50%;top:50%;width:28%;height:28%;transform:translate(-50%,-50%);border-radius:50%;background:rgba(40,60,48,.42)}
.ch-sq.cap::after{content:"";position:absolute;inset:4%;border-radius:50%;border:max(3px,.5vmin) solid rgba(40,60,48,.42)}
.ch-sq.hov{box-shadow:inset 0 0 0 3px rgba(255,255,255,.7)}
.ch-sq i{position:absolute;font-style:normal;font-size:max(9px,calc(var(--bs)*.022));font-weight:700;line-height:1;pointer-events:none}
.ch-sq i.f{right:4%;bottom:3%}.ch-sq i.r{left:4%;top:4%}
.ch-sq i{color:#a67b56}.ch-sq.dk i{color:#ecdcbf}
.ch-pieces{position:absolute;inset:0;pointer-events:none}
.ch-pc{position:absolute;left:0;top:0;width:12.5%;height:12.5%;transition:transform .18s cubic-bezier(.3,.7,.3,1);will-change:transform}
.ch-pc svg{width:100%;height:100%;display:block;filter:drop-shadow(0 2px 1.5px rgba(0,0,0,.35))}
.ch-pc.drag{transition:none;z-index:5}
.ch-pc.drag svg{transform:scale(1.12);filter:drop-shadow(0 8px 6px rgba(0,0,0,.45))}
.ch-promo{position:absolute;inset:0;background:rgba(15,10,8,.62);display:grid;place-items:center;z-index:8;border-radius:4px}
.ch-promo[hidden]{display:none}
.ch-promo .ch-pbox{background:linear-gradient(#2c211b,#1b1410);border:1.5px solid #c9a96a;border-radius:14px;padding:12px;text-align:center;box-shadow:0 14px 30px rgba(0,0,0,.5)}
.ch-promo p{margin:0 0 8px;font-size:14px;color:#f1d9a0}
.ch-promo button{width:calc(var(--bs)*.14);height:calc(var(--bs)*.14);min-width:52px;min-height:52px;border-radius:10px;border:1px solid rgba(201,169,106,.45);background:#ecdcbf;margin:2px;padding:4px}
.ch-promo button:hover,.ch-promo button:focus-visible{background:#f1d27a;outline:none}
.ch-side{width:300px;flex:none;display:flex;flex-direction:column;gap:10px;min-height:0;max-height:calc(var(--bs) + 110px);align-self:center}
.ch-status{background:linear-gradient(#2c211b,#1b1410);border:1.5px solid rgba(201,169,106,.5);border-radius:12px;padding:12px 14px;font-size:15px;font-weight:600;color:#f6e4b8;min-height:48px}
.ch-status small{display:block;font-weight:400;font-size:12.5px;color:#cdbb9f;margin-top:3px}
.ch-status.end{border-color:#f1d27a;background:linear-gradient(#4a3a1d,#2b2010)}
.ch-moves{flex:1;min-height:120px;overflow:auto;margin:0;padding:6px;list-style:none;background:rgba(0,0,0,.28);border:1px solid rgba(201,169,106,.25);border-radius:12px;font-variant-numeric:tabular-nums;font-size:14px;display:grid;grid-template-columns:38px 1fr 1fr;align-content:start;gap:2px 4px}
.ch-moves .n{color:#8f7a5e;text-align:right;padding:3px 4px}
.ch-moves .m{padding:3px 6px;border-radius:6px;color:#e9dcc6}
.ch-moves .m.cur{background:#344c3d;color:#fff}
.ch-moves .empty{grid-column:1/-1;color:#8f7a5e;font-size:13px;padding:8px}
.ch-ctrl{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.ch-b{padding:10px 12px;border-radius:10px;border:1px solid rgba(201,169,106,.4);background:rgba(0,0,0,.35);color:#efe5d5;font-weight:600;font-size:14px}
.ch-b:hover:not(:disabled){background:#344c3d}
.ch-b:disabled{opacity:.4;cursor:not-allowed}
.ch-b.pri{background:#c79a4b;border-color:#9c7430;color:#20160f}
.ch-b.pri:hover{background:#d6ab5b}
.ch-b.warn{border-color:#c0302b;color:#ffd9cf}
.ch-setup{position:absolute;inset:0;z-index:9;display:grid;place-items:center;background:rgba(12,8,6,.72);padding:16px}
.ch-setup[hidden]{display:none}
.ch-card{width:min(440px,100%);background:linear-gradient(#2c211b,#1b1410);border:1.5px solid #c9a96a;border-radius:16px;padding:20px;box-shadow:0 20px 50px rgba(0,0,0,.6);max-height:100%;overflow:auto}
.ch-card h2{margin:0 0 4px;font-family:var(--f-display);color:#f1d9a0;font-size:22px}
.ch-card p{margin:0 0 14px;color:#cdbb9f;font-size:13.5px}
.ch-card fieldset{border:0;padding:0;margin:0 0 14px}
.ch-card legend{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#c9a96a;margin-bottom:6px}
.ch-seg{display:flex;gap:6px;flex-wrap:wrap}
.ch-seg label{flex:1;min-width:90px}
.ch-seg input{position:absolute;opacity:0;pointer-events:none}
.ch-seg span{display:block;text-align:center;padding:9px 8px;border-radius:10px;border:1px solid rgba(201,169,106,.4);background:rgba(0,0,0,.3);font-size:14px;cursor:pointer}
.ch-seg input:checked+span{background:#344c3d;border-color:#7fa98a;color:#fff;font-weight:600}
.ch-seg input:focus-visible+span{outline:2px solid #f1d27a}
.ch-card .row{display:flex;gap:8px;justify-content:flex-end;margin-top:6px}
.ch-note{font-size:12px;color:#a8957a;margin-top:10px}
@media (max-width:760px){
  .ch-top{padding:8px 10px;gap:8px}
  .ch-title b{font-size:16px}
  .ch-hide-m{display:none}
  .ch-main{flex-direction:column;align-items:center;justify-content:flex-start;padding:8px 8px 10px;gap:8px;overflow:auto}
  .ch-side{width:var(--bs);max-height:none;align-self:center;gap:8px}
  .ch-moves{display:flex;flex-wrap:nowrap;overflow-x:auto;overflow-y:hidden;min-height:0;flex:none;padding:4px 6px;gap:4px}
  .ch-moves .n{padding:3px 0 3px 4px}
  .ch-moves .m{white-space:nowrap}
  .ch-ctrl{grid-template-columns:repeat(4,1fr);gap:6px}
  .ch-b{padding:9px 4px;font-size:13px}
  .ch-status{padding:9px 12px;font-size:14px;min-height:0}
  .ch-player{min-height:34px}
  .ch-player .av{width:28px!important;height:28px!important}
}`;

  /* ---------- montaje ---------- */
  function ensure() {
    if (root) return root;
    const s = document.createElement('style'); s.id = 'ch-css'; s.textContent = CSS; document.head.append(s);
    root = el('<div id="chess" role="dialog" aria-modal="true" aria-label="Sala de ajedrez"></div>');
    root.innerHTML = `
<header class="ch-top"><div class="ch-title"><b>♞ Sala de ajedrez</b><small>Contra el rival automático o a dos · sin IA</small></div>
  <span class="ch-stat ch-hide-m" title="Partidas contra el rival automático en este navegador"></span>
  <button class="ch-ib" type="button" data-a="sound"></button>
  <button class="ch-ib" type="button" data-a="close" aria-label="Salir de la sala de ajedrez" title="Salir (Esc)">✕</button></header>
<div class="ch-main">
  <section class="ch-stage">
    <div class="ch-player" data-side="top"></div>
    <div class="ch-boardwrap"><div class="ch-board"></div><div class="ch-pieces"></div><div class="ch-promo" hidden></div></div>
    <div class="ch-player" data-side="bottom"></div>
  </section>
  <aside class="ch-side">
    <div class="ch-status" aria-live="polite"></div>
    <ol class="ch-moves" aria-label="Movimientos"></ol>
    <div class="ch-ctrl">
      <button class="ch-b" type="button" data-a="undo">Deshacer</button>
      <button class="ch-b" type="button" data-a="flip">Girar</button>
      <button class="ch-b" type="button" data-a="resign">Rendirse</button>
      <button class="ch-b pri" type="button" data-a="new">Nueva</button>
    </div>
  </aside>
</div>
<div class="ch-setup" hidden></div>`;
    document.body.append(root);
    root.addEventListener('click', e => {
      const b = e.target.closest('[data-a]'); if (!b || !root.contains(b)) return;
      const a = b.dataset.a;
      if (a === 'close') close();
      else if (a === 'sound') { muted = !muted; paintSound(); }
      else if (a === 'undo') undo();
      else if (a === 'flip') { flipped = !flipped; render(); }
      else if (a === 'resign') resign(b);
      else if (a === 'new') setup();
    });
    const wrap = root.querySelector('.ch-boardwrap');
    wrap.addEventListener('pointerdown', onDown);
    wrap.addEventListener('pointermove', onMove);
    wrap.addEventListener('pointerup', onUp);
    wrap.addEventListener('pointercancel', () => cancelDrag());
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', () => { if (isOpen()) { fit(); render(); } });
    paintSound();
    return root;
  }
  function paintSound() { const b = root.querySelector('[data-a="sound"]'); b.textContent = muted ? '🔇' : '🔊'; b.setAttribute('aria-label', muted ? 'Activar sonido' : 'Silenciar'); }
  function fit() {
    const main = root.querySelector('.ch-main'), mobile = innerWidth <= 760;
    const W = mobile ? main.clientWidth - 32 : main.clientWidth - 36 - 300 - 18 - 16;
    const H = mobile ? main.clientHeight - 250 : main.clientHeight - 32 - 96 - 16 - 16;
    let bs = Math.min(W, mobile ? Math.max(H, 280) : H, 760);
    bs = Math.max(200, Math.floor(bs / 8) * 8);
    if (mobile) bs = Math.min(bs, Math.floor(W / 8) * 8);
    root.style.setProperty('--bs', bs + 'px');
  }

  /* ---------- partida ---------- */
  function pickRival() {
    let pool = [];
    try { pool = (typeof Roster !== 'undefined' ? Roster.enabled() : []).filter(a => a.id !== 'daniel'); } catch (e) { }
    const a = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
    return a ? { id: a.id, name: a.name } : { id: null, name: 'Rival automático' };
  }
  function agentById(id) { try { return id && typeof Roster !== 'undefined' ? Roster.enabled().find(a => a.id === id) || null : null; } catch (e) { return null; } }
  function start(opts) {
    clearTimeout(botTimer); thinking = false; sel = -1; promo = null; endInfo = null; resignArmed = false;
    const human = opts.mode === 'bot' ? (opts.color === 'r' ? (Math.random() < .5 ? 'w' : 'b') : opts.color) : 'w';
    game = { mode: opts.mode, level: opts.level, human, rival: opts.mode === 'bot' ? pickRival() : null, end: null };
    st = E.fromFEN(); flipped = opts.mode === 'bot' && human === 'b';
    data.prefs = { mode: opts.mode, level: opts.level, color: opts.color };
    save(); render(); maybeBot();
  }
  function restore() {
    const g = data.game; if (!g) return false;
    try {
      st = E.fromFEN();
      for (const [from, to, p] of g.moves) E.play(st, { from, to, promo: p || undefined });
      game = { mode: g.mode, level: g.level, human: g.human, rival: g.rival, end: g.end || null };
      flipped = g.mode === 'bot' && g.human === 'b'; sel = -1; endInfo = g.end ? describeEnd(g.end) : null;
      return true;
    } catch (e) { data.game = null; return false; }
  }
  const humanTurn = () => game && !game.end && (game.mode === 'two' || st.turn === game.human);
  function sideName(c) {
    if (game.mode === 'two') return c === 'w' ? 'Jugador 1' : 'Jugador 2';
    return c === game.human ? 'Tú' : (game.rival && game.rival.name) || 'Rival automático';
  }
  function describeEnd(end) {
    const R = { mate: 'Jaque mate', ahogado: 'Tablas por rey ahogado', material: 'Tablas: no queda material para dar mate', '50': 'Tablas por la regla de los 50 movimientos', repeticion: 'Tablas por triple repetición', rendicion: 'Abandono' };
    let title;
    if (end.winner) {
      if (game.mode === 'two') title = end.winner === 'w' ? 'Gana el Jugador 1 (blancas)' : 'Gana el Jugador 2 (negras)';
      else title = end.winner === game.human ? '¡Has ganado!' : 'Gana ' + sideName(end.winner);
    } else title = 'Tablas';
    return { title, why: R[end.reason] || '' };
  }
  function finish(end) {
    game.end = end; endInfo = describeEnd(end);
    if (game.mode === 'bot') { const k = !end.winner ? 'd' : end.winner === game.human ? 'w' : 'l'; data.stats[k] = (data.stats[k] || 0) + 1; }
    save(); sfx('end');
  }
  function afterMove(m) {
    const s = E.status(st);
    sfx(s.over ? 'end' : s.check ? 'check' : m.cap ? 'capture' : 'move');
    if (s.over) finish({ reason: s.reason, winner: s.winner || null });
    else save();
    animFrom = m; render(); animFrom = null;
    maybeBot();
  }
  function doMove(m) {
    if (!game || game.end) return;
    const real = E.play(st, m); sel = -1; afterMove(real);
  }
  function maybeBot() {
    if (!game || game.end || game.mode !== 'bot' || st.turn === game.human || !isOpen()) return;
    thinking = true; paintPlayers(); paintStatus();
    clearTimeout(botTimer);
    botTimer = setTimeout(() => {
      if (!isOpen() || !game || game.end || st.turn === game.human) { thinking = false; return; }
      const r = E.bestMove(st, game.level, { timeMs: game.level === 3 ? 1200 : game.level === 2 ? 500 : 150 });
      thinking = false;
      if (r && r.move) { const real = E.play(st, r.move); afterMove(real); }
    }, 320);
  }
  function undo() {
    if (!game || !st.moves.length) return;
    clearTimeout(botTimer); thinking = false; promo = null;
    if (game.end) {
      const wasResign = game.end.reason === 'rendicion';
      if (game.mode === 'bot') { const k = !game.end.winner ? 'd' : game.end.winner === game.human ? 'w' : 'l'; data.stats[k] = Math.max(0, (data.stats[k] || 0) - 1); }
      game.end = null; endInfo = null;
      if (wasResign) { sel = -1; save(); render(); maybeBot(); return; }   // deshacer el abandono no retira jugadas
    }
    if (game.mode === 'bot') { E.takeBack(st); while (st.moves.length && st.turn !== game.human) E.takeBack(st); }
    else E.takeBack(st);
    sel = -1; save(); render(); maybeBot();
  }
  function resign(b) {
    if (!game || game.end) return;
    if (!resignArmed) { resignArmed = true; b.textContent = '¿Seguro?'; b.classList.add('warn'); setTimeout(() => { resignArmed = false; if (b.isConnected) { b.textContent = 'Rendirse'; b.classList.remove('warn'); } }, 3000); return; }
    resignArmed = false; clearTimeout(botTimer); thinking = false;
    const loser = game.mode === 'bot' ? game.human : st.turn;
    finish({ reason: 'rendicion', winner: loser === 'w' ? 'b' : 'w' });
    render();
  }

  /* ---------- pintar ---------- */
  const view = s => { const r = s >> 3, f = s & 7; return flipped ? [7 - r, 7 - f] : [r, f]; };
  function legalFrom(s) { return E.legal(st).filter(m => m.from === s); }
  function render() {
    if (!root || !st) return;
    const board = root.querySelector('.ch-board'), pcs = root.querySelector('.ch-pieces');
    const last = st.moves[st.moves.length - 1];
    const targets = sel >= 0 ? legalFrom(sel) : [];
    const chk = E.inCheck(st) ? st.b.indexOf(st.turn === 'w' ? 'K' : 'k') : -1;
    let html = '';
    for (let vr = 0; vr < 8; vr++) for (let vf = 0; vf < 8; vf++) {
      const s = flipped ? (7 - vr) * 8 + (7 - vf) : vr * 8 + vf, dark = ((s >> 3) + (s & 7)) % 2 === 1;
      const cls = ['ch-sq']; if (dark) cls.push('dk');
      if (last && (s === last.from || s === last.to)) cls.push('last');
      if (s === sel) cls.push('sel');
      if (s === chk) cls.push('chk');
      const t = targets.find(m => m.to === s); if (t) cls.push(st.b[s] || t.ep ? 'cap' : 'mv');
      let lab = '';
      if (vr === 7) lab += '<i class="f">' + 'abcdefgh'[s & 7] + '</i>';
      if (vf === 0) lab += '<i class="r">' + (8 - (s >> 3)) + '</i>';
      html += '<div class="' + cls.join(' ') + '" data-s="' + s + '">' + lab + '</div>';
    }
    board.innerHTML = html;
    let ph = '';
    for (let s = 0; s < 64; s++) {
      const p = st.b[s]; if (!p) continue;
      let [vr, vf] = view(s);
      let from = '';
      if (animFrom && s === animFrom.to) { const [ar, af] = view(animFrom.from); from = ' data-fr="' + ar + '" data-ff="' + af + '"'; }
      const nm = NAMES[p.toUpperCase()] + (p === p.toUpperCase() ? ' blanco' : ' negro');
      ph += '<div class="ch-pc" data-s="' + s + '" role="img" aria-label="' + nm + ' en ' + E.sqName(s) + '" style="transform:translate(' + vf * 100 + '%,' + vr * 100 + '%)"' + from + '>' + pieceSVG(p) + '</div>';
    }
    pcs.innerHTML = ph;
    // animación: la pieza movida sale de su casilla de origen
    const moved = pcs.querySelector('[data-fr]');
    if (moved) {
      const fr = moved.dataset.fr, ff = moved.dataset.ff, target = moved.style.transform;
      moved.style.transition = 'none'; moved.style.transform = 'translate(' + ff * 100 + '%,' + fr * 100 + '%)';
      void moved.offsetWidth; moved.style.transition = ''; moved.style.transform = target;
    }
    paintPlayers(); paintStatus(); paintMoves(); paintCtrl(); paintStats();
    const pr = root.querySelector('.ch-promo');
    if (promo) { pr.hidden = false; pr.innerHTML = '<div class="ch-pbox"><p>Elige la pieza de coronación</p></div>'; const box = pr.firstElementChild; const w = st.turn === 'w'; for (const t of ['Q', 'R', 'B', 'N']) { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', 'Coronar ' + NAMES[t]); b.innerHTML = pieceSVG(w ? t : t.toLowerCase()); b.onclick = () => { const m = promo; promo = null; doMove({ from: m.from, to: m.to, promo: t }); }; box.append(b); } const c = document.createElement('div'); c.style.marginTop = '6px'; const x = document.createElement('button'); x.type = 'button'; x.className = 'ch-b'; x.style.cssText = 'width:auto;height:auto;min-width:0;min-height:0;padding:6px 12px;background:rgba(0,0,0,.35)'; x.textContent = 'Cancelar'; x.onclick = () => { promo = null; render(); }; c.append(x); box.append(c); setTimeout(() => { const f = box.querySelector('button'); if (f) f.focus(); }, 20); }
    else { pr.hidden = true; pr.innerHTML = ''; }
  }
  function material(color) {
    // piezas que le faltan al rival = capturadas por "color"
    const start = { P: 8, N: 2, B: 2, R: 2, Q: 1 }, cnt = { P: 0, N: 0, B: 0, R: 0, Q: 0 }, opp = color === 'w' ? 'b' : 'w';
    for (const p of st.b) if (p && E.colorOf(p) === opp && p.toUpperCase() !== 'K') cnt[p.toUpperCase()]++;
    const out = []; for (const t of ['Q', 'R', 'B', 'N', 'P']) for (let i = Math.max(0, start[t] - cnt[t]); i > 0; i--) out.push(opp === 'w' ? t : t.toLowerCase());
    return out;
  }
  const VALS = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };
  function score(color) { let v = 0; for (const p of st.b) if (p) v += (E.colorOf(p) === color ? 1 : -1) * VALS[p.toUpperCase()]; return v; }
  function avatar(color) {
    try {
      if (game.mode === 'bot' && color !== game.human) { const a = agentById(game.rival && game.rival.id); if (a && typeof avatarEl === 'function') return avatarEl(a, 34); }
      if (game.mode === 'bot' && color === game.human && typeof avatarCanvas === 'function' && typeof PLAYER_LOOK !== 'undefined') { const c = avatarCanvas(Object.assign({ bg: '#344c3d' }, PLAYER_LOOK), 40); c.className = 'av'; return c; }
    } catch (e) { }
    const s = el('<span class="av"></span>'); s.style.background = color === 'w' ? '#f8f1e5' : '#2b231e'; s.style.color = color === 'w' ? '#3a2c22' : '#efe5d5'; s.textContent = color === 'w' ? 'B' : 'N'; return s;
  }
  function paintPlayers() {
    if (!game) return;
    const bottom = flipped ? 'b' : 'w', top = bottom === 'w' ? 'b' : 'w';
    for (const [side, color] of [['top', top], ['bottom', bottom]]) {
      const box = root.querySelector('.ch-player[data-side="' + side + '"]'); box.innerHTML = '';
      box.classList.toggle('turn', !game.end && st.turn === color);
      box.append(avatar(color));
      const who = el('<div class="who"><span class="nm"></span><span class="sub"></span></div>');
      who.querySelector('.nm').textContent = sideName(color);
      const isBot = game.mode === 'bot' && color !== game.human;
      who.querySelector('.sub').textContent = (color === 'w' ? 'Blancas' : 'Negras') + (isBot ? ' · rival automático (' + LEVELS.find(l => l[0] === game.level)[1].toLowerCase() + ')' : '');
      if (isBot && thinking && st.turn === color) { const t = el('<span class="think">Pensando…</span>'); who.querySelector('.sub').replaceWith(t); }
      box.append(who);
      const cap = el('<div class="ch-capt"></div>');
      for (const p of material(color)) cap.insertAdjacentHTML('beforeend', pieceSVG(p));
      const sc = score(color); if (sc > 0) cap.insertAdjacentHTML('beforeend', '<em>+' + sc + '</em>');
      box.append(cap);
    }
  }
  function paintStatus() {
    const box = root.querySelector('.ch-status'); box.classList.toggle('end', !!(game && game.end));
    if (!game) { box.textContent = ''; return; }
    if (game.end) { box.innerHTML = ''; box.append(document.createTextNode(endInfo.title)); const s = document.createElement('small'); s.textContent = endInfo.why + (endInfo.why ? ' · ' : '') + 'Pulsa «Nueva» para jugar otra.'; box.append(s); return; }
    const chk = E.inCheck(st);
    let t;
    if (game.mode === 'two') t = (st.turn === 'w' ? 'Juegan blancas' : 'Juegan negras');
    else t = st.turn === game.human ? 'Tu turno' : (thinking ? sideName(st.turn) + ' está pensando…' : 'Turno de ' + sideName(st.turn));
    box.innerHTML = ''; box.append(document.createTextNode(t + (chk ? ' · ¡Jaque!' : '')));
    const s = document.createElement('small');
    s.textContent = humanTurn() ? 'Arrastra una pieza o tócala y elige la casilla.' : 'Espera a que mueva el rival.';
    box.append(s);
  }
  function paintMoves() {
    const ol = root.querySelector('.ch-moves'); ol.innerHTML = '';
    if (!st.moves.length) { ol.innerHTML = '<li class="empty">Aún no hay movimientos.</li>'; return; }
    st.moves.forEach((m, i) => {
      if (i % 2 === 0) { const n = document.createElement('li'); n.className = 'n'; n.textContent = (i / 2 + 1) + '.'; ol.append(n); }
      const li = document.createElement('li'); li.className = 'm' + (i === st.moves.length - 1 ? ' cur' : ''); li.textContent = m.san; ol.append(li);
    });
    if (st.moves.length % 2 === 1 && innerWidth > 760) ol.append(document.createElement('li'));
    const cur = ol.querySelector('.cur'); if (cur) { if (innerWidth <= 760) ol.scrollLeft = ol.scrollWidth; else ol.scrollTop = ol.scrollHeight; }
  }
  function paintCtrl() {
    root.querySelector('[data-a="undo"]').disabled = !st.moves.length || (game.mode === 'bot' && !st.moves.some(m => E.colorOf(m.piece) === game.human));
    const r = root.querySelector('[data-a="resign"]'); r.disabled = !!game.end || !st.moves.length; if (!resignArmed) { r.textContent = 'Rendirse'; r.classList.remove('warn'); }
  }
  function paintStats() { const s = root.querySelector('.ch-stat'); const d = data.stats; s.innerHTML = 'Ganadas <b>' + (d.w || 0) + '</b> · Tablas <b>' + (d.d || 0) + '</b> · Perdidas <b>' + (d.l || 0) + '</b>'; }

  /* ---------- tablero: tocar y arrastrar ---------- */
  function squareAt(e) {
    const r = root.querySelector('.ch-boardwrap').getBoundingClientRect();
    const vf = Math.floor((e.clientX - r.left) / r.width * 8), vr = Math.floor((e.clientY - r.top) / r.height * 8);
    if (vf < 0 || vf > 7 || vr < 0 || vr > 7) return -1;
    return flipped ? (7 - vr) * 8 + (7 - vf) : vr * 8 + vf;
  }
  function tryMove(from, to) {
    const ms = E.legal(st).filter(m => m.from === from && m.to === to);
    if (!ms.length) return false;
    if (ms[0].promo) { promo = { from, to }; sel = -1; render(); return true; }
    doMove({ from, to }); return true;
  }
  function onDown(e) {
    if (!humanTurn() || promo || e.button > 0) return;
    const s = squareAt(e); if (s < 0) return;
    const p = st.b[s];
    if (sel >= 0 && s !== sel && (!p || E.colorOf(p) !== st.turn)) { if (tryMove(sel, s)) return; sel = -1; render(); return; }
    if (p && E.colorOf(p) === st.turn) {
      const was = sel === s; sel = s; if (!was) render();
      const pc = root.querySelector('.ch-pc[data-s="' + s + '"]');
      drag = { s, pc, x: e.clientX, y: e.clientY, moved: false, was, id: e.pointerId };
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) { }
      e.preventDefault();
    }
  }
  function onMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true;
    const r = root.querySelector('.ch-boardwrap').getBoundingClientRect(), size = r.width / 8;
    const px = e.clientX - r.left - size / 2, py = e.clientY - r.top - size / 2;
    drag.pc.classList.add('drag'); drag.pc.style.transform = 'translate(' + px + 'px,' + py + 'px)';
    const over = squareAt(e); root.querySelectorAll('.ch-sq.hov').forEach(x => x.classList.remove('hov'));
    if (over >= 0) { const q = root.querySelector('.ch-sq[data-s="' + over + '"]'); if (q && (q.classList.contains('mv') || q.classList.contains('cap'))) q.classList.add('hov'); }
  }
  function onUp(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    if (d.moved) {
      const to = squareAt(e);
      if (to >= 0 && to !== d.s && tryMove(d.s, to)) return;
      render(); return;
    }
    if (d.was) { sel = -1; render(); }
  }
  function cancelDrag() { if (drag) { drag = null; render(); } }

  /* ---------- nueva partida ---------- */
  function setup() {
    const box = root.querySelector('.ch-setup'), p = data.prefs || { mode: 'bot', level: 2, color: 'w' };
    const radio = (name, items, cur) => '<div class="ch-seg">' + items.map(([v, l]) => '<label><input type="radio" name="' + name + '" value="' + v + '"' + (String(v) === String(cur) ? ' checked' : '') + '><span>' + l + '</span></label>').join('') + '</div>';
    box.innerHTML = '<div class="ch-card" role="dialog" aria-label="Nueva partida"><h2>Nueva partida</h2><p>Juega contra el rival automático o con otra persona en este mismo equipo.</p>' +
      '<fieldset><legend>Modo</legend>' + radio('mode', [['bot', 'Contra el rival automático'], ['two', 'Dos jugadores']], p.mode) + '</fieldset>' +
      '<fieldset class="ch-lv"><legend>Nivel del rival</legend>' + radio('level', LEVELS, p.level) + '</fieldset>' +
      '<fieldset class="ch-col"><legend>Tus piezas</legend>' + radio('color', [['w', 'Blancas'], ['b', 'Negras'], ['r', 'Al azar']], p.color) + '</fieldset>' +
      '<div class="row">' + (game ? '<button class="ch-b" type="button" data-x="cancel">Cancelar</button>' : '') + '<button class="ch-b pri" type="button" data-x="go">Empezar</button></div>' +
      '<div class="ch-note">El rival automático es un programa de ajedrez que funciona en tu navegador: no usa la IA ni consume llamadas.</div></div>';
    const sync = () => { const two = box.querySelector('input[name="mode"]:checked').value === 'two'; box.querySelector('.ch-lv').hidden = two; box.querySelector('.ch-col').hidden = two; };
    box.querySelectorAll('input[name="mode"]').forEach(i => i.onchange = sync); sync();
    box.querySelector('[data-x="go"]').onclick = () => { const v = n => box.querySelector('input[name="' + n + '"]:checked').value; box.hidden = true; start({ mode: v('mode'), level: +v('level'), color: v('color') }); };
    const c = box.querySelector('[data-x="cancel"]'); if (c) c.onclick = () => { box.hidden = true; maybeBot(); };
    clearTimeout(botTimer); thinking = false;
    box.hidden = false; setTimeout(() => box.querySelector('[data-x="go"]').focus(), 30);
  }

  function onKey(e) {
    if (!isOpen()) return;
    if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      const box = root.querySelector('.ch-setup');
      if (promo) { promo = null; render(); }
      else if (!box.hidden && game) { box.hidden = true; maybeBot(); }
      else close();
      return;
    }
    const tg = e.target;
    if (tg && /INPUT|TEXTAREA|SELECT/.test(tg.tagName) && tg.type !== 'radio') return;
    // el teclado es del tablero mientras la sala está abierta (no mueve al personaje)
    e.stopPropagation();
  }

  function open() {
    const r = ensure();
    try { Games.opened('chess'); } catch (e) { }
    r.classList.add('open');
    fit();
    if (!game && !restore()) { st = E.fromFEN(); game = { mode: 'bot', level: (data.prefs && data.prefs.level) || 2, human: 'w', rival: pickRival(), end: null }; render(); setup(); }
    else { render(); maybeBot(); }
    setTimeout(() => { if (!r.contains(document.activeElement)) { const b = r.querySelector('.ch-setup:not([hidden]) [data-x="go"]') || r.querySelector('[data-a="close"]'); if (b) b.focus(); } }, 40);
  }
  function close() {
    if (!root) return;
    clearTimeout(botTimer); thinking = false; drag = null;
    const was = root.classList.contains('open');
    root.classList.remove('open');
    if (was) try { Games.closed('chess'); } catch (e) { }
  }
  const isOpen = () => !!(root && root.classList.contains('open'));
  return { open, close, isOpen, get state() { return st; }, get game() { return game; } };
})();
