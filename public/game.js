import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LOGO } from './logo.js';
import { LANGS } from './i18n.js';
import { NETWORKS } from './networks.js';
import { RULES, begin as beginRun, expand, encode, decode, newLog, record } from './run.js';
import { LANES, LANE_W, ROW, DT, laneX, laneAt, buildWeeks, resumeAt, career, step, mult, POWERS, validUser } from './level.js';

const $ = id => document.getElementById(id);
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
// Modo Navidad: del 1 de diciembre a Reyes. Solo cambia cómo se ve y se oye; la física y el ranking son los mismos.
const today = new Date(), season = today.getMonth() === 11 || (today.getMonth() === 0 && today.getDate() < 7);
let xmas = season && store.get('xmas') !== '0';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- Textos ---------- */
let lang = store.get('lang');
if (!LANGS[lang]) lang = (navigator.languages ?? []).map(l => l.slice(0, 2)).find(l => LANGS[l]) ?? 'en';
let T = LANGS[lang];
const el = (tag, props, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const num = n => new Intl.NumberFormat(lang, { useGrouping: 'always' }).format(n);
const fmt = (d, o) => new Intl.DateTimeFormat(lang, { timeZone: 'UTC', ...o }).format(new Date(d));
const month = d => fmt(d, { month: 'long', year: 'numeric' });
const full = d => fmt(d, { day: 'numeric', month: 'long', year: 'numeric' });

/* ---------- Reto recibido por enlace ---------- */
// ponytail: la puntuación viaja en la URL y se puede falsear; un ranking global de verdad pide un backend que repita la partida.
const q = new URLSearchParams(location.search);
const int = k => { const n = parseInt(q.get(k), 10); return n > 0 && n < 1e9 ? n : 0; };
let rival = validUser(q.get('u')) && int('r')
  ? { user: q.get('u'), row: int('r'), score: int('s'), lap: int('v'), cont: int('c'), by: validUser(q.get('by')) ? q.get('by') : '', date: /^\d{4}-\d\d-\d\d$/.test(q.get('d')) && !isNaN(Date.parse(q.get('d'))) ? q.get('d') : null } : null;
const rivalNow = () => (rival && game && rival.user.toLowerCase() === game.user.toLowerCase() ? rival : null);

/* ---------- Sonido: el historial es la partitura ---------- */
let ac;
const off = Object.fromEntries(['music', 'sfx'].map(k => [k, (store.get(k) ?? (store.get('muted') === '1' ? '0' : '1')) === '0'])); // «muted»: el ajuste único de antes
const SCALE = [220, 261.6, 293.7, 329.6, 392, 440, 523.3];
// «Jingle Bells» (1857), una nota cada dos filas: suena solo si esa semana hubo commits.
const JINGLE = [...'EEE.EEE.EGCDE...FFFFFEEEEDDED.G.EEE.EEE.EGCDE...FFFFFEEEGGFDC...'].map(n => ({ C: 523.3, D: 587.3, E: 659.3, F: 698.5, G: 784 })[n]);
const beep = (...a) => off.sfx || tone(...a), tune = (...a) => off.music || tone(...a); // efectos y música, por separado
function tone(f, dur = 0.12, vol = 0.08, type = 'triangle', to = f, wait = 0) {
  if (!ac) return;
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + wait;
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur);
}

// Música de fondo: 16 compases a 132 BPM en bucle (brag-output/loop.py). En Navidad manda «Jingle Bells».
const BEAT = 60 / 132;
let band = null, bandAt = 0, playing = false;
function music() {
  const on = !!ac && !off.music && !xmas && !paused && !document.hidden && ['play', 'tour', 'dying'].includes(mode);
  if (on && !band) {
    band = new GainNode(ac, { gain: 0 }); band.connect(ac.destination);
    fetch('/music.mp3').then(r => r.arrayBuffer()).then(b => ac.decodeAudioData(b)).then(buffer => {
      const src = new AudioBufferSourceNode(ac, { buffer, loop: true, loopStart: 0.1, loopEnd: 0.1 + 64 * BEAT });
      src.connect(band); src.start(0, 0.1); bandAt = ac.currentTime;
    }).catch(() => {}); // sin música se juega igual
  }
  if (on !== playing) { playing = on; band.gain.setTargetAtTime(on ? 0.12 : 0, ac.currentTime, on ? 0.3 : 0.08); }
}
const nextBeat = () => { const q = BEAT / 4; return (q - ((ac.currentTime - bandAt) % q)) % q; }; // próxima semicorchea

/* ---------- Escena ---------- */
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas: $('world'), antialias: true }); }
catch (e) { $('error').textContent = T.egl; $('error').hidden = false; $('form').hidden = true; throw e; }
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.1, 500);
scene.fog = new THREE.Fog(0, 90, 205);
scene.background = new THREE.Color();
scene.add(new THREE.HemisphereLight(0xffffff, 0xb8c4cc, 2.1));
const light = new THREE.DirectionalLight(0xfff4e0, 1.7);
light.position.set(-14, 26, 12); light.castShadow = true; light.shadow.mapSize.set(2048, 2048);
Object.assign(light.shadow.camera, { left: -28, right: 28, top: 45, bottom: -20, far: 90 });
light.shadow.bias = -0.0006; light.shadow.normalBias = 0.04;
light.target.position.set(0, 0, -14);
scene.add(light, light.target);

const C = a => a.map(c => new THREE.Color(c));
const palette = a => a.map(t => ({ ...t, css: t.cells.map(c => c.getStyle()), sky: new THREE.Color(t.sky), ground: new THREE.Color(t.ground) }));
const NORMAL = palette([
  { sky: '#cfe9f5', ground: '#f6f8fa', ink: '#1f2328', cells: C(['#e3e8ec', '#9be9a8', '#40c463', '#30a14e', '#216e39']) },
  { sky: '#ffc9a3', ground: '#fff1e4', ink: '#3b1d10', cells: C(['#f5ddca', '#9be9a8', '#40c463', '#30a14e', '#216e39']) },
  { sky: '#0d1117', ground: '#161b22', ink: '#f0f6fc', cells: C(['#262d36', '#0e5a34', '#0c8a3e', '#26a641', '#39d353']) },
]);
const WINTER = palette([
  { sky: '#a9cde6', ground: '#fafcff', ink: '#1f2328', cells: C(['#e6eef6', '#9be9a8', '#40c463', '#30a14e', '#216e39']) },
  { sky: '#f0b9b4', ground: '#fff6f4', ink: '#3b1d10', cells: C(['#f6e4e2', '#9be9a8', '#40c463', '#30a14e', '#216e39']) },
  { sky: '#0b1830', ground: '#2b3d5c', ink: '#f0f6fc', cells: C(['#3a4d6e', '#0e5a34', '#0c8a3e', '#26a641', '#39d353']) },
]);
let THEMES = xmas ? WINTER : NORMAL;
const FESTIVE = C(['#e6eef6', '#ff9c9c', '#f0525c', '#cf222e', '#8c1620']); // en modo Navidad, diciembre va de rojo
const SPOOKY = C(['#e3e8ec', '#ffee4a', '#ffc501', '#fe9600', '#8a3b00']); // GitHub tiñe su gráfico así en Halloween

const lambert = o => new THREE.MeshLambertMaterial(o);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(500, 600).rotateX(-Math.PI / 2), lambert({}));
ground.receiveShadow = true; scene.add(ground);

const AHEAD = 42, FAR = 20, BEHIND = 3, MAX = (AHEAD + FAR + BEHIND + 1) * LANES; // FAR: filas extra que se ven desde lo alto
function instanced(geo, mat, n, shadow = true) {
  const m = new THREE.InstancedMesh(geo, mat, n);
  m.frustumCulled = false; m.castShadow = shadow; m.count = 0; scene.add(m); return m;
}
const paint = (geo, color) => {
  const g = geo.index ? geo.toNonIndexed() : geo, c = new THREE.Color(color), n = g.attributes.position.count;
  g.deleteAttribute('uv');
  g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => c.toArray()[i % 3]), 3));
  return g;
};
// Las torres son bloques altos que asoman del suelo: así el bisel nunca se deforma.
const TALL = 14;
const towers = instanced(new RoundedBoxGeometry(LANE_W - 0.3, TALL, ROW - 0.45, 2, 0.16), lambert({}), MAX);
towers.receiveShadow = true; towers.setColorAt(0, new THREE.Color());

