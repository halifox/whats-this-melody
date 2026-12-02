// Request behavior adapted from NeteaseCloudMusicApiEnhanced 4.40.1 under the MIT license.
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { isIP } from 'node:net';
import axios, { AxiosError, type AxiosHeaders, type AxiosRequestConfig, type AxiosResponse } from 'axios';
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

export interface UpstreamProtocolOptions {
  protocol?: UpstreamProtocol;
  host?: UpstreamHost;
  cookie?: string;
  anonymous?: boolean;
  ua?: string;
  encryptResponse?: boolean;
  preserveResourceIds?: boolean;
  clientIp?: string;
}

declare module 'axios' {
  interface AxiosRequestConfig {
    neteaseProtocol?: UpstreamProtocolOptions;
  }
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
const contentType = 'application/x-www-form-urlencoded;charset=utf-8';
const timeoutMs = 12_000;
const identityTtlMs = 12 * 60 * 60 * 1000;

type ProtocolOptions = Omit<UpstreamProtocolOptions, 'protocol' | 'encryptResponse'> & {
  protocol: UpstreamProtocol;
  encryptResponse: boolean;
};
const requestContexts = new WeakMap<AxiosRequestConfig, {
  callerSignal?: AbortSignal;
  timeout: AbortSignal;
  options: Pick<ProtocolOptions, 'protocol' | 'encryptResponse'>;
  preserveResourceIds: boolean;
}>();

const defaults: AxiosRequestConfig = {
  adapter: 'fetch',
  env: {
    fetch: async (input, init) => {
      const response = await fetch(input, init);
      if (response.status < 300 || response.status >= 400) return response;
      // Discard redirect bodies before the adapter reads them.
      await response.body?.cancel();
      return new Response(null, response);
    },
  },
  fetchOptions: { cache: 'no-store', redirect: 'manual' },
  redact: ['cookie', 'data', 'x-music-u'],
  responseType: 'arraybuffer',
  validateStatus: () => true,
  transformRequest: [(data) => data],
  transformResponse: [(data) => data],
};
const bootstrap = axios.create(defaults);
export const neteaseAxios = axios.create(defaults);

// Cache completed setup values only. Workers bind pending I/O to the request that started it.
let guest: { token: string; validUntil: number } | undefined;
let sharedKey: { key: XeapiPublicKey; validUntil: number } | undefined;
let identity: { deviceId: string; clientId: string } | undefined;

function getIdentity() {
  // Workers only allow cryptographic randomness inside request handlers.
  return identity ??= {
    deviceId: randomBytes(26).toString('hex').toUpperCase(),
    clientId: `${Array.from({ length: 6 }, () => String.fromCharCode(97 + randomInt(26))).join('')}.${Date.now()}.01.0`,
  };
}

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

export function hasNeteaseSession(cookie?: string): boolean {
  return Boolean(parseCookies(cookie).MUSIC_U?.trim());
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
  const { clientId, deviceId } = getIdentity();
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

async function retrievePublicKey(id: string, signal: AbortSignal): Promise<XeapiPublicKey> {
  const nonce = Array.from({ length: 16 }, () => randomInt(10)).join('');
  const timestamp = String(Date.now());
  const response = await bootstrap.post<ArrayBuffer>(
    origins.interface + '/api/gorilla/anti/crawler/security/key/get',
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
    {
      headers: { 'Content-Type': contentType, 'User-Agent': userAgents.android, Cookie: serializeCookies({ deviceId: id }) },
      signal,
    },
  );
  const body = object(JSON.parse(Buffer.from(response.data).toString('utf8')));
  const key = object(body.data);
  const keyTime = key.timestamp;
  if (response.status < 200 || response.status >= 300 || body.code !== 200 || typeof key.encryptedData !== 'string' ||
      (typeof keyTime !== 'string' && typeof keyTime !== 'number') ||
      key.signature !== signKeyExchange(keyTime, nonce)) {
    throw new UpstreamTransportError(502);
  }
  return decodeXeapiPublicKey(key.encryptedData);
}

async function loadPublicKey(id: string, signal: AbortSignal): Promise<XeapiPublicKey> {
  if (id !== getIdentity().deviceId) return retrievePublicKey(id, signal);
  if (sharedKey && sharedKey.validUntil > Date.now()) return sharedKey.key;
  const key = await retrievePublicKey(id, signal);
  sharedKey = { key, validUntil: Date.now() + identityTtlMs };
  return key;
}

async function registerGuest(signal: AbortSignal): Promise<string> {
  const { deviceId } = getIdentity();
  const xorKey = '3go8&$8*3*3h0k(2)2';
  const scrambledId = [...deviceId].map((digit, index) =>
    String.fromCharCode(digit.charCodeAt(0) ^ xorKey.charCodeAt(index % xorKey.length)),
  ).join('');
  const signature = createHash('md5').update(scrambledId).digest('base64');
  const username = Buffer.from(`${deviceId} ${signature}`).toString('base64');
  const options: ProtocolOptions = { protocol: 'xeapi', encryptResponse: false };
  const request = await prepareRequest('/api/register/anonimous', { username }, {}, options, signal);
  const response = await bootstrap.post<ArrayBuffer>(request.url.href, request.params, {
    headers: Object.fromEntries(request.headers),
    signal,
  });
  const result = acceptedResponse(decodeResponse(response, options));
  const cookie = (result.headers as AxiosHeaders).getSetCookie().find((entry) => entry.startsWith('MUSIC_A='));
  const token = parseCookies(cookie).MUSIC_A;
  if (!token) throw new UpstreamTransportError(502);
  return token;
}

async function getGuestToken(signal: AbortSignal): Promise<string> {
  if (guest && guest.validUntil > Date.now()) return guest.token;
  const token = await registerGuest(signal);
  guest = { token, validUntil: Date.now() + identityTtlMs };
  return token;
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

async function prepareRequest(
  path: string,
  input: Record<string, unknown>,
  cookie: Record<string, string>,
  options: ProtocolOptions,
  signal: AbortSignal,
) {
  const { protocol, encryptResponse } = options;
  const origin = origins[options.host ?? defaultHosts[protocol]];
  if (typeof origin !== 'string') throw new UpstreamTransportError(502);

  const url = new URL(path, origin);
  const cookies = buildCookies(cookie, path);
  const data = { ...input, e_r: encryptResponse };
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

  return { url, headers, params };
}

function preserveResourceId(key: string, value: unknown, context?: { source?: string }) {
  // These reads feed resource IDs into a subsequent request as exact decimal strings.
  const source = context?.source;
  if ((key === 'id' || key.endsWith('Id')) && typeof value === 'number' && !Number.isSafeInteger(value)
      && source && /^(?:0|[1-9]\d*)$/.test(source)) return source;
  return value;
}

function decodeResponse(
  response: AxiosResponse<ArrayBuffer>,
  { encryptResponse, protocol }: Pick<ProtocolOptions, 'protocol' | 'encryptResponse'>,
  preserveResourceIds = false,
): AxiosResponse<unknown> {
  if (response.status >= 300 && response.status < 400) {
    return { ...response, data: { code: response.status } };
  }
  const bytes = Buffer.from(response.data);
  const reviver = preserveResourceIds ? preserveResourceId : undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(bytes.toString('utf8'), reviver);
  } catch {
    if (!encryptResponse && protocol !== 'xeapi') throw new UpstreamTransportError(502);
    parsed = decodeEncryptedBody(bytes, reviver);
  }

  const record = object(parsed);
  const code = Number(record.code);
  if (typeof record.code === 'string' && Number.isFinite(code)) record.code = code;
  const status = statusAsSuccess.has(code) ? 200 : code || response.status;
  return { ...response, status: status >= 100 && status < 600 ? status : 400, data: parsed };
}

function acceptedResponse(response: AxiosResponse<unknown>): AxiosResponse<unknown> {
  const { status, config, request } = response;
  // Multi-step routes continue only when the decoded status represents success.
  if (status === 200) return response;
  const code = status >= 500 ? AxiosError.ERR_BAD_RESPONSE : status >= 400 ? AxiosError.ERR_BAD_REQUEST : undefined;
  throw new AxiosError(`Request failed with status code ${status}`, code, config, request, response);
}

function throwTransportError(error: unknown, context?: { callerSignal?: AbortSignal; timeout: AbortSignal }): never {
  context?.callerSignal?.throwIfAborted();
  if (context?.timeout.aborted || (error instanceof Error && error.name === 'TimeoutError')) {
    throw new UpstreamTransportError(504);
  }
  if (error instanceof UpstreamTransportError) throw error;
  throw new UpstreamTransportError(502);
}

neteaseAxios.interceptors.request.use(async (config) => {
  const path = config.url;
  if (!path || !/^\/api\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+\/?(?:\?[^#\r\n]*)?$/.test(path) ||
      /(?:^|\/)\.{1,2}(?:[/?]|$)/.test(path.split('?')[0])) {
    throw new UpstreamTransportError(502);
  }
  const callerSignal = config.signal;
  if (callerSignal && !(callerSignal instanceof AbortSignal)) throw new UpstreamTransportError(502);
  const { protocol = 'eapi', encryptResponse, preserveResourceIds = false, ...requestOptions } = config.neteaseProtocol ?? {};
  delete config.neteaseProtocol;
  const input = config.data ?? {};
  const options = {
    ...requestOptions,
    protocol,
    encryptResponse: encryptResponse ?? (input.e_r === true || input.e_r === 'true'),
  };
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = callerSignal ? AbortSignal.any([callerSignal, timeout]) : timeout;
  const context = { callerSignal, timeout, options: { protocol, encryptResponse: options.encryptResponse }, preserveResourceIds };
  requestContexts.set(config, context);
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
    const request = await prepareRequest(path, input, cookie, options, signal);
    config.url = request.url.href;
    config.headers.set(Object.fromEntries(request.headers));
    config.data = request.params;
    config.signal = signal;
    return config;
  } catch (error) {
    return throwTransportError(error, context);
  }
});

neteaseAxios.interceptors.response.use((response: AxiosResponse<ArrayBuffer>) => {
  const context = requestContexts.get(response.config);
  if (!context) throw new UpstreamTransportError(502);
  let decoded: AxiosResponse<unknown>;
  try {
    decoded = decodeResponse(response, context.options, context.preserveResourceIds);
  } catch (error) {
    return throwTransportError(error, context);
  }
  return acceptedResponse(decoded);
}, (error: unknown) => {
  if (!axios.isAxiosError(error) || !error.config) throw error;
  const context = requestContexts.get(error.config);
  // The request interceptor already restored caller errors that occurred before dispatch.
  if (!context) throw error;
  return throwTransportError(error, context);
});
