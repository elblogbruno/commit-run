import { cookie, enabled, seal } from '../../server/session.js';

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url), back = url.searchParams.get('back') ?? '';
  if (!enabled(env)) return Response.redirect(`${url.origin}/`, 302);
  const state = crypto.randomUUID();
  // Sin permisos: solo se lee el perfil público.
  const to = 'https://github.com/login/oauth/authorize?' + new URLSearchParams({ client_id: env.GITHUB_CLIENT_ID, redirect_uri: `${url.origin}/auth/callback`, state });
  return new Response(null, { status: 302, headers: { location: to, 'cache-control': 'no-store', 'set-cookie': cookie('entrada', await seal(env, 'entrada', { state, back: /^\?[\w=&%.-]{1,300}$/.test(back) ? back : '' }, 600), 600) } });
}
