import { validUser } from '../../public/level.js';
import { json, me, ranking, sameOrigin, signChallenge } from '../../server/session.js';

export async function onRequestGet({ request, env }) {
  const u = new URL(request.url).searchParams.get('u') ?? '';
  if (u && !validUser(u)) return json({ error: 'user' }, 400);
  const user = await me(env, request);
  const board = await ranking(env).board(u, user?.id);
  // Tus filas llevan firma: así puedes compartir tu récord con tu nombre cuando quieras.
  if (user) for (const e of [...board.top, board.mine]) if (e?.id === user.id) e.k = await signChallenge(env, { by: user.login, u: e.course, s: e.score, d: e.date, lap: e.lap });
  return json(board);
}
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: 'origin' }, 403);
  const user = await me(env, request);
  if (!user) return json({ error: 'login' }, 401);
  if (!(Number(request.headers.get('content-length')) <= 1.5e6)) return json({ error: 'invalid' }, 413);
  const run = await request.json().catch(() => null), r = await ranking(env).submit(user, run);
  if (r.error) return json(r, { stale: 409, busy: 429 }[r.error] ?? 400);
  return json({ ...r, k: await signChallenge(env, { by: user.login, u: run.course, s: r.score, d: r.date, lap: r.lap }) });
}
