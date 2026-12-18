/* ============================================================
   LA CUEVA · sala de juegos (planta 1)
   Une la oficina con los juegos: invitación al acercarse a cada mesa,
   botón del mapa para subir o bajar y abrir un juego, y pausa de la
   oficina mientras un juego ocupa la pantalla. Los juegos solo usan el
   navegador: no llaman a la IA, no escriben en la base de datos y no
   cuestan dinero.
   ============================================================ */
const Games = (() => {
  const LIST = {
    poker: { name: 'Mesa de póker', sub: 'Texas Hold\'em · fichas ficticias', ui: () => (typeof PokerUI !== 'undefined' ? PokerUI : null) },
    chess: { name: 'Ajedrez', sub: 'Contra un rival automático o a dos', ui: () => (typeof ChessUI !== 'undefined' ? ChessUI : null) },
    race: { name: 'Simulador de carreras', sub: 'Dos puestos · un circuito', ui: () => (typeof RaceUI !== 'undefined' ? RaceUI : null) }
  };
  let current = null, card = null, nearId = null, menu = null, btn = null;

  /* un juego se abre: la oficina deja de dibujarse y de leer el teclado */
  function opened(id) {
    current = id;
    try { View.pause(true); } catch (e) { }
    try { Bus.emit('ui:overlay'); } catch (e) { }
    if (card) card.hidden = true; closeMenu();
  }
  function closed(id) {
    if (current === id) current = null;
    try { View.pause(false); } catch (e) { }
    nearId = null; check(true);
    const c = document.getElementById('world'); if (c) c.focus();
  }
  function open(id) { const g = LIST[id], ui = g && g.ui(); if (ui) ui.open(); }
  const isOpen = () => !!current;

  const CSS = `
#gm-invite{position:absolute;left:50%;bottom:calc(18px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:6;display:flex;align-items:center;gap:14px;background:linear-gradient(#2c211b,#1b1410);color:#efe5d5;border:1.5px solid #c9a96a;border-radius:14px;padding:10px 12px 10px 16px;box-shadow:0 12px 30px rgba(0,0,0,.5);max-width:calc(100% - 24px)}
#gm-invite[hidden]{display:none}
#gm-invite b{display:block;font-family:var(--f-display);color:#f1d9a0}
#gm-invite small{color:#cdbb9f;font-size:12px}
#gm-invite kbd{font:inherit;font-size:11px;border:1px solid rgba(239,229,213,.35);border-radius:4px;padding:0 4px;margin-left:4px;color:#e9dcc6}
#gm-invite .btn{background:#c79a4b;color:#20160f;border-color:#9c7430;font-weight:700;white-space:nowrap}
#gm-menu{position:absolute;right:calc(64px + env(safe-area-inset-right,0px));bottom:calc(14px + env(safe-area-inset-bottom,0px));z-index:7;width:260px;max-width:calc(100% - 84px);background:linear-gradient(#2c211b,#1b1410);color:#efe5d5;border:1.5px solid #c9a96a;border-radius:14px;padding:8px;box-shadow:0 14px 34px rgba(0,0,0,.55)}
#gm-menu[hidden]{display:none}
#gm-menu h3{margin:4px 8px 8px;font:700 12px var(--f-body);letter-spacing:.08em;text-transform:uppercase;color:#c9a96a}
#gm-menu button{display:flex;flex-direction:column;align-items:flex-start;width:100%;text-align:left;border:0;background:none;color:inherit;border-radius:10px;padding:8px 10px;font:inherit;cursor:pointer}
#gm-menu button:hover,#gm-menu button:focus-visible{background:#344c3d;outline:none}
#gm-menu button b{font-weight:600;font-size:14px}
#gm-menu button small{color:#cdbb9f;font-size:12px}
#gm-menu hr{border:0;border-top:1px solid rgba(201,169,106,.3);margin:6px 4px}
@media (max-width:760px){#gm-invite{bottom:calc(150px + env(safe-area-inset-bottom,0px))}#gm-menu{bottom:calc(150px + env(safe-area-inset-bottom,0px))}}`;

  function closeMenu() { if (menu) menu.hidden = true; if (btn) btn.setAttribute('aria-expanded', 'false'); }
  function toggleMenu() {
    if (!menu) return;
    if (!menu.hidden) { closeMenu(); return; }
    const up = View.floor === 1;
    menu.innerHTML = '<h3>Sala de juegos · planta 1</h3>';
    for (const [id, g] of Object.entries(LIST)) {
      if (!g.ui()) continue;
      const b = document.createElement('button'); b.type = 'button';
      b.innerHTML = '<b></b><small></small>'; b.querySelector('b').textContent = g.name; b.querySelector('small').textContent = g.sub;
      b.onclick = () => { closeMenu(); open(id); };
      menu.append(b);
    }
    menu.append(document.createElement('hr'));
    const go = document.createElement('button'); go.type = 'button';
    go.innerHTML = up ? '<b>Bajar a la oficina</b><small>Volver a la planta baja</small>' : '<b>Subir a la planta 1</b><small>Pasea por la sala de juegos</small>';
    go.onclick = () => { closeMenu(); View.goFloor(up ? 0 : 1); };
    menu.append(go);
    menu.hidden = false; btn.setAttribute('aria-expanded', 'true');
    const first = menu.querySelector('button'); if (first) first.focus();
  }

  /* invitación al acercarse a una mesa de la planta 1 */
  function check(force) {
    if (!card || current) return;
    const p = View._player && View._player(); if (!p) return;
    let best = null, bd = Infinity;
    for (const g of (World.games || [])) { if (!LIST[g.id] || !LIST[g.id].ui()) continue; const d = Math.hypot(g.x - p.x, g.y - p.y); if (d < g.r && d < bd) { bd = d; best = g; } }
    const id = best ? best.id : null;
    if (id === nearId && !force) return;
    nearId = id;
    if (!best) { card.hidden = true; return; }
    card.querySelector('b').textContent = best.label;
    card.querySelector('small').innerHTML = '';
    card.querySelector('small').append(document.createTextNode(best.hint || LIST[id].sub));
    card.hidden = false;
  }

  function init() {
    const stage = document.getElementById('stage'); if (!stage || !World.games) return;
    const st = document.createElement('style'); st.id = 'gm-css'; st.textContent = CSS; document.head.append(st);
    card = document.createElement('div'); card.id = 'gm-invite'; card.hidden = true;
    card.innerHTML = '<div><b></b><small></small></div><button type="button" class="btn sm">Jugar<kbd>E</kbd></button>';
    card.querySelector('button').onclick = () => { if (nearId) open(nearId); };
    stage.append(card);
    menu = document.createElement('div'); menu.id = 'gm-menu'; menu.hidden = true; menu.setAttribute('role', 'menu'); stage.append(menu);
    const hud = document.querySelector('#stage .hud');
    if (hud) {
      btn = document.createElement('button'); btn.className = 'hb'; btn.id = 'z-games'; btn.type = 'button';
      btn.setAttribute('aria-label', 'Sala de juegos'); btn.setAttribute('aria-haspopup', 'menu'); btn.setAttribute('aria-expanded', 'false'); btn.title = 'Sala de juegos (planta 1)';
      btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="7" width="18" height="11" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7.5 10.5v4M5.5 12.5h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="15.5" cy="11.5" r="1.2" fill="currentColor"/><circle cx="17.5" cy="13.8" r="1.2" fill="currentColor"/></svg>';
      btn.onclick = e => { e.stopPropagation(); toggleMenu(); };
      hud.append(btn);
    }
    document.addEventListener('pointerdown', e => { if (menu && !menu.hidden && !menu.contains(e.target) && e.target !== btn && !(btn && btn.contains(e.target))) closeMenu(); });
    let f = 0;
    Bus.on('view:frame', () => { if (++f % 8 === 0) check(); });
    Bus.on('floor:change', () => { closeMenu(); nearId = undefined; check(true); });
    window.addEventListener('keydown', e => {
      if (current) return;
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.key === 'Escape' && menu && !menu.hidden) { closeMenu(); return; }
      if (!card || card.hidden || !nearId) return;
      const k = e.key.toLowerCase();
      if (k === 'e' || (k === 'p' && nearId === 'poker')) { e.preventDefault(); open(nearId); }
    });
  }
  return { init, open, opened, closed, isOpen, LIST, get current() { return current; } };
})();
