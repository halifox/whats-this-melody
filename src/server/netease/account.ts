import { createHash } from "node:crypto"

import type { Endpoint, EndpointInput } from "@/server/netease/endpoint"
import { requestUpstream } from "@/server/netease/transport"

type Result = Awaited<ReturnType<typeof requestUpstream>>

function options({ cookie, clientIp, signal }: EndpointInput, protocol: "weapi" | "eapi") {
  return { cookie, clientIp, signal, protocol }
}

function bodyCode(body: unknown) {
  if (body && typeof body === "object" && "code" in body) return Number(body.code)
}

function withCookie(result: Result) {
  const body = result.body && typeof result.body === "object" ? result.body : {}
  return { ...result, status: 200, body: { ...body, cookie: result.cookies.join(";") } }
}

function normalizeAvatarId(body: unknown) {
  if (body === undefined) return body
  return JSON.parse(JSON.stringify(body).replace(/"avatarImgId_str":/g, '"avatarImgIdStr":')) as unknown
}

export const accountEndpoints: Record<string, Endpoint> = {
  "/login/qr/key": async (input) => {
    const result = await requestUpstream("/api/login/qrcode/unikey", { type: 3 }, options(input, "eapi"))
    if (result.status !== 200) return result
    return { ...result, body: { data: result.body, code: 200 } }
  },

  "/login/qr/check": async (input) => {
    const result = await requestUpstream("/api/login/qrcode/client/login", {
      key: input.params.key,
      type: 3,
    }, options(input, "eapi"))
    return result.status === 200 ? withCookie(result) : result
  },

  "/login/cellphone": async (input) => {
    const { captcha, countrycode, ctcode, md5_password, password, phone, sca } = input.params
    const passwordHash = md5_password || (!captcha && password !== undefined
      ? createHash("md5").update(password).digest("hex")
      : undefined)
    if (!captcha && !passwordHash) return { status: 400, body: { code: 400, message: "缺少验证码或密码" } }

    const result = await requestUpstream("/api/w/login/cellphone", {
      type: "1",
      https: "true",
      phone,
      countrycode: countrycode || ctcode || "86",
      ...(captcha ? { captcha } : { password: passwordHash }),
      remember: "true",
      secureCaptcha: sca || "",
    }, options(input, "weapi"))
    if (bodyCode(result.body) !== 200) return result
    const response = withCookie(result)
    return { ...response, body: normalizeAvatarId(response.body) }
  },

  "/captcha/sent": (input) => requestUpstream("/api/sms/captcha/sent", {
    ctcode: input.params.ctcode || "86",
    secrete: "music_middleuser_pclogin",
    cellphone: input.params.phone,
  }, options(input, "weapi")),

  "/captcha/verify": (input) => requestUpstream("/api/sms/captcha/verify", {
    ctcode: input.params.ctcode || "86",
    cellphone: input.params.phone,
    captcha: input.params.captcha,
  }, options(input, "weapi")),

  "/countries/code/list": (input) => requestUpstream("/api/lbs/countries/v1", {}, options(input, "eapi")),

  "/login/status": async (input) => {
    const result = await requestUpstream("/api/w/nuser/account/get", {}, options(input, "weapi"))
    if (bodyCode(result.body) !== 200) return result
    return { ...result, status: 200, body: { data: result.body } }
  },

  "/login/refresh": async (input) => {
    const result = await requestUpstream("/api/login/token/refresh", {}, options(input, "eapi"))
    return bodyCode(result.body) === 200 ? withCookie(result) : result
  },

  "/logout": (input) => requestUpstream("/api/logout", {}, options(input, "eapi")),

  "/user/account": (input) => requestUpstream("/api/nuser/account/get", {}, options(input, "weapi")),

  "/user/detail": async (input) => {
    const { uid } = input.params
    if (!uid || !/^\d+$/.test(uid)) return { status: 400, body: { code: 400, message: "请输入数字 UID" } }
    const result = await requestUpstream(`/api/v1/user/detail/${uid}`, {}, options(input, "weapi"))
    return { ...result, body: normalizeAvatarId(result.body) }
  },

  "/user/subcount": (input) => requestUpstream("/api/subcount", {}, options(input, "weapi")),
}
