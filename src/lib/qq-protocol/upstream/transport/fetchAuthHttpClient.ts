import { cookieHeader, JSON_CONTENT_TYPE, MAX_REDIRECTS, mergeCookieHeaders, normalizeSetCookies, REDIRECT_STATUSES, redirectedMethod, seedCookieJar, updateCookieJar } from './cookieJar';
import type { AuthHttpClient, HttpClientResponse, HttpRequestConfig } from './httpClientTypes';
import { readQqBody, sendQqRequest } from './wire';
import { qqSetCookies } from '../../wire';

/**
 * `AuthHttpClient` over `fetch`. The jar and the redirect rules come from `./cookieJar`,
 * so the login protocol behaves identically here and on Node — this file only
 * translates between the request config the auth services speak and a `Request`.
 *
 * 🔴 Redirects are followed by hand (`redirect: 'manual'`) for the same reason the axios client
 * sets `maxRedirects: 0`: the upstream login flow deposits cookies on the redirect hops, and a
 * runtime that follows redirects internally never lets us see those `set-cookie` headers.
 *
 * The `AuthHttpClient` type is imported type-only and does not depend on axios.
 */

const RESPONSE_TYPES = new Set(['json', 'text', 'arraybuffer']);

const headerRecord = (headers: Headers): Record<string, unknown> => {
  const record: Record<string, unknown> = {};
  headers.forEach((value, name) => {
    record[name] = value;
  });
  // `set-cookie` is the one header that legitimately repeats, and a plain record would keep only
  // the last. `getSetCookie()` is what makes the jar see every cookie on a hop.
  const setCookie = qqSetCookies(headers);
  if (setCookie.length > 0) record['set-cookie'] = setCookie;
  return record;
};

export const createFetchAuthHttpClient = (
  options: { budgetMs?: number; initialCookies?: string } = {},
): AuthHttpClient => {
  const jar = new Map<string, string>();
  if (options.initialCookies) seedCookieJar(jar, options.initialCookies);
  const defaultBudgetMs = options.budgetMs ?? 10_000;

  const request = async <T>(initial: HttpRequestConfig): Promise<HttpClientResponse<T>> => {
    let config = { ...initial };
    for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount += 1) {
      const configuredHeaders: Record<string, unknown> = {
        ...(config.data === undefined ? {} : { 'Content-Type': JSON_CONTENT_TYPE }),
        ...config.headers,
      };
      const explicitCookieEntry = Object.entries(configuredHeaders).find(
        ([name]) => name.toLowerCase() === 'cookie',
      );
      if (explicitCookieEntry) delete configuredHeaders[explicitCookieEntry[0]];
      const explicitCookies =
        typeof explicitCookieEntry?.[1] === 'string' ? explicitCookieEntry[1] : '';
      const mergedCookies = mergeCookieHeaders(cookieHeader(jar), explicitCookies);

      const responseType = RESPONSE_TYPES.has(String(config.responseType))
        ? String(config.responseType)
        : 'json';
      if (mergedCookies) configuredHeaders.Cookie = mergedCookies;
      const { response, url } = await sendQqRequest(
        { ...config, headers: configuredHeaders },
        defaultBudgetMs,
        'manual',
      );

      const responseHeaders = headerRecord(response.headers);
      updateCookieJar(jar, normalizeSetCookies(responseHeaders['set-cookie']));

      const location = response.headers.get('location');
      if (config.followRedirects === false && REDIRECT_STATUSES.has(response.status)) {
        await response.body?.cancel().catch(() => undefined);
        throw Object.assign(new Error('QQ auth request rejected a redirect'), {
          httpStatus: response.status,
        });
      }
      if (!REDIRECT_STATUSES.has(response.status) || !location) {
        // The same window the axios client accepts, so a 4xx surfaces as a rejection either way.
        if (response.status < 200 || response.status >= 400)
          throw Object.assign(new Error(`QQ auth request failed with status ${response.status}`), {
            httpStatus: response.status,
          });
        return {
          data: (await readQqBody(response, responseType)) as T,
          status: response.status,
          statusText: response.statusText,
          headers: responseHeaders,
          config,
        } as HttpClientResponse<T>;
      }
      if (redirectCount === MAX_REDIRECTS) throw new Error('QQ auth redirect limit exceeded');

      const nextMethod = redirectedMethod(response.status, config.method);
      config = {
        ...config,
        url: new URL(location, url).toString(),
        method: nextMethod,
        // Params were folded into the URL above; re-applying them would double them on the hop.
        params: undefined,
        data: nextMethod === 'GET' ? undefined : config.data,
      };
    }
    throw new Error('QQ auth redirect limit exceeded');
  };

  return {
    getCookieHeader: () => cookieHeader(jar),
    request,
    post: <T>(url: string, data?: unknown, config: HttpRequestConfig = {}) =>
      request<T>({ ...config, url, data, method: 'POST' }),
  };
};
