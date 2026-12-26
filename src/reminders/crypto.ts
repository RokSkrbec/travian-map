// Everything the reminder service keeps is encrypted here first. One random secret is shared by your devices; the service only
// ever gets things derived from it: a room name, a password for that room, and encrypted text.
const enc = new TextEncoder(), dec = new TextDecoder();
export const b64 = (b: ArrayBuffer | Uint8Array) => btoa(Array.from(new Uint8Array(b), c => String.fromCharCode(c)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
export const newSecret = () => b64(crypto.getRandomValues(new Uint8Array(32)));

export interface Keys { room: string; auth: string; salt: string; key: CryptoKey }
export async function keysOf(secret: string): Promise<Keys> {
  const k = await crypto.subtle.importKey('raw', unb64(secret), 'HKDF', false, ['deriveBits', 'deriveKey']);
  const alg = (info: string) => ({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('travatlas'), info: enc.encode(info) });
  const bits = async (info: string) => b64(await crypto.subtle.deriveBits(alg(info), k, 192));
  const [room, auth, salt, key] = await Promise.all([bits('room'), bits('auth'), bits('ids'), crypto.subtle.deriveKey(alg('text'), k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])]);
  return { room, auth, salt, key };
}
const through = async (b: Uint8Array<ArrayBuffer>, s: CompressionStream | DecompressionStream) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(s)).arrayBuffer());
/** pack: compresses it first, for the list */
export async function seal(key: CryptoKey, v: unknown, pad = 0, pack = false): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12)), t = enc.encode(JSON.stringify(v)), s = pack ? await through(t, new CompressionStream('gzip')) : t;
  // spaces at the end keep the length from telling one kind of reminder from another
  const text = new Uint8Array(pad ? Math.ceil((s.length + 1) / pad) * pad : s.length).fill(32); text.set(s);
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, text)), out = new Uint8Array(12 + c.length);
  out.set(iv); out.set(c, 12); return b64(out);
}
export async function open<T>(key: CryptoKey, s: string): Promise<T> {
  const b = unb64(s), t = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, key, b.slice(12)));
  return JSON.parse(dec.decode(t[0] === 0x1f && t[1] === 0x8b ? await through(t, new DecompressionStream('gzip')) : t)) as T;
}

// Connecting a phone: the secret is left at the service for a few minutes, locked with a code of 12 characters. The first 4 are where
// it lies, the other 8 the key, which the service never sees.
const ABC = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), n => ABC[n & 31]).join('');
/** a typed code without dashes, spaces and lower case; null when it can't be one */
export const readCode = (t: string) => { const c = t.toUpperCase().replace(/[^0-9A-Z]/g, ''); return c.length === 12 && [...c].every(x => ABC.includes(x)) ? c : null; };
export const showCode = (c: string) => c.replace(/(.{4})(?=.)/g, '$1-');
export async function codeKey(code: string) {
  const k = await crypto.subtle.importKey('raw', enc.encode(code.slice(4)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('travatlas' + code.slice(0, 4)), iterations: 600000 }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
