import { createHash } from "node:crypto"

import { type AxiosHeaders, type AxiosResponse } from "axios"

import { describeRequest, type RequestEndpoint } from "./endpoint"

function bodyCode(body: unknown) {
  if (body && typeof body === "object" && "code" in body) return Number(body.code)
}

function withCookie({ data, headers }: AxiosResponse<unknown>) {
  const body = data && typeof data === "object" ? data : {}
  return { ...body, cookie: (headers as AxiosHeaders).getSetCookie().join(";") }
}

function normalizeAvatarId(body: unknown) {
  if (body === undefined) return body
  return JSON.parse(JSON.stringify(body).replace(/"avatarImgId_str":/g, '"avatarImgIdStr":')) as unknown
}

export const accountEndpoints: Record<string, RequestEndpoint> = {
  "/login/qr/key": describeRequest("/api/login/qrcode/unikey", "eapi",
    () => ({ type: 3 }), ({ data }) => ({ data, code: 200 })),

  "/login/qr/check": describeRequest("/api/login/qrcode/client/login", "eapi",
    ({ key }) => ({ key, type: 3 }), withCookie),

  "/login/cellphone": ({ params }) => {
    const { captcha, countrycode, ctcode, md5_password, password, phone, sca } = params
    const passwordHash = md5_password || (!captcha && password !== undefined
      ? createHash("md5").update(password).digest("hex")
      : undefined)
    if (!captcha && !passwordHash) return { status: 400, body: { code: 400, message: "缺少验证码或密码" } }

    return {
      path: "/api/w/login/cellphone",
      data: {
        type: "1",
        https: "true",
        phone,
        countrycode: countrycode || ctcode || "86",
        ...(captcha ? { captcha } : { password: passwordHash }),
        remember: "true",
        secureCaptcha: sca || "",
      },
      protocol: { protocol: "weapi" },
      mapBody: (response) => bodyCode(response.data) === 200
        ? normalizeAvatarId(withCookie(response))
        : response.data,
    }
  },

  "/captcha/sent": describeRequest("/api/sms/captcha/sent", "weapi", ({ ctcode, phone }) => ({
    ctcode: ctcode || "86",
    secrete: "music_middleuser_pclogin",
    cellphone: phone,
  })),

  "/captcha/verify": describeRequest("/api/sms/captcha/verify", "weapi", ({ ctcode, phone, captcha }) => ({
    ctcode: ctcode || "86",
    cellphone: phone,
    captcha,
  })),

  "/countries/code/list": describeRequest("/api/lbs/countries/v1", "eapi"),

  "/login/status": describeRequest("/api/w/nuser/account/get", "weapi", undefined,
    ({ data }) => bodyCode(data) === 200 ? { data } : data),

  "/login/refresh": describeRequest("/api/login/token/refresh", "eapi", undefined,
    (response) => bodyCode(response.data) === 200 ? withCookie(response) : response.data),

  "/logout": describeRequest("/api/logout", "eapi"),

  "/user/account": describeRequest("/api/nuser/account/get", "weapi"),

  "/user/detail": ({ params: { uid } }) => {
    if (!uid || !/^\d+$/.test(uid)) return { status: 400, body: { code: 400, message: "请输入数字 UID" } }
    return {
      path: `/api/v1/user/detail/${uid}`,
      data: {},
      protocol: { protocol: "weapi" },
      mapBody: ({ data }) => normalizeAvatarId(data),
      mapErrorBody: normalizeAvatarId,
    }
  },

  "/user/subcount": describeRequest("/api/subcount", "weapi"),
}