const ball = (r, x, y, z, c) => paint(new THREE.IcosahedronGeometry(r, 2).translate(x, y, z), c);
const legs = [-1, 1].flatMap(s => [-0.4, 0, 0.4].map(z =>
  paint(new THREE.BoxGeometry(0.55, 0.1, 0.1).rotateZ(s * -0.6).translate(s * 0.68, 0.24, z), '#3d0d10')));
const bugs = instanced(mergeGeometries([
  paint(new THREE.IcosahedronGeometry(0.62, 2).scale(1, 0.75, 1.1).translate(0, 0.5, 0), '#e5343f'), ball(0.36, 0, 0.5, 0.68, '#3d0d10'),
  ball(0.13, -0.17, 0.66, 0.95, '#fff'), ball(0.13, 0.17, 0.66, 0.95, '#fff'), ...legs]), lambert({ vertexColors: true }), MAX);

// Navidad: gorros para los bugs, nieve sobre las torres, luces en los pórticos y nevada
const hats = instanced(mergeGeometries([paint(new THREE.ConeGeometry(0.36, 0.7, 12).rotateX(0.25).translate(0, 1.28, 0.3), '#cf222e'), paint(new THREE.TorusGeometry(0.33, 0.1, 6, 14).rotateX(Math.PI / 2 + 0.25).translate(0, 0.96, 0.22), '#fff'), ball(0.14, 0, 1.64, 0.4, '#fff')]), lambert({ vertexColors: true }), MAX);
const caps = instanced(new RoundedBoxGeometry(LANE_W - 0.2, 0.42, ROW - 0.35, 3, 0.2), lambert({ color: '#fff', emissive: '#8fa9c9', emissiveIntensity: 0.25 }), MAX);
const bulbs = mergeGeometries(Array.from({ length: 34 }, (_, i) => { const u = i / 33 * 36, [x, y] = u < 9 ? [-9.1, u - 6.8] : u > 27 ? [9.1, 29.2 - u] : [u - 18, 2.05 - Math.sin((u % 6) / 6 * Math.PI) * 0.5]; return ball(0.26, x, y, 0.4, ['#ff4d5a', '#ffd33d', '#58a6ff', '#7ee787'][i % 4]); }));
const bulbMat = new THREE.MeshBasicMaterial({ vertexColors: true });
const FLAKES = 2400, flakes = Float32Array.from({ length: FLAKES * 3 }, () => Math.random());
const snow = (() => {
  const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = 32; x.fillStyle = '#fff'; x.arc(16, 16, 14, 0, 7); x.fill();
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FLAKES * 3), 3));
  const m = new THREE.Points(g, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), size: 0.46, transparent: true, opacity: 0.9, depthWrite: false }));
  m.frustumCulled = false; scene.add(m); return m;
})();
function snowfall(vz) {
  const a = snow.geometry.attributes.position, wrap = (v, n) => v - Math.floor(v / n) * n;
  for (let i = 0; i < FLAKES; i++) { const [u, v, w] = flakes.subarray(i * 3, i * 3 + 3); a.setXYZ(i, u * 90 - 45 + Math.sin(clock * (0.5 + w) + u * 20) * 0.8, wrap(v * 44 - clock * (3 + u * 3), 44), wrap(w * 125 + vz, 125) - 122); }
  a.needsUpdate = true;
}

const starShape = new THREE.Shape(Array.from({ length: 10 }, (_, i) => {
  const a = (i * Math.PI) / 5 + Math.PI / 2, r = i % 2 ? 0.25 : 0.55; return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r);
}));
const starGeo = new THREE.ExtrudeGeometry(starShape, { depth: 0.16, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1 }).translate(0, 0, -0.08);
const stars = instanced(starGeo, lambert({ color: '#ffc21a', emissive: '#a86400', emissiveIntensity: 0.55 }), MAX);
const shieldGeo = new THREE.OctahedronGeometry(0.6), blue = lambert({ color: '#2f81f7', emissive: '#0b3f9c', flatShading: true });
const shields = instanced(shieldGeo, blue, 16);

// Cajas sorpresa, del rosa de GitHub Sponsors
const boxTex = (color, ink, rows) => {
  const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = 70;
  x.fillStyle = color; x.fillRect(0, 0, 70, 70); x.fillStyle = ink;
  rows.forEach((l, j) => [...l].forEach((v, i) => v === '1' && x.fillRect(10.5 + i * 7, 10.5 + j * 7, 6, 6)));
  return Object.assign(new THREE.CanvasTexture(c), { colorSpace: THREE.SRGBColorSpace });
};
const mystery = boxTex('#db61a2', '#fff', ['0111110', '1100011', '0000011', '0001110', '0001100', '0000000', '0001100']);
const gift = boxTex('#cf222e', '#ffd33d', ['0110110', '0011100', '0001000', '1111111', '0001000', '0001000', '0001000']); // lazo
const boxes = instanced(new RoundedBoxGeometry(1.35, 1.35, 1.35, 2, 0.14), lambert({ map: xmas ? gift : mystery, emissive: '#5c1239', emissiveIntensity: 0.5 }), 24);

// Avión de papel: morado «merged».
const plane = (() => {
  const n = [0, 0, -1.25], w = 0.98, tri = (a, b, c, col) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(6, 2)); g.computeVertexNormals(); return paint(g, col);
  };
  const L = [-w, 0.22, 0.85], R = [w, 0.22, 0.85], l = [-0.16, 0.1, 0.8], r = [0.16, 0.1, 0.8], k = [0, -0.36, 0.72];
  return mergeGeometries([tri(n, L, l, '#a475f9'), tri(n, r, R, '#8250df'), tri(n, l, k, '#5a2fb0'), tri(n, k, r, '#4a2499')]);
})();
const ship = new THREE.Group();
ship.add(new THREE.Mesh(plane, lambert({ vertexColors: true, side: THREE.DoubleSide })));
ship.children[0].castShadow = true;
const nose = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 2).translate(0, 0.02, -1.2), new THREE.MeshBasicMaterial({ color: '#ff2d3d' })); ship.add(nose);
const orbs = [0, 1, 2].map(() => { const m = new THREE.Mesh(shieldGeo, blue); m.scale.setScalar(0.3); scene.add(m); return m; });
scene.add(ship);
const trail = instanced(new THREE.IcosahedronGeometry(0.13, 1), new THREE.MeshBasicMaterial({ color: '#8250df' }), 16, false);
const debris = instanced(new THREE.BoxGeometry(0.28, 0.28, 0.28), lambert({}), 90);
debris.setColorAt(0, new THREE.Color());
let bits = [];

// El objetivo del vuelo: el avatar, como un sol en el horizonte.
const sun = new THREE.Group();
const disc = (r, z, mat) => { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 64), mat); m.position.z = z; sun.add(m); return m; };
disc(33, -1, new THREE.MeshBasicMaterial({ color: '#fff', fog: false }));
const face = disc(31, 0, new THREE.MeshBasicMaterial({ fog: false }));
sun.position.set(0, 33, -240); sun.visible = false; scene.add(sun);

function sign(text, color) {
  const c = document.createElement('canvas'), x = c.getContext('2d'), font = '850 150px "Mona Sans",sans-serif';
  x.font = font; c.width = x.measureText(text).width + 90; c.height = 210;
  x.fillStyle = color; x.roundRect(0, 0, c.width, c.height, 34); x.fill();
  x.font = font; x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.fillText(text, 45, 112);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry((c.width / c.height) * 4, 4), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
  scene.add(m); return m;
}
// Arco de checkpoint: el rótulo del año colgado de un pórtico
const gateGeo = mergeGeometries([new THREE.BoxGeometry(0.5, 12.6, 0.5).translate(-9.1, -3.7, 0), new THREE.BoxGeometry(0.5, 12.6, 0.5).translate(9.1, -3.7, 0), new THREE.BoxGeometry(18.7, 0.5, 0.5).translate(0, 2.4, 0)]);
const gateMat = lambert({ color: '#216e39' });

function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 0.8 ? 80 : 60;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

/* ---------- Partida ---------- */
let game = null, mode = 'home', paused = false, clock = 0, last = 0, acc = 0, overAt = 0, jump = false, use = false, drag = null;
const held = new Set(), path = [], cam = { x: 0, home: 1, shake: 0, lift: 0 };
let tour = null; // vista previa del circuito: { t, dur, from, z, year }

const demoDays = Array.from({ length: 900 }, (_, i) => {
  const wk = i % 7, n = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
  return { date: new Date(Date.UTC(2023, 0, 1) + i * 864e5).toISOString().slice(0, 10), count: n < (wk === 0 || wk === 6 ? 0.8 : 0.42) ? 0 : 1 + Math.floor(n * 20) };
});

