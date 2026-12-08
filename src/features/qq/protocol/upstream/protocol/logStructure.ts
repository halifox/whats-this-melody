/** 日志只留结构与白名单数字，不保留参数值、正文或动态响应键。两个宿主可共用。 */
export const valueStructureOf = (value: unknown): unknown => {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return { type: 'array', count: value.length };
  if (typeof value === 'object') return { type: 'object', count: Object.keys(value).length };
  if (typeof value === 'string')
    return { type: 'string', length: value.length, count: value ? value.split(',').length : 0 };
  return { type: typeof value };
};
export const parameterStructureOf = (value: unknown): unknown =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, valueStructureOf(item)]))
    : valueStructureOf(value);
export const upstreamRouteOf = (input: string): string => {
  const path = new URL(input, 'http://qq-music-api.local').pathname;
  return /^\/(?:cgi-bin|splcloud)\/[A-Za-z0-9_./-]+\.(?:fcg|cgi)$/.test(path) ? path : '/:upstream';
};
export const resultStructureOf = (value: unknown): unknown => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return valueStructureOf(value);
  const record = value as Record<string, unknown>;
  const codes = Object.fromEntries(
    ['code', 'result', 'subcode', 'errtype', 'status', 'total', 'retryAfterMs'].flatMap((key) => {
      const item = record[key];
      return typeof item === 'number' && Number.isSafeInteger(item) ? [[key, item]] : [];
    }),
  );
  return { type: 'object', count: Object.keys(record).length, ...codes };
};
export const legacyRequestStructureOf = (
  url: string,
  method: string,
  options: { params?: unknown; data?: unknown },
) => {
  const params =
    options.params && typeof options.params === 'object'
      ? (options.params as Record<string, unknown>)
      : {};
  let payload: unknown = params.data ?? options.data;
  try {
    if (typeof payload === 'string') payload = JSON.parse(payload);
  } catch {
    payload = undefined;
  }
  const rpc =
    payload && typeof payload === 'object'
      ? Object.entries(payload)
          .filter(([key]) => key !== 'comm')
          .flatMap(([, item]) => {
            if (!item || typeof item !== 'object') return [];
            const call = item as Record<string, unknown>;
            if (typeof call.module !== 'string' || typeof call.method !== 'string') return [];
            return [
              {
                module: call.module,
                method: call.method,
                params: parameterStructureOf(call.param),
              },
            ];
          })
      : [];
  return {
    route: upstreamRouteOf(url),
    method,
    params: parameterStructureOf(params),
    ...(rpc.length ? { rpc } : {}),
  };
};
