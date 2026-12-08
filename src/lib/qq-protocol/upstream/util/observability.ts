import { parameterStructureOf, resultStructureOf, valueStructureOf } from '../protocol/logStructure';
import { logger } from './logger';
import { summarizeError } from './safeError';

type SummaryValue = Record<string, unknown>;

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  Object.prototype.toString.call(value) === '[object Object]';

// 跨 realm 的 Error 与 DOMException 不一定通过 instanceof，按内部标签一起认。
const isErrorLike = (value: unknown): boolean =>
  value instanceof Error ||
  ['[object Error]', '[object DOMException]'].includes(Object.prototype.toString.call(value));

export const summarizeValue = (value: unknown): unknown => {
  if (value === null || value === undefined) return value;
  // 原始异常的 message、stack、config 都可能带着地址和凭证，日志里只留白名单摘要。
  if (isErrorLike(value)) return summarizeError(value);
  if (Buffer.isBuffer(value)) {
    return {
      type: 'buffer',
      length: value.length,
    };
  }
  if (isPlainObject(value)) return resultStructureOf(value);
  return valueStructureOf(value);
};

const compactRecord = (record: Record<string, unknown>): SummaryValue =>
  Object.fromEntries(
    Object.entries(record).filter(([, value]) => value !== undefined && value !== null),
  );

const createServiceMeta = (service: string, upstream: string, params?: unknown): SummaryValue =>
  compactRecord({
    scope: 'service',
    service,
    upstream,
    params: params === undefined ? undefined : parameterStructureOf(params),
  });

export const logServiceRequest = (
  service: string,
  upstream: string,
  params?: unknown,
  extras: Record<string, unknown> = {},
): void => {
  logger.info('service.requesting', {
    ...createServiceMeta(service, upstream, params),
    ...compactRecord(extras),
  });
};

export const logServiceSuccess = (
  service: string,
  upstream: string,
  result?: unknown,
  extras: Record<string, unknown> = {},
): void => {
  logger.info('service.succeeded', {
    ...createServiceMeta(service, upstream),
    result: summarizeValue(result),
    ...compactRecord(extras),
  });
};

export const logServiceFailure = (
  service: string,
  upstream: string,
  error: unknown,
  params?: unknown,
  extras: Record<string, unknown> = {},
): void => {
  logger.error('service.failed', {
    ...createServiceMeta(service, upstream, params),
    error: summarizeValue(error),
    ...compactRecord(extras),
  });
};

export const logServiceBranch = (
  service: string,
  upstream: string,
  branch: string,
  details: Record<string, unknown> = {},
): void => {
  logger.debug('service.branch_selected', {
    ...createServiceMeta(service, upstream),
    branch,
    ...compactRecord(details),
  });
};
