async (page, write) => {
  const SHOT = '__SHOT__', USER = '__USER__', ROW0 = __ROW__, N = __N__, OUT = 'F:/Proyectos/juegos/commit-run/brag-output/frames/' + USER + '/' + SHOT + '/', STILLS = __STILLS__;
  const ctx = await page.context().browser().newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5, locale: 'es-ES' });
  const p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message)); p.setDefaultTimeout(30000);
  try {
    // El juego real; solo se expone lo necesario para mover la cámara y el reloj.
    await p.route('**/game.js', async route => {
      let s = await (await route.fetch()).text(); const sub = (a, b) => { if (s.split(a).length !== 2) throw new Error('sin coincidencia única: ' + a); s = s.replace(a, () => b); };
      sub('const AHEAD = 42, FAR = 20, BEHIND = 3', 'const AHEAD = 66, FAR = 20, BEHIND = 26');
      sub('  renderer.render(scene, camera);\n', '  window.__cam?.({ camera, scene, s, sun, THREE, ship, cam, clock });\n  renderer.render(scene, camera);\n');
      s = s.replace(/if \(location\.hostname === 'localhost'\)[^\n]*/, `window.__gg = { get game() { return game; }, get mode() { return mode; }, laneX, ROW, press(k) { if (k === 'jump') jump = true; else use = true; }, steer(x) { drag = { moved: true, tx: x }; }, land,
        sim(row) { while (game.s.z < row * ROW && !game.s.dead) { step(game.s, { dir: 0, tx: laneX(game.level.row(Math.floor(game.s.z / ROW)).path) }, game.level); game.s.events.length = 0; } path.length = 0; game.s.item = null; game.s.roll = 0; game.s.fx = {}; } };`);
      await route.fulfill({ body: s, contentType: 'text/javascript' });
    });
    await p.addInitScript(() => {
      let q = []; window.__now = 0; window.requestAnimationFrame = f => q.push(f);
      window.__tick = ms => { window.__now += ms; const c = q; q = []; for (const f of c) f(window.__now); };
    });
    await p.goto('https://commit-run.pages.dev/?u=' + USER); await p.waitForFunction(() => window.__gg, null, { polling: 100 }); await p.evaluate(() => document.fonts.ready);
    await p.addStyleTag({ content: '#hud,#corner,#skip,#foot,#over,#home{display:none!important}' });
    await p.evaluate(() => document.querySelector('#form').requestSubmit()); await p.waitForFunction(() => window.__gg.mode === "tour", null, { polling: 100 }); await p.evaluate(() => __gg.land());
    const info = await p.evaluate(([SHOT, ROW0]) => {
      const g = __gg, { laneX, ROW } = g, row = r => g.game.level.row(r), at = () => Math.floor(g.game.s.z / ROW), follow = () => g.steer(laneX(row(at()).path));
      const ease = x => { x = Math.min(1, Math.max(0, x)); return x < .5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2; };
      const wide = (scene, near, far) => { scene.fog.near = near; scene.fog.far = far; };
      const chase = (o, { h = 5.2, back = 9, side = 0, look = 1.2, ahead = 16, fov = 66, roll = 1 } = {}) => {
        const { camera, s, cam } = o, tr = (window.__trail ??= []); if (!tr.length || s.z > tr.at(-1)[0]) tr.push([s.z, s.x]); const past = tr.findLast(e => e[0] <= s.z - back) ?? tr[0], behind = past[1] + (s.x - past[1]) * .12, k = cam.shake * .5, j = f => Math.sin(o.clock * f) * k;
        camera.up.set(0, 1, 0); camera.position.set(behind + side + j(71), h + s.y * .2 + j(83), back); camera.lookAt(s.x * .55 + behind * .35, look, -ahead); camera.rotateZ(-s.vx * .006 * roll); camera.fov = fov; camera.updateProjectionMatrix();
      };
      const shots = {
        caida: { cam(o, t) {
          const { camera, THREE, scene, s } = o, k = ease((t - .25) / 1.75);
          chase(o, { h: 4.6, fov: 68 }); const P = camera.position.clone(), Q = camera.quaternion.clone();
          camera.up.set(-1, 0, 0); camera.position.set(0, 25, -24); camera.lookAt(0, 0, -24.001); const P0 = camera.position.clone(), Q0 = camera.quaternion.clone();
          camera.position.lerpVectors(P0, P, k); camera.quaternion.slerpQuaternions(Q0, Q, k); camera.fov = 60 + 8 * k; camera.updateProjectionMatrix(); wide(scene, 120, 300);
        } },
        torres: { cam: (o, t) => { wide(o.scene, 110, 300); chase(o, { h: 2, back: 5.4, look: 3.3, ahead: 15, fov: 80, roll: 2.5 }); } },
        bugs: { cam: (o, t) => { wide(o.scene, 110, 300); chase(o, { h: 2.1, back: 5.6, side: -1.6 + t * .9, look: .9, ahead: 13, fov: 66, roll: 2 }); } },
        cajas: { cam: (o, t) => { wide(o.scene, 110, 300); chase(o, { h: 3.3, back: 6.6, look: 1.3, ahead: 14, fov: 58, roll: 1.5 }); } },
        sudo: { power: ['sudo', .4545], cam: (o, t) => { wide(o.scene, 110, 300); chase(o, { h: 3.2, back: 7.4, look: 1.6, fov: 72 + 12 * ease((t - .45) / .5), roll: 1.5 }); } },
        push: { power: ['push', .4545], cam: (o, t) => { wide(o.scene, 110, 300); chase(o, { h: 7.5 - t, back: 10, look: .6, ahead: 20, fov: 70 }); } },
        choque: { crash: 1.25, cam: (o, t) => { wide(o.scene, 110, 300); chase(o, { h: 2.5, back: 5.6, look: 1.7, fov: 84 - (S.at ? 30 * ease((t - S.at) / 2.6) : 0), roll: 2.2 }); } },
      };
      const S = shots[SHOT]; S.row = ROW0; g.sim(S.row - 1);
      window.__t = 0; window.__cam = o => S.cam(o, window.__t);
      window.__drive = dt => {
        const s = g.game.s;
        if (S.power && !S.done && window.__t >= S.power[1]) { s.item = S.power[0]; s.roll = 0; g.press('use'); S.done = true; }
        if (S.done && SHOT === 'sudo') { let best = [0, 3]; for (let d = 1; d < 6; d++) { let h = 0; for (let i = 1; i < 4; i++) h += row(at() + i).cells[d].h; if (h > best[0]) best = [h, d]; } if (!S.hold || at() > S.hold[0]) S.hold = [at() + 4, best[1]]; g.steer(laneX(S.hold[1])); }
        else if (S.crash && window.__t >= S.crash) { s.shields = 0; s.inv = 0; if (!S.lane) { let b = [-99, 3]; for (let d = 0; d < 7; d++) { const h = [2, 3].reduce((a, i) => { const c = row(at() + i).cells[d]; return a + (c.h > 1 ? c.h * 10 + c.day.count / 10 : 0); }, 0) - Math.abs(laneX(d) - s.x) * 4; if (h > b[0]) b = [h, d]; } S.lane = b[1]; } g.steer(laneX(S.lane)); }
        else follow();
        const near = SHOT === 'cajas' && !s.item && ((24 - (s.z / ROW) % 40) + 40) % 40 < 3.2, slow = s.dead ? .22 : near ? .32 : 1; window.__t += dt; __tick(dt * 1000 * slow); if ((s.dead || (SHOT === 'cajas' && s.item)) && !S.at) S.at = window.__t;
        for (const a of document.getAnimations()) a.cancel();
      };
      for (let i = 0; i < 30; i++) { follow(); __tick(1000 / 60); }
      window.__S = S; return { row: at(), date: row(at()).week.date };
    }, [SHOT, ROW0]);
    for (let i = 0; i < N; i++) await write(await p.evaluate(() => { __drive(1 / 60); return document.querySelector('#world').toDataURL('image/jpeg', .97).slice(23); }));
    info.fin = await p.evaluate(() => { const d = __gg.game.s.dead; return { muereEn: __S.at, dead: d && { kind: d.kind, day: d.day, week: d.week?.date }, causa: document.querySelector('#cause').textContent, fila: Math.floor(__gg.game.s.z / 5) }; });
    return { SHOT, info, errors };
  } catch (e) { return { SHOT, error: String(e).slice(0, 400), errors }; } finally { await ctx.close(); }
}
