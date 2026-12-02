// Request behavior adapted from NeteaseCloudMusicApiEnhanced 4.40.1 under the MIT license.
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { isIP } from 'node:net';
import {
  decodeEncryptedBody,
  decodeXeapiPublicKey,
  encodeEapi,
  encodeLinuxapi,
  encodeWeapi,
  encodeXeapi,
  signKeyExchange,
  type XeapiPublicKey,
} from './crypto';

const origins = {
  music: 'https://music.163.com',
  interface: 'https://interface.music.163.com',
  interfacepc: 'https://interfacepc.music.163.com',
  interface3: 'https://interface3.music.163.com',
  clientlog: 'https://clientlog.music.163.com',
} as const;

export type UpstreamProtocol = 'api' | 'weapi' | 'eapi' | 'linuxapi' | 'xeapi';
export type UpstreamHost = keyof typeof origins;

export interface UpstreamRequestOptions {
  protocol?: UpstreamProtocol;
  host?: UpstreamHost;
  cookie?: string;
  signal?: AbortSignal;
  anonymous?: boolean;
  ua?: string;
  encryptResponse?: boolean;
  clientIp?: string;
}

export interface UpstreamResponse {
  status: number;
  body: unknown;
  cookies: string[];
}

export class UpstreamTransportError extends Error {
  readonly status: 502 | 504;

  constructor(status: 502 | 504) {
    super(status === 504 ? 'NetEase Music request timed out' : 'NetEase Music returned an invalid response');
    this.name = 'UpstreamTransportError';
    this.status = status;
  }
}

const defaultHosts: Record<UpstreamProtocol, UpstreamHost> = {
  api: 'interface',
  weapi: 'music',
  eapi: 'interfacepc',
  linuxapi: 'music',
  xeapi: 'interface3',
};
const userAgents = {
  browser: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 Edg/124.0.0.0',
  linux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/60.0.3112.90 Safari/537.36',
  android: 'NeteaseMusic/9.5.61.260802021928(9005061);Dalvik/2.1.0 (Linux; U; Android 12; HBN-AL00 Build/cd737a2.0)',
  iphone: 'NeteaseMusic 9.0.90/5038 (iPhone; iOS 16.2; zh_CN)',
};
const profiles = {
  pc: { os: 'pc', osver: 'Microsoft-Windows-10-Professional-build-19045-64bit', appver: '3.1.17.204416', channel: 'netease' },
  osx: { os: 'osx', osver: '15.5', appver: '3.1.10.5100', channel: 'netease' },
  linux: { os: 'linux', osver: 'Deepin 20.9', appver: '1.2.1.0428', channel: 'netease' },
  android: { os: 'android', osver: '14', appver: '8.20.20.231215173437', channel: 'xiaomi' },
  iphone: { os: 'iPhone OS', osver: '16.2', appver: '9.0.90', channel: 'distribution' },
};
const statusAsSuccess = new Set([201, 302, 400, 502, 800, 801, 802, 803]);
const deviceId = randomBytes(26).toString('hex').toUpperCase();
const clientId = `${Array.from({ length: 6 }, () => String.fromCharCode(97 + randomInt(26))).join('')}.${Date.now()}.01.0`;
const contentType = 'application/x-www-form-urlencoded;charset=utf-8';
const timeoutMs = 12_000;
const identityTtlMs = 12 * 60 * 60 * 1000;

let guest: { token: string; validUntil: number } | undefined;
let guestRegistration: Promise<string> | undefined;
let sharedKey: { key: XeapiPublicKey; validUntil: number } | undefined;
let sharedKeyRequest: Promise<XeapiPublicKey> | undefined;

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : {};
}