function load(user, days, avatar, day) {
  game?.signs.forEach(s => { scene.remove(s.mesh); s.mesh.material.map.dispose(); s.mesh.material.dispose(); s.mesh.geometry.dispose(); });
  const weeks = buildWeeks(days, day), seed = crypto.getRandomValues(new Uint32Array(1))[0], years = [...new Set(weeks.map(w => w.date.slice(0, 4)))];
  game = { user, days, avatar, day, weeks, years, seed, rec: newLog(), ...beginRun(user, weeks, seed), signs: [], theme: -1, passed: false, conts: 0 };
  path.length = 0; bits = []; mapKey = ''; acc = 0; jump = use = false; drag = null; ship.visible = true;
}
const themeOf = r => { const row = game.level.row(r); return (game.years.indexOf(row.week.date.slice(0, 4)) + row.lap * game.years.length) % THEMES.length; };

async function fetchDays(user) {
  try {
    const res = await fetch(`/api/history?u=${user}`, { signal: AbortSignal.timeout(20000) }), h = await res.json();
    if (h.error === 'user') throw Object.assign(new Error(T.e404(user)), { known: true });
    if (h.counts) return { days: expand(h), day: h.day };
  } catch (e) { if (e.known) throw e; }
  // Sin nuestro servidor se puede jugar igual, solo que la partida no entra en el ranking.
  let res;
  try { res = await fetch(`https://github-contributions-api.jogruber.de/v4/${user}`, { signal: AbortSignal.timeout(20000) }); }
  catch { throw new Error(T.enet); }
  if (res.status === 404) throw new Error(T.e404(user));
  if (!res.ok) throw new Error(T.enet);
  const { contributions } = await res.json().catch(() => ({}));
  if (!contributions?.length) throw new Error(T.enet);
  return { days: contributions };
}

async function fetchUser(user) {
  const { days, day } = await fetchDays(user);
  // El avatar es un adorno: si falla, se juega sin él.
  const img = new Image(); img.crossOrigin = 'anonymous'; img.src = `https://avatars.githubusercontent.com/${user}?s=256`;
  const avatar = await Promise.race([img.decode().then(() => img, () => null), new Promise(r => setTimeout(r, 4000, null))]);
  return [days, avatar, day];
}

async function begin(user) {
  if ($('go').disabled) return;
  user = user.trim().replace(/^(https?:\/\/)?(www\.)?github\.com\//i, '').replace(/^@|\/.*$/g, '');
  $('user').value = user; $('error').hidden = true;
  const fail = m => { $('error').textContent = m; $('error').hidden = false; $('user').focus(); };
  if (!validUser(user)) return fail(T.einvalid);
  if (rival?.auto) rival = null;
  $('go').disabled = true; $('go').textContent = T.loading;
  try {
    const [[days, avatar, day], board] = await Promise.all([fetchUser(user), api(`scores?u=${user}`)]);
    load(user, days, avatar, day);
    if (!rivalNow()) { rival = null; history.replaceState(null, '', `?u=${user}`); }
    // Sin reto por enlace, tu rival es quien tienes justo delante en el ranking.
    const next = board?.mine ? board.above : board?.top?.[0];
    if (!rival && next) rival = { ...asRival(next), auto: true };
    face.material.map?.dispose();
    face.material.map = avatar ? Object.assign(new THREE.Texture(avatar), { colorSpace: THREE.SRGBColorSpace, needsUpdate: true }) : null;
    face.material.needsUpdate = true; sun.visible = !!avatar;
    start(0, !calm);
  } catch (e) { console.error(e); fail(e.message); }
  $('go').disabled = false; $('go').textContent = rival ? T.accept : T.play;
}

// Estadísticas propias (Umami, sin cookies). Si está bloqueado, el juego sigue igual.
const track = (name, data) => window.umami?.track(name, data);
function start(from = 0, preview = false) {
  track(from ? 'continuar' : 'jugar', { circuito: game.user.toLowerCase(), reto: !!rival && !rival.auto });
  const conts = from ? game.conts + 1 : 0;
  if (game.s.z > 0) load(game.user, game.days, game.avatar, game.day);
  if (from) { game.s = resumeAt(game.level, from); game.conts = conts; game.passed = from > (rivalNow()?.row ?? 0); }
  mode = 'play'; paused = false; held.clear();
  $('home').hidden = $('over').hidden = $('pausePanel').hidden = true; $('hud').hidden = false;
  document.activeElement?.blur();
  const total = game.days.reduce((a, d) => a + d.count, 0);
  const intro = T.intro(game.user, num(total), game.years.length), chase = rival?.auto ? T.chase(rival.by, num(rival.score)) : '';
  setPlaying(true); renderHints();
  if (preview) {
    const from = Math.max(0, game.weeks.length - 12) * ROW;
    mode = 'tour'; tour = { t: 0, dur: THREE.MathUtils.clamp(2.5 + game.years.length * 0.3, 3.5, 7), from, z: from, year: '', chase };
    $('hints').hidden = $('pause').hidden = true; $('skip').hidden = false; toast(intro, 3);
  } else if (!from) toast(intro + (chase && '\n' + chase), 3);
}
// Vista previa: del presente al primer año, marcha atrás, hasta posarse detrás de la nave.
function fly(dt) {
  tour.t += dt;
  if (tour.t >= tour.dur) return land();
  tour.z = tour.from * (1 - THREE.MathUtils.smoothstep(tour.t / tour.dur, 0, 1));
  const year = game.level.row(Math.floor(tour.z / ROW)).week.date.slice(0, 4);
  if (year !== tour.year) { tour.year = year; beep(SCALE[game.years.indexOf(year) % SCALE.length], 0.18, 0.06); }
}
function land() {
  const { chase } = tour; tour = null; mode = 'play'; acc = 0; jump = use = false;
  $('skip').hidden = true; $('pause').hidden = false; renderHints();
  if (chase) toast(chase, 2);
}
function leave() {
  load('demo', demoDays, null); mode = 'home'; paused = false; sun.visible = false;
  history.replaceState(null, '', location.pathname);
  $('over').hidden = $('hud').hidden = $('pausePanel').hidden = true; $('home').hidden = false; setPlaying(false); applyLang();
}
function goHome() { rival = null; leave(); $('user').select(); }
const setPlaying = v => { $('foot').hidden = v; $('xmas').hidden = v || !season; $('pause').hidden = !v; };
function toast(text, sec = 1.1) {
  const t = $('toast'); t.textContent = text; t.style.setProperty('--t', sec + 's');
  t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
}
function burst(n, colors, speed = 9) {
  for (let i = 0; i < n; i++) bits.push({
    p: new THREE.Vector3(game.s.x, game.s.y + 0.6, 0), life: 1.1, c: new THREE.Color(colors[i % colors.length]),
    v: new THREE.Vector3((Math.random() - 0.5) * speed, Math.random() * speed, (Math.random() - 0.7) * speed),
  });
  bits = bits.slice(-90);
}

function react(e) {
  const s = game.s, play = mode === 'play';
  if (e.type === 'squash') burst(14, ['#e5343f', '#3d0d10']);
  if (e.type === 'star') burst(4, ['#ffc21a'], 5);
  if (e.type === 'revert') { burst(24, ['#2f81f7', '#a475f9']); cam.shake = 0.5; }
  if (e.type === 'dead') { burst(60, ['#8250df', '#a475f9', '#5a2fb0', '#e5343f'], 15); cam.shake = 1; ship.visible = false; }
  if (e.type === 'smash') { burst(12, ['#40c463', '#216e39', '#9be9a8'], 13); cam.shake = 0.35; }
  if (e.type === 'box') burst(14, ['#db61a2', '#fff', '#ffc21a'], 9);
  if (e.type === 'use') { burst(20, ['#db61a2', '#ffc21a'], 12); if (e.power === 'push') cam.shake = 1; }
  if (!play) return;
  if (e.type === 'row') {
    const row = game.level.row(e.r), top = row.cells.reduce((a, c, i) => (c.level > a[0] ? [c.level, i] : a), [0, 0]);
    const backed = playing && bandAt > 0; // con música, las notas van a su ritmo y el bombo lo pone ella
    if (top[0] && e.r % 2 === 0) {
      const f = xmas ? JINGLE[(e.r / 2) % JINGLE.length] : SCALE[top[1]] * (backed || e.r % 16 < 8 ? 1 : 0.891);
      if (f) tune(f, xmas ? 0.34 : 0.22, 0.02 + top[0] * 0.008, 'triangle', f, backed ? nextBeat() : 0);
    }
    if (xmas) [5200, 6900].forEach(f => tune(f, 0.05, e.r % 2 ? 0.004 : 0.009)); // cascabeles
    if (!backed && e.r % 4 === 0) tune(110, 0.14, 0.14, 'sine', 45);
    const lap = e.r / game.weeks.length;
    if (Number.isInteger(lap)) toast(T.lap(lap + 1), 2.4);
    const rv = rivalNow();
    if (rv && !game.passed && e.r > rv.row) { game.passed = true; toast(T.passed(rv.by), 1.8); burst(40, ['#ffc21a', '#40c463', '#a475f9'], 14); beep(523, 0.4, 0.1, 'triangle', 1046); }
  } else if (e.type === 'year') { toast(`${T.check(e.year)}\n+${e.bonus}`, 1.5); burst(30, ['#40c463', '#ffc21a', '#fff'], 14); [392, 523, 659].forEach((f, i) => setTimeout(beep, i * 90, f, 0.2, 0.09)); }
  else if (e.type === 'jump') { learned('jump'); beep(300, 0.13, 0.06, 'sine', 620); }
  else if (e.type === 'star') beep(660 * 2 ** (((s.streak - 1) % 12) / 12), 0.12, 0.06);
  else if (e.type === 'shield') { toast(T.shield); beep(392, 0.3, 0.09, 'triangle', 784); }
  else if (e.type === 'squash') { toast(T.squash); beep(240, 0.14, 0.09, 'square', 90); }
  else if (e.type === 'revert') { toast(T.revert, 1.5); beep(500, 0.4, 0.1, 'sawtooth', 120); }
  else if (e.type === 'smash') beep(150, 0.12, 0.08, 'square', 60);
  else if (e.type === 'box') beep(520, 0.12, 0.08, 'triangle', 880);
  else if (e.type === 'ready') { beep(660, 0.1, 0.09); setTimeout(beep, 90, 990, 0.22, 0.09); }
  else if (e.type === 'use') {
    learned('use'); toast(T.powers[e.power].join('\n'), 1.4);
    if (e.power === 'push') beep(90, 0.7, 0.2, 'sawtooth', 30); else [523, 659, 784, 1046].forEach((f, i) => setTimeout(beep, i * 70, f, 0.14, 0.08));
  }
  else if (e.type === 'dead') { beep(180, 0.7, 0.16, 'sawtooth', 35); navigator.vibrate?.(120); mode = 'dying'; overAt = clock + 1; }
}

const autopilot = () => ({ use: true, tx: laneX(game.level.row(Math.floor(game.s.z / ROW)).path) });
function advance(dt) {
  const s = game.s;
  acc = Math.min(acc + dt, 0.1);
  while (acc >= DT) {
    acc -= DT;
    const input = mode === 'home' ? autopilot()
      : { dir: (held.has('r') ? 1 : 0) - (held.has('l') ? 1 : 0), tx: drag?.moved ? drag.tx : null, jump, use };
    jump = use = false;
    if (mode === 'play' && Math.abs(s.vx) > 6 && !s.fx.auto) learned('move');
    if (s.dead) break;
    const code = encode(input); record(game.rec, code);
    step(s, decode(code), game.level); // se juega lo mismo que se graba
    for (const e of s.events.splice(0)) react(e);
  }
}

/* ---------- Dibujo: cada fotograma se recalcula entero a partir del estado ---------- */
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), E = new THREE.Euler();
const put = (mesh, x, y, z, rx = 0, ry = 0, rz = 0, k = 1) =>
  mesh.setMatrixAt(mesh.count++, M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.setScalar(k)));

