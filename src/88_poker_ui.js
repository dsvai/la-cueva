/* ============================================================
   LA CUEVA · Sala de póker (interfaz)
   Mesa de Texas Hold'em sin límite a pantalla completa. Se juega de verdad
   (motor PokerEngine) contra jugadores automáticos con la cara de los agentes,
   con fichas ficticias guardadas en este navegador. No hay dinero real, no se
   llama a la IA y no se escribe en la base de datos de La Cueva.
   ============================================================ */
const PokerUI = (() => {
  const E = PokerEngine;
  const KEY = 'lc_poker_v1', START_BANK = 10000;
  const BLINDS = [[10, 20], [25, 50], [50, 100], [100, 200]];
  const SUIT_CH = ['♠', '♥', '♦', '♣'], RANK_CH = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  const STYLE_KEYS = ['calculador', 'agresivo', 'roca', 'suelto', 'calculador'];
  const fmt = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  let boardShown = 0, standArmed = false, root = null, tbl = null, cfg = null, timer = null, autoNext = null, busy = false, muted = false, revealed = false, lastHand = 0;
  let data = load();

  /* ---------- fichas ficticias en este navegador ---------- */
  function load() {
    try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d && typeof d.bank === 'number') return Object.assign({ hands: 0, won: 0, best: 0, bestHand: '' }, d); } catch (e) { }
    return { bank: START_BANK, hands: 0, won: 0, best: 0, bestHand: '' };
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { } }

  /* ---------- sonido (sintetizado, sin archivos) ---------- */
  let actx = null;
  function sfx(kind) {
    if (muted) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const t = actx.currentTime, g = actx.createGain(); g.connect(actx.destination);
      if (kind === 'chip') {
        for (let i = 0; i < 2; i++) { const o = actx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(2400 - i * 500, t + i * .045); o.connect(g); o.start(t + i * .045); o.stop(t + i * .045 + .04); }
        g.gain.setValueAtTime(.06, t); g.gain.exponentialRampToValueAtTime(.001, t + .14);
      } else if (kind === 'card') {
        const b = actx.createBuffer(1, actx.sampleRate * .07, actx.sampleRate), d = b.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
        const s = actx.createBufferSource(), f = actx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1800; s.buffer = b; s.connect(f); f.connect(g); g.gain.value = .12; s.start(t);
      } else if (kind === 'win') {
        [523, 659, 784].forEach((fq, i) => { const o = actx.createOscillator(); o.type = 'sine'; o.frequency.value = fq; o.connect(g); o.start(t + i * .09); o.stop(t + i * .09 + .22); });
        g.gain.setValueAtTime(.07, t); g.gain.exponentialRampToValueAtTime(.001, t + .5);
      } else if (kind === 'turn') {
        const o = actx.createOscillator(); o.type = 'sine'; o.frequency.value = 880; o.connect(g); o.start(t); o.stop(t + .12); g.gain.setValueAtTime(.05, t); g.gain.exponentialRampToValueAtTime(.001, t + .12);
      }
    } catch (e) { }
  }

  /* ---------- estilos (se inyectan al abrir la sala) ---------- */
  const CSS = `
#poker{position:fixed;inset:0;z-index:80;display:none;flex-direction:column;color:#efe5d5;font-family:var(--f-body);
  background:radial-gradient(ellipse at 50% 35%,#3a2a22 0%,#1d1511 55%,#120c09 100%);padding:env(safe-area-inset-top,0) env(safe-area-inset-right,0) env(safe-area-inset-bottom,0) env(safe-area-inset-left,0);height:var(--app-height,100vh);top:var(--viewport-top,0px)}
#poker.open{display:flex}
#poker *{box-sizing:border-box}
#poker button{font:inherit;cursor:pointer}
.pk-top{display:flex;align-items:center;gap:10px;padding:10px 14px;background:linear-gradient(#2a1d16,#1e1511);border-bottom:2px solid #8f6e3e;box-shadow:0 4px 18px rgba(0,0,0,.5);flex-wrap:wrap}
.pk-title{display:flex;flex-direction:column;line-height:1.1;margin-right:auto;min-width:0}
.pk-title b{font-family:var(--f-display);font-size:18px;color:#f1d9a0;letter-spacing:.02em}
.pk-title small{color:#bfa98a;font-size:12px}
.pk-stat{background:rgba(0,0,0,.35);border:1px solid rgba(201,169,106,.35);border-radius:999px;padding:5px 11px;font-size:13px;color:#e9dcc6;white-space:nowrap}
.pk-stat b{color:#f1d9a0;font-variant-numeric:tabular-nums}
.pk-ib{width:38px;height:38px;border-radius:10px;border:1px solid rgba(201,169,106,.35);background:rgba(0,0,0,.35);color:#efe5d5;display:grid;place-items:center;font-size:17px}
.pk-ib:hover{background:#344c3d}
.pk-main{flex:1;display:flex;min-height:0;overflow:hidden;position:relative}
.pk-stage{flex:1;position:relative;min-width:0;display:grid;place-items:center;padding:56px 80px 64px}
.pk-table{position:relative;width:min(100%,980px);aspect-ratio:2.05/1;max-height:100%}
.pk-rail{position:absolute;inset:0;border-radius:50%/50%;background:radial-gradient(ellipse at 50% 30%,#7a5236,#4a3020 60%,#2e1d13);box-shadow:0 30px 70px rgba(0,0,0,.65),inset 0 2px 0 rgba(255,230,190,.25),inset 0 -6px 14px rgba(0,0,0,.5)}
.pk-felt{position:absolute;inset:4.2%;border-radius:50%/50%;background:radial-gradient(ellipse at 50% 42%,#2f7a50 0%,#1f5a3a 52%,#143d27 100%);box-shadow:inset 0 0 0 2px rgba(0,0,0,.35),inset 0 10px 40px rgba(0,0,0,.45);overflow:hidden}
.pk-felt::before{content:"";position:absolute;inset:7%;border-radius:50%/50%;border:2px solid rgba(230,199,106,.28)}
.pk-mark{position:absolute;left:50%;top:70%;transform:translate(-50%,-50%);font-family:var(--f-display);font-weight:800;letter-spacing:.35em;color:rgba(239,229,213,.09);font-size:clamp(14px,2.4vw,26px);white-space:nowrap;pointer-events:none}
.pk-center{position:absolute;left:50%;top:46%;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:10px;width:80%}
.pk-pot{font-size:14px;background:rgba(0,0,0,.45);border:1px solid rgba(230,199,106,.45);padding:4px 14px;border-radius:999px;color:#f6e4b8;font-variant-numeric:tabular-nums;min-height:28px;display:flex;gap:8px;align-items:center}
.pk-pot:empty{visibility:hidden}
.pk-board{display:flex;gap:clamp(4px,.8vw,9px);min-height:var(--ch)}
.pk-banner{min-height:24px;font-size:14px;color:#fff3cf;text-align:center;text-shadow:0 1px 2px rgba(0,0,0,.7);font-weight:600}
/* cartas */
.pk-table{--cw:clamp(38px,5.4vw,62px);--ch:calc(var(--cw)*1.4)}
.pk-card{width:var(--cw);height:var(--ch);border-radius:calc(var(--cw)*.1);background:linear-gradient(160deg,#fffdf8,#f1e9dc);box-shadow:0 2px 6px rgba(0,0,0,.45),inset 0 0 0 1px rgba(0,0,0,.12);position:relative;color:#1d1a18;font-family:var(--f-display);flex:none;transition:transform .25s,filter .25s,opacity .25s}
.pk-card.red{color:#c0302b}
.pk-card .r{position:absolute;left:8%;top:4%;font-weight:800;font-size:calc(var(--cw)*.34);line-height:1;letter-spacing:-.04em}
.pk-card .s{position:absolute;left:9%;top:calc(var(--cw)*.36);font-size:calc(var(--cw)*.26);line-height:1}
.pk-card .big{position:absolute;right:8%;bottom:4%;font-size:calc(var(--cw)*.62);line-height:1;opacity:.92}
.pk-card.back{background:repeating-linear-gradient(45deg,#2b4535 0 5px,#344c3d 5px 10px);box-shadow:0 2px 6px rgba(0,0,0,.45),inset 0 0 0 3px #efe5d5,inset 0 0 0 4px rgba(0,0,0,.25)}
.pk-card.back::after{content:"";position:absolute;inset:26% 22%;border:2px solid rgba(201,169,106,.65);transform:rotate(45deg);border-radius:3px}
.pk-card.slot{background:rgba(0,0,0,.14);box-shadow:inset 0 0 0 1.5px rgba(239,229,213,.18)}
.pk-card.deal{animation:pkDeal .38s cubic-bezier(.2,.8,.3,1) both}
.pk-card.flip{animation:pkFlip .45s ease both}
.pk-card.win{transform:translateY(-6px);box-shadow:0 0 0 2px #f1d27a,0 0 18px rgba(241,210,122,.85)}
.pk-card.dim{filter:brightness(.55) saturate(.6)}
@keyframes pkDeal{from{opacity:0;transform:translate(var(--fx,0),var(--fy,-60px)) rotate(-18deg) scale(.6)}to{opacity:1;transform:none}}
@keyframes pkFlip{0%{transform:rotateY(90deg);opacity:.2}100%{transform:none;opacity:1}}
/* asientos */
.pk-seat{position:absolute;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;width:clamp(92px,12vw,132px);z-index:2}
.pk-seat .cards{display:flex;gap:3px;margin-bottom:-14px;height:calc(var(--ch)*.82);z-index:1}
.pk-seat .cards .pk-card{--cw:clamp(32px,4.2vw,48px);--ch:calc(var(--cw)*1.4)}
.pk-seat .cards .pk-card:nth-child(1){transform:rotate(-6deg)}
.pk-seat .cards .pk-card:nth-child(2){transform:rotate(6deg)}
.pk-seat .cards .pk-card.win{transform:translateY(-8px)}
.pk-seat.hero .cards{height:auto;margin-bottom:-10px}
.pk-seat.hero .cards .pk-card{--cw:clamp(44px,5.6vw,64px)}
.pk-plate{position:relative;width:100%;background:linear-gradient(#2c211b,#191210);border:1.5px solid rgba(201,169,106,.45);border-radius:12px;padding:6px 8px 6px 44px;min-height:46px;box-shadow:0 6px 16px rgba(0,0,0,.55);z-index:2}
.pk-plate .av{position:absolute;left:5px;top:50%;transform:translateY(-50%);width:34px!important;height:34px!important;border-radius:50%;border:2px solid #c9a96a;background:#3d3028;image-rendering:pixelated}
.pk-plate .nm{font-size:12.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#efe5d5}
.pk-plate .st{font-size:13px;color:#f1d9a0;font-variant-numeric:tabular-nums;font-weight:700}
.pk-seat.turn .pk-plate{border-color:#f1d27a;box-shadow:0 0 0 2px rgba(241,210,122,.5),0 0 22px rgba(241,210,122,.55)}
.pk-seat.turn .pk-plate::after{content:"";position:absolute;left:8px;right:8px;bottom:3px;height:2px;border-radius:2px;background:#f1d27a;transform-origin:left;animation:pkTimer var(--think,1.2s) linear both}
.pk-seat.hero.turn .pk-plate::after{display:none}
@keyframes pkTimer{from{transform:scaleX(1)}to{transform:scaleX(0)}}
.pk-seat.fold{opacity:.45}
.pk-seat.fold .cards{visibility:hidden}
.pk-seat.out{opacity:.3}
.pk-seat.winner .pk-plate{border-color:#f1d27a;background:linear-gradient(#5a4520,#2b2010)}
.pk-tag{position:absolute;top:-11px;right:-6px;font-size:11px;font-weight:700;padding:2px 7px;border-radius:999px;background:#efe5d5;color:#3d3028;box-shadow:0 2px 4px rgba(0,0,0,.4);white-space:nowrap;z-index:3}
.pk-tag.raise{background:#c9a96a;color:#2a1d15}.pk-tag.fold{background:#6b5a4e;color:#efe5d5}.pk-tag.allin{background:#c0302b;color:#fff}.pk-tag.win{background:#f1d27a;color:#2a1d15}
.pk-handname{margin-top:4px;max-width:100%;font-size:11.5px;color:#f6e4b8;background:rgba(0,0,0,.5);padding:1px 8px;border-radius:999px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pk-handname:empty{display:none}
.pk-btn{position:absolute;width:24px;height:24px;border-radius:50%;background:radial-gradient(circle at 40% 35%,#fff,#e6dccb);color:#2a1d15;font-weight:800;font-size:12px;display:grid;place-items:center;box-shadow:0 2px 5px rgba(0,0,0,.5),inset 0 0 0 2px #c9a96a;transform:translate(-50%,-50%);transition:left .5s,top .5s;z-index:3}
.pk-bet[hidden]{display:none}
.pk-bet{position:absolute;transform:translate(-50%,-50%);display:flex;align-items:center;gap:5px;z-index:2;transition:left .35s,top .35s,opacity .35s}
.pk-bet span{font-size:12px;font-weight:700;background:rgba(0,0,0,.55);padding:1px 7px;border-radius:999px;color:#f6e4b8;font-variant-numeric:tabular-nums}
.pk-stack{position:relative;width:22px;height:22px}
.pk-chip{position:absolute;left:0;width:22px;height:22px;border-radius:50%;border:3px dashed rgba(255,255,255,.85);box-shadow:0 1px 0 rgba(0,0,0,.5),inset 0 0 0 2px rgba(0,0,0,.18)}
/* barra de acciones */
.pk-bar{display:flex;align-items:center;gap:10px;padding:10px 14px calc(10px + env(safe-area-inset-bottom,0px));background:linear-gradient(#1e1511,#140e0b);border-top:2px solid #8f6e3e;flex-wrap:wrap;min-height:72px}
.pk-info{flex:1;min-width:150px;font-size:13.5px;color:#d9c9ae}
.pk-info b{color:#f1d9a0}
.pk-act{display:flex;gap:8px;align-items:stretch;flex-wrap:wrap;justify-content:flex-end}
.pk-a{min-width:104px;padding:10px 16px;border-radius:12px;border:none;font-weight:700;font-size:15px;color:#fff;box-shadow:0 3px 0 rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.2);line-height:1.15}
.pk-a small{display:block;font-weight:600;font-size:12px;opacity:.9}
.pk-a:active{transform:translateY(2px);box-shadow:0 1px 0 rgba(0,0,0,.45)}
.pk-a:disabled{opacity:.4;cursor:not-allowed}
.pk-a.fold{background:linear-gradient(#8b3a2e,#6e2b22)}
.pk-a.call{background:linear-gradient(#3f6e52,#2c5039)}
.pk-a.raise{background:linear-gradient(#c79a4b,#9c7430);color:#20160f}
.pk-a.go{background:linear-gradient(#c79a4b,#9c7430);color:#20160f}
.pk-a.sec{background:#3b2e26;color:#efe5d5}
.pk-raise{display:flex;flex-direction:column;gap:6px;background:rgba(0,0,0,.35);border:1px solid rgba(201,169,106,.3);border-radius:12px;padding:6px 10px;min-width:260px}
.pk-raise .row{display:flex;gap:6px;align-items:center}
.pk-raise .pre{flex:1;padding:4px 0;border-radius:8px;border:1px solid rgba(201,169,106,.35);background:#2a1f19;color:#efe5d5;font-size:12px;font-weight:600}
.pk-raise .pre:hover{background:#344c3d}
.pk-raise input[type=range]{flex:1;accent-color:#c9a96a;min-width:90px}
.pk-raise input[type=number]{width:92px;padding:4px 6px;border-radius:8px;border:1px solid rgba(201,169,106,.45);background:#120c09;color:#f6e4b8;font:inherit;font-size:14px;text-align:right;font-variant-numeric:tabular-nums}
/* historial */
.pk-log{width:270px;background:rgba(10,7,5,.55);border-left:1px solid rgba(201,169,106,.25);display:flex;flex-direction:column;min-height:0}
.pk-log h3{font-family:var(--f-display);font-size:14px;color:#f1d9a0;padding:10px 12px;margin:0;border-bottom:1px solid rgba(201,169,106,.2)}
.pk-log ol{list-style:none;margin:0;padding:8px 12px;overflow:auto;flex:1;font-size:12.5px;color:#d9c9ae;display:flex;flex-direction:column;gap:3px}
.pk-log li.h{color:#f1d9a0;font-weight:700;margin-top:8px}
.pk-log li.w{color:#9fd8a8}
.pk-log.hide{display:none}
/* recepción de la sala */
.pk-lobby{flex:1;overflow:auto;display:grid;place-items:center;padding:20px}
.pk-card-panel{width:min(560px,100%);background:linear-gradient(#2a1f19,#1b1410);border:1.5px solid rgba(201,169,106,.45);border-radius:18px;padding:22px;box-shadow:0 30px 70px rgba(0,0,0,.6)}
.pk-card-panel h2{color:#f1d9a0;font-size:24px;margin:0 0 4px}
.pk-card-panel p{color:#cdbb9f;margin:6px 0 14px;font-size:14px}
.pk-note{font-size:12.5px;color:#bfa98a;background:rgba(0,0,0,.3);border-radius:10px;padding:8px 10px;margin-top:14px;border-left:3px solid #c9a96a}
.pk-field{margin:12px 0}
.pk-field>span{display:block;font-size:13px;color:#e9dcc6;margin-bottom:6px;font-weight:600}
.pk-opts{display:flex;gap:6px;flex-wrap:wrap}
.pk-opt{padding:8px 12px;border-radius:10px;border:1px solid rgba(201,169,106,.4);background:#241b16;color:#efe5d5;font-weight:600;font-size:14px}
.pk-opt[aria-pressed=true]{background:#344c3d;border-color:#c9a96a;box-shadow:0 0 0 2px rgba(201,169,106,.35)}
.pk-kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:10px 0}
.pk-kpis div{background:rgba(0,0,0,.3);border-radius:10px;padding:8px;text-align:center;font-size:12px;color:#bfa98a}
.pk-kpis b{display:block;font-size:17px;color:#f1d9a0;font-variant-numeric:tabular-nums}
.pk-rivals{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
.pk-rivals span{display:flex;align-items:center;gap:6px;font-size:12.5px;background:rgba(0,0,0,.3);padding:3px 8px 3px 3px;border-radius:999px}
.pk-rivals .av{width:24px!important;height:24px!important;border-radius:50%}
/* móvil y pantallas estrechas */
@media (max-width:1100px){.pk-log{position:absolute;right:0;top:0;bottom:0;z-index:5;box-shadow:-10px 0 30px rgba(0,0,0,.5);background:rgba(14,10,8,.96)}}
@media (max-width:760px){
  .pk-top{padding:8px 10px;gap:6px}
  .pk-title b{font-size:16px}.pk-title small{display:none}
  .pk-stat{font-size:12px;padding:4px 9px}
  .pk-hide-m{display:none}
  .pk-ib{width:34px;height:34px;font-size:15px}
  .pk-stage{padding:52px 34px 64px}
  .pk-table{aspect-ratio:.62/1;width:auto;height:100%;max-width:100%}
  .pk-rail,.pk-felt{border-radius:46%/30%}
  .pk-felt::before{border-radius:46%/30%}
  .pk-table{--cw:clamp(34px,10vw,46px)}
  .pk-center{top:44%}
  .pk-seat{width:96px}
  .pk-plate{padding:4px 6px 4px 38px;min-height:40px}
  .pk-plate .av{width:28px!important;height:28px!important}
  .pk-plate .nm{font-size:11.5px}.pk-plate .st{font-size:12px}
  .pk-seat .cards .pk-card{--cw:30px}
  .pk-seat.hero .cards .pk-card{--cw:48px}
  .pk-bar{padding:8px 8px calc(8px + env(safe-area-inset-bottom,0px));gap:6px}
  .pk-info{min-width:100%;font-size:12.5px;text-align:center}
  .pk-act{width:100%;justify-content:stretch}
  .pk-a{flex:1;min-width:0;padding:10px 6px;font-size:14px}
  .pk-raise{order:-1;width:100%;min-width:0}
  .pk-log{width:min(86vw,300px)}
}
@media (prefers-reduced-motion:reduce){.pk-card.deal,.pk-card.flip{animation:none}.pk-bet,.pk-btn{transition:none}}
`;

  /* ---------- posiciones de los asientos (porcentaje de la mesa) ---------- */
  const LAYOUT = {
    wide: { 2: [[50, 103], [50, -3]], 3: [[50, 103], [6, 30], [94, 30]], 4: [[50, 103], [2, 50], [50, -3], [98, 50]], 5: [[50, 103], [4, 70], [22, 2], [78, 2], [96, 70]], 6: [[50, 103], [4, 72], [16, 8], [50, -3], [84, 8], [96, 72]] },
    tall: { 2: [[50, 101], [50, -1]], 3: [[50, 101], [16, 22], [84, 22]], 4: [[50, 101], [16, 66], [50, -1], [84, 66]], 5: [[50, 101], [16, 74], [20, 14], [80, 14], [84, 74]], 6: [[50, 101], [16, 76], [16, 22], [50, -1], [84, 22], [84, 76]] }
  };
  const tall = () => matchMedia('(max-width:760px)').matches;
  function seatPos(i) { const n = tbl.seats.length, L = LAYOUT[tall() ? 'tall' : 'wide'][n] || LAYOUT.wide[6]; return L[i]; }
  function betPos(i) { const [x, y] = seatPos(i); if (tall()) return [x + (50 - x) * .55, y + (46 - y) * .3 + (y > 90 ? -12 : y < 5 ? 10 : 0)]; return [x + (50 - x) * .42, y + (46 - y) * .48]; }

  /* ---------- piezas ---------- */
  const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  function cardEl(c, opts) {
    const o = opts || {};
    if (c == null) return el('<div class="pk-card slot"></div>');
    if (o.back) return el('<div class="pk-card back' + (o.deal ? ' deal' : '') + '" aria-label="Carta boca abajo"></div>');
    const r = E.rankOf(c), s = E.suitOf(c), red = s === 1 || s === 2;
    const d = el('<div class="pk-card' + (red ? ' red' : '') + (o.deal ? ' deal' : '') + (o.flip ? ' flip' : '') + '"><span class="r"></span><span class="s"></span><span class="big"></span></div>');
    d.querySelector('.r').textContent = RANK_CH[r]; d.querySelector('.s').textContent = SUIT_CH[s]; d.querySelector('.big').textContent = SUIT_CH[s];
    d.setAttribute('aria-label', RANK_CH[r] + ' de ' + ['picas', 'corazones', 'diamantes', 'tréboles'][s]); d.dataset.card = c;
    return d;
  }
  const CHIP_DEN = [[5000, '#6b3f8f'], [1000, '#d9a63a'], [500, '#7a3d8f'], [100, '#241811'], [25, '#2f5d8a'], [5, '#c0302b'], [1, '#efe5d5']];
  function chipsEl(amount) {
    const st = el('<div class="pk-stack"></div>'); let left = amount, n = 0;
    for (const [v, col] of CHIP_DEN) while (left >= v && n < 7) { const c = el('<i class="pk-chip"></i>'); c.style.background = col; c.style.top = (-n * 3) + 'px'; if (col === '#efe5d5') c.style.borderColor = '#c0302b'; st.append(c); left -= v; n++; }
    if (!n) { const c = el('<i class="pk-chip"></i>'); c.style.background = '#efe5d5'; st.append(c); }
    return st;
  }
  function avatarFor(p) {
    try { if (p.agent && typeof avatarEl === 'function') return avatarEl(p.agent, 34); if (p.hero && typeof avatarCanvas === 'function' && typeof PLAYER_LOOK !== 'undefined') { const c = avatarCanvas(Object.assign({ bg: '#344c3d' }, PLAYER_LOOK), 40); c.className = 'av'; return c; } } catch (e) { }
    const c = el('<span class="av" style="display:grid;place-items:center;font-weight:700;color:#efe5d5"></span>'); c.textContent = (p.name || '?')[0]; return c;
  }

  /* ---------- rivales: los agentes de la oficina ---------- */
  function pickRivals(n) {
    let pool = [];
    try { pool = (typeof Roster !== 'undefined' ? Roster.enabled() : []).filter(a => a.id !== 'daniel'); } catch (e) { }
    const r = E.makeRng();
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const names = ['Rival 1', 'Rival 2', 'Rival 3', 'Rival 4', 'Rival 5'];
    return Array.from({ length: n }, (_, i) => { const a = pool[i]; const style = STYLE_KEYS[i % STYLE_KEYS.length]; return { id: a ? a.id : 'bot' + i, name: a ? a.name : names[i], agent: a || null, style }; });
  }

  /* ---------- pantalla ---------- */
  function ensure() {
    if (root) return root;
    const st = document.createElement('style'); st.id = 'pk-css'; st.textContent = CSS; document.head.append(st);
    root = el('<div id="poker" role="dialog" aria-modal="true" aria-label="Sala de póker"></div>');
    document.body.append(root);
    document.addEventListener('keydown', onKey, true);   // mientras la sala está abierta, el teclado es de la mesa (no mueve al personaje)
    window.addEventListener('resize', () => { if (root.classList.contains('open') && tbl) render(); });
    return root;
  }
  function header(extra) {
    const top = el('<header class="pk-top"><div class="pk-title"><b>♠ Sala de póker</b><small>Texas Hold\'em sin límite · fichas ficticias</small></div></header>');
    if (extra) for (const x of extra) top.append(x);
    const bank = el('<span class="pk-stat" title="Fichas ficticias guardadas en este navegador">Banca <b></b></span>'); bank.querySelector('b').textContent = fmt(data.bank); top.append(bank);
    const snd = el('<button class="pk-ib" type="button"></button>'); const setS = () => { snd.textContent = muted ? '🔇' : '🔊'; snd.setAttribute('aria-label', muted ? 'Activar sonido' : 'Silenciar'); }; setS(); snd.onclick = () => { muted = !muted; setS(); }; top.append(snd);
    const x = el('<button class="pk-ib" type="button" aria-label="Salir de la sala de póker" title="Salir (Esc)">✕</button>'); x.onclick = close; top.append(x);
    return top;
  }

  function lobby() {
    clearTimeout(timer); clearTimeout(autoNext); tbl = null;
    const r = ensure(); r.innerHTML = '';
    r.append(header());
    const wrap = el('<div class="pk-lobby"></div>'), card = el('<div class="pk-card-panel"></div>');
    card.append(el('<h2>Mesa de Texas Hold\'em</h2>'));
    card.append(el('<p>Partida sin límite contra los agentes de The Cave. Elige las ciegas, cuántos rivales quieres y con cuántas fichas te sientas.</p>'));
    const k = el('<div class="pk-kpis"><div><b></b>Banca</div><div><b></b>Manos jugadas</div><div><b></b>Mayor bote ganado</div></div>');
    const kb = k.querySelectorAll('b'); kb[0].textContent = fmt(data.bank); kb[1].textContent = fmt(data.hands); kb[2].textContent = data.best ? fmt(data.best) : '—';
    card.append(k);
    const sel = cfg || { blinds: 0, rivals: 5, buy: 100 };
    const group = (label, opts, key) => {
      const f = el('<div class="pk-field"><span></span><div class="pk-opts"></div></div>'); f.querySelector('span').textContent = label;
      const box = f.querySelector('.pk-opts');
      for (const [v, t] of opts) { const b = el('<button type="button" class="pk-opt"></button>'); b.textContent = t; b.setAttribute('aria-pressed', sel[key] === v); b.onclick = () => { sel[key] = v; box.querySelectorAll('.pk-opt').forEach(x => x.setAttribute('aria-pressed', x === b)); upd(); }; box.append(b); }
      card.append(f);
    };
    group('Ciegas', BLINDS.map((b, i) => [i, fmt(b[0]) + ' / ' + fmt(b[1])]), 'blinds');
    group('Rivales', [1, 2, 3, 4, 5].map(n => [n, n === 1 ? '1 (mano a mano)' : String(n)]), 'rivals');
    group('Te sientas con', [[50, '50 ciegas'], [100, '100 ciegas'], [200, '200 ciegas']], 'buy');
    const info = el('<p style="margin:10px 0 0"></p>');
    card.append(info);
    const go = el('<div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap"><button class="pk-a go" type="button" style="flex:1">Sentarse a jugar</button></div>');
    const reload = el('<button class="pk-a sec" type="button">Recargar banca</button>');
    reload.onclick = () => { data.bank = Math.max(data.bank, START_BANK); save(); lobby(); toastSafe('Banca recargada a ' + fmt(START_BANK) + ' fichas ficticias.'); };
    go.append(reload);
    card.append(go);
    card.append(el('<div class="pk-note">Aquí no se apuesta ni se gana dinero real: las fichas son ficticias y se guardan solo en este navegador. Los rivales son jugadores automáticos con la cara de tus agentes. Deciden con un cálculo propio de probabilidades, no usan la IA y no consumen llamadas.</div>'));
    function upd() {
      const [sb, bb] = BLINDS[sel.blinds], buy = bb * sel.buy;
      info.innerHTML = ''; info.append('Entrada: ', Object.assign(document.createElement('b'), { textContent: fmt(buy) + ' fichas' }), ' · cada rival se sienta con lo mismo.');
      const btn = go.querySelector('.go'); btn.disabled = data.bank < buy; btn.textContent = data.bank < buy ? 'Banca insuficiente' : 'Sentarse a jugar';
      reload.hidden = data.bank >= START_BANK;
    }
    upd();
    go.querySelector('.go').onclick = () => { cfg = sel; sit(); };
    wrap.append(card); r.append(wrap);
    setTimeout(() => { const b = r.querySelector('.pk-a.go'); if (b) b.focus(); }, 30);
  }

  function sit() {
    const [sb, bb] = BLINDS[cfg.blinds], buy = bb * cfg.buy;
    if (data.bank < buy) return lobby();
    data.bank -= buy; save();
    const rivals = pickRivals(cfg.rivals);
    const players = [{ id: '__me', name: 'Tú', stack: buy, hero: true }].concat(rivals.map(r => ({ id: r.id, name: r.name, stack: buy, bot: E.STYLES[r.style] })));
    tbl = E.createTable({ sb, bb, players });
    tbl.meta = players.map((p, i) => Object.assign({}, p, rivals[i - 1] || {}, { hero: i === 0 }));
    tbl.buy = buy; lastHand = 0;
    build(); deal();
  }
  /* levantarse: las fichas de la mesa vuelven a la banca (si estás en mitad de una mano, la abandonas) */
  function standUp() {
    if (tbl) {
      const me = tbl.seats[0];
      const live = tbl.toAct >= 0 && !me.folded;
      if (live && !standArmed) { standArmed = true; setTimeout(() => { standArmed = false; }, 4000); toastSafe('Estás jugando una mano: si te levantas ahora la abandonas y pierdes lo apostado en ella. Pulsa otra vez el botón para levantarte.'); return; }
      standArmed = false;
      data.bank += me.stack; save();
      toastSafe('Te levantas con ' + fmt(me.stack) + ' fichas. Banca: ' + fmt(data.bank) + '.');
    }
    tbl = null; lobby();
  }

  let els = {};
  function build() {
    const r = ensure(); r.innerHTML = '';
    const hand = el('<span class="pk-stat pk-hide-m">Mano <b>#0</b></span>'), blinds = el('<span class="pk-stat">Ciegas <b></b></span>');
    blinds.querySelector('b').textContent = fmt(tbl.sb) + '/' + fmt(tbl.bb);
    const logBtn = el('<button class="pk-ib" type="button" aria-label="Historial de la mano" title="Historial">☰</button>');
    const stand = el('<button class="pk-ib" type="button" aria-label="Levantarse de la mesa" title="Levantarse de la mesa">⏏</button>');
    stand.onclick = standUp;
    r.append(header([hand, blinds, logBtn, stand]));
    const main = el('<div class="pk-main"><div class="pk-stage"><div class="pk-table"><div class="pk-rail"></div><div class="pk-felt"><div class="pk-mark">THE CAVE</div></div><div class="pk-center"><div class="pk-pot" aria-live="polite"></div><div class="pk-board"></div><div class="pk-banner" aria-live="polite"></div></div></div></div><aside class="pk-log" aria-label="Historial"><h3>Historial</h3><ol></ol></aside></div>');
    const bar = el('<div class="pk-bar"><div class="pk-info" aria-live="polite"></div><div class="pk-act"></div></div>');
    r.append(main, bar);
    const log = main.querySelector('.pk-log'); if (matchMedia('(max-width:1100px)').matches) log.classList.add('hide');
    logBtn.onclick = () => log.classList.toggle('hide');
    els = { hand: hand.querySelector('b'), table: main.querySelector('.pk-table'), pot: main.querySelector('.pk-pot'), board: main.querySelector('.pk-board'), banner: main.querySelector('.pk-banner'), log: main.querySelector('.pk-log ol'), info: bar.querySelector('.pk-info'), act: bar.querySelector('.pk-act'), seats: [], bets: [], btn: null, bank: r.querySelector('.pk-top .pk-stat:last-of-type b') };
    tbl.seats.forEach((s, i) => {
      const m = tbl.meta[i];
      const seat = el('<div class="pk-seat' + (i === 0 ? ' hero' : '') + '"><div class="cards"></div><div class="pk-plate"><div class="nm"></div><div class="st"></div></div><div class="pk-handname"></div></div>');
      seat.querySelector('.pk-plate').prepend(avatarFor(m)); seat.querySelector('.nm').textContent = m.name;
      if (m.agent) seat.title = m.name + ' · ' + (m.agent.role || '') + ' · estilo ' + (E.STYLES[m.style] || {}).label;
      const bet = el('<div class="pk-bet" hidden><span></span></div>');
      els.table.append(seat, bet); els.seats.push(seat); els.bets.push(bet);
    });
    els.btn = el('<div class="pk-btn" title="Botón del repartidor">D</div>'); els.table.append(els.btn);
  }

  function deal() {
    clearTimeout(autoNext); clearTimeout(timer);
    // rivales sin fichas: recompran para que la mesa siga viva
    tbl.seats.forEach((s, i) => { if (i > 0 && s.stack <= 0) { s.stack = tbl.buy; addLog(s.name + ' recompra ' + fmt(tbl.buy) + ' fichas', ''); } });
    const me = tbl.seats[0];
    if (me.stack <= 0) return busted();
    revealed = false;
    E.startHand(tbl); lastHand = tbl.handNo;
    addLog('Mano #' + tbl.handNo, 'h');
    addLog('Tus cartas: ' + me.hole.map(c => RANK_CH[E.rankOf(c)] + SUIT_CH[E.suitOf(c)]).join(' '), '');
    logFrom = tbl.log.length;
    sfx('card');
    render({ dealt: true });
    step();
  }
  let logFrom = 0;
  function syncLog() { for (; logFrom < tbl.log.length; logFrom++) { const t = tbl.log[logFrom]; if (/^Mano #/.test(t)) continue; addLog(t, /gana|recupera|se lleva/.test(t) ? 'w' : ''); } }
  function addLog(text, cls) { if (!els.log) return; const li = document.createElement('li'); li.textContent = text; if (cls) li.className = cls; els.log.append(li); while (els.log.children.length > 220) els.log.firstChild.remove(); els.log.scrollTop = els.log.scrollHeight; }

  /* bucle: si le toca a un rival, piensa un momento y actúa */
  function step() {
    clearTimeout(timer);
    if (!tbl) return;
    syncLog();
    if (tbl.toAct < 0) return endHand();
    if (tbl.toAct === 0) { busy = false; sfx('turn'); render(); return; }
    busy = true;
    const think = 650 + Math.random() * 900;
    render({ think });
    timer = setTimeout(() => {
      if (!tbl || tbl.toAct <= 0) return;
      const i = tbl.toAct, before = tbl.street, d = E.decide(tbl, i);
      E.act(tbl, i, d);
      if (d.type === 'raise' || d.type === 'call' || d.type === 'allin') sfx('chip');
      if (tbl.street !== before && tbl.board.length) sfx('card');
      step();
    }, think);
  }
  function heroAct(type, to) {
    if (!tbl || tbl.toAct !== 0) return;
    const before = tbl.street;
    try { E.act(tbl, 0, { type, to }); } catch (e) { toastSafe(e.message, true); return; }
    if (type !== 'fold' && type !== 'check') sfx('chip');
    if (tbl.street !== before && tbl.board.length) sfx('card');
    step();
  }
  function endHand() {
    syncLog(); revealed = true;
    const res = tbl.results, me = tbl.seats[0];
    data.hands++;
    let heroWon = 0;
    for (const p of res.pots) if (p.winners.includes(0) && !p.returned) heroWon += p.amount / p.winners.length;
    if (heroWon > 0) { data.won++; if (heroWon > data.best) { data.best = Math.round(heroWon); data.bestHand = res.hands[0] ? res.hands[0].name : ''; } sfx('win'); }
    save();
    render({ end: true });
    // siguiente mano automática si sigues con fichas
    if (me.stack <= 0) autoNext = setTimeout(busted, 1800);
    else autoNext = setTimeout(() => { if (root.classList.contains('open') && tbl && lastHand === tbl.handNo) deal(); }, res.showdown ? 5200 : 2600);
  }
  function busted() {
    render({ end: true });
    els.info.textContent = 'Te has quedado sin fichas en esta mesa.';
    els.act.innerHTML = '';
    const buy = tbl.buy;
    const re = el('<button class="pk-a go" type="button"></button>'); re.textContent = 'Recomprar ' + fmt(buy);
    re.disabled = data.bank < buy;
    re.onclick = () => { if (data.bank < buy) return; data.bank -= buy; save(); tbl.seats[0].stack = buy; addLog('Recompras ' + fmt(buy) + ' fichas', ''); deal(); };
    const out = el('<button class="pk-a sec" type="button">Volver a la recepción</button>'); out.onclick = () => { tbl = null; lobby(); };
    els.act.append(out, re);
  }

  /* ---------- pintar la mesa ---------- */
  function render(o) {
    o = o || {};
    if (!tbl || !els.table) return;
    const t = tbl, me = t.seats[0], end = t.toAct < 0 && t.results;
    els.hand.textContent = '#' + t.handNo;
    if (els.bank) els.bank.textContent = fmt(data.bank);
    // bote (lo ya recogido de calles anteriores) y apuestas de esta calle
    const potAll = E.potTotal(t), inBets = t.seats.reduce((a, s) => a + s.bet, 0), pot = end ? potAll : potAll - inBets;
    els.pot.innerHTML = '';
    if (pot > 0 || end) { els.pot.append(chipsEl(pot)); els.pot.append(Object.assign(document.createElement('span'), { textContent: (end ? 'Bote final ' : 'Bote ') + fmt(pot) })); }
    if (!end && t.toAct >= 0 && t.seats.some(s => s.allIn && !s.folded)) { const sp = E.pots(t); if (sp.length > 1) els.pot.append(Object.assign(document.createElement('small'), { textContent: '· ' + (sp.length - 1) + ' bote' + (sp.length > 2 ? 's' : '') + ' lateral' + (sp.length > 2 ? 'es' : '') })); }
    // mesa
    const winCards = new Set(), winners = new Set();
    if (end) for (const p of t.results.pots) for (const w of p.winners) { winners.add(w); const hh = t.results.hands[w]; if (hh && t.results.showdown && !p.returned) hh.best.forEach(c => winCards.add(c)); }
    const shown = o.dealt ? 0 : boardShown;
    boardShown = t.board.length;
    els.board.innerHTML = '';
    for (let k = 0; k < 5; k++) {
      const c = t.board[k];
      const d = c == null ? cardEl(null) : cardEl(c, { flip: k >= shown });
      if (c != null && k >= shown) d.style.animationDelay = (k - shown) * 120 + 'ms';
      if (c != null && end && t.results.showdown) d.classList.add(winCards.has(c) ? 'win' : 'dim');
      els.board.append(d);
    }
    // asientos
    t.seats.forEach((s, i) => {
      const seat = els.seats[i], [x, y] = seatPos(i);
      seat.style.left = x + '%'; seat.style.top = y + '%';
      seat.classList.toggle('turn', t.toAct === i);
      if (t.toAct === i && o.think) seat.style.setProperty('--think', o.think + 'ms');
      seat.classList.toggle('fold', s.folded && !s.out);
      seat.classList.toggle('out', !!s.out);
      seat.classList.toggle('winner', end && winners.has(i));
      seat.querySelector('.st').textContent = s.allIn && !end ? 'All-in' : fmt(s.stack);
      // cartas
      const cards = seat.querySelector('.cards'); cards.innerHTML = '';
      if (s.hole.length) {
        const showFace = i === 0 || (end && t.results.showdown && !s.folded);
        s.hole.forEach((c, k) => {
          const d = showFace ? cardEl(c, { deal: o.dealt, flip: i !== 0 && end && !o.dealt }) : cardEl(c, { back: true, deal: o.dealt });
          if (o.dealt) { d.style.animationDelay = (k * t.seats.length + i) * 70 + 'ms'; const [bx, by] = [50 - x, 46 - y]; d.style.setProperty('--fx', bx * 4 + 'px'); d.style.setProperty('--fy', by * 3 + 'px'); }
          if (end && t.results.showdown && showFace && !s.folded) d.classList.add(winCards.has(c) ? 'win' : 'dim');
          cards.append(d);
        });
      }
      // etiqueta de la última acción / resultado
      seat.querySelector('.pk-tag') && seat.querySelector('.pk-tag').remove();
      let tag = s.last, cls = '';
      if (end && winners.has(i)) { const won = t.results.pots.filter(p => p.winners.includes(i)).reduce((a, p) => a + Math.floor(p.amount / p.winners.length), 0); const back = t.results.pots.every(p => !p.winners.includes(i) || p.returned); tag = (back ? 'Recupera ' : 'Gana ') + fmt(won); cls = 'win'; }
      else if (tag === 'No va') cls = 'fold'; else if (tag === 'All-in') cls = 'allin'; else if (tag === 'Sube' || tag === 'Apuesta') cls = 'raise';
      if (tag && !(end && !winners.has(i) && tag !== 'No va' && tag !== 'All-in' && t.results.showdown)) { const tg = el('<span class="pk-tag"></span>'); tg.className = 'pk-tag ' + cls; tg.textContent = tag; seat.querySelector('.pk-plate').append(tg); }
      // nombre de la jugada
      const hn = seat.querySelector('.pk-handname');
      if (end && t.results.showdown && t.results.hands[i]) hn.textContent = t.results.hands[i].name;
      else if (i === 0 && !s.folded && s.hole.length && t.board.length) hn.textContent = E.describe(E.bestScore(s.hole.concat(t.board)));
      else hn.textContent = '';
      // apuesta de esta calle
      const bet = els.bets[i], amount = end ? 0 : s.bet;
      bet.hidden = !amount;
      if (amount) { const [bx, by] = betPos(i); bet.style.left = bx + '%'; bet.style.top = by + '%'; bet.innerHTML = ''; bet.append(chipsEl(amount), Object.assign(document.createElement('span'), { textContent: fmt(amount) })); }
    });
    // botón del repartidor
    if (t.button >= 0) { const [x, y] = seatPos(t.button), k = tall() ? .2 : .2; els.btn.style.left = (x + (50 - x) * k + (x < 50 ? 5 : x > 50 ? -5 : 7)) + '%'; els.btn.style.top = (y + (46 - y) * k * 1.3) + '%'; }
    // texto central
    els.banner.textContent = '';
    if (end) {
      const p0 = t.results.pots.filter(p => !p.returned);
      const main = p0[p0.length ? 0 : -1] || t.results.pots[0];
      if (main) { const names = main.winners.map(w => t.seats[w].name === 'Tú' ? 'Ganas' : t.seats[w].name + ' gana'); const hn = t.results.showdown && t.results.hands[main.winners[0]] ? ' con ' + t.results.hands[main.winners[0]].name.toLowerCase() : ''; els.banner.textContent = (main.winners.length > 1 ? 'Bote dividido' + hn : names[0] + ' ' + fmt(main.amount) + hn); }
    }
    controls(o);
  }

  /* ---------- barra de acciones del jugador ---------- */
  function controls(o) {
    const t = tbl, act = els.act, info = els.info; act.innerHTML = '';
    const me = t.seats[0];
    if (t.toAct < 0) {
      info.innerHTML = '';
      const won = t.results && t.results.pots.some(p => p.winners.includes(0) && !p.returned);
      info.append(won ? '¡Bien jugado! ' : '', 'Fichas en la mesa: ', Object.assign(document.createElement('b'), { textContent: fmt(me.stack) }), ' · la siguiente mano empieza sola.');
      if (me.stack > 0) { const nx = el('<button class="pk-a go" type="button">Siguiente mano <small>Intro</small></button>'); nx.onclick = () => deal(); act.append(nx); }
      return;
    }
    if (t.toAct !== 0) {
      info.innerHTML = '';
      const who = t.seats[t.toAct].name;
      info.append(me.folded ? 'Te has retirado de esta mano. ' : '', 'Pensando: ', Object.assign(document.createElement('b'), { textContent: who }), '…');
      if (!me.folded && !me.allIn) info.append(' · Tus fichas: ', Object.assign(document.createElement('b'), { textContent: fmt(me.stack) }));
      if (me.folded) { const sk = el('<button class="pk-a sec" type="button">Ver resultado rápido</button>'); sk.onclick = fastForward; act.append(sk); }
      return;
    }
    const L = E.legal(t, 0);
    info.innerHTML = '';
    info.append('Te toca. ', L.toCall ? 'Para igualar: ' : 'Puedes pasar. ', L.toCall ? Object.assign(document.createElement('b'), { textContent: fmt(L.toCall) }) : '', ' · Bote: ', Object.assign(document.createElement('b'), { textContent: fmt(L.pot) }));
    const fold = el('<button class="pk-a fold" type="button">No ir <small>F</small></button>');
    fold.onclick = () => heroAct('fold');
    const call = el('<button class="pk-a call" type="button"></button>');
    call.innerHTML = L.canCheck ? 'Pasar <small>C</small>' : (L.toCall >= me.stack ? 'All-in ' : 'Igualar ') + '<small>' + fmt(L.toCall) + ' · C</small>';
    call.onclick = () => heroAct(L.canCheck ? 'check' : 'call');
    act.append(fold, call);
    if (L.canCheck) fold.title = 'Puedes pasar gratis; retirarte no tiene sentido salvo que quieras';
    if (L.canRaise) {
      const rz = el('<div class="pk-raise"><div class="row"></div><div class="row"><input type="range" aria-label="Cantidad de la subida"><input type="number" inputmode="numeric" aria-label="Subir a"></div></div>');
      const pre = rz.querySelector('.row'), range = rz.querySelector('input[type=range]'), num = rz.querySelector('input[type=number]');
      range.min = num.min = L.minTo; range.max = num.max = L.maxTo; range.step = t.sb;
      const potTo = mult => Math.min(L.maxTo, Math.max(L.minTo, Math.round((L.currentBet + (L.pot + L.toCall) * mult) / t.sb) * t.sb));
      const presets = L.opening ? [['½ bote', .5], ['¾', .75], ['Bote', 1], ['All-in', 0]] : [['Mín', -1], ['½ bote', .5], ['Bote', 1], ['All-in', 0]];
      if (t.street === 'preflop' && L.currentBet === t.bb) presets.splice(0, presets.length, ['×2,5', 'x2.5'], ['×3', 'x3'], ['Bote', 1], ['All-in', 0]);
      const val = { v: L.minTo };
      const set = v => { v = Math.max(L.minTo, Math.min(L.maxTo, Math.round(+v || 0))); val.v = v; range.value = v; num.value = v; raise.innerHTML = (v >= L.maxTo ? 'All-in ' : (L.opening ? 'Apostar ' : 'Subir a ')) + '<small>' + fmt(v) + ' · R</small>'; };
      for (const [label, m] of presets) {
        const b = el('<button type="button" class="pre"></button>'); b.textContent = label;
        b.onclick = () => set(m === 0 ? L.maxTo : m === -1 ? L.minTo : typeof m === 'string' ? Math.round(+m.slice(1).replace(',', '.') * t.bb) : potTo(m));
        pre.append(b);
      }
      range.oninput = () => set(range.value); num.onchange = () => set(num.value);
      num.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); set(num.value); heroAct('raise', val.v); } };
      const raise = el('<button class="pk-a raise" type="button"></button>');
      raise.onclick = () => heroAct('raise', val.v);
      set(t.street === 'preflop' && L.currentBet === t.bb ? 3 * t.bb : L.opening ? potTo(.5) : L.minTo);
      act.prepend(rz); act.append(raise);
      els.raise = () => heroAct('raise', val.v);
    } else els.raise = null;
    setTimeout(() => { if (call.isConnected && !root.contains(document.activeElement)) call.focus(); }, 0);
  }
  /* si ya no juegas la mano, los rivales terminan sin pausas */
  function fastForward() {
    clearTimeout(timer);
    let guard = 0;
    while (tbl && tbl.toAct > 0 && guard++ < 300) E.act(tbl, tbl.toAct, E.decide(tbl, tbl.toAct, 120));
    step();
  }

  function onKey(e) {
    if (!isOpen()) return;
    e.stopPropagation();
    const tg = e.target, typing = tg && (tg.tagName === 'INPUT' && tg.type !== 'range');
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (typing || !tbl) return;
    const k = e.key.toLowerCase();
    if (tbl.toAct === 0) {
      const L = E.legal(tbl, 0);
      if (k === 'f') { e.preventDefault(); heroAct('fold'); }
      else if (k === 'c') { e.preventDefault(); heroAct(L.canCheck ? 'check' : 'call'); }
      else if (k === 'r' && els.raise) { e.preventDefault(); els.raise(); }
    } else if (tbl.toAct < 0 && k === 'enter' && tbl.seats[0].stack > 0 && !(tg && tg.tagName === 'BUTTON')) { e.preventDefault(); deal(); }
  }

  function toastSafe(msg, bad) { try { toast(msg, bad); } catch (e) { } }

  function open() {
    const r = ensure();
    try { Bus.emit('ui:overlay'); } catch (e) { }
    r.classList.add('open');
    if (tbl) { render(); if (tbl.toAct > 0) step(); else if (tbl.toAct < 0 && tbl.seats[0].stack > 0) { clearTimeout(autoNext); autoNext = setTimeout(() => { if (r.classList.contains('open') && tbl && lastHand === tbl.handNo) deal(); }, 2000); } }
    else lobby();
    setTimeout(() => { if (!r.contains(document.activeElement)) { const b = r.querySelector('.pk-a:not(:disabled), button'); if (b) b.focus(); } }, 40);
  }
  /* cerrar pausa la partida: al volver sigue donde estaba */
  function close() {
    if (!root) return;
    clearTimeout(timer); clearTimeout(autoNext);
    root.classList.remove('open');
    const c = document.getElementById('world'); if (c) c.focus();
  }
  const isOpen = () => !!(root && root.classList.contains('open'));
  return { open, close, isOpen, get table() { return tbl; }, get bank() { return data.bank; } };
})();

