import { createCipheriv, createDecipheriv, createHmac, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync } from "node:crypto"

const { publicKey, privateKey } = generateKeyPairSync("x25519")
const publicBytes = publicKey.export({ type: "spki", format: "der" })
const sharedKey = Buffer.from("ab1d5a430f6bb04a3f01e81ddd72bd916d5ce591248ac128714806d7f8fb1b84", "hex")
const signingKey = "mUHCwVNWJbunMqAHf5MImuirT6plvs6VSFW62MGHstFQxhBGdEoIhLItH3djc4+FB/OKty3+lL2rGeoFBpVe5g=="
const sk = "wire-fixture-key"
const version = "1"

export const xeapiKeyPath = "/api/netease-proxy/api/gorilla/anti/crawler/security/key/get"

export function createXeapiKeyResponse(form: URLSearchParams) {
  const timestamp = form.get("timestamp")
  const nonce = form.get("nonce")
  if (!timestamp || !nonce) throw new Error("Missing XEAPI key request timestamp or nonce")
  const signature = createHmac("sha256", signingKey).update(timestamp + nonce).digest("base64")
  if (form.get("signature") !== signature) throw new Error("Invalid XEAPI key request signature")
  const cipher = createCipheriv("aes-256-ecb", sharedKey, null)
  const encryptedData = Buffer.concat([
    cipher.update(JSON.stringify({ publicKey: publicBytes.subarray(-32).toString("base64"), sk, version })),
    cipher.final(),
  ]).toString("base64")
  return { code: 200, data: { timestamp, signature, encryptedData } }
}

function decrypt(key: Buffer, data: Buffer) {
  const decipher = createDecipheriv(`aes-${key.length * 8}-ecb`, key, null)
  return Buffer.concat([decipher.update(data), decipher.final()])
}

export function decodeXeapiRequest(form: URLSearchParams): URLSearchParams {
  const { B, S, R } = Object.fromEntries(form)
  if (!B || !S || !R) throw new Error("Missing XEAPI form fields")
  if (decrypt(sharedKey, Buffer.from(R, "base64")).toString() !== `${version}|`) throw new Error("Invalid XEAPI key version")
  const envelope = Buffer.from(S, "base64")
  const localKey = envelope.subarray(0, 32)
  const peer = createPublicKey({ key: Buffer.concat([publicBytes.subarray(0, -32), localKey]), type: "spki", format: "der" })
  const shared = diffieHellman({ privateKey, publicKey: peer })
  const key = Buffer.from(hkdfSync("sha256", shared, Buffer.alloc(32), localKey, 16))
  const decipher = createDecipheriv("aes-128-gcm", key, envelope.subarray(32, 44))
  decipher.setAuthTag(envelope.subarray(-16))
  const [dynamic, platform, token] = Buffer.concat([
    decipher.update(envelope.subarray(44, -16)), decipher.final(),
  ]).toString().split("|")
  if (platform !== "android" || token !== sk) throw new Error("Invalid XEAPI negotiation data")
  const wrapped = decrypt(Buffer.from(dynamic, "base64"), Buffer.from(B, "base64"))
  const mask = wrapped.subarray(0, 16)
  const encoded = wrapped.subarray(16)
  const shift = (mask[0] & 15) % encoded.length
  const unshifted = Buffer.concat([encoded.subarray(encoded.length - shift), encoded.subarray(0, encoded.length - shift)])
  const masked = Buffer.from(unshifted.toString(), "base64")
  for (let index = 0; index < masked.length; index++) masked[index] ^= mask[index % mask.length]
  const { body } = JSON.parse(decrypt(sharedKey, masked).toString()) as { body: string }
  return new URLSearchParams(Buffer.from(body, "base64").toString())
}

export async function replyToXeapiKeyRequest(request: Request): Promise<Response> {
  return Response.json(createXeapiKeyResponse(new URLSearchParams(await request.text())))
}

export const xeapiGuestPath = "/api/netease-proxy/xeapi/register/anonimous"

export function neteaseSetCookieHeader(...cookies: string[]) {
  return { "x-netease-set-cookie": Buffer.from(JSON.stringify(cookies)).toString("base64url") }
}

export async function neteaseBootstrapFixture(request: Request): Promise<Response | undefined> {
  const { pathname } = new URL(request.url)
  if (pathname === xeapiKeyPath) return replyToXeapiKeyRequest(request)
  if (pathname === xeapiGuestPath) {
    return Response.json({ code: 200 }, { headers: neteaseSetCookieHeader("MUSIC_A=guest-fixture; Path=/") })
  }
}
