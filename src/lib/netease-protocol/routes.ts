import type { AxiosResponse, InternalAxiosRequestConfig } from "axios"

import { accountInterceptors, accountResponseInterceptors } from "./account"
import { catalogInterceptors } from "./catalog"
import { libraryInterceptors, libraryResponseInterceptors } from "./library"
import { mediaInterceptors } from "./media"

export interface UpstreamProtocolOptions {
  cookie?: string
  anonymous?: boolean
  android?: { appVersion?: string }
  preserveResourceIds?: boolean
  clientIp?: string
}

export type NeteaseParams = Record<string, string | undefined>
export type NeteaseRequestInterceptor = (
  config: InternalAxiosRequestConfig & { neteaseProtocol: UpstreamProtocolOptions },
  params: NeteaseParams,
) => void
export type NeteaseResponseInterceptor = (response: AxiosResponse<unknown>) => void

export const requestInterceptors = new Map<string, NeteaseRequestInterceptor>([
  ...Object.entries(accountInterceptors),
  ...Object.entries(catalogInterceptors),
  ...Object.entries(libraryInterceptors),
  ...Object.entries(mediaInterceptors),
])

export const responseInterceptors = new Map<string, NeteaseResponseInterceptor>([
  ...Object.entries(accountResponseInterceptors),
  ...Object.entries(libraryResponseInterceptors),
])