/* invitación al entrar en la sala de póker de la oficina */
const PokerRoom = (() => {
  let card = null, inside = false;
  function init() {
    const stage = document.getElementById('stage'); if (!stage || !World.rooms.POKER) return;
    card = document.createElement('div'); card.id = 'pk-invite'; card.hidden = true;
    card.innerHTML = '<div><b>Sala de póker</b><small>Mesa de Texas Hold\'em · fichas ficticias</small></div><button type="button" class="btn sm">Jugar</button>';
    card.querySelector('button').onclick = () => PokerUI.open();
    stage.append(card);
    const st = document.createElement('style');
    st.textContent = '#pk-invite{position:absolute;left:50%;bottom:calc(18px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:6;display:flex;align-items:center;gap:14px;background:linear-gradient(#2c211b,#1b1410);color:#efe5d5;border:1.5px solid #c9a96a;border-radius:14px;padding:10px 12px 10px 16px;box-shadow:0 12px 30px rgba(0,0,0,.5)}#pk-invite b{display:block;font-family:var(--f-display);color:#f1d9a0}#pk-invite small{color:#cdbb9f;font-size:12px}#pk-invite .btn{background:#c79a4b;color:#20160f;border-color:#9c7430;font-weight:700}@media (max-width:760px){#pk-invite{bottom:calc(150px + env(safe-area-inset-bottom,0px))}}';
    document.head.append(st);
    const hud = document.querySelector('#stage .hud');
    if (hud) { const b = document.createElement('button'); b.className = 'hb'; b.id = 'z-poker'; b.type = 'button'; b.setAttribute('aria-label', 'Abrir la sala de póker'); b.title = 'Sala de póker'; b.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'; b.onclick = () => PokerUI.open(); hud.append(b); }
    let f = 0;
    Bus.on('view:frame', () => {
      if (++f % 10) return;
      const p = View._player && View._player(); if (!p) return;
      const now = World.roomOf(p.x, p.y) === 'POKER';
      if (now !== inside) { inside = now; card.hidden = !now || PokerUI.isOpen(); }
    });
    window.addEventListener('keydown', e => { if (inside && !PokerUI.isOpen() && (e.key === 'p' || e.key === 'P') && !(e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName))) PokerUI.open(); });
  }
  return { init };
})();
