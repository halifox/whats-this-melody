import type { HttpRequestConfig } from '../../transport/httpClientTypes';

/**
 * 基础的服务请求参数抽象
 * 所有 Service 层的方法参数都应该继承此接口
 */
export interface BaseServiceParams {
  /**
   * HTTP 请求方法，默认 'get'
   */
  method?: string;
  /**
   * 额外的请求配置（Node 由 axios 发出，serverless 由 fetch 发出）
   */
  options?: HttpRequestConfig;
  /**
   * URL 查询参数或 body 数据
   */
  params?: Record<string, unknown>;
}

/**
 * U.y.qq.com 域名下的通用请求参数
 */
export type BaseUCommonParams = Omit<BaseServiceParams, 'params'>;

/**
 * C.y.qq.com 域名下的通用请求参数
 */
export interface BaseYCommonParams extends Omit<BaseServiceParams, 'params'> {
  /**
   * 请求路径
   */
  url: string;
  /**
   * 是否需要携带全局的 commonParams
   * @default true
   */
  hasCommonParams?: boolean;
}

/**
 * 通用的 Service 返回格式
 */
export interface BaseServiceResponse<T = unknown> {
  status: number;
  body: {
    response?: T;
    error?: unknown;
  };
}
