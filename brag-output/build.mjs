import fs from 'node:fs'; import { buildWeeks } from '../public/level.js'; import { expand } from '../public/run.js'; import { LANGS } from '../public/i18n.js'; import { LOGO } from '../public/logo.js';
const B = 60 / 132, BAR = 4 * B, FIN = 12 * BAR, CR = 9 * BAR + 3 * B, DUR = 25 + BAR, f = x => +x.toFixed(4);
const T = {
  es: { user: 'midudev', sep: '.', title: 'El GitHub de midudev', count: y => `contribuciones en ${y} años`, race: 'Ahora es un circuito.', towers: 'Sus commits son torres.', bugs: ['Sus días vacíos', 'crían bugs.'], box: ['Cada caja', 'trae un objeto.'], sudo: 'Atraviesas todo', push: 'Despeja el camino', ask: '¿Sobrevivirías a tu propio GitHub?', loc: 'es-ES', crash: (n, d) => ['Te estrellaste contra', `las ${n} contribuciones de midudev`, `del ${d}`] },
  en: { user: 't3dotgg', sep: ',', title: 't3dotgg’s GitHub', count: y => `contributions in ${y} years`, race: 'Now it’s a race track.', towers: 'Their commits are towers.', bugs: ['Their empty days', 'breed bugs.'], box: ['Every box', 'holds a power-up.'], sudo: 'Smash through everything', push: 'Clears the way', ask: 'Would you survive your own GitHub?', loc: 'en-US', crash: (n, d) => ['You crashed into', `t3dotgg’s ${n} contributions`, `from ${d}`] },
  fr: { user: 'Grafikart', sep: '\u202f', title: 'Le GitHub de Grafikart', count: y => `contributions en ${y} ans`, race: 'Maintenant, c’est un circuit.', towers: 'Ses commits sont des tours.', bugs: ['Ses jours vides', 'attirent les bugs.'], box: ['Chaque caisse', 'cache un objet.'], sudo: 'Tu traverses tout', push: 'Dégage le chemin', ask: 'Survivrais-tu à ton propre GitHub ?', loc: 'fr-FR', crash: (n, d) => ['Tu as percuté', `les ${n} contributions de Grafikart`, `du ${d}`] },
};
const ICONS = new Function('return ' + fs.readFileSync('../public/game.js', 'utf8').match(/const ICONS = (\{[\s\S]*?\n\});/)[1])();
const tpl = fs.readFileSync('template.html', 'utf8'), shot = (u, s) => JSON.parse(fs.readFileSync(`composition/assets/${u}/${s}.json`)).info;
for (const [lang, t] of Object.entries(T)) {
  const h = JSON.parse(fs.readFileSync(`h-${t.user}.json`)), days = expand(h), weeks = buildWeeks(days, h.day), dir = `composition/${lang}/`; fs.mkdirSync(dir + 'assets', { recursive: true });
  const years = [...new Set(weeks.map(w => w.date.slice(0, 4)))], total = days.reduce((a, d) => a + d.count, 0), row = shot(t.user, 'caida').row, c = shot(t.user, 'choque').fin, dead = c.dead.day;
  const data = weeks.map(w => { const y = w.date.slice(0, 4), j = new Date(y + '-01-01T00:00Z'); return { y, c: Math.min(52, Math.floor((new Date(w.date + 'T00:00Z') - j) / 6048e5)), n: w.days.reduce((a, d) => a + (d?.count ?? 0), 0), l: Array.from({ length: 7 }, (_, d) => w.days[d]?.level ?? 0).join(''), h: Array.from({ length: 7 }, (_, d) => w.days[d]?.date?.slice(5, 7) === '10' ? 1 : 0).join('') }; });
  if (data.reduce((a, w) => a + w.n, 0) !== total) throw new Error('las semanas no suman el total');
  const date = new Date(dead.date + 'T00:00Z').toLocaleDateString(t.loc, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const says = [
    { id: 'race', t: 2 * BAR + 1.75, a: 2 * BAR + 1.6, b: 4 * BAR, lines: [t.race] }, { id: 'towers', t: 4 * BAR + .06, a: 4 * BAR, b: 5 * BAR, lines: [t.towers] }, { id: 'bugs', t: 5 * BAR + .06, a: 5 * BAR, b: 6 * BAR, lines: t.bugs },
    { id: 'box', t: 6 * BAR + .06, a: 6 * BAR, b: 7 * BAR, lines: t.box },
    { id: 'crash', t: CR + .42, a: CR + .3, b: FIN, lines: t.crash(dead.count, date), small: [0, 2] }];
  const cmds = [{ id: 'sudo', t: 7 * BAR, text: 'sudo', k: .09, sub: t.sudo }, { id: 'push', t: 8 * BAR, text: 'git push --force', k: .026, sub: t.push }];
  const sec = (id, a, b, html) => `  <section id="s-${id}" class="clip" data-start="${f(a)}" data-duration="${f(b - a)}" data-track-index="4"><div class="scrim" id="scrim-${id}"></div><div class="say">${html}</div></section>`;
  const vids = [['caida', 2, 4, 0], ['torres', 4, 5, 0], ['bugs', 5, 6, 0], ['cajas', 6, 7, shot(t.user, 'cajas').fin.muereEn - 2 * B], ['sudo', 7, 8, 0], ['push', 8, 9, 0], ['choque', 9, 12, c.muereEn - 3 * B]];
  const D = { years, weeks: data, total, sep: t.sep, focus: row + 4, sub: .55, cell: [187, 105], logo: LOGO, icons: ICONS, says: says.map(({ id, t, lines }) => ({ id, t, lines })), cmds };
  const rep = { LANG: lang, H1: f(2 * BAR), FIN: f(FIN), ENDDUR: f(DUR - FIN), DUR: f(DUR), SLOT: f(6 * BAR + 2 * B), SLOTDUR: f(3 * BAR - 2 * B), TITLE: t.title, COUNT: t.count(years.length), ASK: t.ask, BY: LANGS[lang].madeBy, DATA: JSON.stringify(D),
    VIDEOS: vids.map(([s, a, b, m]) => `  <div class="shot" id="v-${s}"><video id="vid-${s}" src="assets/${s}.mp4" muted playsinline data-start="${f(a * BAR)}" data-duration="${f((b - a) * BAR)}" data-media-start="${f(m)}" data-track-index="1"></video></div>`).join('\n'),
    SAYS: [...says.map(s => sec(s.id, s.a, s.b, s.lines.map((l, i) => `<span class="mask"><span class="line${s.small?.includes(i) ? ' small' : ''}" id="l-${s.id}-${i}">${l}</span></span>`).join(''))),
      ...cmds.map((c, i) => sec(c.id, c.t, c.t + BAR, `<span class="line cmd"><span id="c-${c.id}">${c.text}</span><i class="caret"></i></span><span class="mask"><span class="line small" id="p-${c.id}">${c.sub}</span></span>`))].join('\n') };
  fs.writeFileSync(dir + 'index.html', tpl.replace(/__([A-Z0-9]+)__/g, (m, k) => { if (!(k in rep)) throw new Error(m); return rep[k]; }));
  for (const a of ['gsap.min.js', 'mona.woff2', 'music.wav', 'sfx.wav']) fs.copyFileSync('composition/assets/' + a, dir + 'assets/' + a);
  for (const [s] of vids) fs.copyFileSync(`composition/assets/${t.user}/${s}.mp4`, `${dir}assets/${s}.mp4`);
  console.log(lang, t.user, total, years.length, 'choque', dead.date, dead.count);
}
