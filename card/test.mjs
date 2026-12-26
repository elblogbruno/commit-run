// node card/test.mjs [carpeta] — valida la entrada y que la tarjeta es un PNG correcto. Con carpeta, guarda la imagen.
import assert from 'node:assert';
import { writeFileSync } from 'node:fs';
import { decode, encode } from 'fast-png';
import { encode as jpeg } from 'jpeg-js';
import { FONTS } from './font.js';
import { parse, query, draw, readAvatar, texts } from './card.js';

const P = s => parse(new URLSearchParams(s)), ok = 'u=torvalds&s=5045&d=2015-02-27';
assert.deepEqual(P(ok + '&by=ada&v=2&l=en'), { u: 'torvalds', s: 5045, d: '2015-02-27', by: 'ada', lang: 'en', lap: 2, cont: 0, k: '' });
for (const bad of ['', 'u=torvalds', 'u=<b>&s=5&d=2015-02-27', 'u=a&s=-5&d=2015-02-27', 'u=a&s=1e99&d=2015-02-27', 'u=a&s=5&d=2015-02-31', 'u=a&s=5&d=x']) assert.equal(P(bad), null, bad);
assert.equal(P(ok + '&by="><script>').by, '');
assert.deepEqual(parse(new URLSearchParams(query(P(ok + '&by=ada&v=3')))), P(ok + '&by=ada&v=3'));
assert.equal(P(ok + '&c=4').cont, 4); assert(query(P(ok + '&c=4')).includes('c=4'));
assert.equal(texts(P(ok)).headline() + ' ' + texts(P(ok)).until, 'Alguien sobrevivió al GitHub de torvalds hasta febrero de 2015');

for (const l of ['es', 'en', 'fr']) for (let m = 1; m <= 12; m++) { // todas las letras que se usan existen en el atlas
  const { t, until, headline } = texts(P(`u=a&s=5&l=${l}&d=2015-${String(m).padStart(2, '0')}-01`));
  for (const ch of until + headline() + t.points + t.here + t.more + t.lap(2) + t.done(1234567890) + t.cont(1) + t.cont(3) + t.years(1, 1) + t.years(3, 9)) assert(FONTS.text[ch] && FONTS.small[ch], `falta «${ch}» (${l})`);
}
assert.equal(P(ok + '&l=__proto__').lang, 'es');
assert(FONTS.big[' ']);

const n = 48, rgba = Uint8Array.from({ length: n * n * 4 }, (_, i) => (i % 4 === 3 ? 255 : (i * 37) % 256));
const avatars = [readAvatar(encode({ width: n, height: n, data: rgba, channels: 4 })), readAvatar(new Uint8Array(jpeg({ width: n, height: n, data: rgba }, 90).data))];
assert(avatars.every(a => a.size === n && a.px.length === n * n && new Set(a.px.map(String)).size <= 150));
const days = Array.from({ length: 365 }, (_, i) => ({ date: new Date(Date.UTC(2015, 0, 1 + i)).toISOString().slice(0, 10), count: (i * 7) % 11 }));
const long = 'a'.repeat(39);
for (const [q, d, a] of [[ok, days, avatars[0]], [ok + '&l=en', undefined, undefined], [`u=${long}&by=${long}&s=999999999&d=2016-12-31`, days, avatars[1]], ['u=a&s=1&d=2015-01-01', [], avatars[0]]]) {
  const bytes = draw(P(q), d, a), img = decode(bytes, { checkCrc: true });
  assert(img.width === 1200 && img.height === 630 && img.palette.length <= 256 && bytes.length < 3e5, q);
}
const t0 = performance.now(); for (let i = 0; i < 30; i++) draw(P(ok), days, avatars[0]);
console.log('ok', ((performance.now() - t0) / 30).toFixed(1) + ' ms por tarjeta');
if (process.argv[2]) {
  const u = process.argv[3] ?? 'gaearon', av = readAvatar(new Uint8Array(await (await fetch(`https://avatars.githubusercontent.com/${u}?s=48`)).arrayBuffer()));
  const { contributions } = await (await fetch(`https://github-contributions-api.jogruber.de/v4/${u}`)).json();
  writeFileSync(process.argv[2] + '/card.png', draw(P(`u=${u}&s=5045&d=${process.argv[4] ?? '2018-12-06'}&by=ada`), contributions, av));
}