function draw(dt) {
  const s = game.s, vz = tour?.z ?? s.z, base = Math.floor(vz / ROW), live = !s.dead;
  cam.lift += ((tour && tour.dur - tour.t > 0.9 ? 1 : 0) - cam.lift) * (1 - Math.exp(-dt * 3.5));
  const up = cam.lift, weeks = game.weeks.length, last = Math.min(base + AHEAD + Math.ceil(FAR * up), tour && weeks > 60 ? weeks - 1 : Infinity);
  scene.fog.near = 90 + 60 * up; scene.fog.far = 205 + 95 * up;
  for (const m of [towers, bugs, hats, caps, stars, shields, boxes, trail, debris]) m.count = 0;

  for (let r = Math.max(0, base - BEHIND); r <= last; r++) {
    const row = game.level.row(r), z = vz - (r + 0.5) * ROW, theme = THEMES[themeOf(r)];
    const rise = THREE.MathUtils.smoothstep(z, -200 - 95 * up, -120 - 95 * up), mm = row.week.date.slice(5, 7), tint = mm === '10' ? SPOOKY : xmas && mm === '12' ? FESTIVE : null;
    row.cells.forEach((c, d) => {
      c.v = (c.v ?? c.h) + (c.h - (c.v ?? c.h)) * Math.min(1, dt * 14); // altura visible: las torres caen, no desaparecen
      const x = laneX(d), h = c.v * rise;
      towers.setColorAt(towers.count, (tint && c.level ? tint : theme.cells)[c.level]);
      put(towers, x, h + 0.08 - TALL / 2, z);
      if (xmas && h > 0.4 && (r * 5 + d * 3) % 7 < 3) put(caps, x, h + 0.04, z);
      if (c.bug) for (const m of xmas ? [bugs, hats] : [bugs]) put(m, x, 0.08 + Math.abs(Math.sin(clock * 9 + r + d)) * 0.12, z, 0, Math.sin(clock * 5 + r * 2 + d) * 0.35, 0, rise || 0.001);
      if (c.item === 'box') { if (rise) put(boxes, x, 1.15 + Math.sin(clock * 3 + d) * 0.12, z, 0.15, clock * 1.6 + d, 0.1, rise); }
      else if (c.item) {
        const m = s.fx.pull && c.item === 'star' ? THREE.MathUtils.smoothstep(z, -22, -3) : 0; // git pull
        put(c.item === 'star' ? stars : shields, x + (s.x - x) * m, h + 0.95 + (s.y - h) * m + Math.sin(clock * 4 + r) * 0.1, z, 0, Math.sin(clock * 3 + r * 0.4) * 0.7, 0);
      }
    });
    const newYear = r > 0 && game.level.row(r - 1).week.date.slice(0, 4) !== row.week.date.slice(0, 4), rv = rivalNow();
    const label = (key, text, color, y) => { if (z >= 12 || game.signs.some(g => g.key === key)) return; const mesh = sign(text, color); if (key !== 'rival') { mesh.add(new THREE.Mesh(gateGeo, gateMat)); if (xmas) mesh.add(new THREE.Mesh(bulbs, bulbMat)); } game.signs.push({ key, r, y, mesh }); };
    if (newYear && mode !== 'home') label('y' + r, row.week.date.slice(0, 4), '#216e39', 10);
    if (rv?.row === r) label('rival', T.fell(rv.by), '#cf222e', 6.5);
  }
  game.signs = game.signs.filter(g => {
    g.mesh.position.set(0, g.y, vz - (g.r + 0.5) * ROW);
    if (g.mesh.position.z < 12 && g.r <= last) return true;
    scene.remove(g.mesh); g.mesh.material.map.dispose(); g.mesh.material.dispose(); g.mesh.geometry.dispose();
  });

  nose.visible = xmas; snow.visible = xmas && !calm; if (snow.visible) snowfall(vz);
  bulbMat.color.setScalar(calm ? 1 : 0.8 + Math.sin(clock * 7) * 0.2);

  // Nave y estela
  const y = s.y + 0.62 + Math.sin(clock * 6) * 0.05, off = vz - s.z; // en la vista previa la nave espera en la salida
  ship.position.set(s.x, y, off);
  ship.rotation.set(THREE.MathUtils.clamp(s.vy * 0.03, -0.4, 0.45), -s.vx * 0.012, -s.vx * 0.045);
  ship.visible = live && !(s.inv > 0 && clock % 0.16 < 0.06);
  const sudo = s.fx.sudo ? (s.fx.sudo < 1.2 && clock % 0.24 < 0.12 ? 0.35 : 1) : 0; // parpadea al acabarse
  ship.scale.setScalar(1 + sudo * (0.45 + Math.sin(clock * 14) * 0.08));
  ship.children[0].material.color.set(sudo ? '#5a4a10' : '#fff'); ship.children[0].material.emissive.set(sudo ? '#e09a00' : '#000');
  trail.material.color.set(sudo ? '#ffc21a' : s.fx.double ? '#db61a2' : '#8250df');
  orbs.forEach((o, i) => { const a = clock * 3 + (i * Math.PI * 2) / 3; o.visible = live && i < s.shields; o.position.set(s.x + Math.cos(a) * 1.35, y, off + Math.sin(a) * 1.35); });
  if (live && (!path.length || s.z - path[0].z > 1.1)) { path.unshift({ x: s.x, y, z: s.z }); path.length = Math.min(path.length, 14); }
  path.forEach((p, i) => put(trail, p.x, p.y - 0.05, vz - p.z + 0.9, 0, 0, 0, 1 - i / 15));

  bits = bits.filter(b => (b.life -= dt) > 0);
  for (const b of bits) {
    b.v.y -= 22 * dt; b.p.addScaledVector(b.v, dt); if (b.p.y < 0.2) { b.p.y = 0.2; b.v.y *= -0.45; }
    debris.setColorAt(debris.count, b.c); put(debris, b.p.x, b.p.y, b.p.z, b.life * 9, b.life * 7, 0, Math.min(1, b.life * 2));
  }
  for (const m of [towers, bugs, hats, caps, stars, shields, boxes, trail, debris]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }

  // Ambiente: cada año trae otra luz
  const id = themeOf(base), theme = THEMES[id], k = game.theme < 0 ? 1 : 1 - Math.exp(-dt * (tour ? 7 : 2.5));
  if (id !== game.theme) { game.theme = id; $('hud').style.setProperty('--hud', theme.ink); }
  scene.background.lerp(theme.sky, k); scene.fog.color.copy(scene.background); ground.material.color.lerp(theme.ground, k);

  // Cámara: en la portada mira al cielo para dejar sitio al título
  const ease = 1 - Math.exp(-dt * 7);
  cam.x += (s.x - cam.x) * ease; cam.home += ((mode === 'home') - cam.home) * (1 - Math.exp(-dt * 4)); cam.shake *= Math.exp(-dt * 6);
  const shake = calm ? 0 : cam.shake * 0.6, wide = camera.aspect < 0.8 ? 0.9 : 0.7;
  camera.position.set(cam.x * wide + (Math.random() - 0.5) * shake, 6.4 - cam.home * 1.2 + up * 20 + s.y * 0.25 + (Math.random() - 0.5) * shake, 9.5 + cam.home * 5);
  camera.lookAt(cam.x * wide * 0.85, 1 + cam.home * 8, -15 - up * 45);
  sun.position.x = cam.x * 0.5; sun.position.z = -240 - up * 70;
  renderer.render(scene, camera);

  if (mode === 'play' || tour) {
    const row = game.level.row(base);
    $('score').textContent = num(s.score);
    $('when').textContent = month(row.week.date);
    $('mult').textContent = mult(s) > 1 ? `×${mult(s)}` : '';
    $('shields').textContent = s.shields ? T.shields(s.shields) : '';
    drawItem(s); drawMap(base, s);
  }
}

