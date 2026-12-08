import type { HttpClientResponse, HttpRequestConfig, LegacyHttpTransport, LegacyRequestDefaults } from './httpClientTypes';

import { readQqBody, sendQqRequest } from './wire';

const DEFAULTS: LegacyRequestDefaults = {
  baseURL: {
    y: 'https://y.qq.com',
    c: 'https://c.y.qq.com',
    u: 'https://u.y.qq.com/cgi-bin/musicu.fcg',
  },
  referer: {
    y: 'https://y.qq.com/',
    c: 'https://c.y.qq.com/',
    u: 'https://y.qq.com/portal/player.html',
  },
  commonParams: {
    g_tk: 1124214810,
    loginUin: '0',
    hostUin: 0,
    inCharset: 'utf8',
    outCharset: 'utf-8',
    notice: 0,
    platform: 'yqq.json',
    needNewCode: 0,
  },
};

const resolveUrl = (url: string, target: string): string => {
  if (/^https?:\/\//.test(url)) return url;
  // `u` is already an absolute musicu URL in the seam's contract; `y` and `c` get their base.
  if (target === 'u') return DEFAULTS.baseURL.u;
  const base = target === 'c' ? DEFAULTS.baseURL.c : DEFAULTS.baseURL.y;
  return `${base}${url.startsWith('/') ? '' : '/'}${url}`;
};

const refererFor = (target: string): string =>
  target === 'c' ? DEFAULTS.referer.c : target === 'u' ? DEFAULTS.referer.u : DEFAULTS.referer.y;

export const createFetchLegacyTransport = (
  options: { budgetMs?: number } = {},
): LegacyHttpTransport => {
  const defaultBudgetMs = options.budgetMs ?? 10_000;

  return {
    kind: 'fetch',
    defaults: DEFAULTS,
    request: async <T = unknown>(
      url: string,
      method: string,
      config: HttpRequestConfig = {},
      target = 'c',
    ): Promise<HttpClientResponse<T>> => {
      const { response } = await sendQqRequest({
        ...config,
        url: resolveUrl(url, target),
        method,
        headers: { Referer: refererFor(target), ...config.headers },
      }, defaultBudgetMs, 'follow');

      const responseHeaders: Record<string, unknown> = {};
      response.headers.forEach((value, name) => {
        responseHeaders[name] = value;
      });

      return {
        data: (await readQqBody(response)) as T,
        status: response.status,
        statusText: response.statusText,
        headers: responseHeaders,
        config,
      } as HttpClientResponse<T>;
    },
  };
};
