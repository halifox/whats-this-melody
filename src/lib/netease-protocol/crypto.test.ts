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
import { afterEach, expect, test, vi } from 'vitest';
import {
  decodeEncryptedBody,
  decodeXeapiPublicKey,
  encodeEapi,
  encodeLinuxapi,
  encodeWeapi,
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

afterEach(() => vi.restoreAllMocks());

test('preserves EAPI and LinuxAPI ciphertext from the Node transport', () => {
  expect(encodeEapi('/api/search/get', { text: '陈奕迅 🎵', limit: 10 })).toEqual({
    params: '1AF0E93B0E3EA03CE4E7F1B6AD7BD32B88BA387BF5B96F793F3D4921A930735522A3F059F8A1EF5724F33F436E17579A101D3F9E5DE714271EC51AF0A759B115D01D294A202E7A65C264DF9A91A48571A3D5D1647B6583A49E738E96C20BF1D8DFCB285FBD78DA376518A3D07A82DC4C',
  });
  expect(encodeLinuxapi('https://music.163.com/api/song/detail', { ids: '[42]' })).toEqual({
    eparams: 'A0D9583F4C5FF68DE851D2893A49DE98FAFB24399F27B4F7E74C64B6FC49A965CFA972FA5EA3D6247CD6247C8198CB8724902E133AF06ABB1602F129E968462DFB0362040EC3189DE4690C55FA6E206D17276A01ED7608052BC9D48E252A3C32',
  });
});

test('produces WEAPI double CBC and fixed-width raw RSA for a known session key', async () => {
  // First sample yields seven letters. The second exercises rejection of biased values.
  const entropy = vi.spyOn(crypto, 'getRandomValues')
    .mockImplementationOnce(bytes => Object.assign(bytes!, [0, 1, 2, 3, 4, 5, 6, ...Array(9).fill(248)]))
    .mockImplementationOnce(bytes => Object.assign(bytes!, [7, 8, 9, 10, 11, 12, 13, 14, 15]));
  expect(await encodeWeapi({ id: '中文' })).toEqual({
    params: "ra++55fsRKPqoT/Wld52q6gLf/F9d0I84RS63z38IhQ=",
    encSecKey: "d15a1683c992095d0c234c19966605c5c5964911268bbeda8cb8d08d834913e59d53b32358903a121b5fca784c1f5ae44951fd02524df58ecc98e52cc7cf8689b42c2e93ddf05b0592512d87f5960467e2f086c018849d76014d323500e30f13ef4cafbb0cf5a66731a3f1776c75ca35d0062dac70a3e33245afabcf47938487",
  });
  expect(entropy.mock.calls.map(([bytes]) => bytes?.byteLength)).toEqual([16, 9]);
});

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
    await expect(decodeEncryptedBody(encryptResponse(payload), reviver)).resolves.toEqual({
      id: '9007199254740997',
      name: '中文',
    });
  }
});

test('rejects gzipped responses exceeding the decompression limit', async () => {
  const oversized = gzipSync(Buffer.alloc(32 * 1024 * 1024 + 1, 0x20));
  await expect(decodeEncryptedBody(encryptResponse(oversized))).rejects.toThrow('exceeds 32 MiB');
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