/* ---------- Objeto guardado, efectos activos y controles ---------- */
const ICONS = { // 7x7, como todo aquí
  sudo: ['#ffb000', '0001110 0011100 0111000 1111110 0011100 0111000 0110000'], pull: ['#cf222e', '1100011 1100011 1100011 1100011 1100011 1111111 0111110'],
  push: ['#30a14e', '0001000 0011100 0111110 1111111 0011100 0011100 0011100'], review: ['#59636e', '1111111 0100010 0011100 0001000 0010100 0111110 1111111'],
  auto: ['#8250df', '0001000 0111110 1101011 1111111 1100011 0111110 0100010'], double: ['#db61a2', '0000110 0000001 1010010 0100100 1010111 0000000 0000000'],
  shield: ['#2f81f7', '1111111 1111111 1111111 1111111 0111110 0011100 0001000'],
};
const names = Object.keys(POWERS), icon = document.querySelector('#slot .icon');
icon.append(...Array.from({ length: 49 }, () => document.createElement('i')));
const bars = Object.fromEntries(names.filter(p => POWERS[p]).map(p => { const d = document.createElement('div'); d.hidden = true; d.append('', document.createElement('s')); $('fx').append(d); return [p, d]; }));
let shown = '';
function drawItem(s) {
  const rolling = s.item && s.roll > 0, pick = rolling ? names[Math.floor(clock * 14) % names.length] : s.item, key = `${pick}${rolling}${lang}`;
  if (key !== shown) {
    shown = key; $('slot').hidden = !pick; $('slot').classList.toggle('ready', !!pick && !rolling); $('slotText').replaceChildren();
    if (pick) { const [color, map] = ICONS[pick], bits = map.replaceAll(' ', ''); [...icon.children].forEach((c, i) => (c.style.background = bits[i] === '1' ? color : '')); }
    if (rolling) beep(400 + Math.random() * 500, 0.04, 0.03, 'square');
    else if (pick) {
      const [b, d] = ['b', 'span'].map((t, i) => Object.assign(document.createElement(t), { textContent: T.powers[pick][i] }));
      $('slotText').append(b, d); if (!touch) $('slotText').append(Object.assign(document.createElement('kbd'), { textContent: 'E' }));
      renderHints();
    }
  }
  for (const p in bars) {
    const left = s.fx[p] ?? 0; if (bars[p].hidden === !!left) { bars[p].hidden = !left; bars[p].firstChild.data = T.powers[p][0]; }
    if (left) bars[p].lastChild.style.transform = `scaleX(${left / POWERS[p]})`;
  }
}

// Minimapa: el gráfico del año que cruzas (nave, cajas y rival) y, debajo, la carrera entera por años.
let mapKey = '';
function drawMap(base, s) {
  const lane = laneAt(s.x), key = `${base}/${lane}`; if (key === mapKey) return; mapKey = key;
  const { weeks, years, level } = game, i = base % weeks.length, yearOf = k => weeks[k]?.date.slice(0, 4), year = yearOf(i), theme = THEMES[game.theme], rv = rivalNow();
  let a = i, b = i; while (yearOf(a - 1) === year) a--; while (yearOf(b + 1) === year) b++;
  const x = $('map').getContext('2d'), start = base - i, dot = (c, l, z, col) => { x.fillStyle = col; x.fillRect(8 + c * 4 + 1.5 - z / 2, 7 + l * 4 + 1.5 - z / 2, z, z); };
  x.setTransform(2, 0, 0, 2, 0, 0); x.fillStyle = theme.ground.getStyle(); x.fillRect(0, 0, 232, 56);
  for (let k = a; k <= b; k++) {
    const row = level.row(start + k); x.globalAlpha = k < i ? 0.35 : 1;
    row.cells.forEach((c, l) => dot(k - a, l, 3, c.item === 'box' && k >= i ? '#db61a2' : theme.css[c.level]));
  }
  x.globalAlpha = 1;
  const rk = rv ? rv.row - start : -1;
  if (rk >= a && rk <= b) { x.fillStyle = '#cf222e'; x.fillRect(8 + (rk - a) * 4 + 0.5, 5, 2, 31); x.fillRect(8 + (rk - a) * 4 + 0.5, 3, 8, 5); }
  dot(i - a, lane, 8, '#fff'); dot(i - a, lane, 6, '#8250df');
  const w = 216 / years.length, now = years.indexOf(year), at = k => (years.indexOf(yearOf(k)) + 0.5) * w;
  years.forEach((y, k) => { x.fillStyle = k < now ? '#8250df' : theme.css[0]; x.fillRect(8 + k * w, 43, w - (w > 4 ? 1.5 : 0), 6); });
  x.fillStyle = '#8250df'; x.fillRect(8 + now * w, 43, ((i - a + 1) / (b - a + 1)) * (w - (w > 4 ? 1.5 : 0)), 6);
  if (rk >= 0 && rk < weeks.length) { x.fillStyle = '#cf222e'; x.fillRect(7 + at(rk), 41, 3, 10); }
}

