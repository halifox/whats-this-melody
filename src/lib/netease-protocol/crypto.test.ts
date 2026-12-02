import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  createPublicKey,
  diffieHellman,
  generateKeyPairSync,
  hkdfSync,
} from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { expect, test } from 'vitest';
import {
  decodeXeapiBody,
  decodeXeapiPublicKey,
  encodeXeapi,
  signKeyExchange,
} from './crypto';

const xeapiKey = Buffer.from('ab1d5a430f6bb04a3f01e81ddd72bd916d5ce591248ac128714806d7f8fb1b84', 'hex');

function encryptResponse(plain: string | Buffer): Buffer {
  const cipher = createCipheriv('aes-128-ecb', 'e82ckenh8dichen8', null);
  return Buffer.concat([cipher.update(Buffer.from(plain)), cipher.final()]);
}

function decryptEcb(key: Buffer, encrypted: Buffer): Buffer {
  const cipher = createDecipheriv(`aes-${key.length * 8}-ecb`, key, null);
  return Buffer.concat([cipher.update(encrypted), cipher.final()]);
}

test('decodes the key exchange fixture and signs timestamps with the original HMAC key', async () => {
  const fixture = 'vKGSnHRup6Hcwsza1TvkK2dewdqOICZSWI7D/mpV6UpnXsHajiAmUliOw/5qVelKJ1X9qxYPFvqwGgMsiolIA3hhXN5KpHsK9pSNHjcsSHg0DRCp0TbGYVX3O0IxH5Vs';
  expect(decodeXeapiPublicKey(fixture)).toEqual({
    publicKey: 'CQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
    sk: 'fixture',
    version: 1,
  });
  const signingKey = 'mUHCwVNWJbunMqAHf5MImuirT6plvs6VSFW62MGHstFQxhBGdEoIhLItH3djc4+FB/OKty3+lL2rGeoFBpVe5g==';
  expect(await signKeyExchange('1234567890000', 'fixture')).toBe(
    createHmac('sha256', signingKey).update('1234567890000fixture').digest('base64'),
  );
});

test('preserves reviver access to exact numbers in plain and gzipped encrypted JSON', async () => {
  const plain = '{"id":9007199254740997,"name":"中文"}';
  const reviver = (key: string, value: unknown, context?: { source?: string }) =>
    key === 'id' ? context?.source : value;
  for (const payload of [plain, gzipSync(plain)]) {
    await expect(decodeXeapiBody(encryptResponse(payload), reviver)).resolves.toEqual({
      id: '9007199254740997',
      name: '中文',
    });
  }
});

test('rejects gzipped responses exceeding the decompression limit', async () => {
  const oversized = gzipSync(Buffer.alloc(32 * 1024 * 1024 + 1, 0x20));
  await expect(decodeXeapiBody(encryptResponse(oversized))).rejects.toThrow('exceeds 32 MiB');
});

test('opens the XEAPI session and all three form fields with independent Node crypto', async () => {
  const peer = generateKeyPairSync('x25519');
  const publicKey = peer.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
  const server = { publicKey: publicKey.toString('base64'), sk: 'fixture', version: 42 };
  const url = new URL('https://interface3.music.163.com/xeapi/song/lyric?q=中文');
  const form = new URLSearchParams({ id: '123', lyric: '中文' });
  const { B, S, R } = await encodeXeapi(url, form, server);

  const encryptedSession = Buffer.from(S, 'base64');
  const localKey = encryptedSession.subarray(0, 32);
  const localPublic = createPublicKey({
    key: Buffer.concat([Buffer.from('302a300506032b656e032100', 'hex'), localKey]),
    type: 'spki',
    format: 'der',
  });
  const shared = diffieHellman({ privateKey: peer.privateKey, publicKey: localPublic });
  const key = Buffer.from(hkdfSync('sha256', shared, Buffer.alloc(32), localKey, 16));
  const cipher = createDecipheriv('aes-128-gcm', key, encryptedSession.subarray(32, 44));
  cipher.setAuthTag(encryptedSession.subarray(-16));
  const session = Buffer.concat([cipher.update(encryptedSession.subarray(44, -16)), cipher.final()]).toString();
  const [dynamicKey, os, sk] = session.split('|');
  expect([os, sk]).toEqual(['android', 'fixture']);

  const wrapped = decryptEcb(Buffer.from(dynamicKey, 'base64'), Buffer.from(B, 'base64'));
  const mask = wrapped.subarray(0, 16);
  const rotated = wrapped.subarray(16).toString();
  const shift = (mask[0] & 15) % rotated.length;
  const masked = Buffer.from(rotated.slice(rotated.length - shift) + rotated.slice(0, rotated.length - shift), 'base64');
  const body = Buffer.from(masked.map((byte, i) => byte ^ mask[i % mask.length]));
  expect(JSON.parse(decryptEcb(xeapiKey, body).toString())).toEqual({
    body: Buffer.from(form.toString()).toString('base64'),
    queryString: 'q=%E4%B8%AD%E6%96%87&e_r=true',
  });
  expect(decryptEcb(xeapiKey, Buffer.from(R, 'base64')).toString()).toBe('42|');
});
