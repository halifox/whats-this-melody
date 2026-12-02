import { beforeEach, expect, test, vi } from "vitest"

import { axiosRejection, axiosReply, runEndpoint } from "./route-test-fixtures"
import { neteaseAxios } from "./transport"

const upstream = vi.spyOn(neteaseAxios, "post")
const signal = expect.any(AbortSignal)
const sessionCookie = "MUSIC_U=fixture;os=pc;"
const returnedCookies = ["MUSIC_U=refreshed-fixture; Path=/; HttpOnly", "NMTID=fixture; Path=/"]

function call(path: string, params: Record<string, string> = {}, cookie?: string, clientIp?: string) {
  return runEndpoint(path, params, cookie, clientIp)
}

beforeEach(() => {
  upstream.mockReset()
})

test("wraps the anonymous QR key in the data shape consumed by the login dialog", async () => {
  const body = { code: 200, unikey: "fixture-key" }
  upstream.mockResolvedValue(axiosReply(body))

  await expect(call("/login/qr/key")).resolves.toEqual({ status: 200, body: { data: body, code: 200 } })
  expect(upstream).toHaveBeenCalledWith("/api/login/qrcode/unikey", { type: 3 }, { signal, neteaseProtocol: { protocol: "eapi", clientIp: undefined, cookie: undefined } })
})

test.each([800, 801, 802, 803])("keeps QR state %s available to the dialog", async (code) => {
  const cookies = code === 803 ? returnedCookies : []
  const body = { code, nickname: "Fixture" }
  upstream.mockResolvedValue(axiosReply(body, 200, cookies))

  await expect(call("/login/qr/check", { key: "fixture-key" })).resolves.toEqual({
    status: 200, body: { ...body, cookie: cookies.join(";") },
  })
  expect(upstream).toHaveBeenCalledWith("/api/login/qrcode/client/login", { key: "fixture-key", type: 3 }, {
    signal, neteaseProtocol: { protocol: "eapi", clientIp: undefined, cookie: undefined },
  })
})

test("passes QR redirects through without putting their cookies in the response", async () => {
  const body = { code: 302 }
  upstream.mockRejectedValueOnce(axiosRejection(body, 302, returnedCookies))

  await expect(call("/login/qr/check", { key: "fixture-key" })).resolves.toEqual({ status: 302, body })
})

test("uses the country selected by the dialog for both SMS operations and phone login", async () => {
  const params = { ctcode: "65", phone: "12345678", captcha: "123456" }
  upstream.mockResolvedValueOnce(axiosReply({ code: 200 }))
  upstream.mockResolvedValueOnce(axiosReply({ code: 200, data: true }))
  upstream.mockResolvedValueOnce(axiosReply({ code: 200, profile: { avatarImgId_str: "123" } }, 200, returnedCookies))

  await expect(call("/captcha/sent", params)).resolves.toMatchObject({ body: { code: 200 } })
  await expect(call("/captcha/verify", params)).resolves.toMatchObject({ body: { code: 200, data: true } })
  await expect(call("/login/cellphone", params)).resolves.toEqual({
    status: 200,
    body: { code: 200, profile: { avatarImgId_str: "123" }, cookie: returnedCookies.join(";") },
  })
  const options = { signal, neteaseProtocol: { protocol: "weapi", clientIp: undefined, cookie: undefined } }
  expect(upstream).toHaveBeenNthCalledWith(1, "/api/sms/captcha/sent", {
    ctcode: "65", cellphone: params.phone, secrete: "music_middleuser_pclogin",
  }, options)
  expect(upstream).toHaveBeenNthCalledWith(2, "/api/sms/captcha/verify", {
    ctcode: "65", cellphone: params.phone, captcha: params.captcha,
  }, options)
  expect(upstream).toHaveBeenNthCalledWith(3, "/api/w/login/cellphone", {
    type: "1", https: "true", phone: params.phone, countrycode: "65",
    captcha: params.captcha, remember: "true", secureCaptcha: "",
  }, options)
})

test("preserves phone password and country code compatibility", async () => {
  const failure = { status: 200, body: { code: 502, message: "Incorrect password" } }
  upstream.mockResolvedValue(axiosReply(failure.body))

  await expect(call("/login/cellphone", {
    phone: "12345678", ctcode: "65", countrycode: "86", password: "password",
  })).resolves.toEqual(failure)
  expect(upstream).toHaveBeenCalledWith("/api/w/login/cellphone", {
    type: "1", https: "true", phone: "12345678", countrycode: "86",
    password: "5f4dcc3b5aa765d61d8327deb882cf99", remember: "true", secureCaptcha: "",
  }, { signal, neteaseProtocol: { protocol: "weapi", clientIp: undefined, cookie: undefined } })
})

test("verifies manual cookies, restores status, refreshes credentials and logs out with the supplied session", async () => {
  const body = { code: 200, profile: { userId: 42, nickname: "Fixture" } }
  upstream.mockResolvedValue(axiosReply(body, 200, returnedCookies))

  await expect(call("/user/account", {}, sessionCookie)).resolves.toEqual({ status: 200, body })
  await expect(call("/login/status", {}, sessionCookie)).resolves.toEqual({
    status: 200, body: { data: body },
  })
  await expect(call("/login/refresh", {}, sessionCookie)).resolves.toMatchObject({ body: { cookie: returnedCookies.join(";") } })
  await expect(call("/logout", {}, sessionCookie)).resolves.toEqual({ status: 200, body })
  await expect(call("/user/subcount", {}, sessionCookie)).resolves.toMatchObject({ status: 200 })

  expect(upstream.mock.calls).toEqual([
    ["/api/nuser/account/get", {}, { signal, neteaseProtocol: { protocol: "weapi", clientIp: undefined, cookie: sessionCookie } }],
    ["/api/w/nuser/account/get", {}, { signal, neteaseProtocol: { protocol: "weapi", clientIp: undefined, cookie: sessionCookie } }],
    ["/api/login/token/refresh", {}, { signal, neteaseProtocol: { protocol: "eapi", clientIp: undefined, cookie: sessionCookie } }],
    ["/api/logout", {}, { signal, neteaseProtocol: { protocol: "eapi", clientIp: undefined, cookie: sessionCookie } }],
    ["/api/subcount", {}, { signal, neteaseProtocol: { protocol: "weapi", clientIp: undefined, cookie: sessionCookie } }],
  ])
})

test("looks up public UID and country codes without session cookies", async () => {
  const countries = { code: 200, data: [{ label: "Fixtures", countryList: [{ zh: "新加坡", code: "65" }] }] }
  upstream.mockResolvedValueOnce(axiosReply({ code: 200, profile: { userId: 42, avatarImgId_str: "123" } }))
  upstream.mockResolvedValueOnce(axiosReply(countries))

  await expect(call("/user/detail", { uid: "42" })).resolves.toMatchObject({
    body: { code: 200, profile: { userId: 42, avatarImgId_str: "123" } },
  })
  await expect(call("/countries/code/list", {}, undefined, "203.0.113.17")).resolves.toMatchObject({ body: countries })
  await expect(call("/user/detail", { uid: "../account" })).resolves.toMatchObject({ status: 400 })
  expect(upstream.mock.calls).toEqual([
    ["/api/v1/user/detail/42", {}, { signal, neteaseProtocol: { protocol: "weapi", clientIp: undefined, cookie: undefined } }],
    ["/api/lbs/countries/v1", {}, { signal, neteaseProtocol: { protocol: "eapi", clientIp: "203.0.113.17", cookie: undefined } }],
  ])
})