const touch = matchMedia('(pointer: coarse)').matches, known = new Set();
const finger = '<circle cx="17" cy="17" r="6.5" fill="#8250df"/>', svg = d => `<svg viewBox="0 0 34 34" fill="none" stroke="#1f2328" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const CONTROLS = () => touch
  ? [['move', svg('<path d="M7 11l-5 6 5 6M27 11l5 6-5 6"/>' + finger), T.swipe], ['jump', svg('<circle cx="17" cy="17" r="13"/>' + finger), T.tap], ['use', svg('<rect x="4" y="4" width="26" height="26" rx="6" stroke="#db61a2"/>' + finger), T.tapBox]]
  : [['move', '<kbd>←</kbd><kbd>→</kbd>'], ['jump', `<kbd>${T.space}</kbd>`], ['use', '<kbd>E</kbd>']];
const listControls = id => { $(id).innerHTML = CONTROLS().map(([k, keys, verb]) => `<li data-k="${k}">${keys}<span>${!verb ? T[k] : id === 'pauseControls' ? verb + T.colon + T[k].toLowerCase() : T[k === 'use' ? 'item' : k]}</span></li>`).join(''); };
// Las ayudas se apagan según las vas usando; la del objeto espera a que tengas uno.
function renderHints() {
  const left = ['move', 'jump', ...(game.s.item ? ['use'] : [])].some(k => !known.has(k));
  $('hints').hidden = !left;
  for (const li of $('hints').children) { li.classList.toggle('done', known.has(li.dataset.k)); li.hidden = li.dataset.k === 'use' && !game.s.item && !known.has('use'); }
}
function learned(k) { if (!known.has(k)) { known.add(k); setTimeout(renderHints, 450); } }

function applyLang() {
  T = LANGS[lang]; document.documentElement.lang = lang; shown = '';
  $('tagline').textContent = rival ? T.dare(rival.by, rival.user, (rival.date ? month(rival.date) : '…') + (rival.lap > 1 ? T.lapN(rival.lap) : '') + (rival.cont ? T.contN(rival.cont) : ''), num(rival.score)) : T.tagline;
  $('openBoard').textContent = T.ranking; $('go').textContent = rival ? T.accept : T.play; $('tryLabel').textContent = T.try; $('pauseTitle').textContent = T.paused;
  $('user').setAttribute('aria-label', T.userLabel); $('lang').setAttribute('aria-label', T.langLabel); $('lang').value = lang;
  for (const k of ['share', 'again', 'save', 'other', 'pause', 'resume', 'skip']) $(k).textContent = T[k];
  for (const e of document.querySelectorAll('.by')) e.textContent = T.madeBy;
  for (const id of ['homeControls', 'hints', 'pauseControls']) listControls(id);
  $('dare').textContent = T.challenge; $('restart').textContent = T.again; $('quit').textContent = T.other; labelSound(); labelXmas();
}
const toggle = (b, text, on) => { b.textContent = text; b.setAttribute('aria-pressed', on); };
function labelXmas() { toggle($('xmas'), T.xmas, xmas); }
function labelSound() { document.querySelectorAll('[data-sound]').forEach(b => toggle(b, T[b.dataset.sound], !off[b.dataset.sound])); }

// Iconos de los botones: máscaras de 7x7 que toman el color del texto. Apagado = tachado en diagonal.
const GLYPHS = {
  play: '1100000 1111000 1111110 1111111 1111110 1111000 1100000', pause: '0110110 0110110 0110110 0110110 0110110 0110110 0110110',
  skip: '1001000 1101100 1111110 1111111 1111110 1101100 1001000', tree: '0001000 0011100 0111110 0011100 0111110 1111111 0001000',
  music: '0011111 0011111 0010001 0010001 0110011 1110111 0100010', sfx: '0001000 0011010 1111001 1111001 1111001 0011010 0001000',
  again: '0111101 1000011 1000111 1000000 1000001 1000001 0111110', user: '0011100 0011100 0011100 0000000 0111110 1111111 1111111',
  cup: '1111111 1011101 1011101 0111110 0001000 0001000 0011100', share: '0001000 0011100 0101010 0001000 1001001 1000001 1111111',
  save: '0001000 0001000 0101010 0011100 1001001 1000001 1111111', flag: '1111100 1111111 1111111 1111100 1000000 1000000 1000000',
  aim: '0011100 0100010 1001001 1011101 1001001 0100010 0011100',
};
document.head.append(el('style', { textContent: Object.entries(GLYPHS).flatMap(([k, map]) => ['', '[aria-pressed=false]'].map(no => {
  const d = [...map.replaceAll(' ', '')].map((v, i) => { const x = i % 7, y = (i - x) / 7, far = Math.abs(x - y); return (no && far < 2 ? !far : v === '1') ? `M${x} ${y}h1v1h-1z` : ''; }).join('');
  return `[data-ico=${k}]${no}::before { --i:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 7 7' shape-rendering='crispEdges'%3E%3Cpath d='${d}'/%3E%3C/svg%3E"); }`;
})).join('\n') }));

function frame(ms) {
  const dt = Math.min((ms - last) / 1000 || 0, 0.1); last = ms;
  if (!paused) {
    clock += dt;
    if (tour) fly(dt); else if (mode === 'home' || mode === 'play') advance(dt);
    draw(dt);
    if (mode === 'dying' && clock > overAt) finish();
  }
  music();
  requestAnimationFrame(frame);
}

/* ---------- Resultado y reto ---------- */
let blob = null;
function finish() {
  mode = 'over';
  const { s, user, level } = game, rv = rivalNow(), r = Math.floor(s.z / ROW), day = s.dead.day, date = day?.date ?? s.dead.week.date;
  const lap = level.row(r).lap;
  game.result = { r, date, lap, career: career(game.days, date, lap + 1) };
  track('resultado', { circuito: user.toLowerCase(), puntos: s.score, hasta: +date.slice(0, 4) });
  $('cause').textContent = s.dead.kind === 'tower' ? T.tower(user, full(date), day.count, num(day.count)) : T.bug(user, full(date));
  const key = 'best:' + user.toLowerCase(), best = +store.get(key) || 0;
  if (s.score > best) store.set(key, s.score);
  const line = rv ? (s.score > rv.score ? T.won(rv.by, num(rv.score)) : T.lost(rv.by, num(rv.score - s.score + 1))) : best && s.score > best ? T.best(num(s.score)) : '';
  $('rivalry').textContent = line; $('rivalry').hidden = !line;
  $('cont').hidden = !s.check; if (s.check) $('cont').textContent = T.cont(level.row(s.check).week.date.slice(0, 4) + (level.row(s.check).lap ? T.lapN(level.row(s.check).lap + 1) : ''));
  $('hud').hidden = $('pause').hidden = true; $('over').hidden = false; $('over').scrollTop = 0;
  drawCard(); showRank(); $('again').focus({ preventScroll: true });
}
const reached = () => month(game.result.date) + (game.result.lap ? T.lapN(game.result.lap + 1) : '') + (game.conts ? T.contN(game.conts) : '');
const address = ({ user, score, row, date, lap, cont, by, k }) => `${location.origin}/?${new URLSearchParams({
  u: user, s: score, r: row, d: date, ...(k && { by, k }), ...(lap > 1 && { v: lap }), ...(cont && { c: cont }), ...(lang !== 'es' && { l: lang }),
})}`;
// Lo que se comparte: un récord del ranking ({ text, url, image }) o, si es null, la partida que acaba de terminar.
let trophy = null;
const shareText = () => trophy?.text ?? message(), shareImage = () => (trophy ? trophy.image : blob);
const longLink = () => trophy?.url ?? address({ user: game.user, score: game.s.score, row: game.result.r, date: game.result.date, lap: game.result.lap + 1, cont: game.conts, by: me.user?.login, k: me.user && game.saved?.k });
const shorts = new Map(), asked = new Map(), link = () => shorts.get(longLink()) ?? longLink();
/** Pide el enlace corto de lo que se comparte. Si falla o tarda, se usa el largo. */
function shorten() {
  const of = longLink();
  if (!asked.has(of)) asked.set(of, api('link', { method: 'POST', body: of.split('?')[1], signal: AbortSignal.timeout(3000) }).then(r => { if (r?.path) shorts.set(of, location.origin + r.path); else asked.delete(of); }));
  return asked.get(of);
}
function message() {
  const died = game.result.date.slice(0, 4), lap = game.result.lap;
  const bar = game.result.career.years.map(({ year: y }) => (lap || y < died ? '🟩' : y === died ? '🟥' : '⬜')).join('');
  return `COMMIT RUN: ${num(game.s.score)} ${T.points}\n${T.survived(game.user, reached())}\n${bar}\n${T.more}`;
}

const logoColor = (x, y) => ['#40c463', '#30a14e', '#216e39', '#30a14e'][(x * 7 + y * 5 + x * y) % 4];
const cellsHTML = document.createDocumentFragment();
for (let x = 0; x < LOGO[0].length; x++) for (let y = 0; y < 7; y++) { const i = document.createElement('i'); if (LOGO[y][x] === '1') i.style.background = logoColor(x, y); cellsHTML.append(i); }
document.querySelector('.logo').append(cellsHTML);

