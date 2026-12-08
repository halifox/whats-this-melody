import { qqFetch } from '../../wire';
import type { HttpRequestConfig } from './httpClientTypes';

export function sendQqRequest(config: HttpRequestConfig, timeoutMs: number, redirect: RequestRedirect) {
  const url = new URL(String(config.url));
  for (const [name, value] of Object.entries(config.params ?? {})) {
    if (value !== undefined && value !== null) url.searchParams.set(name, String(value));
  }
  const method = String(config.method ?? 'GET').toUpperCase();
  const headers = new Headers();
  for (const [name, value] of Object.entries(config.headers ?? {})) {
    if (value !== undefined && value !== null) headers.set(name, String(value));
  }
  const data = method === 'GET' || method === 'HEAD' ? undefined : config.data;
  const deadline = AbortSignal.timeout(timeoutMs);
  const signal = config.signal ? AbortSignal.any([config.signal, deadline]) : deadline;
  return qqFetch(url, {
    method,
    headers,
    body: typeof data === 'string' ? data : JSON.stringify(data),
    redirect,
    signal,
  }).then((response) => ({ response, url }));
}

export async function readQqBody(response: Response, type = 'json'): Promise<unknown> {
  if (type === 'arraybuffer') return response.arrayBuffer();
  const text = await response.text();
  if (type === 'text') return text;
  try {
    return JSON.parse(text);
  } catch {
    // Some catalog endpoints return JSONP and QR polling returns JavaScript text.
    return text;
  }
}
