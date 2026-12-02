import { createHash } from "node:crypto"

import { type AxiosHeaders, type AxiosResponse } from "axios"

import { NeteaseRequestError } from "./request-error"
import type { NeteaseRequestInterceptor, NeteaseResponseInterceptor } from "./routes"

function bodyCode(body: unknown) {
  if (body && typeof body === "object" && "code" in body) return Number(body.code)
}

function withCookie({ data, headers }: AxiosResponse<unknown>) {
  const body = data && typeof data === "object" ? data : {}
  return { ...body, cookie: (headers as AxiosHeaders).getSetCookie().join(";") }
}

export const accountInterceptors: Record<string, NeteaseRequestInterceptor> = {
  "/login/qr/key": (config) => {
    config.url = "/api/login/qrcode/unikey"
    config.neteaseProtocol.protocol = "eapi"
    config.data = { type: 3 }
  },

  "/login/qr/check": (config, { key }) => {
    config.url = "/api/login/qrcode/client/login"
    config.neteaseProtocol.protocol = "eapi"
    config.data = { key, type: 3 }
  },

  "/login/cellphone": (config, { captcha, countrycode, ctcode, md5_password, password, phone, sca }) => {
    const passwordHash = md5_password || (!captcha && password !== undefined
      ? createHash("md5").update(password).digest("hex")
      : undefined)
    if (!captcha && !passwordHash) throw new NeteaseRequestError(400, { code: 400, message: "缺少验证码或密码" })

    config.url = "/api/w/login/cellphone"
    config.neteaseProtocol.protocol = "weapi"
    config.data = {
      type: "1",
      https: "true",
      phone,
      countrycode: countrycode || ctcode || "86",
      ...(captcha ? { captcha } : { password: passwordHash }),
      remember: "true",
      secureCaptcha: sca || "",
    }
  },

  "/captcha/sent": (config, { ctcode, phone }) => {
    config.url = "/api/sms/captcha/sent"
    config.neteaseProtocol.protocol = "weapi"
    config.data = { ctcode: ctcode || "86", secrete: "music_middleuser_pclogin", cellphone: phone }
  },

  "/captcha/verify": (config, { ctcode, phone, captcha }) => {
    config.url = "/api/sms/captcha/verify"
    config.neteaseProtocol.protocol = "weapi"
    config.data = { ctcode: ctcode || "86", cellphone: phone, captcha }
  },

  "/countries/code/list": (config) => {
    config.url = "/api/lbs/countries/v1"
    config.neteaseProtocol.protocol = "eapi"
  },

  "/login/status": (config) => {
    config.url = "/api/w/nuser/account/get"
    config.neteaseProtocol.protocol = "weapi"
  },

  "/login/refresh": (config) => {
    config.url = "/api/login/token/refresh"
    config.neteaseProtocol.protocol = "eapi"
  },

  "/logout": (config) => {
    config.url = "/api/logout"
    config.neteaseProtocol.protocol = "eapi"
  },

  "/user/account": (config) => {
    config.url = "/api/nuser/account/get"
    config.neteaseProtocol.protocol = "weapi"
  },

  "/user/detail": (config, { uid }) => {
    if (!uid || !/^\d+$/.test(uid)) throw new NeteaseRequestError(400, { code: 400, message: "请输入数字 UID" })
    config.url = `/api/v1/user/detail/${uid}`
    config.neteaseProtocol.protocol = "weapi"
  },

  "/user/subcount": (config) => {
    config.url = "/api/subcount"
    config.neteaseProtocol.protocol = "weapi"
  },
}

export const accountResponseInterceptors: Record<string, NeteaseResponseInterceptor> = {
  "/login/qr/key": (response) => {
    response.data = { data: response.data, code: 200 }
  },

  "/login/qr/check": (response) => {
    response.data = withCookie(response)
  },

  "/login/cellphone": (response) => {
    if (bodyCode(response.data) === 200) response.data = withCookie(response)
  },

  "/login/status": (response) => {
    if (bodyCode(response.data) === 200) response.data = { data: response.data }
  },

  "/login/refresh": (response) => {
    if (bodyCode(response.data) === 200) response.data = withCookie(response)
  },
}