function drawCard() {
  const c = $('card'), x = c.getContext('2d'), { result, avatar, user, s } = game, { years, passed, cols, z, step: gap } = result.career;
  const cell = (px, py, z, col) => { x.fillStyle = col; x.beginPath(); x.roundRect(px, py, z, z, z * 0.18); x.fill(); };
  const text = (t, px, py, font, col = '#1f2328', max) => { x.font = `${font} "Mona Sans",sans-serif`; x.fillStyle = col; x.fillText(t, px, py, max); };
  x.fillStyle = '#fff'; x.fillRect(0, 0, 1200, 630); x.textBaseline = 'alphabetic'; x.textAlign = 'left';
  for (let i = 0; i < LOGO[0].length; i++) for (let j = 0; j < 7; j++) if (LOGO[j][i] === '1') cell(48 + i * 11, 56 + j * 11, 9.5, logoColor(i, j));
  text(num(s.score), 56, 262, '850 124px');
  const w = x.measureText(num(s.score)).width; text(T.points, 56 + w + 18, 262, '650 40px', '#59636e');
  text(T.survived(user, reached()), 60, 326, '700 37px', '#1f2328', avatar ? 830 : 1080);
  if (avatar) { x.save(); x.beginPath(); x.arc(1030, 190, 122, 0, 7); x.clip(); x.drawImage(avatar, 908, 68, 244, 244); x.restore(); }

  // La carrera entera: un bloque por año, una celda por mes
  let hit;
  years.forEach((y, k) => {
    const X = 60 + k * gap;
    y.months.forEach((m, i) => {
      if (m.off) return;
      const px = X + (i % cols) * z, py = 398 + Math.floor(i / cols) * z;
      x.globalAlpha = m.ahead ? 0.3 : 1;
      cell(px, py, z - 3, m.dead ? '#cf222e' : ['#ebedf0', '#9be9a8', '#40c463', '#30a14e', '#216e39'][m.level]);
      if (m.dead) hit = [px + (z - 3) / 2, py + (z - 3) / 2];
    });
    x.globalAlpha = 1; x.textAlign = 'center';
    text(gap < 75 ? '’' + y.year.slice(2) : y.year, X + (cols * z - 3) / 2, 398 + (12 / cols) * z + 24, '650 23px', y.months.some(m => m.dead) ? '#cf222e' : '#59636e'); x.textAlign = 'left';
  });
  x.strokeStyle = '#cf222e'; x.lineWidth = 4; x.beginPath(); x.roundRect(hit[0] - z / 2 - 4, hit[1] - z / 2 - 4, z + 8, z + 8, 7); x.stroke();
  x.beginPath(); x.moveTo(hit[0], hit[1] - z / 2 - 4); x.lineTo(hit[0], 384); x.stroke();
  x.textAlign = hit[0] > 1000 ? 'right' : 'left'; text(T.here, hit[0] + (hit[0] > 1000 ? 8 : -8), 374, '750 25px', '#cf222e'); x.textAlign = 'left';
  text(result.lap ? T.done(result.lap + 1) : T.years(passed, years.length), 60, 588, '800 28px', '#1f2328', 720);
  x.textAlign = 'right'; text(location.host, 1140, 584, '650 26px', '#8250df'); x.textAlign = 'left';
  c.setAttribute('aria-label', message());
  blob = null; c.toBlob(b => (blob = b), 'image/png');
}

// Compartir: el menú del sistema manda la imagen; las redes abiertas por dirección solo admiten texto y enlace, que ya enseña la tarjeta.
const files = () => (shareImage() ? [new File([shareImage()], 'commit-run.png', { type: 'image/png' })] : []);
const note = (text, done = true) => { $('shareNote').textContent = text; $('shareNote').classList.toggle('done', done); };
$('nets').append(...NETWORKS.map(({ name, color, url, d }) => {
  const b = el('button', { innerHTML: `<svg viewBox="0 0 24 24" fill="${color}" aria-hidden="true"><path d="${d}"/></svg>`, onclick: () => { track('compartir', { por: name }); open(url(shareText(), link()), '_blank', 'noopener'); } });
  b.append(name); return b;
}));
const showImage = () => { $('send').hidden = !shareImage() || !navigator.canShare?.({ files: files() }); $('copyImage').hidden = !shareImage() || !window.ClipboardItem; };
function openShare(what = null) {
  trophy = what;
  for (const [id, key] of [['shareTitle', 'share'], ['closeShare', 'close'], ['send', 'send'], ['copyImage', 'copyImage'], ['copyLink', 'copyLink']]) $(id).textContent = T[key];
  showImage();
  shorten(); note(T.shareTip, false); $('shareBox').showModal();
}
/** Comparte tu récord desde el ranking, con la misma tarjeta que enseña el enlace. */
function shareRecord(e) {
  const url = address({ user: e.course, score: e.score, row: e.row, date: e.date, lap: e.lap, by: me.user.login, k: e.k });
  const what = { url, text: `COMMIT RUN: ${num(e.score)} ${T.points}\n${T.survived(e.course, month(e.date) + (e.lap > 1 ? T.lapN(e.lap) : ''))}\n${T.more}`, image: null };
  openShare(what);
  fetch(`/card.png${new URL(url).search}`).then(r => (r.ok ? r.blob() : null)).then(b => { what.image = b; if (trophy === what) showImage(); }, () => {});
}
$('share').onclick = () => openShare();
// Atajo: en el móvil, el menú del sistema; en el resto, copia el reto.
$('dare').onpointerdown = () => { trophy = null; shorten(); };
$('dare').onclick = async () => {
  track('compartir', { por: 'retar' }); trophy = null;
  await shorten();
  const text = `${message()}\n${link()}`;
  if (matchMedia('(pointer: coarse)').matches && navigator.share) {
    try { return await navigator.share({ text }); } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(text); $('dare').textContent = T.challenged; setTimeout(() => ($('dare').textContent = T.challenge), 2500); }
  catch { $('share').click(); }
};
$('closeShare').onclick = () => $('shareBox').close();
$('send').onclick = async () => {
  track('compartir', { por: 'imagen' });
  // Muchas apps descartan `url` si hay imagen: el enlace va dentro del texto.
  try { await navigator.share({ text: `${shareText()}\n${link()}`, files: files() }); } catch (e) { if (e.name !== 'AbortError') note(T.nosend, false); }
};
$('copyImage').onclick = async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': shareImage() })]); note(T.copiedImage); } catch { note(T.noimage, false); } };
$('copyLink').onclick = async () => {
  track('compartir', { por: 'enlace' });
  await shorten();
  try { await navigator.clipboard.writeText(`${shareText()}\n${link()}`); note(T.copied); }
  catch { history.replaceState(null, '', link()); note(T.nocopy, false); }
};
$('save').onclick = () => { if (!blob) return; const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `commit-run-${game.user}.png`; a.click(); setTimeout(URL.revokeObjectURL, 1e4, a.href); };
$('again').onclick = () => start();
$('cont').onclick = () => start(game.s.check);
$('other').onclick = goHome;

/* ---------- Ranking ---------- */
let me = { enabled: false, user: null }, boardOf = '';
const api = (path, options) => fetch('/api/' + path, { signal: AbortSignal.timeout(20000), ...options }).then(r => r.json()).catch(() => null);
const asRival = e => ({ user: e.course, row: e.row, score: e.score, by: e.player, date: e.date, lap: e.lap, cont: 0 });
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

const runData = () => ({ course: game.user, v: RULES, day: game.day, seed: game.seed, n: game.rec.n, log: game.rec.log });
const send = run => api('scores', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(run) });
const verdict = (r, course) => (!r || r.error ? (r?.error === 'stale' ? T.estale : T.esave)
  : [T.rank(num(r.rank), course), r.score < r.best ? T.kept(num(r.best)) : '', r.above ? T.gap(num(r.above.score - r.best + 1), r.above.player) : T.leader].filter(Boolean).join(' '));

async function showRank() {
  const played = game, box = (text, button = '', note = '', action) => {
    if (game !== played) return; // ya está en otra partida
    $('rankBox').hidden = false; $('rankText').textContent = text; $('rankNote').textContent = note;
    $('rankGo').hidden = !button; $('rankGo').textContent = button; $('rankGo').onclick = action;
  };
  $('rankBox').hidden = true;
  if (!me.enabled || !game.day) return;
  const see = () => openBoard(played.user);
  if (game.conts) return box(T.onlyStart, T.ranking, '', see);
  if (me.user) {
    const save = async () => {
      box(T.saving); const r = await send(runData());
      if (r?.error === 'login') { me.user = null; return showRank(); }
      if (r && !r.error) { played.saved = r; if ($('shareBox').open && game === played) shorten(); if (r.above && game === played) rival = rival && !rival.auto ? rival : { ...asRival(r.above), auto: true }; else if (rival?.auto && game === played) rival = null; }
      const [label, go] = r?.error === 'stale' ? [T.reload, () => location.reload()] : !r || r.error === 'busy' ? [T.save2, save] : [T.ranking, see];
      box(verdict(r, played.user), label, '', go);
    };
    return save();
  }
  const b = await api(`scores?u=${game.user}`), top = b?.top?.[0];
  box(top ? T.beat(top.player, num(top.score)) : T.first, T.save2, T.privacy, login);
}

