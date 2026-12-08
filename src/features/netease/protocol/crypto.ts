// Wire formats adapted from NeteaseCloudMusicApiEnhanced 4.40.1 util/crypto.js.
import { ecb } from '@noble/ciphers/aes.js';
import { concatBytes, hexToBytes } from '@noble/ciphers/utils.js';
import { z } from 'zod';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { ignoreBOM: true });
const xeapiResponseKey = encoder.encode('e82ckenh8dichen8');
const xeapiKey = hexToBytes('ab1d5a430f6bb04a3f01e81ddd72bd916d5ce591248ac128714806d7f8fb1b84');
const signingKey = 'mUHCwVNWJbunMqAHf5MImuirT6plvs6VSFW62MGHstFQxhBGdEoIhLItH3djc4+FB/OKty3+lL2rGeoFBpVe5g==';
const maxGunzipBytes = 32 * 1024 * 1024;

const xeapiPublicKeySchema = z.object({
  publicKey: z.string(),
  sk: z.string().min(1),
  version: z.union([z.string(), z.number()]),
});
export type XeapiPublicKey = z.infer<typeof xeapiPublicKeySchema>;

function encodeBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x4000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x4000));
  }
  return btoa(binary);
}

function decodeBase64(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
}

function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(length));
}

export async function signKeyExchange(timestamp: string | number, nonce: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(signingKey), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return encodeBase64(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(String(timestamp) + nonce))));
}

export function decodeXeapiPublicKey(ciphertext: string): XeapiPublicKey {
  const key = xeapiPublicKeySchema.safeParse(JSON.parse(decoder.decode(ecb(xeapiKey).decrypt(decodeBase64(ciphertext)))));
  if (!key.success || decodeBase64(key.data.publicKey).length !== 32) {
    throw new Error('Invalid XEAPI public key response');
  }
  return key.data;
}

async function gunzip(bytes: Uint8Array): Promise<string> {
  // Feed bounded chunks so the decompressor can apply backpressure before
  // reading the remainder of a response that exceeds the output limit.
  let offset = 0;
  const source = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(controller) {
      const next = Math.min(offset + 4096, bytes.length);
      controller.enqueue(new Uint8Array(bytes.subarray(offset, next)));
      offset = next;
      if (offset === bytes.length) controller.close();
    },
  });
  const reader = source.pipeThrough(new DecompressionStream('gzip')).getReader();
  const text = new TextDecoder('utf-8', { ignoreBOM: true });
  const chunks: string[] = [];
  let length = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > maxGunzipBytes) {
        await reader.cancel();
        throw new Error('Decompressed NetEase response exceeds 32 MiB');
      }
      chunks.push(text.decode(chunk.value, { stream: true }));
    }
    chunks.push(text.decode());
    return chunks.join('');
  } finally {
    reader.releaseLock();
  }
}

export async function decodeXeapiBody(ciphertext: Uint8Array, reviver?: Parameters<typeof JSON.parse>[1]): Promise<unknown> {
  const decoded = ecb(xeapiResponseKey).decrypt(ciphertext);
  const plain = decoded[0] === 0x1f && decoded[1] === 0x8b ? await gunzip(decoded) : decoder.decode(decoded);
  return JSON.parse(plain, reviver);
}

function wrapXeapiBody(ciphertext: Uint8Array): Uint8Array {
  const mask = randomBytes(16);
  const masked = ciphertext.map((byte, i) => byte ^ mask[i % mask.length]);
  const encoded = encodeBase64(masked);
  const shift = (mask[0] & 15) % encoded.length;
  return concatBytes(mask, encoder.encode(encoded.slice(shift) + encoded.slice(0, shift)));
}

async function negotiateXeapiKey(dynamicKey: Uint8Array, server: XeapiPublicKey): Promise<Uint8Array> {
  const algorithm = { name: 'X25519' };
  const [peer, ephemeral] = await Promise.all([
    crypto.subtle.importKey('raw', decodeBase64(server.publicKey), algorithm, false, []),
    crypto.subtle.generateKey(algorithm, false, ['deriveBits']) as Promise<CryptoKeyPair>,
  ]);
  const localKey = new Uint8Array(await crypto.subtle.exportKey('raw', ephemeral.publicKey));
  const shared = await crypto.subtle.deriveBits({ ...algorithm, public: peer } satisfies EcdhKeyDeriveParams, ephemeral.privateKey, 256);
  const sharedKey = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({
    name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: localKey,
  }, sharedKey, { name: 'AES-GCM', length: 128 }, false, ['encrypt']);
  const nonce = randomBytes(12);
  const plain = encoder.encode(`${encodeBase64(dynamicKey)}|android|${server.sk}`);
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, plain);
  return concatBytes(localKey, nonce, new Uint8Array(encrypted));
}

export async function encodeXeapi(url: URL, form: URLSearchParams, server: XeapiPublicKey): Promise<Record<string, string>> {
  const dynamicKey = randomBytes(16);
  const query = new URLSearchParams(url.search);
  query.append('e_r', 'true');
  const envelope = JSON.stringify({
    body: encodeBase64(encoder.encode(form.toString())),
    queryString: query.toString(),
  });
  return {
    B: encodeBase64(ecb(dynamicKey).encrypt(wrapXeapiBody(ecb(xeapiKey).encrypt(encoder.encode(envelope))))),
    S: encodeBase64(await negotiateXeapiKey(dynamicKey, server)),
    R: encodeBase64(ecb(xeapiKey).encrypt(encoder.encode(`${server.version}|`))),
  };
}
