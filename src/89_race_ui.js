/* ============================================================
   LA CUEVA · Simulador de carreras (interfaz)
   Dos puestos: una persona contra el piloto automático o dos personas en
   el mismo equipo (pantalla partida). Un coche, un circuito. Vista 3D si
   el equipo tiene aceleración gráfica; si no, vista cenital en 2D.
   Teclado, mando y controles táctiles. No llama a la IA ni escribe en la
   base de datos: los récords se guardan en este navegador.
   ============================================================ */
const RaceUI = (() => {
  const E = RaceEngine;
  const KEY = 'lc_race_v1';
  const COLORS = ['#c94f3a', '#344c3d'];
  const LEVELS = [[.8, 'Fácil'], [.9, 'Medio'], [.98, 'Difícil']];
  const el = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  let root = null, stage = null, canvas = null, rnd = null, track = null, race = null, demo = null, cfg = null, raf = 0, last = 0, acc = 0, paused = false, results = false, hud = [], frameN = 0;
  const keys = new Set(), touch = [{}, {}];
  let data = load(), muted = false, snd = null;

  function load() {
    try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d && d.prefs) return d; } catch (e) { }
    return { prefs: { mode: 'bot', level: .9, laps: 3 }, bestLap: null, best: {}, wins: 0, races: 0 };
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { } }
  const fmt = E.fmtTime;

  /* ---------- sonido: motor sintetizado y avisos ---------- */
  function audioInit() {
    if (snd || muted) return snd;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)(), master = ctx.createGain(); master.gain.value = .5; master.connect(ctx.destination);
      const engines = [0, 1].map(() => { const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 700; g.gain.value = 0; o.connect(f); o2.connect(f); f.connect(g); g.connect(master); o.start(); o2.start(); return { o, o2, f, g }; });
      snd = { ctx, master, engines, lastHit: 0 };
    } catch (e) { snd = null; }
    return snd;
  }
  function beep(f, len, vol, type) { if (muted || !snd) return; try { const t = snd.ctx.currentTime, o = snd.ctx.createOscillator(), g = snd.ctx.createGain(); o.type = type || 'sine'; o.frequency.value = f; g.gain.setValueAtTime(vol || .12, t); g.gain.exponentialRampToValueAtTime(.001, t + len); o.connect(g); g.connect(snd.master); o.start(t); o.stop(t + len + .02); } catch (e) { } }
  function thud(power) { if (muted || !snd) return; const now = performance.now(); if (now - snd.lastHit < 140) return; snd.lastHit = now; try { const t = snd.ctx.currentTime, len = .18, b = snd.ctx.createBuffer(1, snd.ctx.sampleRate * len, snd.ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3); const s = snd.ctx.createBufferSource(), g = snd.ctx.createGain(), f = snd.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500; g.gain.value = .25 * power + .05; s.buffer = b; s.connect(f); f.connect(g); g.connect(snd.master); s.start(t); } catch (e) { } }
  function engineSound() {
    if (!snd) return;
    const t = snd.ctx.currentTime;
    race && race.cars.forEach((c, i) => {
      const e = snd.engines[i]; if (!e) return;
      const on = !muted && !paused && !results && isOpen() && (!c.bot || race.cars.length === 1 || cfg.mode === 'bot');
      // marchas simuladas: el tono sube en cada marcha y baja al cambiar
      const v = Math.abs(c.vF || 0), gear = Math.min(5, Math.floor(v / 13)), rpm = (v - gear * 13) / 13;
      const f = 55 + gear * 9 + rpm * 70 + (c.throttle || 0) * 8;
      e.o.frequency.setTargetAtTime(f, t, .05); e.o2.frequency.setTargetAtTime(f * .5, t, .05);
      e.f.frequency.setTargetAtTime(400 + (c.throttle || 0) * 900 + v * 10, t, .08);
      const vol = on ? (c.bot ? .018 : .045) * (.55 + (c.throttle || 0) * .45) : 0;
      e.g.gain.setTargetAtTime(vol, t, .08);
    });
  }
  function silence() { if (!snd) return; const t = snd.ctx.currentTime; for (const e of snd.engines) e.g.gain.setTargetAtTime(0, t, .05); }

  /* ---------- estilos ---------- */
  const CSS = `
#race{position:fixed;inset:0;z-index:80;display:none;flex-direction:column;color:#efe5d5;font-family:var(--f-body);background:#14100d;height:var(--app-height,100vh);top:var(--viewport-top,0px);padding:env(safe-area-inset-top,0) env(safe-area-inset-right,0) env(safe-area-inset-bottom,0) env(safe-area-inset-left,0)}
#race.open{display:flex}
#race *{box-sizing:border-box}
#race button{font:inherit;cursor:pointer}
.rc-top{display:flex;align-items:center;gap:10px;padding:10px 14px;background:linear-gradient(#2a1d16,#1e1511);border-bottom:2px solid #8f6e3e;box-shadow:0 4px 18px rgba(0,0,0,.5);z-index:3}
.rc-title{display:flex;flex-direction:column;line-height:1.1;margin-right:auto;min-width:0}
.rc-title b{font-family:var(--f-display);font-size:18px;color:#f1d9a0}
.rc-title small{color:#bfa98a;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rc-stat{background:rgba(0,0,0,.35);border:1px solid rgba(201,169,106,.35);border-radius:999px;padding:5px 11px;font-size:13px;color:#e9dcc6;white-space:nowrap}
.rc-stat b{color:#f1d9a0;font-variant-numeric:tabular-nums}
.rc-ib{width:38px;height:38px;border-radius:10px;border:1px solid rgba(201,169,106,.35);background:rgba(0,0,0,.35);color:#efe5d5;display:grid;place-items:center;font-size:17px;flex:none}
.rc-ib:hover{background:#344c3d}
.rc-stage{position:relative;flex:1;min-height:0;overflow:hidden;background:#5f8a45;touch-action:none;user-select:none;-webkit-user-select:none}
.rc-stage .rc-cv{position:absolute;inset:0;width:100%;height:100%;display:block}
.rc-hud{position:absolute;pointer-events:none;padding:10px;font-variant-numeric:tabular-nums}
.rc-hud .box{display:inline-flex;flex-direction:column;gap:2px;background:rgba(20,14,10,.72);border:1px solid rgba(201,169,106,.45);border-radius:12px;padding:8px 12px;min-width:120px;backdrop-filter:blur(2px)}
.rc-hud .who{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:700;color:#efe5d5;white-space:nowrap}
.rc-hud .who i{width:10px;height:10px;border-radius:3px;display:inline-block;box-shadow:0 0 0 1.5px #efe5d5}
.rc-hud .pos{font-family:var(--f-display);font-size:26px;line-height:1;color:#f1d9a0}
.rc-hud .pos small{font-size:14px;color:#cdbb9f}
.rc-hud .lap{font-size:13px;color:#e9dcc6}
.rc-hud .t{font-size:13px;color:#cdbb9f}
.rc-hud .spd{position:absolute;right:10px;bottom:10px;text-align:right;background:rgba(20,14,10,.72);border:1px solid rgba(201,169,106,.45);border-radius:12px;padding:6px 12px}
.rc-hud .spd b{font-family:var(--f-display);font-size:30px;line-height:1;color:#fff}
.rc-hud .spd small{display:block;font-size:11px;color:#cdbb9f;letter-spacing:.08em}
.rc-hud .msg{position:absolute;left:50%;top:38%;transform:translate(-50%,-50%);font-family:var(--f-display);font-weight:800;font-size:clamp(18px,3.2vw,34px);color:#fff;text-shadow:0 3px 10px rgba(0,0,0,.7);white-space:nowrap;text-align:center}
.rc-hud .msg small{display:block;font-family:var(--f-body);font-weight:600;font-size:14px;color:#f1d9a0}
.rc-hud .msg.warn{color:#ffd0c4}
.rc-count{position:absolute;left:50%;top:16%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:10px;pointer-events:none;z-index:2}
.rc-count[hidden]{display:none}
.rc-lights{display:flex;gap:8px;background:#151515;border-radius:12px;padding:8px 10px;box-shadow:0 6px 20px rgba(0,0,0,.6),inset 0 0 0 2px #333}
.rc-lights u{width:26px;height:26px;border-radius:50%;background:#3a1210;box-shadow:inset 0 2px 4px rgba(0,0,0,.6)}
.rc-lights u.on{background:radial-gradient(circle at 40% 35%,#ff8a7a,#e12a1a 60%);box-shadow:0 0 14px #ff3b2b}
.rc-lights u.go{background:radial-gradient(circle at 40% 35%,#b7ffb0,#2bbf3a 60%);box-shadow:0 0 14px #46e05a}
.rc-stage.is3d .rc-lights{display:none}
.rc-count b{font-family:var(--f-display);font-size:64px;line-height:1;color:#fff;text-shadow:0 4px 14px rgba(0,0,0,.7)}
.rc-stage .rc-mini{position:absolute;right:10px;top:10px;width:150px;height:120px;display:block;pointer-events:none;background:rgba(20,14,10,.55);border:1px solid rgba(201,169,106,.35);border-radius:10px;z-index:1}
.rc-stage .rc-mini[hidden]{display:none}
.rc-panel{position:absolute;inset:0;z-index:5;display:grid;place-items:center;background:rgba(12,8,6,.66);padding:14px;overflow:auto}
.rc-panel[hidden]{display:none}
.rc-card{width:min(520px,100%);background:linear-gradient(#2c211b,#1b1410);border:1.5px solid #c9a96a;border-radius:16px;padding:20px;box-shadow:0 20px 50px rgba(0,0,0,.6);max-height:100%;overflow:auto}
.rc-card h2{margin:0 0 4px;font-family:var(--f-display);color:#f1d9a0;font-size:22px}
.rc-card p{margin:0 0 14px;color:#cdbb9f;font-size:13.5px}
.rc-card fieldset{border:0;padding:0;margin:0 0 14px}
.rc-card legend{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#c9a96a;margin-bottom:6px}
.rc-seg{display:flex;gap:6px;flex-wrap:wrap}
.rc-seg label{flex:1;min-width:84px}
.rc-seg input{position:absolute;opacity:0;pointer-events:none}
.rc-seg span{display:block;text-align:center;padding:9px 8px;border-radius:10px;border:1px solid rgba(201,169,106,.4);background:rgba(0,0,0,.3);font-size:14px;cursor:pointer}
.rc-seg input:checked+span{background:#344c3d;border-color:#7fa98a;color:#fff;font-weight:600}
.rc-seg input:focus-visible+span{outline:2px solid #f1d27a}
.rc-keys{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:4px 0 14px}
.rc-keys div{background:rgba(0,0,0,.28);border:1px solid rgba(201,169,106,.25);border-radius:10px;padding:8px 10px;font-size:12.5px;color:#d9c9ae}
.rc-keys b{display:flex;align-items:center;gap:6px;color:#efe5d5;font-size:13px;margin-bottom:3px}
.rc-keys i{width:10px;height:10px;border-radius:3px;display:inline-block}
.rc-keys kbd{font:inherit;font-size:11.5px;border:1px solid rgba(239,229,213,.35);border-bottom-width:2px;border-radius:4px;padding:0 4px;color:#efe5d5}
.rc-row{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:6px}
.rc-b{padding:10px 16px;border-radius:10px;border:1px solid rgba(201,169,106,.4);background:rgba(0,0,0,.35);color:#efe5d5;font-weight:600;font-size:14px}
.rc-b:hover{background:#344c3d}
.rc-b.pri{background:#c79a4b;border-color:#9c7430;color:#20160f}
.rc-b.pri:hover{background:#d6ab5b}
.rc-res{width:100%;border-collapse:collapse;margin:6px 0 12px;font-variant-numeric:tabular-nums;font-size:14px}
.rc-res th{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#c9a96a;text-align:left;padding:4px 6px}
.rc-res td{padding:8px 6px;border-top:1px solid rgba(201,169,106,.2)}
.rc-res tr.win td{color:#f6e4b8;font-weight:700}
.rc-res i{width:10px;height:10px;border-radius:3px;display:inline-block;margin-right:6px}
.rc-note{font-size:12px;color:#a8957a;margin-top:10px}
.rc-touch{position:absolute;left:0;right:0;bottom:0;display:none;justify-content:space-between;align-items:flex-end;padding:10px 10px calc(10px + env(safe-area-inset-bottom,0px));pointer-events:none;z-index:4}
.rc-touch.show{display:flex}
.rc-pad{display:grid;grid-template-columns:repeat(2,64px);gap:8px;pointer-events:auto}
.rc-pad button{height:64px;border-radius:16px;border:1.5px solid rgba(239,229,213,.5);background:rgba(20,14,10,.55);color:#fff;font-size:22px;font-weight:700;touch-action:none;display:grid;place-items:center}
.rc-pad button.on{background:rgba(201,169,106,.75);color:#20160f}
.rc-pad button small{font-size:11px;font-weight:700;letter-spacing:.04em}
.rc-pad .tag{grid-column:1/-1;text-align:center;font-size:11px;font-weight:700;color:#fff;text-shadow:0 1px 3px #000;display:flex;align-items:center;justify-content:center;gap:5px}
.rc-pad .tag i{width:9px;height:9px;border-radius:2px;display:inline-block}
.rc-touch.two .rc-pad{grid-template-columns:repeat(2,54px)}
.rc-touch.two .rc-pad button{height:54px}
@media (max-width:760px){
  .rc-top{padding:8px 10px;gap:8px}
  .rc-title b{font-size:16px}
  .rc-hide-m{display:none}
  .rc-hud{padding:6px}
  .rc-hud .box{min-width:0;padding:6px 9px}
  .rc-hud .pos{font-size:20px}
  .rc-hud .spd{bottom:auto;top:6px;right:6px;padding:4px 8px}
  .rc-hud .spd b{font-size:20px}
  .rc-stage .rc-mini{width:110px;height:88px;top:auto;bottom:calc(150px + env(safe-area-inset-bottom,0px));right:8px}
  .rc-count b{font-size:44px}
  .rc-lights u{width:20px;height:20px}
}`;

  /* ---------- montaje ---------- */
  function ensure() {
    if (root) return root;
    const s = document.createElement('style'); s.id = 'rc-css'; s.textContent = CSS; document.head.append(s);
    root = el('<div id="race" role="dialog" aria-modal="true" aria-label="Simulador de carreras"></div>');
    root.innerHTML = `
<header class="rc-top"><div class="rc-title"><b>🏁 Simulador de carreras</b><small>Circuito La Cueva Ring · dos puestos</small></div>
  <span class="rc-stat rc-hide-m" title="Mejor vuelta en este navegador">Mejor vuelta <b data-k="best">—</b></span>
  <button class="rc-ib" type="button" data-a="pause" aria-label="Pausa" title="Pausa (P)">⏸</button>
  <button class="rc-ib" type="button" data-a="sound"></button>
  <button class="rc-ib" type="button" data-a="close" aria-label="Salir del simulador" title="Salir (Esc)">✕</button></header>
<div class="rc-stage"><canvas class="rc-cv" aria-label="Vista de la carrera"></canvas>
  <canvas class="rc-mini" aria-hidden="true"></canvas>
  <div class="rc-count" hidden><div class="rc-lights"><u></u><u></u><u></u></div><b></b></div>
  <div class="rc-touch"></div>
  <div class="rc-panel" hidden></div>
</div>`;
    document.body.append(root);
    stage = root.querySelector('.rc-stage'); canvas = stage.querySelector('canvas');
    root.addEventListener('click', e => {
      const b = e.target.closest('[data-a]'); if (!b || !root.contains(b)) return;
      const a = b.dataset.a;
      if (a === 'close') close();
      else if (a === 'sound') { muted = !muted; if (!muted) audioInit(); paintSound(); if (muted) silence(); }
      else if (a === 'pause') { if (race && !results) { if (paused) resume(); else pause(); } }
    });
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', () => keys.clear());
    window.addEventListener('resize', () => { if (isOpen()) layout(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && isOpen() && race && !paused && !results && race.phase !== 'done') pause(); });
    paintSound();
    return root;
  }
  function paintSound() { const b = root.querySelector('[data-a="sound"]'); b.textContent = muted ? '🔇' : '🔊'; b.setAttribute('aria-label', muted ? 'Activar sonido' : 'Silenciar'); }
  function paintBest() { root.querySelector('[data-k="best"]').textContent = data.bestLap ? fmt(data.bestLap) : '—'; }

  /* ---------- vista: 3D si hay aceleración gráfica, si no 2D ---------- */
  function makeRenderer() {
    if (rnd) return;
    // el lienzo se rehace para poder cambiar de contexto (webgl ↔ 2d)
    const fresh = document.createElement('canvas'); fresh.className = 'rc-cv'; fresh.setAttribute('aria-label', 'Vista de la carrera'); canvas.replaceWith(fresh); canvas = fresh;
    try { if (window.LC_RACE3D) rnd = window.LC_RACE3D.create(canvas, track, { colors: COLORS }); } catch (e) { console.warn('Vista 3D de carreras no disponible:', e); rnd = null; }
    if (!rnd) { const fb = document.createElement('canvas'); fb.className = 'rc-cv'; fb.setAttribute('aria-label', 'Vista de la carrera'); canvas.replaceWith(fb); canvas = fb; rnd = Flat.create(canvas, track); }
    canvas.dataset.renderer = rnd.kind; stage.classList.toggle('is3d', rnd.kind === '3d');
  }
  function dropRenderer() { if (rnd) { try { rnd.dispose(); } catch (e) { } rnd = null; } }
  function views() {
    const W = stage.clientWidth, H = stage.clientHeight;
    if (!race) return demo ? [{ car: 0, x: 0, y: 0, w: W, h: H }] : [];
    const humans = race.cars.map((c, i) => i).filter(i => !race.cars[i].bot);
    if (humans.length < 2) return [{ car: humans[0] || 0, x: 0, y: 0, w: W, h: H }];
    if (W >= H) return [{ car: humans[0], x: 0, y: 0, w: Math.floor(W / 2) - 1, h: H }, { car: humans[1], x: Math.ceil(W / 2) + 1, y: 0, w: Math.floor(W / 2) - 1, h: H }];
    return [{ car: humans[0], x: 0, y: 0, w: W, h: Math.floor(H / 2) - 1 }, { car: humans[1], x: 0, y: Math.ceil(H / 2) + 1, w: W, h: Math.floor(H / 2) - 1 }];
  }
  function layout() {
    if (!stage || !rnd) return;
    const W = stage.clientWidth, H = stage.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, rnd.kind === '3d' ? 1.5 : 2);
    rnd.resize(W, H, dpr);
    stage.querySelectorAll('.rc-hud').forEach(n => n.remove()); hud = [];
    for (const v of (race ? views() : [])) {
      const c = race.cars[v.car];
      const h = el('<div class="rc-hud"><div class="box"><span class="who"><i></i><span></span></span><span class="pos"></span><span class="lap"></span><span class="t"></span></div><div class="spd"><b>0</b><small>KM/H</small></div><div class="msg"></div></div>');
      Object.assign(h.style, { left: v.x + 'px', top: v.y + 'px', width: v.w + 'px', height: v.h + 'px' });
      h.querySelector('.who i').style.background = c.color; h.querySelector('.who span').textContent = c.name;
      stage.insertBefore(h, stage.querySelector('.rc-count'));
      hud.push({ el: h, car: v.car, pos: h.querySelector('.pos'), lap: h.querySelector('.lap'), t: h.querySelector('.t'), spd: h.querySelector('.spd b'), msg: h.querySelector('.msg'), msgUntil: 0, sticky: false });
    }
    // el minimapa solo cabe con una vista; con dos, cada mitad ya muestra la posición
    const mini = stage.querySelector('.rc-mini'); mini.hidden = views().length > 1 && W < 900;
    paintTouch();
  }
  function paintTouch() {
    const box = stage.querySelector('.rc-touch');
    const touchy = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    box.classList.toggle('show', !!(touchy && race && !results));
    if (!touchy || !race) { box.innerHTML = ''; return; }
    const humans = race.cars.map((c, i) => i).filter(i => !race.cars[i].bot);
    box.classList.toggle('two', humans.length > 1);
    box.innerHTML = '';
    const btn = (p, k, label, aria) => { const b = el('<button type="button"></button>'); b.innerHTML = label; b.setAttribute('aria-label', aria); b.dataset.p = p; b.dataset.k = k; return b; };
    if (humans.length === 1) {
      const L = el('<div class="rc-pad"></div>'), R = el('<div class="rc-pad"></div>');
      L.append(btn(0, 'l', '◀', 'Girar a la izquierda'), btn(0, 'r', '▶', 'Girar a la derecha'));
      R.append(btn(0, 'b', '<small>FRENO</small>', 'Frenar'), btn(0, 'g', '<small>GAS</small>', 'Acelerar'));
      box.append(L, R);
    } else {
      humans.forEach((ci, n) => {
        const P = el('<div class="rc-pad"><span class="tag"><i></i></span></div>'); P.querySelector('i').style.background = race.cars[ci].color; P.querySelector('.tag').append(race.cars[ci].name);
        P.append(btn(n, 'l', '◀', 'Girar a la izquierda'), btn(n, 'r', '▶', 'Girar a la derecha'), btn(n, 'b', '<small>FRENO</small>', 'Frenar'), btn(n, 'g', '<small>GAS</small>', 'Acelerar'));
        box.append(P);
      });
    }
    const set = (b, on) => { touch[+b.dataset.p][b.dataset.k] = on; b.classList.toggle('on', on); };
    box.querySelectorAll('button').forEach(b => {
      b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (err) { } set(b, true); if (!muted) audioInit(); });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => set(b, false));
      b.addEventListener('contextmenu', e => e.preventDefault());
    });
  }

  /* ---------- mandos ---------- */
  const P1 = { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'] };
  const P2 = { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'] };
  function inputFor(n, solo) {
    const has = list => list.some(k => keys.has(k)), m = n === 0 ? P1 : P2;
    const dir = d => has(m[d]) || (solo && n === 0 && has(P2[d]));   // en solitario, también las flechas
    let up = dir('up'), down = dir('down'), left = dir('left'), right = dir('right');
    const t = touch[n] || {};
    up = up || !!t.g; down = down || !!t.b; left = left || !!t.l; right = right || !!t.r;
    let steer = (right ? 1 : 0) - (left ? 1 : 0), throttle = up ? 1 : 0, brake = down ? 1 : 0;
    // mando de consola (si hay uno conectado por puesto)
    try {
      const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
      const pad = pads[n];
      if (pad) {
        const ax = pad.axes[0] || 0; if (Math.abs(ax) > .15) steer = Math.max(-1, Math.min(1, ax * 1.15));
        const bv = i => (pad.buttons[i] ? (pad.buttons[i].value || (pad.buttons[i].pressed ? 1 : 0)) : 0);
        throttle = Math.max(throttle, bv(7), bv(0)); brake = Math.max(brake, bv(6), bv(1));
      }
    } catch (e) { }
    return { steer, throttle, brake };
  }
  const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
  function onKey(e) {
    if (!isOpen()) return;
    const tg = e.target, typing = tg && /INPUT|TEXTAREA|SELECT/.test(tg.tagName) && tg.type !== 'radio';
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (race && !paused && !results && race.phase !== 'done') pause(); else close(); return; }
    if (typing) return;
    e.stopPropagation();   // el teclado es del simulador (no mueve al personaje de la oficina)
    if (GAME_KEYS.has(e.code)) { e.preventDefault(); keys.add(e.code); if (!muted) audioInit(); }
    else if ((e.key === 'p' || e.key === 'P') && race && !results) { e.preventDefault(); if (paused) resume(); else pause(); }
  }
  function onKeyUp(e) { if (!isOpen()) return; keys.delete(e.code); if (GAME_KEYS.has(e.code)) e.stopPropagation(); }

  /* ---------- carrera ---------- */
  function pickRival() {
    let pool = [];
    try { pool = (typeof Roster !== 'undefined' ? Roster.enabled() : []).filter(a => a.id !== 'daniel'); } catch (e) { }
    const a = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
    return a ? a.name : 'Piloto automático';
  }
  function start(c) {
    cfg = Object.assign({}, c); data.prefs = { mode: c.mode, level: c.level, laps: c.laps }; save();
    track = track || E.buildTrack();
    const players = c.mode === 'two'
      ? [{ id: 'p1', name: 'Jugador 1', color: COLORS[0] }, { id: 'p2', name: 'Jugador 2', color: COLORS[1] }]
      : [{ id: 'p1', name: 'Tú', color: COLORS[0] }, { id: 'bot', name: pickRival(), color: COLORS[1], bot: true, skill: c.level }];
    race = E.createRace({ laps: c.laps, players, track }); demo = null;
    results = false; paused = false; acc = 0; last = 0;
    root.querySelector('.rc-title small').textContent = 'Circuito La Cueva Ring · ' + c.laps + (c.laps === 1 ? ' vuelta' : ' vueltas') + (c.mode === 'two' ? ' · dos jugadores' : ' · contra el piloto automático');
    hidePanel(); makeRenderer(); layout(); keys.clear(); touch[0] = {}; touch[1] = {};
    if (!muted) audioInit();
    countdownPaint();
  }
  function pause() { if (!race) return; paused = true; silence(); keys.clear(); panelPause(); }
  function resume() { paused = false; last = 0; hidePanel(); }

  function handle(ev) {
    if (ev.type === 'count') beep(520, .18, .14, 'square');
    else if (ev.type === 'go') beep(1040, .45, .16, 'square');
    else if (ev.type === 'wall' || ev.type === 'car') thud(ev.power || .5);
    else if (ev.type === 'lap') { const i = race.cars.findIndex(c => c.id === ev.id), h = hud.find(x => x.car === i); if (h) flash(h, 'Vuelta ' + ev.lap + ' de ' + race.laps, 'Anterior: ' + fmt(ev.time)); if (!race.cars[i].bot) beep(880, .2, .1); }
    else if (ev.type === 'finish') {
      const i = race.cars.findIndex(c => c.id === ev.id), c = race.cars[i], h = hud.find(x => x.car === i);
      const pos = E.standings(race).filter(x => x.finished).length;
      if (h) { flash(h, pos === 1 ? '¡Victoria!' : '¡Meta!', pos + 'º · ' + fmt(ev.time), true); }
      if (!c.bot) [523, 659, 784, 1046].forEach((f, k) => setTimeout(() => beep(f, .3, .1), k * 110));
    } else if (ev.type === 'done') setTimeout(() => { if (race && race.done) showResults(); }, 1400);
  }
  function flash(h, title, sub, sticky) { h.msg.className = 'msg'; h.msg.innerHTML = ''; h.msg.append(document.createTextNode(title)); if (sub) { const s = document.createElement('small'); s.textContent = sub; h.msg.append(s); } h.msgUntil = sticky ? Infinity : performance.now() + 2200; h.sticky = !!sticky; }

  function loop(ts) {
    raf = requestAnimationFrame(loop);
    if (!rnd) return;
    let dt = last ? Math.min(.1, (ts - last) / 1000) : 0; last = ts;
    if (!race) {
      // mientras se prepara la carrera, dos coches automáticos dan vueltas al fondo
      if (!demo) return;
      acc += dt; let n = 0; while (acc >= E.DT && n < 14) { E.step(demo, null, E.DT); acc -= E.DT; n++; } if (n >= 14) acc = 0;
      rnd.render(demo, views(), dt, { demo: true });
      paintMini(demo);
      return;
    }
    if (!paused && !results) {
      acc += dt; let n = 0;
      const solo = race.cars.filter(c => !c.bot).length === 1;
      let hn = 0; const inputs = race.cars.map(c => (c.bot ? null : inputFor(hn++, solo)));
      while (acc >= E.DT && n < 14) { E.step(race, inputs, E.DT); for (const ev of race.events) handle(ev); acc -= E.DT; n++; }
      if (n >= 14) acc = 0;
    }
    rnd.render(race, views(), dt, { paused });
    if (++frameN % 2 === 0) paintHud();
    paintMini(race);
    countdownPaint();
    engineSound();
  }
  function countdownPaint() {
    const box = stage.querySelector('.rc-count');
    if (!race) { box.hidden = true; return; }
    if (race.phase === 'grid') {
      box.hidden = false; const n = Math.ceil(-race.clock), lit = Math.max(0, 3 - n + 1);
      box.querySelectorAll('u').forEach((u, i) => { u.className = i < lit ? 'on' : ''; });
      box.querySelector('b').textContent = n > 0 ? String(n) : '';
      if (rnd && rnd.lights) rnd.lights(lit, false);
    } else if (race.phase === 'run' && race.t < 1.1) {
      box.hidden = false; box.querySelectorAll('u').forEach(u => { u.className = 'go'; }); box.querySelector('b').textContent = '¡YA!';
      if (rnd && rnd.lights) rnd.lights(3, true);
    } else { box.hidden = true; if (rnd && rnd.lights) rnd.lights(0, false); }
  }
  function paintHud() {
    const order = E.standings(race), now = performance.now();
    for (const h of hud) {
      const c = race.cars[h.car];
      h.pos.innerHTML = (order.indexOf(c) + 1) + 'º<small>/' + race.cars.length + '</small>';
      h.lap.textContent = c.finished ? 'Carrera terminada' : 'Vuelta ' + E.lapOf(race, c) + ' de ' + race.laps;
      const cur = race.phase === 'run' && !c.finished ? race.t - c.lapStart : null;
      h.t.textContent = (c.finished ? 'Total ' + fmt(c.time) : 'Vuelta ' + (cur == null ? '0:00.00' : fmt(cur))) + (c.best ? ' · Mejor ' + fmt(c.best) : '');
      h.spd.textContent = String(Math.round(Math.abs(c.vF || 0) * 3.6));
      if (!h.sticky && h.msgUntil < now) {
        if (c.wrongWay > .8 && !c.finished) { h.msg.className = 'msg warn'; h.msg.textContent = '¡Sentido contrario!'; }
        else if (h.msg.textContent) { h.msg.textContent = ''; }
      }
    }
  }
  function paintMini(R) {
    const m = stage.querySelector('.rc-mini'); if (m.hidden || !track) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = m.clientWidth, H = m.clientHeight;
    if (m.width !== Math.round(W * dpr)) { m.width = Math.round(W * dpr); m.height = Math.round(H * dpr); m._path = null; }
    const x = m.getContext('2d'), B = track.bounds, pad = 10, sc = Math.min((W - pad * 2) / (B.maxX - B.minX), (H - pad * 2) / (B.maxY - B.minY));
    const ox = (W - (B.maxX - B.minX) * sc) / 2 - B.minX * sc, oy = (H - (B.maxY - B.minY) * sc) / 2 - B.minY * sc;
    if (!m._path) { const p = new Path2D(); track.pts.forEach((q, i) => (i ? p.lineTo(q.x * sc + ox, q.y * sc + oy) : p.moveTo(q.x * sc + ox, q.y * sc + oy))); p.closePath(); m._path = p; }
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
    x.lineJoin = 'round'; x.strokeStyle = '#1a1410'; x.lineWidth = 6; x.stroke(m._path); x.strokeStyle = '#d9cbb3'; x.lineWidth = 3; x.stroke(m._path);
    const s0 = track.pts[0]; x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.moveTo(s0.x * sc + ox + s0.nx * 6, s0.y * sc + oy + s0.ny * 6); x.lineTo(s0.x * sc + ox - s0.nx * 6, s0.y * sc + oy - s0.ny * 6); x.stroke();
    if (!R) return;
    for (const c of R.cars) { x.fillStyle = c.color; x.strokeStyle = '#fff'; x.lineWidth = 1.5; x.beginPath(); x.arc(c.x * sc + ox, c.y * sc + oy, 4.5, 0, 7); x.fill(); x.stroke(); }
  }

  /* ---------- paneles ---------- */
  function hidePanel() { const p = stage.querySelector('.rc-panel'); p.hidden = true; p.innerHTML = ''; paintTouch(); }
  function showPanel(html) { const p = stage.querySelector('.rc-panel'); p.innerHTML = html; p.hidden = false; stage.querySelector('.rc-touch').classList.remove('show'); setTimeout(() => { const b = p.querySelector('.pri'); if (b) b.focus(); }, 30); return p; }
  function radio(name, items, cur) { return '<div class="rc-seg">' + items.map(([v, l]) => '<label><input type="radio" name="' + name + '" value="' + v + '"' + (String(v) === String(cur) ? ' checked' : '') + '><span>' + l + '</span></label>').join('') + '</div>'; }
  function makeDemo() {
    track = track || E.buildTrack();
    demo = E.createRace({ laps: 99, countdown: .01, track, players: [{ id: 'd1', name: 'Demo 1', color: COLORS[0], bot: true, skill: .95 }, { id: 'd2', name: 'Demo 2', color: COLORS[1], bot: true, skill: .9 }] });
    for (let i = 0; i < 240; i++) E.step(demo, null, E.DT);
  }
  function lobby() {
    if (race) { race = null; results = false; paused = false; silence(); }
    if (!demo) makeDemo();
    layout();
    const p = data.prefs || {};
    const box = showPanel('<div class="rc-card" role="dialog" aria-label="Preparar la carrera"><h2>Preparar la carrera</h2><p>Un circuito y un modelo de coche. Siéntate en uno de los dos puestos o comparte la pantalla con otra persona.</p>' +
      '<fieldset><legend>Puestos</legend>' + radio('mode', [['bot', '1 jugador · contra el piloto automático'], ['two', '2 jugadores · pantalla partida']], p.mode || 'bot') + '</fieldset>' +
      '<fieldset class="rc-lv"><legend>Nivel del piloto automático</legend>' + radio('level', LEVELS, p.level || .9) + '</fieldset>' +
      '<fieldset><legend>Vueltas</legend>' + radio('laps', [[1, '1'], [3, '3'], [5, '5']], p.laps || 3) + '</fieldset>' +
      '<div class="rc-keys"><div><b><i style="background:' + COLORS[0] + '"></i>Puesto 1 (rojo)</b><kbd>W</kbd> acelera · <kbd>S</kbd> frena · <kbd>A</kbd> <kbd>D</kbd> giran<br>En solitario también con las flechas.</div><div><b><i style="background:' + COLORS[1] + '"></i>Puesto 2 (verde)</b><kbd>↑</kbd> acelera · <kbd>↓</kbd> frena · <kbd>←</kbd> <kbd>→</kbd> giran<br>También con mando de consola.</div></div>' +
      '<div class="rc-row">' + '<button class="rc-b" type="button" data-x="exit">Salir</button><button class="rc-b pri" type="button" data-x="go">A la parrilla</button></div>' +
      '<div class="rc-note">En el móvil aparecen botones en pantalla. Los récords se guardan solo en este navegador; el simulador no usa la IA.</div></div>');
    const sync = () => { box.querySelector('.rc-lv').hidden = box.querySelector('input[name="mode"]:checked').value === 'two'; };
    box.querySelectorAll('input[name="mode"]').forEach(i => i.onchange = sync); sync();
    box.querySelector('[data-x="go"]').onclick = () => { const v = n => box.querySelector('input[name="' + n + '"]:checked').value; start({ mode: v('mode'), level: +v('level'), laps: +v('laps') }); };
    box.querySelector('[data-x="exit"]').onclick = close;
  }
  function panelPause() {
    const box = showPanel('<div class="rc-card" role="dialog" aria-label="Carrera en pausa"><h2>Carrera en pausa</h2><p>La carrera sigue exactamente donde la dejaste.</p><div class="rc-row"><button class="rc-b" type="button" data-x="lobby">Cambiar carrera</button><button class="rc-b" type="button" data-x="again">Reiniciar</button><button class="rc-b pri" type="button" data-x="go">Continuar</button></div></div>');
    box.querySelector('[data-x="go"]').onclick = resume;
    box.querySelector('[data-x="again"]').onclick = () => start(cfg);
    box.querySelector('[data-x="lobby"]').onclick = lobby;
  }
  function showResults() {
    results = true; silence();
    const order = E.standings(race), humans = race.cars.filter(c => !c.bot);
    // récords locales
    data.races = (data.races || 0) + 1;
    for (const c of race.cars) if (!c.bot && c.best && (!data.bestLap || c.best < data.bestLap)) data.bestLap = c.best;
    for (const c of humans) if (c.finished) { const k = String(race.laps); if (!data.best[k] || c.time < data.best[k]) data.best[k] = c.time; }
    const humanWon = cfg.mode === 'bot' && order[0] && !order[0].bot && order[0].finished;
    if (humanWon) data.wins = (data.wins || 0) + 1;
    save(); paintBest();
    const lead = order[0];
    const rows = order.map((c, i) => '<tr class="' + (i === 0 ? 'win' : '') + '"><td>' + (i + 1) + 'º</td><td><i style="background:' + c.color + '"></i>' + esc(c.name) + (c.bot ? ' <small style="color:#a8957a">(automático)</small>' : '') + '</td><td>' + (c.finished ? fmt(c.time) : 'Sin terminar') + '</td><td>' + (c.finished && i > 0 && lead.finished ? '+' + (c.time - lead.time).toFixed(2) + ' s' : '') + '</td><td>' + fmt(c.best) + '</td></tr>').join('');
    let title;
    if (cfg.mode === 'two') title = lead.finished ? '¡Gana ' + lead.name + '!' : 'Carrera terminada';
    else title = humanWon ? '¡Has ganado!' : 'Gana ' + lead.name;
    const rec = data.best[String(race.laps)];
    const box = showPanel('<div class="rc-card" role="dialog" aria-label="Resultados"><h2>' + esc(title) + '</h2><p>' + race.laps + (race.laps === 1 ? ' vuelta' : ' vueltas') + ' al circuito La Cueva Ring.</p><table class="rc-res"><thead><tr><th>Pos.</th><th>Piloto</th><th>Tiempo</th><th>Dif.</th><th>Mejor vuelta</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<p>Récord en este navegador: ' + (rec ? fmt(rec) : '—') + ' (' + race.laps + (race.laps === 1 ? ' vuelta' : ' vueltas') + ') · mejor vuelta ' + (data.bestLap ? fmt(data.bestLap) : '—') + '</p>' +
      '<div class="rc-row"><button class="rc-b" type="button" data-x="exit">Salir</button><button class="rc-b" type="button" data-x="lobby">Cambiar carrera</button><button class="rc-b pri" type="button" data-x="again">Revancha</button></div></div>');
    box.querySelector('[data-x="again"]').onclick = () => start(cfg);
    box.querySelector('[data-x="lobby"]').onclick = lobby;
    box.querySelector('[data-x="exit"]').onclick = close;
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  function open() {
    const r = ensure();
    try { Games.opened('race'); } catch (e) { }
    r.classList.add('open'); paintBest();
    track = track || E.buildTrack();
    makeRenderer(); layout();
    last = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
    if (race && !results && race.phase !== 'done') pause();
    else lobby();
  }
  function close() {
    if (!root) return;
    const was = root.classList.contains('open');
    if (race && !paused && !results) paused = true;
    cancelAnimationFrame(raf); raf = 0; silence(); keys.clear();
    if (results) { race = null; results = false; }
    demo = null;
    root.classList.remove('open');
    dropRenderer();
    if (was) try { Games.closed('race'); } catch (e) { }
  }
  const isOpen = () => !!(root && root.classList.contains('open'));

  /* ============================================================
     Vista cenital en 2D (equipos sin aceleración gráfica)
     ============================================================ */
  const Flat = (() => {
    function create(cv, T) {
      const ctx = cv.getContext('2d');
      let W = 0, H = 0, dpr = 1;
      const cams = [];
      const edge = o => T.pts.map(p => [p.x + p.nx * o, p.y + p.ny * o]);
      const ring = (a, b) => { const p = new Path2D(); for (const o of [b, a]) { const e = edge(o); e.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); p.closePath(); } return p; };
      const line = o => { const p = new Path2D(); edge(o).forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); p.closePath(); return p; };
      const asphalt = ring(-T.half, T.half), runoff = ring(-T.wall, T.wall), wallL = line(-T.wall - .4), wallR = line(T.wall + .4), edgeL = line(-T.half + .5), edgeR = line(T.half - .5);
      // pianos en las curvas cerradas
      const kerbR = new Path2D(), kerbW = new Path2D();
      for (let i = 0; i < T.N; i++) {
        const p = T.pts[i], q = T.pts[(i + 1) % T.N]; if (Math.abs(p.k) < .012) continue;
        for (const sgn of [-1, 1]) {
          const a = T.half * sgn, b = (T.half + 1.2) * sgn, path = (i % 2) ? kerbR : kerbW;
          path.moveTo(p.x + p.nx * a, p.y + p.ny * a); path.lineTo(q.x + q.nx * a, q.y + q.ny * a); path.lineTo(q.x + q.nx * b, q.y + q.ny * b); path.lineTo(p.x + p.nx * b, p.y + p.ny * b); path.closePath();
        }
      }
      // línea de meta a cuadros
      const checkA = new Path2D(), checkB = new Path2D(), s0 = T.pts[0], cols = 10, cw = T.width / cols;
      for (let r = 0; r < 2; r++) for (let k = 0; k < cols; k++) {
        const path = (r + k) % 2 ? checkA : checkB, d0 = -T.half + k * cw, d1 = d0 + cw, a0 = r * 1.2 - 1.2, a1 = a0 + 1.2;
        const P = (d, a) => [s0.x + s0.nx * d + s0.tx * a, s0.y + s0.ny * d + s0.ty * a];
        const c = [P(d0, a0), P(d1, a0), P(d1, a1), P(d0, a1)]; path.moveTo(...c[0]); c.slice(1).forEach(q => path.lineTo(...q)); path.closePath();
      }
      // árboles fuera de los muros y tribuna en la recta de meta
      let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const trees = [];
      for (let i = 0; i < T.N; i += 5) for (const sgn of [-1, 1]) {
        if (rnd() < .45) continue;
        const p = T.pts[i], d = sgn * (T.wall + 5 + rnd() * 28), x = p.x + p.nx * d, y = p.y + p.ny * d;
        const pr = E.project(T, x, y, -1); if (Math.abs(pr.d) < T.wall + 4) continue;
        trees.push([x, y, 2.4 + rnd() * 2.2]);
      }
      const stand = new Path2D(); { const P = (s, d) => { const q = E.pointAt(T, s, d); return [q.x, q.y]; }; const c = [P(-45, -T.wall - 3), P(45, -T.wall - 3), P(45, -T.wall - 15), P(-45, -T.wall - 15)]; stand.moveTo(...c[0]); c.slice(1).forEach(q => stand.lineTo(...q)); stand.closePath(); }
      const B = T.bounds;
      function resize(w, h, r) { W = w; H = h; dpr = r; cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
      function car(c) {
        ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.h);
        ctx.fillStyle = 'rgba(0,0,0,.35)'; rr(-2.1, -.8, 4.6, 2, .6); ctx.fill();
        ctx.fillStyle = '#111'; for (const [x, y] of [[1.15, -1.02], [1.15, .67], [-1.55, -1.02], [-1.55, .67]]) { ctx.fillRect(x, y, .85, .35); }
        ctx.fillStyle = c.color; rr(-2.2, -.9, 4.4, 1.8, .6); ctx.fill();
        ctx.fillStyle = '#efe5d5'; ctx.fillRect(-2.2, -.14, 4.4, .28);
        ctx.fillStyle = '#1d2a30'; rr(-.7, -.62, 1.7, 1.24, .35); ctx.fill();
        ctx.fillStyle = '#1b1b1b'; ctx.fillRect(-2.45, -.95, .35, 1.9);
        ctx.fillStyle = c.brakeOn ? '#ff4030' : '#7a1d16'; ctx.fillRect(-2.25, -.8, .12, .35); ctx.fillRect(-2.25, .45, .12, .35);
        ctx.fillStyle = '#fff6c8'; ctx.fillRect(2.05, -.75, .14, .32); ctx.fillRect(2.05, .43, .14, .32);
        ctx.restore();
      }
      function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
      function render(R, vs, dt) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = '#1d1712'; ctx.fillRect(0, 0, W, H);
        vs.forEach((v, n) => {
          const c = R.cars[v.car]; const cam = cams[n] || (cams[n] = { x: c.x, y: c.y, a: c.h, z: 0 });
          const k = Math.min(1, (dt || .016) * 6);
          cam.x += (c.x - cam.x) * Math.min(1, k * 2); cam.y += (c.y - cam.y) * Math.min(1, k * 2);
          let da = c.h - cam.a; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI; cam.a += da * k;
          const zoom = Math.min(v.w, v.h * 1.3) / (44 + Math.abs(c.vF || 0) * .55); cam.z = cam.z ? cam.z + (zoom - cam.z) * k : zoom;
          ctx.save(); ctx.beginPath(); ctx.rect(v.x, v.y, v.w, v.h); ctx.clip();
          ctx.translate(v.x + v.w / 2, v.y + v.h * .66); ctx.rotate(-Math.PI / 2 - cam.a); ctx.scale(cam.z, cam.z); ctx.translate(-cam.x, -cam.y);
          // césped con franjas (dan sensación de velocidad)
          ctx.fillStyle = '#5f8a45'; ctx.fillRect(B.minX - 400, B.minY - 400, B.maxX - B.minX + 800, B.maxY - B.minY + 800);
          ctx.fillStyle = '#679450'; for (let x = Math.floor((B.minX - 400) / 24) * 24; x < B.maxX + 400; x += 48) ctx.fillRect(x, B.minY - 400, 24, B.maxY - B.minY + 800);
          ctx.fillStyle = 'rgba(205,190,150,.55)'; ctx.fill(runoff, 'evenodd');
          ctx.fillStyle = '#585e66'; ctx.fill(stand);
          ctx.fillStyle = '#3d4248'; ctx.fill(asphalt, 'evenodd');
          ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = .3; ctx.stroke(edgeL); ctx.stroke(edgeR);
          ctx.fillStyle = '#d63a2c'; ctx.fill(kerbR); ctx.fillStyle = '#f3efe6'; ctx.fill(kerbW);
          ctx.fillStyle = '#f5f5f5'; ctx.fill(checkA); ctx.fillStyle = '#151515'; ctx.fill(checkB);
          ctx.lineWidth = 1; ctx.strokeStyle = '#efe5d5'; ctx.stroke(wallL); ctx.stroke(wallR);
          ctx.setLineDash([3, 3]); ctx.strokeStyle = '#c94f3a'; ctx.stroke(wallL); ctx.stroke(wallR); ctx.setLineDash([]);
          for (const o of R.cars) car(o);
          const vis = 140 / Math.max(.4, cam.z / 6);
          for (const [x, y, r] of trees) { if (Math.abs(x - cam.x) > vis || Math.abs(y - cam.y) > vis) continue; ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.arc(x + 1.2, y + 1.2, r, 0, 7); ctx.fill(); ctx.fillStyle = '#2f5a2a'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.fillStyle = '#3f7338'; ctx.beginPath(); ctx.arc(x - r * .25, y - r * .25, r * .55, 0, 7); ctx.fill(); }
          ctx.restore();
          if (vs.length > 1) { ctx.fillStyle = '#14100d'; if (n === 0) { if (vs[1].x > 0) ctx.fillRect(v.x + v.w, 0, vs[1].x - v.w, H); else ctx.fillRect(0, v.y + v.h, W, vs[1].y - v.h); } }
        });
      }
      return { kind: '2d', resize, render, dispose() { cams.length = 0; } };
    }
    return { create };
  })();

  return { open, close, isOpen, get race() { return race; }, get renderer() { return rnd && rnd.kind; }, _input: inputFor };
})();
