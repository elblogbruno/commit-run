// node capture.mjs usuario toma:fila... → composition/assets/<usuario>/<toma>.mp4
import { spawn } from 'node:child_process'; import { once } from 'node:events'; import fs from 'node:fs'; import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PW);
const [user, ...shots] = process.argv.slice(2), src = fs.readFileSync('capture.template.js', 'utf8'), out = `composition/assets/${user}/`; fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--force_high_performance_gpu'] });
for (const e of shots) {
  const [shot, row] = e.split(':'), n = { caida: 225, choque: 372, cajas: 215 }[shot] ?? 116, t = Date.now();
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', '60', '-i', '-', '-vf', 'scale=1920:1080:in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-c:v', 'libx264', '-crf', '14', '-preset', 'fast', '-g', '20', `${out}${shot}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
  const fn = new Function('return ' + src.replace('__SHOT__', shot).replace('__USER__', user).replace('__ROW__', row).replace('__N__', n).replace('__STILLS__', 'null'))();
  const r = await fn({ context: () => ({ browser: () => browser }) }, async b => { if (!ff.stdin.write(Buffer.from(b, 'base64'))) await once(ff.stdin, 'drain'); });
  ff.stdin.end(); await once(ff, 'close');
  console.log(user, shot, ((Date.now() - t) / 1000).toFixed(0) + 's', JSON.stringify(r)); fs.writeFileSync(`${out}${shot}.json`, JSON.stringify(r));
}
await browser.close();
