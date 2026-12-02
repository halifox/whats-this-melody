import { createDecipheriv, createHash } from "node:crypto"

export function decodeEapiRequest(path: string, form: URLSearchParams): Record<string, unknown> {
  const decipher = createDecipheriv("aes-128-ecb", "e82ckenh8dichen8", null)
  const body = Buffer.concat([decipher.update(Buffer.from(form.get("params") ?? "", "hex")), decipher.final()]).toString()
  const delimiter = "-36cd479b6b5-"
  const prefix = "/api/" + path.slice("/eapi/".length) + delimiter
  const end = body.lastIndexOf(delimiter)
  const json = body.slice(prefix.length, end)
  const checksum = createHash("md5").update(`nobody${prefix.slice(0, -delimiter.length)}use${json}md5forencrypt`).digest("hex")
  if (!body.startsWith(prefix) || body.slice(end + delimiter.length) !== checksum) {
    throw new Error(`Invalid EAPI envelope for ${path}`)
  }
  return JSON.parse(json)
}

export function decodeWeapiRequest(form: URLSearchParams, key: string): Record<string, unknown> {
  function decrypt(value: string, password: string) {
    const decipher = createDecipheriv("aes-128-cbc", password, "0102030405060708")
    return Buffer.concat([decipher.update(Buffer.from(value, "base64")), decipher.final()]).toString()
  }
  return JSON.parse(decrypt(decrypt(form.get("params") ?? "", key), "0CoJUm6Qyw8W8jud"))
}