function parseCookies(cookie = ''): Record<string, string> {
  const result: Record<string, string> = Object.create(null);
  for (const part of cookie.split(';')) {
    const equals = part.indexOf('=');
    if (equals < 1) continue;
    const key = part.slice(0, equals).trim();
    if (!/^[!#$%&'*+\-.^_`|~\w]+$/.test(key)) continue;
    const value = part.slice(equals + 1).trim();
    // Cookie values from a previous upstream response may already be percent-encoded.
    try {
      result[key] = decodeURIComponent(value);
    } catch {
      result[key] = value;
    }
  }
  return result;
}

function serializeCookies(cookies: Record<string, string>): string {
  return Object.entries(cookies)
    .map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`)
    .join('; ');
}

function form(data: Record<string, unknown>): URLSearchParams {
  return new URLSearchParams(Object.entries(data).map(([key, value]) => [key, String(value)]));
}

function buildCookies(cookie: Record<string, string>, path: string): Record<string, string> {
  const profilesByName: Record<string, typeof profiles.pc> = profiles;
  const profile = Object.hasOwn(profiles, cookie.os) ? profilesByName[cookie.os] : profiles.pc;
  const nuid = cookie._ntes_nuid || randomBytes(32).toString('hex');
  const cookies = {
    ...profile,
    ...cookie,
    __remember_me: 'true',
    ntes_kaola_ad: '1',
    _ntes_nuid: nuid,
    _ntes_nnid: cookie._ntes_nnid || `${nuid},${Date.now()}`,
    WNMCID: cookie.WNMCID || clientId,
    WEVNSM: cookie.WEVNSM || '1.0.0',
    deviceId: cookie.deviceId || deviceId,
  };
  return path.includes('login') ? cookies : { ...cookies, NMTID: randomBytes(16).toString('hex') };
}

async function post(url: URL, headers: Headers, params: URLSearchParams, signal: AbortSignal): Promise<Response> {
  return fetch(url, { method: 'POST', headers, body: params, cache: 'no-store', redirect: 'manual', signal });
}

// Shared anonymous setup has its own timeout. One caller's cancellation must not
// cancel another caller's setup, but that caller can immediately stop waiting.
async function waitForSetup<T>(setup: Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  let stop: () => void = () => {};
  const cancellation = new Promise<never>((_, reject) => {
    stop = () => reject(signal.reason);
    signal.addEventListener('abort', stop, { once: true });
  });
  try {
    return await Promise.race([setup, cancellation]);
  } finally {
    signal.removeEventListener('abort', stop);
  }
}

async function retrievePublicKey(id: string, signal: AbortSignal): Promise<XeapiPublicKey> {
  const nonce = Array.from({ length: 16 }, () => randomInt(10)).join('');
  const timestamp = String(Date.now());
  const response = await post(
    new URL('/api/gorilla/anti/crawler/security/key/get', origins.interface),
    new Headers({ 'Content-Type': contentType, 'User-Agent': userAgents.android, Cookie: serializeCookies({ deviceId: id }) }),
    form({
      appVersion: '9.5.61',
      currentKeyVersion: '',
      deviceId: id,
      nonce,
      os: 'android',
      requestType: 'active',
      signature: signKeyExchange(timestamp, nonce),
      t1: '',
      t2: '',
      timestamp,
      uid: '',
    }),
    signal,
  );
  const body = object(await response.json());
  const key = object(body.data);
  const keyTime = key.timestamp;
  if (!response.ok || body.code !== 200 || typeof key.encryptedData !== 'string' ||
      (typeof keyTime !== 'string' && typeof keyTime !== 'number') ||
      key.signature !== signKeyExchange(keyTime, nonce)) {
    throw new UpstreamTransportError(502);
  }
  return decodeXeapiPublicKey(key.encryptedData);
}

function loadPublicKey(id: string, signal: AbortSignal): Promise<XeapiPublicKey> {
  if (id !== deviceId) return retrievePublicKey(id, signal);
  if (sharedKey && sharedKey.validUntil > Date.now()) return Promise.resolve(sharedKey.key);
  sharedKeyRequest ??= retrievePublicKey(id, AbortSignal.timeout(timeoutMs)).then((key) => {
    sharedKey = { key, validUntil: Date.now() + identityTtlMs };
    return key;
  }).finally(() => { sharedKeyRequest = undefined; });
  return waitForSetup(sharedKeyRequest, signal);
}

async function registerGuest(signal: AbortSignal): Promise<string> {
  const xorKey = '3go8&$8*3*3h0k(2)2';
  const scrambledId = [...deviceId].map((digit, index) =>
    String.fromCharCode(digit.charCodeAt(0) ^ xorKey.charCodeAt(index % xorKey.length)),
  ).join('');
  const signature = createHash('md5').update(scrambledId).digest('base64');
  const username = Buffer.from(`${deviceId} ${signature}`).toString('base64');
  const result = await send('/api/register/anonimous', { username }, {}, { protocol: 'xeapi' }, signal);
  const cookie = result.cookies.find((entry) => entry.startsWith('MUSIC_A='));
  const token = parseCookies(cookie).MUSIC_A;
  if (result.status !== 200 || !token) throw new UpstreamTransportError(502);
  return token;
}

function getGuestToken(signal: AbortSignal): Promise<string> {
  if (guest && guest.validUntil > Date.now()) return Promise.resolve(guest.token);
  guestRegistration ??= registerGuest(AbortSignal.timeout(timeoutMs)).then((token) => {
    guest = { token, validUntil: Date.now() + identityTtlMs };
    return token;
  }).finally(() => { guestRegistration = undefined; });
  return waitForSetup(guestRegistration, signal);
}

function setXeapiHeaders(headers: Headers, cookies: Record<string, string>, build: string) {
  const android = cookies.os === 'android';
  const profile = {
    ...cookies,
    os: 'android',
    osver: (android && cookies.osver) || '16',
    appver: (android && cookies.appver) || '9.1.65',
    buildver: build,
    sDeviceId: cookies.sDeviceId || cookies.deviceId,
  };
  headers.set('Cookie', serializeCookies(profile));
  headers.set('X-Client-Enc-State', 'ENCRYPTED');
  headers.set('x-aeapi', 'true');
  headers.set('x-deviceid', cookies.deviceId);
  headers.set('x-sdeviceid', profile.sDeviceId);
  headers.set('x-os', profile.os);
  headers.set('x-osver', profile.osver);
  headers.set('x-appver', profile.appver);
  headers.set('x-buildver', build);
  if (cookies.MUSIC_U) headers.set('x-music-u', cookies.MUSIC_U);
}

async function send(
  path: string,
  input: Record<string, unknown>,
  cookie: Record<string, string>,
  options: UpstreamRequestOptions,
  signal: AbortSignal,
): Promise<UpstreamResponse> {
  const protocol = options.protocol ?? 'eapi';
  const origin = origins[options.host ?? defaultHosts[protocol]];
  if (typeof origin !== 'string') throw new UpstreamTransportError(502);

  const url = new URL(path, origin);
  const cookies = buildCookies(cookie, path);
  const encrypted = options.encryptResponse ?? (input.e_r === true || input.e_r === 'true');
  const data = { ...input, e_r: encrypted };
  const headers = new Headers({ 'Content-Type': contentType });
  const csrf = cookies.__csrf || '';
  const build = cookies.buildver || String(Math.floor(Date.now() / 1000));
  let params: URLSearchParams;
  if (options.clientIp && isIP(options.clientIp)) {
    headers.set('X-Real-IP', options.clientIp);
    headers.set('X-Forwarded-For', options.clientIp);
  }

  switch (protocol) {
    case 'weapi':
      url.pathname = '/weapi/' + url.pathname.slice(5);
      headers.set('Referer', origin);
      headers.set('Cookie', serializeCookies(cookies));
      headers.set('User-Agent', options.ua || userAgents.browser);
      params = form(encodeWeapi({ ...data, csrf_token: csrf }));
      break;
    case 'linuxapi':
      params = form(encodeLinuxapi(url.href, data));
      url.pathname = '/api/linux/forward';
      url.search = '';
      headers.set('Cookie', serializeCookies(cookies));
      headers.set('User-Agent', options.ua || userAgents.linux);
      break;
    case 'xeapi': {
      const body = form(data);
      body.delete('e_r');
      url.pathname = '/xeapi/' + url.pathname.slice(5);
      setXeapiHeaders(headers, cookies, build);
      headers.set('User-Agent', options.ua || userAgents.android);
      params = form(encodeXeapi(url, body, await loadPublicKey(cookies.deviceId, signal)));
      break;
    }
    case 'eapi':
    case 'api': {
      const profile = {
        osver: cookies.osver,
        deviceId: cookies.deviceId,
        os: cookies.os,
        appver: cookies.appver,
        versioncode: cookies.versioncode || '140',
        mobilename: cookies.mobilename || '',
        buildver: build,
        resolution: cookies.resolution || '1920x1080',
        __csrf: csrf,
        channel: cookies.channel,
        requestId: `${Date.now()}_${String(randomInt(1000)).padStart(4, '0')}`,
        ...(cookies.MUSIC_U ? { MUSIC_U: cookies.MUSIC_U } : {}),
        ...(cookies.MUSIC_A ? { MUSIC_A: cookies.MUSIC_A } : {}),
      };
      headers.set('Cookie', serializeCookies(profile));
      headers.set('User-Agent', options.ua || (cookies.os === 'osx' ? userAgents.browser : userAgents.iphone));
      if (protocol === 'eapi') url.pathname = '/eapi/' + url.pathname.slice(5);
      params = form(protocol === 'eapi' ? encodeEapi(path, { ...data, header: profile }) : data);
      break;
    }
  }

  const response = await post(url, headers, params, signal);
  const responseCookies = response.headers.getSetCookie();
  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel();
    return { status: response.status, body: { code: response.status }, cookies: responseCookies };
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  let parsed: unknown;
  try {
    parsed = JSON.parse(bytes.toString('utf8'));
  } catch {
    if (!encrypted && protocol !== 'xeapi') throw new UpstreamTransportError(502);
    parsed = decodeEncryptedBody(bytes);
  }

  const record = object(parsed);
  const code = Number(record.code);
  if (typeof record.code === 'string' && Number.isFinite(code)) record.code = code;
  const status = statusAsSuccess.has(code) ? 200 : code || response.status;
  return { status: status >= 100 && status < 600 ? status : 400, body: parsed, cookies: responseCookies };
}

export async function requestUpstream(
  path: string,
  data: Record<string, unknown> = {},
  options: UpstreamRequestOptions = {},
): Promise<UpstreamResponse> {
  if (!/^\/api\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+\/?(?:\?[^#\r\n]*)?$/.test(path) ||
      /(?:^|\/)\.{1,2}(?:[/?]|$)/.test(path.split('?')[0])) {
    throw new UpstreamTransportError(502);
  }
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  try {
    signal.throwIfAborted();
    const cookie = parseCookies(options.cookie);
    if (options.anonymous !== false && !cookie.MUSIC_U && !cookie.MUSIC_A && path !== '/api/register/anonimous') {
      try {
        cookie.MUSIC_A = await getGuestToken(signal);
      } catch {
        // Public endpoints also accept cookie-free requests if guest registration is unavailable.
        signal.throwIfAborted();
      }
    }
    return await send(path, data, cookie, options, signal);
  } catch (error) {
    options.signal?.throwIfAborted();
    if (timeout.aborted || (error instanceof Error && error.name === 'TimeoutError')) throw new UpstreamTransportError(504);
    if (error instanceof UpstreamTransportError) throw error;
    throw new UpstreamTransportError(502);
  }
}
