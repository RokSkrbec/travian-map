// Web Push: the message encryption (RFC 8291, aes128gcm) and the sender's signature (VAPID, RFC 8292), with the built-in crypto only.
const enc = new TextEncoder();
export const b64 = (b: ArrayBuffer | Uint8Array) => btoa(Array.from(new Uint8Array(b), c => String.fromCharCode(c)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const join = (...l: Uint8Array[]) => { const o = new Uint8Array(l.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of l) { o.set(x, i); i += x.length; } return o; };
const hkdf = async (ikm: Uint8Array, salt: Uint8Array, info: Uint8Array, len: number) =>
  new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), len * 8));

export interface Device { endpoint: string; p256dh: string; auth: string }
export async function encrypt(d: Device, text: string): Promise<Uint8Array> {
  const EC = { name: 'ECDH', namedCurve: 'P-256' }, them = unb64(d.p256dh), salt = crypto.getRandomValues(new Uint8Array(16));
  const pair = await crypto.subtle.generateKey(EC, true, ['deriveBits']) as CryptoKeyPair, us = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey) as ArrayBuffer);
  const pub = await crypto.subtle.importKey('raw', them, EC, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: pub } as unknown as SubtleCryptoDeriveKeyAlgorithm, pair.privateKey, 256));
  const ikm = await hkdf(shared, unb64(d.auth), join(enc.encode('WebPush: info\0'), them, us), 32);
  const [cek, nonce] = await Promise.all([hkdf(ikm, salt, enc.encode('Content-Encoding: aes128gcm\0'), 16), hkdf(ikm, salt, enc.encode('Content-Encoding: nonce\0'), 12)]);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, join(enc.encode(text), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, us.length]), us, body);   // record size 4096
}

export interface Vapid { pub: string; jwk: JsonWebKey }
export async function newVapid(): Promise<Vapid> {
  const p = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  return { pub: b64(await crypto.subtle.exportKey('raw', p.publicKey) as ArrayBuffer), jwk: await crypto.subtle.exportKey('jwk', p.privateKey) as JsonWebKey };
}
async function signature(v: Vapid, endpoint: string, site: string) {
  const part = (o: unknown) => b64(enc.encode(JSON.stringify(o)));
  const head = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: site });
  const key = await crypto.subtle.importKey('jwk', v.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  return `vapid t=${head}.${b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head)))}, k=${v.pub}`;
}
/** the push service's answer: 201 sent, 404/410 the device is gone */
export async function send(v: Vapid, d: Device, text: string, site: string, topic: string): Promise<number> {
  const r = await fetch(d.endpoint, { method: 'POST', body: await encrypt(d, text), signal: AbortSignal.timeout(15000),
    headers: { authorization: await signature(v, d.endpoint, site), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '43200', urgency: 'high', topic } });
  await r.body?.cancel(); return r.status;
}
