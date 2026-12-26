// Sesión sin base de datos: una cookie firmada. La misma clave firma los retos para que nadie use el nombre de otro.
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const key = env => crypto.subtle.importKey('raw', enc.encode(env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

export const enabled = env => !!(env.SESSION_SECRET && env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET && env.RANKING);
export const ranking = env => env.RANKING.get(env.RANKING.idFromName('main'));
export const json = (data, status = 200, headers = {}) => Response.json(data, { status, headers: { 'cache-control': 'no-store', ...headers } });

const sign = async (env, text) => b64(await crypto.subtle.sign('HMAC', await key(env), enc.encode(text)));
async function check(env, text, sig) { try { return !!env.SESSION_SECRET && await crypto.subtle.verify('HMAC', await key(env), unb64(sig), enc.encode(text)); } catch { return false; } }

export async function seal(env, kind, data, seconds) {
  const body = b64(enc.encode(JSON.stringify({ ...data, exp: Date.now() + seconds * 1000 })));
  return `${body}.${await sign(env, `${kind}.${body}`)}`;
}
export async function open(env, kind, token) {
  const [body, sig] = (token ?? '').split('.');
  if (!body || !sig || !(await check(env, `${kind}.${body}`, sig))) return null;
  const data = JSON.parse(dec.decode(unb64(body)));
  return data.exp > Date.now() ? data : null;
}

export const cookie = (name, value, age) => `__Host-${name}=${value}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`;
const read = (request, name) => (request.headers.get('cookie') ?? '').split(/;\s*/).find(c => c.startsWith(`__Host-${name}=`))?.slice(name.length + 8);
export const fromCookie = (env, request, name) => open(env, name, read(request, name));
export const me = async (env, request) => { const s = enabled(env) ? await fromCookie(env, request, 'sesion') : null; return s && { id: s.id, login: s.login }; };

/** Peticiones que cambian algo: solo desde la propia web. */
export const sameOrigin = request => request.headers.get('origin') === new URL(request.url).origin;

const text = c => `reto|${c.by}|${c.u}|${c.s}|${c.d}|${c.lap}`.toLowerCase();
export const signChallenge = (env, c) => sign(env, text(c));
export const ownName = async (env, c) => !!c.k && !c.cont && check(env, text(c), c.k);
