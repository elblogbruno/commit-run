import { cookie, enabled, fromCookie, seal } from '../../server/session.js';

const MONTH = 30 * 86400;
export async function onRequestGet({ request, env }) {
  const url = new URL(request.url), go = (path, ...cookies) => {
    const headers = new Headers({ location: url.origin + '/' + path, 'cache-control': 'no-store' });
    for (const c of [cookie('entrada', '', 0), ...cookies]) headers.append('set-cookie', c);
    return new Response(null, { status: 302, headers });
  };
  const start = enabled(env) ? await fromCookie(env, request, 'entrada') : null, code = url.searchParams.get('code');
  if (!start || !code || url.searchParams.get('state') !== start.state) return go(start?.back ?? '');
  try {
    const token = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/json' }, signal: AbortSignal.timeout(10000),
      body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code, redirect_uri: `${url.origin}/auth/callback` }),
    }).then(r => r.json());
    if (!token.access_token) throw new Error(token.error ?? 'sin token');
    const res = await fetch('https://api.github.com/user', { headers: { authorization: `Bearer ${token.access_token}`, 'user-agent': 'commit-run', accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(10000) });
    const user = await res.json();
    if (!res.ok || !Number.isInteger(user.id) || !user.login) throw new Error(`perfil ${res.status}`);
    // El token no se guarda: ya sabemos quién es.
    return go(start.back, cookie('sesion', await seal(env, 'sesion', { id: user.id, login: user.login }, MONTH), MONTH));
  } catch (e) {
    console.error(JSON.stringify({ message: 'no se pudo entrar con GitHub', error: String(e) }));
    return go(start.back);
  }
}
