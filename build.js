// Construye las dos versiones de La Cueva a partir de src/:
//  - dist/la-cueva.html  → artefacto de Claude (un único archivo, IA y datos de tu sesión de Claude)
//  - public/             → versión desplegada en Vercel (index.html + app.js + logo; datos e IA en el servidor)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildSync, transformSync } from 'esbuild';

const root = path.dirname(fileURLToPath(import.meta.url));
const S = f => fs.readFileSync(path.join(root, 'src', f), 'utf8');
const JS = ['10_core.js', '11_chars.js', '12_tiles.js', '13_props.js', '20_data.js', '30_world.js', '45_controls.js', '50_view.js', '60_store.js', '65_agents.js', '70_ai.js', '72_chat.js', '75_orch.js', '80_ui.js', '85_panels.js', '86_games.js', '87_poker.js', '88_poker_ui.js', '89_chess.js', '89_chess_ui.js', '89_race.js', '89_race_ui.js', '90_main.js'];
const logoBuf = fs.readFileSync(path.join(root, 'assets/logo.png'));
const studioJs = buildSync({ entryPoints: [path.join(root, 'src/studio/index.js')], bundle: true, minify: true, write: false, format: 'iife', platform: 'browser', target: 'es2020', legalComments: 'inline' }).outputFiles[0].text;
// Los juegos de la planta 1 no forman parte del orquestador ni del worker: se minifican para que pesen menos al cargar.
const GAMES = new Set(['86_games.js', '87_poker.js', '88_poker_ui.js', '89_chess.js', '89_chess_ui.js', '89_race.js', '89_race_ui.js']);
const part = f => (GAMES.has(f) ? transformSync(S(f), { minify: true, target: 'es2020', legalComments: 'none' }).code : S(f));
const appJs = studioJs + '\n' + JS.map(part).join('\n');

// 1) artefacto
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
const artifact = S('00_head.html') + '\n' + S('05_body.html') + '\n<script>\nconst LOGO_SRC = "data:image/png;base64,' + logoBuf.toString('base64') + '";\n' + appJs + '\n</script>\n';
fs.writeFileSync(path.join(root, 'dist/la-cueva.html'), artifact);

// 2) versión con backend
const pub = path.join(root, 'public');
fs.mkdirSync(pub, { recursive: true });
const app = 'const LOGO_SRC = "/logo.png";\n' + appJs + '\n';
const build = crypto.createHash('sha256').update(app).digest('hex').slice(0, 12);
const head = S('00_head.html').replace('</style>', S('server_gate.css') + '\n</style>') + '\n<link rel="icon" href="/logo.png">';
const remote = fs.readFileSync(path.join(root, 'shared/remote.cjs'), 'utf8');
// documento completo (en Claude lo envuelve el propio artefacto; aquí hace falta para móvil y modo estándar)
const skeleton = '<!doctype html>\n<html lang="es">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n<meta name="theme-color" content="#344C3D">\n<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-title" content="The Cave">\n<link rel="apple-touch-icon" href="/icon.png">\n<link rel="manifest" href="/manifest.json">\n';
const index = skeleton + head + '\n</head>\n<body>\n' + S('05_body.html') + '\n<script>window.LC_BUILD = "' + build + '";</script>\n<script>\n' + remote + '\n</script>\n<script>\n' + S('server_boot.js') + '\n</script>\n</body>\n</html>\n';
fs.writeFileSync(path.join(pub, 'index.html'), index);
fs.writeFileSync(path.join(pub, 'app.js'), app);
fs.copyFileSync(path.join(root, 'assets/logo.png'), path.join(pub, 'logo.png'));
if (fs.existsSync(path.join(root, 'assets/icon.png'))) fs.copyFileSync(path.join(root, 'assets/icon.png'), path.join(pub, 'icon.png'));
fs.writeFileSync(path.join(pub, 'manifest.json'), JSON.stringify({ name: 'The Cave', short_name: 'The Cave', start_url: '/', display: 'standalone', background_color: '#344C3D', theme_color: '#344C3D', lang: 'es', icons: [{ src: '/icon.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] }, null, 2));

console.log('artefacto', (artifact.length / 1024).toFixed(0) + ' KB · servidor', ((index.length + app.length) / 1024).toFixed(0) + ' KB · build ' + build);
