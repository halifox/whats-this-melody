// Wire formats adapted from NeteaseCloudMusicApiEnhanced 4.40.1 util/crypto.js.
import {
  constants,
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  createPublicKey,
  diffieHellman,
  generateKeyPairSync,
  hkdfSync,
  publicEncrypt,
  randomBytes,
  randomInt,
} from 'node:crypto';
import { gunzipSync } from 'node:zlib';

const eapiKey = Buffer.from('e82ckenh8dichen8');
const xeapiKey = Buffer.from('ab1d5a430f6bb04a3f01e81ddd72bd916d5ce591248ac128714806d7f8fb1b84', 'hex');
const signingKey = 'mUHCwVNWJbunMqAHf5MImuirT6plvs6VSFW62MGHstFQxhBGdEoIhLItH3djc4+FB/OKty3+lL2rGeoFBpVe5g==';
const weapiAlphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const weapiPublicKey = `-----BEGIN PUBLIC KEY-----
MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDgtQn2JZ34ZC28NWYpAUd98iZ37BUrX/aKzmFbt7clFSs6sXqHauqKWqdtLkF2KexO40H1YTX8z2lSgBBOAxLsvaklV8k4cBFK9snQXE9/DDaFt6Rr7iVZMldczhC0JNgTz+SHXT6CBHuX3e9SdB1Ua44oncaTWz7OBGLbCiK45wIDAQAB
-----END PUBLIC KEY-----`;
const x25519SpkiPrefix = Buffer.from('302a300506032b656e032100', 'hex');

export interface XeapiPublicKey {
  publicKey: string;
  sk: string;
  version: string | number;
}

function encryptEcb(key: Buffer, text: string | Buffer): Buffer {
  const cipher = createCipheriv(`aes-${key.length * 8}-ecb`, key, null);
  return Buffer.concat([cipher.update(Buffer.from(text)), cipher.final()]);
}

function decryptEcb(key: Buffer, text: Buffer): Buffer {
  const decipher = createDecipheriv(`aes-${key.length * 8}-ecb`, key, null);
  return Buffer.concat([decipher.update(text), decipher.final()]);
}

function encryptCbc(key: string, text: string): string {
  const cipher = createCipheriv('aes-128-cbc', key, '0102030405060708');
  return Buffer.concat([cipher.update(Buffer.from(text)), cipher.final()]).toString('base64');
}

export function encodeWeapi(data: Record<string, unknown>): Record<string, string> {
  const key = Array.from({ length: 16 }, () => weapiAlphabet[randomInt(weapiAlphabet.length)]).join('');
  const rsaMessage = Buffer.alloc(128);
  rsaMessage.write([...key].reverse().join(''), rsaMessage.length - key.length, 'ascii');
  return {
    params: encryptCbc(key, encryptCbc('0CoJUm6Qyw8W8jud', JSON.stringify(data))),
    encSecKey: publicEncrypt({ key: weapiPublicKey, padding: constants.RSA_NO_PADDING }, rsaMessage).toString('hex'),
  };
}

export function encodeEapi(path: string, data: Record<string, unknown>): Record<string, string> {
  const json = JSON.stringify(data);
  const digest = createHash('md5').update(`nobody${path}use${json}md5forencrypt`).digest('hex');
  const raw = [path, json, digest].join('-36cd479b6b5-');
  return { params: encryptEcb(eapiKey, raw).toString('hex').toUpperCase() };
}

export function encodeLinuxapi(url: string, data: Record<string, unknown>): Record<string, string> {
  const raw = JSON.stringify({ method: 'POST', url, params: data });
  return { eparams: encryptEcb(Buffer.from('rFgB&h#%2?^eDg:Q'), raw).toString('hex').toUpperCase() };
}

export function signKeyExchange(timestamp: string | number, nonce: string): string {
  return createHmac('sha256', signingKey).update(String(timestamp) + nonce).digest('base64');
}

export function decodeXeapiPublicKey(ciphertext: string): XeapiPublicKey {
  const key = JSON.parse(decryptEcb(xeapiKey, Buffer.from(ciphertext, 'base64')).toString('utf8'));
  if (!key || typeof key.publicKey !== 'string' || Buffer.from(key.publicKey, 'base64').length !== 32 ||
      typeof key.sk !== 'string' || !key.sk || !['number', 'string'].includes(typeof key.version)) {
    throw new Error('Invalid XEAPI public key response');
  }
  return key;
}

export function decodeEncryptedBody(ciphertext: Buffer, reviver?: Parameters<typeof JSON.parse>[1]): unknown {
  const decoded = decryptEcb(eapiKey, ciphertext);
  const plain = decoded[0] === 0x1f && decoded[1] === 0x8b
    ? gunzipSync(decoded, { maxOutputLength: 32 * 1024 * 1024 })
    : decoded;
  return JSON.parse(plain.toString('utf8'), reviver);
}

function wrapXeapiBody(ciphertext: Buffer): Buffer {
  const mask = randomBytes(16);
  const masked = Buffer.from(ciphertext);
  for (let i = 0; i < masked.length; i++) masked[i] ^= mask[i % mask.length];
  const encoded = Buffer.from(masked.toString('base64'));
  const shift = (mask[0] & 15) % encoded.length;
  return Buffer.concat([mask, encoded.subarray(shift), encoded.subarray(0, shift)]);
}

function negotiateXeapiKey(dynamicKey: Buffer, server: XeapiPublicKey): Buffer {
  const peer = createPublicKey({
    key: Buffer.concat([x25519SpkiPrefix, Buffer.from(server.publicKey, 'base64')]),
    format: 'der',
    type: 'spki',
  });
  const ephemeral = generateKeyPairSync('x25519');
  const localKey = ephemeral.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
  const shared = diffieHellman({ privateKey: ephemeral.privateKey, publicKey: peer });
  const key = Buffer.from(hkdfSync('sha256', shared, Buffer.alloc(32), localKey, 16));
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-128-gcm', key, nonce);
  const encrypted = Buffer.concat([
    cipher.update(Buffer.from(`${dynamicKey.toString('base64')}|android|${server.sk}`)),
    cipher.final(),
  ]);
  return Buffer.concat([localKey, nonce, encrypted, cipher.getAuthTag()]);
}

export function encodeXeapi(url: URL, form: URLSearchParams, server: XeapiPublicKey): Record<string, string> {
  const dynamicKey = randomBytes(16);
  const query = new URLSearchParams(url.search);
  query.append('e_r', 'true');
  const envelope = JSON.stringify({
    body: Buffer.from(form.toString()).toString('base64'),
    queryString: query.toString(),
  });
  return {
    B: encryptEcb(dynamicKey, wrapXeapiBody(encryptEcb(xeapiKey, envelope))).toString('base64'),
    S: negotiateXeapiKey(dynamicKey, server).toString('base64'),
    R: encryptEcb(xeapiKey, `${server.version}|`).toString('base64'),
  };
}