// Al volver de GitHub, la partida que estaba a medias se guarda sola.
function login() {
  track('entrar');
  try { if (mode === 'over' && game.day && !game.conts) sessionStorage.setItem('partida', JSON.stringify(runData())); } catch {}
  location.href = '/auth/login?back=' + encodeURIComponent(location.search);
}
async function account(all) {
  await api('me' + (all ? '?todo=1' : ''), { method: 'DELETE' }); me.user = null;
  if (all) openBoard(boardOf, T.forgot); else drawAccount();
}
function drawAccount(note) {
  $('account').replaceChildren(...(me.user
    ? [...(note ? [el('p', { textContent: note })] : []), el('b', { textContent: me.user.login }), el('button', { textContent: T.logout, onclick: () => account(false) }), el('button', { textContent: T.forget, onclick: e => { if (e.target.dataset.sure) account(true); else { e.target.dataset.sure = 1; e.target.textContent = T.sure; } } })]
    : [...(note ? [el('p', { textContent: note })] : []), el('button', { textContent: T.login, onclick: login }), el('p', { textContent: T.privacy })]));
}
async function openBoard(course = '', note) {
  boardOf = course; $('boardTitle').textContent = T.ranking; $('closeBoard').textContent = T.close; drawAccount(note);
  const known = [...new Set([course, validUser($('user').value) ? $('user').value : ''].filter(Boolean).map(c => c.toLowerCase()))];
  $('tabs').replaceChildren(...['', ...known].map(c => { const b = el('button', { textContent: c || T.all, onclick: () => openBoard(c) }); b.setAttribute('aria-pressed', same(c, course)); return b; }));
  if (!$('board').open) $('board').showModal();
  const b = await api(`scores?u=${course}`); if (boardOf !== course) return;
  const line = (e, n) => {
    const mine = e.id === me.user?.id, row = el('button', { onclick: () => { $('board').close(); rival = mine ? null : asRival(e); if (mode !== 'home') leave(); $('user').value = e.course; begin(e.course); } },
      el('span', { className: 'n', textContent: n }), el('img', { src: `https://avatars.githubusercontent.com/u/${e.id}?s=68`, alt: '', loading: 'lazy' }),
      el('span', { className: 'who' }, el('b', { textContent: e.player + (mine ? ` (${T.you})` : '') }), el('span', { textContent: (course ? '' : T.on(e.course) + ', ') + month(e.date) + (e.lap > 1 ? T.lapN(e.lap) : '') })),
      el('span', { className: 'pts', textContent: num(e.score) }));
    return el('li', { className: mine ? 'mine' : '' }, row, ...(mine && e.k ? [el('button', { className: 'give', textContent: T.share, onclick: () => shareRecord(e) })] : []));
  };
  const rows = b?.top?.map((e, i) => line(e, i + 1)) ?? [];
  if (b?.mine && b.mine.rank > rows.length) rows.push(line(b.mine, b.mine.rank));
  $('list').replaceChildren(...(rows.length ? rows : [el('p', { textContent: b?.top ? T.empty : T.board })]));
}
$('closeBoard').onclick = () => $('board').close();
$('openBoard').onclick = () => openBoard();

async function connect() {
  me = (await api('me')) ?? me; $('openBoard').hidden = !me.enabled;
  let run; try { run = JSON.parse(sessionStorage.getItem('partida')); sessionStorage.removeItem('partida'); } catch {}
  if (run && me.user) { openBoard(run.course, T.saving); const r = await send(run); openBoard(run.course, verdict(r, run.course)); }
}

/* ---------- Controles ---------- */
const KEYS = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', Space: 'j', ArrowUp: 'j', KeyW: 'j', KeyE: 'u', KeyS: 'u', ArrowDown: 'u', Enter: 'u' };
const wake = () => { try { ac ??= new AudioContext(); ac.resume(); } catch {} };
const resume = () => { paused = false; $('pausePanel').hidden = true; $('resume').blur(); };
const pause = () => { if (mode === 'play' && !paused) { paused = true; held.clear(); drag = null; $('pausePanel').hidden = false; $('resume').focus(); } };
const setSound = (k, on) => { off[k] = !on; store.set(k, on ? '1' : '0'); labelSound(); };
function setXmas(v) {
  xmas = v; store.set('xmas', v ? '1' : '0'); THEMES = v ? WINTER : NORMAL; boxes.material.map = v ? gift : mystery; if (game) game.theme = -1; labelXmas();
}
addEventListener('keydown', e => {
  wake();
  if (tour && /^(Space|Enter|Escape|Arrow\w+)$/.test(e.code)) { e.preventDefault(); return land(); }
  if (mode !== 'play' || $('board').open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key.toLowerCase() === 'm') { const on = off.music && off.sfx; setSound('music', on); setSound('sfx', on); return; } // M: todo o nada
  if (e.key.toLowerCase() === 'p' || e.key === 'Escape') return paused ? resume() : pause();
  if (paused) return;
  const k = KEYS[e.code]; if (!k) return;
  e.preventDefault();
  if (k === 'j') { if (!e.repeat) jump = true; } else if (k === 'u') { if (!e.repeat) use = true; } else held.add(k);
});
addEventListener('keyup', e => held.delete(KEYS[e.code]));
addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); music(); });
const world = $('world');
world.addEventListener('pointerdown', e => {
  wake(); if (tour) return land(); if (mode !== 'play') return;
  if (paused) return;
  if (drag) { jump = true; return; } // segundo dedo: salto
  world.setPointerCapture(e.pointerId);
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, ship: game.s.x, tx: game.s.x, t: performance.now(), moved: false };
});
world.addEventListener('pointermove', e => {
  if (drag?.id !== e.pointerId) return;
  const dx = e.clientX - drag.x;
  if (Math.abs(dx) > 8) drag.moved = true;
  drag.tx = THREE.MathUtils.clamp(drag.ship + (dx * 24) / Math.min(innerWidth, 520), -laneX(6), laneX(6));
  if (e.clientY < drag.y - 38) { jump = true; drag.y = e.clientY; drag.t = 0; } else drag.y = Math.max(drag.y, e.clientY);
});
const drop = e => { if (drag?.id !== e.pointerId) return; if (e.type === 'pointerup' && !drag.moved && performance.now() - drag.t < 250) jump = true; drag = null; };
world.addEventListener('pointerup', drop); world.addEventListener('pointercancel', drop);
$('xmas').onclick = () => { wake(); setXmas(!xmas); $('xmas').blur(); };
document.querySelectorAll('[data-sound]').forEach(b => { b.onclick = () => { wake(); setSound(b.dataset.sound, off[b.dataset.sound]); if (!paused) b.blur(); }; });
$('slot').addEventListener('pointerdown', e => { e.preventDefault(); wake(); use = true; });
$('skip').onclick = land; $('pause').onclick = pause; $('resume').onclick = () => { wake(); resume(); };
$('restart').onclick = () => start(); $('quit').onclick = goHome;
$('lang').append(...Object.entries(LANGS).map(([k, v]) => new Option(v.name, k)));
$('lang').onchange = e => { lang = e.target.value; store.set('lang', lang); applyLang(); };
$('form').onsubmit = e => { e.preventDefault(); wake(); begin($('user').value); };

/* ---------- Portada ---------- */
applyLang(); $('xmas').hidden = !season;
if (validUser(q.get('u'))) $('user').value = q.get('u');
$('try').append(...['torvalds', 'gaearon', 'sindresorhus', 'midudev'].map(u => {
  const b = document.createElement('button'); b.type = 'button'; b.textContent = u; b.onclick = () => { wake(); begin(u); }; return b;
}));
load('demo', demoDays, null);
if (!matchMedia('(pointer: coarse)').matches) $('user').focus();
requestAnimationFrame(frame);
connect();
if (location.hostname === 'localhost') window.__gg = { get game() { return game; }, get mode() { return mode; }, held, autopilot };
